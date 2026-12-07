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

// Seitengruppen. "modes" = welche Modi man in den Einstellungen wählen kann.
FG.GROUPS = {
  youtube: {
    name: "YouTube",
    domains: ["youtube.com", "youtu.be", "youtube-nocookie.com"],
    modes: ["gate", "block", "off"],
  },
  reddit: {
    name: "Reddit",
    domains: ["reddit.com", "redd.it"],
    modes: ["gate", "block", "off"],
  },
  instagram: {
    name: "Instagram",
    domains: ["instagram.com"],
    modes: ["linksOnly", "block", "off"],
  },
  tiktok: {
    name: "TikTok",
    domains: ["tiktok.com"],
    modes: ["linksOnly", "block", "off"],
  },
  discord: {
    name: "Discord",
    domains: ["discord.com", "discord.gg", "discordapp.com"],
    modes: ["block", "off"],
  },
  twitch: {
    name: "Twitch",
    domains: ["twitch.tv"],
    modes: ["block", "off"],
  },
};

FG.MODE_LABELS = {
  block: "Komplett gesperrt",
  gate: "Sperrseite mit Zweck & Timer",
  linksOnly: "Nur direkte Links",
  off: "Nicht eingeschränkt",
};

// Je höher, desto strenger. Wird zum Erkennen von "Lockern" gebraucht.
FG.MODE_STRENGTH = { off: 0, gate: 1, linksOnly: 1, block: 2 };

FG.DEFAULT_SETTINGS = {
  enabled: true,
  modes: {
    youtube: "gate",
    reddit: "gate",
    instagram: "linksOnly",
    tiktok: "linksOnly",
    discord: "block",
    twitch: "block",
  },
  hideFeeds: true, // Vorschläge, Feeds, Shorts ausblenden
  durations: [3, 5], // wählbare Freigabe-Dauern in Minuten
  purposes: ["Schule / Doku", "Recherche", "Nachricht beantworten", "Kurze Pause"],
  waitSeconds: 10, // so lange muss man auf der Sperrseite warten
  cooldownMinutes: 10, // Pause zwischen zwei Freigaben derselben Seite
  dailyLimit: 6, // Freigaben pro Seite und Tag, 0 = unbegrenzt
  night: {
    enabled: true,
    days: [0, 1, 2, 3, 4, 5], // So–Fr abends (vor Schultagen). 0 = Sonntag, 1 = Montag, ... 6 = Samstag
    start: "20:00",
    end: "06:00",
    scope: "all", // "all" = alle Seiten, "consumer" = nur Konsum-Seiten
  },
  whitelist: [], // Schul-Tools, die abends erlaubt bleiben
  extraBlocked: [], // eigene Seiten, die immer komplett gesperrt sind
};

