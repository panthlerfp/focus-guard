/*
 * background.js – läuft im Hintergrund und setzt die Regeln aus rules.js durch.
 *
 * Aufgaben:
 *   1. Jede Seitenaufruf prüfen (webRequest) und ggf. zur Sperrseite umleiten.
 *   2. Navigationen innerhalb von Single-Page-Apps prüfen (YouTube, Reddit …).
 *   3. Freigaben verwalten (Start, Ende, Abklingzeit, Tageslimit).
 *   4. Einstellungen speichern: Verschärfen sofort, Lockern erst nach 24 h.
 */

// ------------------------------------------------------------ Speicher

let cache = null; // { settings, state } – damit nicht jeder Request den Speicher liest

async function load() {
  if (!cache) {
    const data = await browser.storage.local.get(["settings", "state"]);
    cache = {
      settings: FG.withDefaults(data.settings),
      state: FG.withDefaultState(data.state),
    };
    // Installationen von vor der Ersteinrichtung gelten als eingerichtet
    if (data.state && data.state.setupDone === undefined) cache.state.setupDone = true;
  }
  return cache;
}

async function saveState(state) {
  cache = null;
  await browser.storage.local.set({ state });
}

async function saveSettings(settings) {
  cache = null;
  await browser.storage.local.set({ settings });
}

// Wenn sich etwas im Speicher ändert (z.B. von der Einstellungsseite), Cache verwerfen.
browser.storage.onChanged.addListener(() => {
  cache = null;
});

// ------------------------------------------------------------ Sperren

function blockedPageUrl(targetUrl, decision) {
  const params = new URLSearchParams({
    u: targetUrl,
    r: decision.reason,
    g: decision.group || "",
  });
  return browser.runtime.getURL("src/blocked/blocked.html") + "?" + params;
}

async function decideFor(url) {
  const { settings, state } = await load();
  // Vor Abschluss der Ersteinrichtung wird nichts gesperrt
  if (!state.setupDone) return { action: "allow" };
  return FG.decide(url, settings, state);
}

// Normale Seitenaufrufe (Adresse eintippen, Link klicken, Neuladen)
browser.webRequest.onBeforeRequest.addListener(
  async (details) => {
    const d = await decideFor(details.url);
    if (d.action === "block") return { redirectUrl: blockedPageUrl(details.url, d) };
    if (d.action === "redirect") return { redirectUrl: d.to };
    return {};
  },
  { urls: ["<all_urls>"], types: ["main_frame"] },
  ["blocking"]
);

// Navigation ohne Neuladen (YouTube/Reddit/Instagram ändern nur die Adresse)
browser.webNavigation.onHistoryStateUpdated.addListener(async (details) => {
  if (details.frameId !== 0) return;
  await enforceTab(details.tabId, details.url);
});

async function enforceTab(tabId, url) {
  const d = await decideFor(url);
  if (d.action === "block") await browser.tabs.update(tabId, { url: blockedPageUrl(url, d) });
  if (d.action === "redirect") await browser.tabs.update(tabId, { url: d.to });
}

// Alle offenen Tabs prüfen – z.B. wenn eine Freigabe endet oder die Abendsperre beginnt.
async function enforceAllTabs() {
  const tabs = await browser.tabs.query({});
  for (const tab of tabs) {
    if (tab.url) await enforceTab(tab.id, tab.url).catch(() => {});
  }
}

// ------------------------------------------------------------ Freigaben

async function grantAccess({ group, minutes, purpose }) {
  const { settings, state } = await load();
  const now = Date.now();

  if (FG.modeOf(group, settings) !== "gate") return { ok: false, error: "Für diese Website sind keine Freigaben vorgesehen." };
  if (!settings.durations.includes(minutes)) return { ok: false, error: "Diese Dauer ist nicht verfügbar." };
  if (!purpose || !purpose.trim()) return { ok: false, error: "Bitte einen Zweck angeben." };

  const info = FG.gateInfo(group, settings, state, now);
  if (info.limitReached) return { ok: false, error: "Das Tageslimit ist erreicht." };
  if (info.cooldownLeftMs > 0) return { ok: false, error: "Die Pause zwischen zwei Freigaben ist noch nicht abgelaufen." };

  const until = now + minutes * 60000;
  state.grants[group] = { since: now, until, minutes, purpose: purpose.trim() };
  state.lastUntil[group] = until;
  state.log.push({ at: now, group, minutes, purpose: purpose.trim() });
  // Nur die letzten 30 Tage behalten
  state.log = state.log.filter((e) => e.at > now - 30 * 86400000);
  await saveState(state);

  browser.alarms.create("grant-end:" + group, { when: until });
  return { ok: true };
}

async function endGrant(group) {
  const { state } = await load();
  const grant = state.grants[group];
  if (grant) {
    const now = Date.now();
    // Früher beendet? Dann zählt die Abklingzeit ab jetzt.
    if (grant.until > now) state.lastUntil[group] = now;
    delete state.grants[group];
    await saveState(state);
  }
  await enforceAllTabs();
}

/**
 * Doku-Modus: Ein YouTube-Video wird für den ganzen Tag freigeschaltet.
 * So kann man pausieren, Notizen machen, und auch nach einem Absturz weiterschauen.
 * Eine laufende Timer-Freigabe für YouTube wird dabei beendet: Es bleibt nur das eine Video offen.
 */
