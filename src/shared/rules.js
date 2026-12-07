/*
 * rules.js – Die "Spielregeln" von Focus Guard.
 *
 * Hier steht NUR reine Logik ohne Browser-APIs:
 *   - welche Seiten zu welcher Gruppe gehören
 *   - die Standard-Einstellungen
 *   - decide(): Darf diese URL gerade geöffnet werden?
 *   - looserChanges(): Lockert eine Einstellungsänderung die Sperre?
 *
 * Weil hier keine Browser-APIs vorkommen, kann man die Datei auch mit
 * Node testen (siehe tests/rules.test.js).
 */

var FG = {};

// Wie lange man auf das Lockern/Deaktivieren warten muss.
FG.UNLOCK_DELAY_MS = 24 * 60 * 60 * 1000;

// Version der gespeicherten Einstellungen (für Anpassungen nach Updates).
FG.SETTINGS_VERSION = 2;

// Eingebaute Seitengruppen. Eigene Seiten kommen über settings.customSites dazu.
FG.GROUPS = {
  youtube: { name: "YouTube", domains: ["youtube.com", "youtu.be", "youtube-nocookie.com"] },
  reddit: { name: "Reddit", domains: ["reddit.com", "redd.it"] },
  instagram: { name: "Instagram", domains: ["instagram.com"] },
  tiktok: { name: "TikTok", domains: ["tiktok.com"] },
  discord: { name: "Discord", domains: ["discord.com", "discord.gg", "discordapp.com"] },
  twitch: { name: "Twitch", domains: ["twitch.tv"] },
};

// Jede Seite kann jeden Modus bekommen.
FG.MODES = ["block", "gate", "linksOnly", "off"];

FG.MODE_LABELS = {
  block: "Komplett gesperrt",
  gate: "Zweck & Timer",
  linksOnly: "Nur direkte Links",
  off: "Nicht eingeschränkt",
};

// Je höher, desto strenger. Wird zum Erkennen von "Lockern" gebraucht.
// "Zweck & Timer" und "Nur direkte Links" zählen gleich streng,
// zwischen den beiden darf man also jederzeit wechseln.
FG.MODE_STRENGTH = { off: 0, gate: 1, linksOnly: 1, block: 2 };

FG.DEFAULT_SETTINGS = {
  version: FG.SETTINGS_VERSION,
  enabled: true,
  modes: {
    youtube: "gate",
    reddit: "linksOnly",
    instagram: "linksOnly",
    tiktok: "linksOnly",
    discord: "gate",
    twitch: "block",
  },
  customSites: [], // eigene Seiten: [{ domain: "netflix.com", mode: "block" }]
  hideFeeds: true, // Vorschläge, Feeds, Shorts ausblenden
  durations: [3, 5], // wählbare Freigabe-Dauern in Minuten
  purposes: ["Schule und Lernen", "Recherche", "Nachricht beantworten", "Pause"],
  waitSeconds: 10, // so lange muss man auf der Sperrseite warten
  cooldownMinutes: 10, // Pause zwischen zwei Freigaben derselben Seite
  dailyLimit: 6, // Freigaben pro Seite und Tag, 0 = unbegrenzt
  dayPassLimit: 3, // YouTube-Videos, die man pro Tag für den ganzen Tag freischalten kann
  night: {
    enabled: true,
    days: [0, 1, 2, 3, 4, 5], // So–Fr abends (vor Schultagen). 0 = Sonntag, 1 = Montag, ... 6 = Samstag
    start: "20:00",
    end: "06:00",
    scope: "all", // "all" = alle Seiten, "consumer" = nur Konsum-Seiten
  },
  whitelist: [], // Schul-Tools, die abends erlaubt bleiben
};

FG.EMPTY_STATE = {
  grants: {}, // { youtube: { until, since, minutes, purpose } }
  lastUntil: {}, // Ende der letzten Freigabe pro Gruppe (für Abklingzeit)
  dayPasses: [], // [{ videoId, title, day: "2026-12-07", at }] – Videos für den ganzen Tag
  log: [], // [{ at, group, minutes, purpose }]
  pending: null, // { settings, requestedAt, reasons }
};

// ---------------------------------------------------------------- Hilfen