FG.EMPTY_STATE = {
  grants: {}, // { youtube: { until, since, minutes, purpose } }
  lastUntil: {}, // Ende der letzten Freigabe pro Gruppe (für Abklingzeit)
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

FG.groupOf = function (host) {
  for (const [id, group] of Object.entries(FG.GROUPS)) {
    if (group.domains.some((d) => FG.matchesDomain(host, d))) return id;
  }
  return null;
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

/** Ist das ein direkter Link auf einen einzelnen Post/ein einzelnes Video? */
FG.isDirectLink = function (group, url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (group === "instagram") {
    return (
      /^\/(?:[\w.]+\/)?(?:p|reel|tv)\/[\w-]+\/?$/.test(path) || // Post / Reel
      /^\/(?:accounts|challenge)\//.test(path) // Login muss gehen
    );
  }

  if (group === "tiktok") {
    if (FG.matchesDomain(host, "vm.tiktok.com") || FG.matchesDomain(host, "vt.tiktok.com")) {
      return true; // Kurzlinks leiten auf das eigentliche Video weiter
    }
    return (
      /^\/@[\w.-]+\/(?:video|photo)\/\d+\/?$/.test(path) ||
      /^\/t\/[\w-]+\/?$/.test(path) ||
      /^\/embed\/v2\/\d+/.test(path) ||
      /^\/login/.test(path)
    );
  }

  return false;
};

// --------------------------------------------------------------- decide()

/**
 * Entscheidet, was mit einer URL passieren soll.
 * Ergebnis:
 *   { action: "allow" }
 *   { action: "redirect", to }                 – z.B. Shorts -> normales Video
 *   { action: "block", reason, group }         – reason: block | gate | linksOnly | night | extra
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
  const group = FG.groupOf(host);
  const extra = settings.extraBlocked.some((d) => FG.matchesDomain(host, d));

  // 1) Abendsperre
  if (FG.isNight(settings.night, new Date(now))) {
    const whitelisted = settings.whitelist.some((d) => FG.matchesDomain(host, d));
    const affected = settings.night.scope === "all" || group !== null || extra;
    if (affected && !whitelisted) return { action: "block", reason: "night", group };
  }

  // 2) Eigene Sperrliste
  if (extra) return { action: "block", reason: "extra", group };

  // 3) Bekannte Seitengruppen
  if (!group) return ALLOW;
  const mode = settings.modes[group] || "off";

  if (mode === "off") return ALLOW;
  if (mode === "block") return { action: "block", reason: "block", group };

  if (mode === "linksOnly") {
    return FG.isDirectLink(group, url) ? ALLOW : { action: "block", reason: "linksOnly", group };
  }

  if (mode === "gate") {
    const grant = state.grants[group];
    if (!grant || grant.until <= now) return { action: "block", reason: "gate", group };

    // Shorts gibt es nicht: /shorts/ID wird als normales Video geöffnet (ohne Wisch-Feed).
    const shorts = url.pathname.match(/^\/shorts\/([\w-]+)/);
    if (group === "youtube" && settings.hideFeeds && shorts) {
      return { action: "redirect", to: "https://www.youtube.com/watch?v=" + shorts[1] };
    }
    return ALLOW;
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
  const usedToday = state.log.filter((e) => e.group === group && FG.todayKey(e.at) === today).length;
  const lastUntil = state.lastUntil[group] || 0;
  const cooldownLeftMs = Math.max(0, lastUntil + settings.cooldownMinutes * 60000 - now);
  const limitReached = settings.dailyLimit > 0 && usedToday >= settings.dailyLimit;
  return { usedToday, dailyLimit: settings.dailyLimit, cooldownLeftMs, limitReached };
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

  if (a.enabled && !b.enabled) r.push("Focus Guard deaktivieren");

  for (const [id, group] of Object.entries(FG.GROUPS)) {
    if (FG.MODE_STRENGTH[b.modes[id]] < FG.MODE_STRENGTH[a.modes[id]]) {
      r.push(group.name + ": " + FG.MODE_LABELS[a.modes[id]] + " → " + FG.MODE_LABELS[b.modes[id]]);
    }
  }

  if (a.hideFeeds && !b.hideFeeds) r.push("Feeds und Vorschläge wieder anzeigen");
  if (Math.max(...b.durations) > Math.max(...a.durations)) r.push("Längere Freigaben");
  if (b.waitSeconds < a.waitSeconds) r.push("Kürzere Wartezeit auf der Sperrseite");
  if (b.cooldownMinutes < a.cooldownMinutes) r.push("Kürzere Abklingzeit");

  const limit = (x) => (x === 0 ? Infinity : x);
  if (limit(b.dailyLimit) > limit(a.dailyLimit)) r.push("Mehr Freigaben pro Tag");

  const nightA = nightMinutesOfWeek(a.night);
  const nightB = nightMinutesOfWeek(b.night);
  if ([...nightA].some((m) => !nightB.has(m))) r.push("Abendsperre gilt kürzer oder an weniger Tagen");
  if (a.night.scope === "all" && b.night.scope !== "all") r.push("Abendsperre nur noch für Konsum-Seiten");

  const added = b.whitelist.filter((d) => !a.whitelist.includes(d));
  if (added.length) r.push("Neue erlaubte Schul-Tools: " + added.join(", "));

  const removed = a.extraBlocked.filter((d) => !b.extraBlocked.includes(d));
  if (removed.length) r.push("Nicht mehr gesperrt: " + removed.join(", "));

  return r;
};

/** Füllt fehlende Felder (z.B. nach einem Update) mit Standardwerten auf. */
FG.withDefaults = function (settings) {
  const d = FG.DEFAULT_SETTINGS;
  const s = Object.assign({}, d, settings || {});
  s.modes = Object.assign({}, d.modes, s.modes);
  s.night = Object.assign({}, d.night, s.night);
  return s;
};

FG.withDefaultState = function (state) {
  return Object.assign({}, JSON.parse(JSON.stringify(FG.EMPTY_STATE)), state || {});
};

// Für Tests mit Node
if (typeof module !== "undefined") module.exports = FG;
