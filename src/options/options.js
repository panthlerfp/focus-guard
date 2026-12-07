/*
 * options.js – Einstellungsseite.
 * Liest die Einstellungen, zeigt sie im Formular an und schickt Änderungen an
 * background.js. Dort wird entschieden: sofort übernehmen oder 24-h-Antrag.
 */

const $ = (id) => document.getElementById(id);
const DAY_NAMES = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Woche beginnt am Montag
const CONFIRM_PHRASE = "ich will das wirklich";

let current = null; // aktuelle Einstellungen
let pendingTimer = null;

// ------------------------------------------------------------ Anzeigen

async function load() {
  const { settings, state } = await browser.runtime.sendMessage({ type: "getData" });
  current = settings;
  fillForm(settings);
  showStatus(settings);
  showPending(state.pending);
  showStats(state.log);
  checkPermission();
}

function fillForm(s) {
  // Seiten-Tabelle: eingebaute Seiten und eigene Seiten
  $("sites").replaceChildren();
  for (const id of Object.keys(FG.GROUPS)) addSiteRow(id, FG.GROUPS[id].name, s.modes[id], false);
  for (const site of s.customSites) addSiteRow(site.domain, site.domain, site.mode, true);

  $("hideFeeds").checked = s.hideFeeds;
  $("durations").value = s.durations.join(", ");
  $("waitSeconds").value = s.waitSeconds;
  $("cooldownMinutes").value = s.cooldownMinutes;
  $("dailyLimit").value = s.dailyLimit;
  $("dayPassLimit").value = s.dayPassLimit;
  $("purposes").value = s.purposes.join("\n");

  $("nightEnabled").checked = s.night.enabled;
  $("nightDays").replaceChildren(
    ...DAY_ORDER.map((d) => {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = d;
      box.checked = s.night.days.includes(d);
      label.append(box, DAY_NAMES[d]);
      return label;
    })
  );
  $("nightStart").value = s.night.start;
  $("nightEnd").value = s.night.end;
  document.querySelector(`input[name="scope"][value="${s.night.scope}"]`).checked = true;
  $("whitelist").value = s.whitelist.join("\n");
}

function modeSelect(value) {
  const select = document.createElement("select");
  for (const mode of FG.MODES) select.add(new Option(FG.MODE_LABELS[mode], mode));
  select.value = value;
  return select;
}

/** Eine Zeile in der Seiten-Tabelle. key = Gruppen-ID oder Domain. */
function addSiteRow(key, label, mode, custom) {
  const row = $("sites").insertRow();
  row.dataset.key = key;
  row.dataset.custom = custom ? "1" : "";
  row.insertCell().textContent = label;
  row.insertCell().append(modeSelect(mode));
  const cell = row.insertCell();
  if (custom) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Entfernen";
    remove.title = "Lockert die Einschränkung und wird erst nach 24 Stunden wirksam";
    remove.addEventListener("click", () => row.remove());
    cell.append(remove);
  }
}

function showStatus(s) {
  $("statusLine").textContent = s.enabled ? "Aktiv" : "Deaktiviert";
  $("statusLine").classList.toggle("on", s.enabled);
  $("disableArea").hidden = !s.enabled;
  $("enableArea").hidden = s.enabled;
}

function showPending(pending) {
  clearInterval(pendingTimer);
  $("pending").hidden = !pending;
  if (!pending) return;

  $("pendingReasons").replaceChildren(
    ...pending.reasons.map((r) => {
      const li = document.createElement("li");
      li.textContent = r;
      return li;
    })
  );

  const due = pending.requestedAt + FG.UNLOCK_DELAY_MS;
  const tick = () => {
    const left = due - Date.now();
    if (left > 0) {
      const h = Math.floor(left / 3600000);
      const m = Math.floor((left % 3600000) / 60000);
      $("pendingWait").textContent = `Wirksam frühestens am ${new Date(due).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} Uhr (in ${h} h ${m} min).`;
      $("pendingConfirm").hidden = true;
    } else {
      $("pendingWait").textContent = "";
      $("pendingConfirm").hidden = false;
      clearInterval(pendingTimer);
    }
  };
  tick();
  pendingTimer = setInterval(tick, 30000);
}