/** "https://www.Moodle.de/kurs" -> "moodle.de" */
FG.normalizeDomain = function (text) {
  let d = String(text).trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, ""); // Protokoll weg
  d = d.split(/[/?#]/)[0]; // Pfad weg
  d = d.replace(/:\d+$/, ""); // Port weg
  d = d.replace(/^www\./, "");
  return d;
};

/** true, wenn host == domain oder eine Subdomain davon ist. */
FG.matchesDomain = function (host, domain) {
  return host === domain || host.endsWith("." + domain);
};

/**
 * Zu welcher Gruppe gehört ein Host?
 * Eingebaute Gruppen: "youtube", "reddit", …  Eigene Seiten: "site:netflix.com"
 */
FG.groupOf = function (host, settings) {
  for (const [id, group] of Object.entries(FG.GROUPS)) {
    if (group.domains.some((d) => FG.matchesDomain(host, d))) return id;
  }
  for (const site of settings.customSites) {
    if (FG.matchesDomain(host, site.domain)) return "site:" + site.domain;
  }
  return null;
};

FG.groupName = function (id) {
  if (FG.GROUPS[id]) return FG.GROUPS[id].name;
  if (id && id.startsWith("site:")) return id.slice(5);
  return id || "Diese Seite";
};

FG.modeOf = function (id, settings) {
  if (FG.GROUPS[id]) return settings.modes[id] || "off";
  const site = settings.customSites.find((s) => "site:" + s.domain === id);
  return site ? site.mode : "off";
};

FG.toMinutes = function (hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Ist zu Wochentag `day` (0–6) und Minute `mins` (0–1439) Abendsperre? */
FG.isNightAt = function (night, day, mins) {
  if (!night.enabled) return false;
  const s = FG.toMinutes(night.start);
  const e = FG.toMinutes(night.end);
  if (s === e) return false;
  if (s < e) {
    // z.B. 13:00–15:00 am selben Tag
    return night.days.includes(day) && mins >= s && mins < e;
  }
  // über Mitternacht, z.B. 20:00–06:00: Der Morgen gehört zum Vortag.
  const prevDay = (day + 6) % 7;
  return (night.days.includes(day) && mins >= s) || (night.days.includes(prevDay) && mins < e);
};

FG.isNight = function (night, date) {
  return FG.isNightAt(night, date.getDay(), date.getHours() * 60 + date.getMinutes());
};

/** Video-ID aus einer YouTube-Adresse, sonst null. */
FG.youtubeVideoId = function (url) {
  const host = url.hostname.toLowerCase();
  if (FG.matchesDomain(host, "youtu.be")) return url.pathname.slice(1).split("/")[0] || null;
  if (FG.matchesDomain(host, "youtube.com")) {
    if (url.pathname === "/watch") return url.searchParams.get("v");
    const m = url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/);
    if (m) return m[1];
  }
  return null;
};

/** Hat dieses Video heute eine Tagesfreigabe (Doku-Modus)? */
FG.hasDayPass = function (url, state, now) {
  const id = FG.youtubeVideoId(url);
  if (!id) return false;
  const today = FG.todayKey(now);
  return state.dayPasses.some((p) => p.videoId === id && p.day === today);
};

/** Ist das ein direkter Link auf einen einzelnen Post/ein einzelnes Video? */
FG.isDirectLink = function (group, url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  switch (group) {
    case "youtube":
      return FG.youtubeVideoId(url) !== null;

    case "reddit":
      return (
        // redd.it-Kurzlinks, Bilder (i.redd.it) und Videos (v.redd.it)
        host === "redd.it" ||
        FG.matchesDomain(host, "i.redd.it") ||
        FG.matchesDomain(host, "v.redd.it") ||
        FG.matchesDomain(host, "preview.redd.it") ||
        /\/comments\/\w+/.test(path) || // einzelner Beitrag
        /^\/(?:r\/\w+\/)?s\/\w+/.test(path) || // geteilter Link (/r/x/s/abc)
        /^\/(?:login|register|account|settings|media)/.test(path)
      );

    case "instagram":
      return (
        /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/[\w-]+\/?$/.test(path) || // Post / Reel
        /^\/(?:accounts|challenge)\//.test(path) // Login muss gehen
      );

    case "tiktok":
      if (FG.matchesDomain(host, "vm.tiktok.com") || FG.matchesDomain(host, "vt.tiktok.com")) {
        return true; // Kurzlinks leiten auf das eigentliche Video weiter
      }
      return (
        /^\/@[\w.-]+\/(?:video|photo)\/\d+\/?$/.test(path) ||
        /^\/t\/[\w-]+\/?$/.test(path) ||
        /^\/embed\/v2\/\d+/.test(path) ||
        /^\/login/.test(path)
      );

    case "discord":
      return (
        (FG.matchesDomain(host, "discord.gg") && path.length > 1) || // Einladung
        /^\/invite\/\w+/.test(path) ||
        /^\/channels\/[\w@]+\/\d+\/\d+/.test(path) || // Link auf eine einzelne Nachricht
        /^\/login/.test(path)
      );

    case "twitch":
      return (
        FG.matchesDomain(host, "clips.twitch.tv") ||
        /^\/videos\/\d+/.test(path) ||
        /^\/\w+\/clip\//.test(path) ||
        /^\/login/.test(path)
      );

    default:
      // Eigene Seiten: alles außer der Startseite
      return path !== "/" && path !== "";
  }
};

// --------------------------------------------------------------- decide()

/**
 * Entscheidet, was mit einer URL passieren soll.
 * Ergebnis:
 *   { action: "allow" }
 *   { action: "redirect", to }                 – z.B. Shorts -> normales Video
 *   { action: "block", reason, group }         – reason: block | gate | linksOnly | night
 */
FG.decide = function (urlString, settings, state, now = Date.now()) {
  const ALLOW = { action: "allow" };

  let url;
  try {
    url = new URL(urlString);
  } catch (e) {
    return ALLOW;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return ALLOW;
  if (!settings.enabled) return ALLOW;

  const host = url.hostname.toLowerCase();
  const group = FG.groupOf(host, settings);
  const mode = group ? FG.modeOf(group, settings) : "off";

  // Shorts gibt es nicht: /shorts/ID wird als normales Video geöffnet (ohne Wisch-Feed).
  const allowOrRedirect = () => {
    const shorts = url.pathname.match(/^\/shorts\/([\w-]+)/);
    if (group === "youtube" && settings.hideFeeds && shorts) {
      return { action: "redirect", to: "https://www.youtube.com/watch?v=" + shorts[1] };
    }
    return ALLOW;
  };

  // 1) Doku-Tagesfreigabe: gilt den ganzen Tag, auch abends (ist ja für die Schule)
  if (FG.hasDayPass(url, state, now)) return allowOrRedirect();

  // 2) Abendsperre
  if (FG.isNight(settings.night, new Date(now))) {
    const whitelisted = settings.whitelist.some((d) => FG.matchesDomain(host, d));
    const affected = settings.night.scope === "all" || mode !== "off";
    if (affected && !whitelisted) return { action: "block", reason: "night", group };
  }

  // 3) Seitengruppen
  if (mode === "off") return ALLOW;
  if (mode === "block") return { action: "block", reason: "block", group };

  if (mode === "linksOnly") {
    return FG.isDirectLink(group, url) ? allowOrRedirect() : { action: "block", reason: "linksOnly", group };
  }

  if (mode === "gate") {
    const grant = state.grants[group];
    if (!grant || grant.until <= now) return { action: "block", reason: "gate", group };
    return allowOrRedirect();
  }

  return ALLOW;
};

// ---------------------------------------------------- Abklingzeit & Limit

FG.todayKey = function (date) {
  const d = new Date(date);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

/** Prüft, ob gerade eine neue Freigabe für `group` erlaubt ist. */
FG.gateInfo = function (group, settings, state, now = Date.now()) {
  const today = FG.todayKey(now);
  const usedToday = state.log.filter((e) => e.group === group && !e.dayPass && FG.todayKey(e.at) === today).length;
  const lastUntil = state.lastUntil[group] || 0;
  const cooldownLeftMs = Math.max(0, lastUntil + settings.cooldownMinutes * 60000 - now);
  const limitReached = settings.dailyLimit > 0 && usedToday >= settings.dailyLimit;
  const passesToday = state.dayPasses.filter((p) => p.day === today).length;
  return {
    usedToday,
    dailyLimit: settings.dailyLimit,
    cooldownLeftMs,
    limitReached,
    passesToday,
    dayPassLimit: settings.dayPassLimit,
    passLimitReached: passesToday >= settings.dayPassLimit,
  };
};

// ------------------------------------------------------- looserChanges()

/** Alle Minuten einer Woche, in denen Abendsperre ist (als Set). */
function nightMinutesOfWeek(night) {
  const set = new Set();
  for (let m = 0; m < 7 * 1440; m++) {
    if (FG.isNightAt(night, Math.floor(m / 1440), m % 1440)) set.add(m);
  }
  return set;
}

/**
 * Vergleicht alte (a) und neue (b) Einstellungen.
 * Gibt eine Liste mit allen Punkten zurück, die die Sperre LOCKERN.
 * Leere Liste = Änderung ist gleich streng oder strenger -> sofort erlaubt.
 */
FG.looserChanges = function (a, b) {
  const r = [];
  const strength = (mode) => FG.MODE_STRENGTH[mode] || 0;

  if (a.enabled && !b.enabled) r.push("Focus Guard deaktivieren");

  for (const [id, group] of Object.entries(FG.GROUPS)) {
    if (strength(b.modes[id]) < strength(a.modes[id])) {
      r.push(group.name + ": " + FG.MODE_LABELS[a.modes[id]] + " → " + FG.MODE_LABELS[b.modes[id]]);
    }
  }

  for (const site of a.customSites) {
    const now = b.customSites.find((s) => s.domain === site.domain);
    const newMode = now ? now.mode : "off";
    if (strength(newMode) < strength(site.mode)) {
      r.push(site.domain + ": " + FG.MODE_LABELS[site.mode] + " → " + (now ? FG.MODE_LABELS[newMode] : "entfernt"));
    }
  }

  if (a.hideFeeds && !b.hideFeeds) r.push("Empfehlungen und Feeds wieder anzeigen");
  if (Math.max(...b.durations) > Math.max(...a.durations)) r.push("Längere Freigaben");
  if (b.waitSeconds < a.waitSeconds) r.push("Kürzere Wartezeit vor der Freigabe");
  if (b.cooldownMinutes < a.cooldownMinutes) r.push("Kürzere Pause zwischen Freigaben");

  const limit = (x) => (x === 0 ? Infinity : x);
  if (limit(b.dailyLimit) > limit(a.dailyLimit)) r.push("Mehr Freigaben pro Tag");
  if (b.dayPassLimit > a.dayPassLimit) r.push("Mehr Lernvideos pro Tag");

  const nightA = nightMinutesOfWeek(a.night);
  const nightB = nightMinutesOfWeek(b.night);
  if ([...nightA].some((m) => !nightB.has(m))) r.push("Abendruhe kürzer oder an weniger Tagen");
  if (a.night.scope === "all" && b.night.scope !== "all") r.push("Abendruhe nur noch für eingeschränkte Websites");

  const added = b.whitelist.filter((d) => !a.whitelist.includes(d));
  if (added.length) r.push("Neue Lernplattformen: " + added.join(", "));

  return r;
};

/** Füllt fehlende Felder (z.B. nach einem Update) mit Standardwerten auf. */
FG.withDefaults = function (settings) {
  const d = FG.DEFAULT_SETTINGS;
  // Gespeicherte Einstellungen ohne Versionsnummer stammen aus Version 1
  const oldVersion = settings ? settings.version || 1 : FG.SETTINGS_VERSION;
  const s = Object.assign({}, d, settings || {});
  s.modes = Object.assign({}, d.modes, s.modes);
  s.night = Object.assign({}, d.night, s.night);
  s.customSites = (s.customSites || []).slice();

  // Update von Version 1: Reddit nur noch direkte Links, Discord mit Zweck & Timer,
  // "Weitere Seiten sperren" wird zu eigenen Seiten mit Modus "Komplett gesperrt".
  if (oldVersion < 2) {
    if (s.modes.reddit === "gate") s.modes.reddit = "linksOnly";
    if (s.modes.discord === "block") s.modes.discord = "gate";
    for (const domain of s.extraBlocked || []) s.customSites.push({ domain, mode: "block" });
    delete s.extraBlocked;
  }
  s.version = FG.SETTINGS_VERSION;
  return s;
};

FG.withDefaultState = function (state) {
  return Object.assign({}, JSON.parse(JSON.stringify(FG.EMPTY_STATE)), state || {});
};

// Für Tests mit Node
if (typeof module !== "undefined") module.exports = FG;