async function addDayPass({ videoId, title }) {
  const { settings, state } = await load();
  const now = Date.now();

  if (!videoId || !/^[\w-]{6,20}$/.test(videoId)) return { ok: false, error: "Kein gültiges Video erkannt." };
  const mode = settings.modes.youtube;
  if (mode === "block" || mode === "off") return { ok: false, error: "Für YouTube sind derzeit keine Lernvideo-Freigaben vorgesehen." };

  const info = FG.gateInfo("youtube", settings, state, now);
  const today = FG.todayKey(now);
  const already = state.dayPasses.some((p) => p.videoId === videoId && p.day === today);
  if (!already) {
    if (info.passLimitReached) return { ok: false, error: "Das Tageskontingent für Lernvideos ist ausgeschöpft." };
    state.dayPasses.push({ videoId, title: (title || "").slice(0, 120), day: today, at: now });
    state.log.push({ at: now, group: "youtube", minutes: 0, purpose: "Lernvideo: " + (title || videoId), dayPass: true });
  }
  // Alte Tagesfreigaben aufräumen
  state.dayPasses = state.dayPasses.filter((p) => p.day === today);

  // Timer-Freigabe beenden: ab jetzt ist nur noch dieses Video offen
  if (state.grants.youtube) {
    state.lastUntil.youtube = Math.min(state.lastUntil.youtube || now, now);
    delete state.grants.youtube;
  }
  await saveState(state);
  await enforceAllTabs();
  return { ok: true };
}

// ------------------------------------------------------------ Einstellungen

/** Ersteinrichtung: Einstellungen einmalig ohne Wartezeit übernehmen. */
async function completeSetup(newSettings) {
  const { state } = await load();
  if (state.setupDone) return { ok: false, error: "Die Ersteinrichtung wurde bereits abgeschlossen." };
  const next = FG.withDefaults(newSettings);
  next.enabled = true;
  state.setupDone = true;
  state.pending = null;
  await saveState(state);
  await saveSettings(next);
  await enforceAllTabs();
  return { ok: true };
}

async function requestSettings(newSettings) {
  const { settings, state } = await load();
  const next = FG.withDefaults(newSettings);
  const reasons = FG.looserChanges(settings, next);

  if (reasons.length === 0) {
    await saveSettings(next);
    await enforceAllTabs();
    return { applied: true };
  }

  // Lockerung -> als Antrag speichern, 24 h warten
  state.pending = { settings: next, requestedAt: Date.now(), reasons };
  await saveState(state);
  return { applied: false, pending: state.pending };
}

async function confirmPending() {
  const { state } = await load();
  const p = state.pending;
  if (!p) return { ok: false, error: "Es liegt keine offene Anfrage vor." };
  if (Date.now() < p.requestedAt + FG.UNLOCK_DELAY_MS) return { ok: false, error: "Die Wartezeit von 24 Stunden ist noch nicht abgelaufen." };
  state.pending = null;
  await saveState(state);
  await saveSettings(p.settings);
  return { ok: true };
}

async function cancelPending() {
  const { state } = await load();
  state.pending = null;
  await saveState(state);
  return { ok: true };
}

// ------------------------------------------------------------ Nachrichten

// Die Sperrseite, die Einstellungen und das Banner schicken Nachrichten hierher.
browser.runtime.onMessage.addListener(async (msg) => {
  switch (msg.type) {
    case "getData": {
      const { settings, state } = await load();
      return { settings, state };
    }
    case "gateInfo": {
      const { settings, state } = await load();
      return FG.gateInfo(msg.group, settings, state);
    }
    case "grant":
      return grantAccess(msg);
    case "dayPass":
      return addDayPass(msg);
    case "endGrant":
      return endGrant(msg.group);
    case "enforce":
      return enforceAllTabs();
    case "completeSetup":
      return completeSetup(msg.settings);
    case "saveSettings":
      return requestSettings(msg.settings);
    case "confirmPending":
      return confirmPending();
    case "cancelPending":
      return cancelPending();
  }
});

// ------------------------------------------------------------ Wecker

browser.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name.startsWith("grant-end:")) {
    const group = alarm.name.slice("grant-end:".length);
    const { state } = await load();
    const grant = state.grants[group];
    if (grant && grant.until <= Date.now() + 1000) {
      delete state.grants[group];
      await saveState(state);
    }
  }
  // Jede Minute (und nach jedem Freigabe-Ende) alle Tabs prüfen
  await enforceAllTabs();
});

function ensureMinuteAlarm() {
  browser.alarms.create("recheck", { periodInMinutes: 1 });
}

browser.runtime.onStartup.addListener(ensureMinuteAlarm);

browser.runtime.onInstalled.addListener(async (details) => {
  ensureMinuteAlarm();
  // Standardwerte speichern, ohne vorhandene Einstellungen zu überschreiben
  const { settings, state } = await load();
  await browser.storage.local.set({ settings, state });
  // Beim ersten Installieren startet die Ersteinrichtung in den Einstellungen
  if (details.reason === "install" || !state.setupDone) browser.runtime.openOptionsPage();
});

// Klick auf das Symbol in der Symbolleiste öffnet die Einstellungen
browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage());