function showStats(log) {
  const today = FG.todayKey(Date.now());

  const todayEntries = log.filter((e) => FG.todayKey(e.at) === today);
  $("statsToday").replaceChildren(
    ...(todayEntries.length
      ? todayEntries.map((e) => {
          const li = document.createElement("li");
          const time = new Date(e.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
          const length = e.dayPass ? "ganztägig" : e.minutes + " min";
          li.textContent = `${time} · ${FG.groupName(e.group)} · ${length} · ${e.purpose}`;
          return li;
        })
      : [Object.assign(document.createElement("li"), { textContent: "Heute noch keine Freigaben." })])
  );

  const table = $("statsWeek");
  table.replaceChildren();
  for (let i = 6; i >= 0; i--) {
    const day = new Date();
    day.setDate(day.getDate() - i);
    const key = FG.todayKey(day);
    const entries = log.filter((e) => FG.todayKey(e.at) === key);
    const minutes = entries.reduce((sum, e) => sum + e.minutes, 0);
    const row = table.insertRow();
    row.insertCell().textContent = day.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
    row.insertCell().textContent = `${entries.length} Freigaben`;
    row.insertCell().textContent = `${minutes} min`;
  }
}

async function checkPermission() {
  const ok = await browser.permissions.contains({ origins: ["<all_urls>"] });
  $("permission").hidden = ok;
}

// ------------------------------------------------------------ Formular lesen

function lines(text) {
  return [...new Set(text.split("\n").map(FG.normalizeDomain).filter(Boolean))];
}

function readForm() {
  const modes = {};
  const customSites = [];
  for (const row of $("sites").rows) {
    const mode = row.querySelector("select").value;
    if (row.dataset.custom) customSites.push({ domain: row.dataset.key, mode });
    else modes[row.dataset.key] = mode;
  }

  const durations = $("durations")
    .value.split(",")
    .map((x) => parseInt(x, 10))
    .filter((x) => x > 0 && x <= 120);

  return {
    version: current.version,
    enabled: current.enabled,
    modes,
    customSites,
    hideFeeds: $("hideFeeds").checked,
    durations: durations.length ? [...new Set(durations)].sort((a, b) => a - b) : current.durations,
    purposes: $("purposes").value.split("\n").map((x) => x.trim()).filter(Boolean),
    waitSeconds: Math.max(0, parseInt($("waitSeconds").value, 10) || 0),
    cooldownMinutes: Math.max(0, parseInt($("cooldownMinutes").value, 10) || 0),
    dailyLimit: Math.max(0, parseInt($("dailyLimit").value, 10) || 0),
    dayPassLimit: Math.max(0, parseInt($("dayPassLimit").value, 10) || 0),
    night: {
      enabled: $("nightEnabled").checked,
      days: [...$("nightDays").querySelectorAll("input:checked")].map((b) => Number(b.value)),
      start: $("nightStart").value || "20:00",
      end: $("nightEnd").value || "06:00",
      scope: document.querySelector('input[name="scope"]:checked').value,
    },
    whitelist: lines($("whitelist").value),
  };
}

// ------------------------------------------------------------ Aktionen

// "+ Hinzufügen": neue Seite in die Tabelle (gespeichert wird erst mit "Speichern")
for (const mode of FG.MODES) $("newMode").add(new Option(FG.MODE_LABELS[mode], mode));
$("newMode").value = "block";
$("addSite").addEventListener("click", () => {
  const domain = FG.normalizeDomain($("newDomain").value);
  if (!domain || !domain.includes(".")) {
    $("saveMessage").textContent = "Bitte eine gültige Domain angeben, z. B. netflix.com.";
    return;
  }
  const exists = [...$("sites").rows].some((r) => r.dataset.key === domain) || FG.groupOf(domain, { customSites: [] });
  if (exists) {
    $("saveMessage").textContent = domain + " ist bereits in der Liste.";
    return;
  }
  addSiteRow(domain, domain, $("newMode").value, true);
  $("newDomain").value = "";
  $("saveMessage").textContent = domain + " wurde hinzugefügt. Zum Übernehmen bitte speichern.";
});
$("newDomain").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("addSite").click();
  }
});

async function submit(settings) {
  const res = await browser.runtime.sendMessage({ type: "saveSettings", settings });
  $("saveMessage").textContent = res.applied
    ? "Einstellungen gespeichert."
    : "Die Änderung lockert die Einschränkungen und wurde als Anfrage gespeichert. Sie kann in 24 Stunden bestätigt werden.";
  await // Darstellung: System / Hell / Dunkel
function markTheme() {
  for (const b of document.querySelectorAll("[data-theme-choice]")) {
    const active = b.dataset.themeChoice === Theme.get();
    b.classList.toggle("active", active);
    b.setAttribute("aria-checked", active);
  }
}
for (const b of document.querySelectorAll("[data-theme-choice]")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    Theme.set(b.dataset.themeChoice);
    markTheme();
  });
}
markTheme();

load();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  submit(readForm());
});

$("requestDisable").addEventListener("click", () => {
  submit(Object.assign({}, current, { enabled: false }));
});

$("enable").addEventListener("click", () => {
  submit(Object.assign({}, current, { enabled: true }));
});

$("confirmText").addEventListener("input", (e) => {
  $("confirmPending").disabled = e.target.value.trim().toLowerCase() !== CONFIRM_PHRASE;
});

$("confirmPending").addEventListener("click", async () => {
  const res = await browser.runtime.sendMessage({ type: "confirmPending" });
  $("saveMessage").textContent = res.ok ? "Änderungen übernommen." : res.error;
  $("confirmText").value = "";
  // Darstellung: System / Hell / Dunkel
function markTheme() {
  for (const b of document.querySelectorAll("[data-theme-choice]")) {
    const active = b.dataset.themeChoice === Theme.get();
    b.classList.toggle("active", active);
    b.setAttribute("aria-checked", active);
  }
}
for (const b of document.querySelectorAll("[data-theme-choice]")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    Theme.set(b.dataset.themeChoice);
    markTheme();
  });
}
markTheme();

load();
});

$("cancelPending").addEventListener("click", async () => {
  await browser.runtime.sendMessage({ type: "cancelPending" });
  // Darstellung: System / Hell / Dunkel
function markTheme() {
  for (const b of document.querySelectorAll("[data-theme-choice]")) {
    const active = b.dataset.themeChoice === Theme.get();
    b.classList.toggle("active", active);
    b.setAttribute("aria-checked", active);
  }
}
for (const b of document.querySelectorAll("[data-theme-choice]")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    Theme.set(b.dataset.themeChoice);
    markTheme();
  });
}
markTheme();

load();
});

$("grantPermission").addEventListener("click", async () => {
  await browser.permissions.request({ origins: ["<all_urls>"] });
  checkPermission();
});

// Darstellung: System / Hell / Dunkel
function markTheme() {
  for (const b of document.querySelectorAll("[data-theme-choice]")) {
    const active = b.dataset.themeChoice === Theme.get();
    b.classList.toggle("active", active);
    b.setAttribute("aria-checked", active);
  }
}
for (const b of document.querySelectorAll("[data-theme-choice]")) {
  b.setAttribute("role", "radio");
  b.addEventListener("click", () => {
    Theme.set(b.dataset.themeChoice);
    markTheme();
  });
}
markTheme();

load();
