/*
 * blocked.js – Logik der Sperrseite.
 * Die URL enthält: u = Ziel-Adresse, r = Grund, g = Seitengruppe
 */

const params = new URLSearchParams(location.search);
const target = params.get("u") || "";
const reason = params.get("r") || "block";
const group = params.get("g") || "";
const groupName = group ? FG.groupName(group) : safeHost(target);

const $ = (id) => document.getElementById(id);

function safeHost(url) {
  try {
    return new URL(url).hostname;
  } catch (e) {
    return "Diese Seite";
  }
}

let chosenPurpose = "";
let chosenMinutes = 0;
let waitLeft = 0;
let gateBlocked = false; // Tageslimit oder Abklingzeit

async function init() {
  $("target").textContent = target;
  const { settings } = await browser.runtime.sendMessage({ type: "getData" });

  const texts = {
    block: [groupName + " ist gesperrt", "Diese Seite ist komplett gesperrt. Du schaffst das auch ohne. 💪"],
    linksOnly: [
      "Nur direkte Links",
      "Bei " + groupName + " kannst du nur direkt geteilte Links zu einzelnen Beiträgen, Videos oder Nachrichten öffnen. Startseite und Feeds bleiben zu.",
    ],
    night: [
      "Feierabend für den Bildschirm 🌙",
      "Die Abendsperre läuft bis " + settings.night.end + " Uhr. Erlaubt sind nur deine Schul-Tools aus den Einstellungen.",
    ],
    gate: [groupName + " ist gesperrt", "Du kannst die Seite kurz freischalten. Überleg kurz, wofür du sie wirklich brauchst."],
  };
  const [title, message] = texts[reason] || texts.block;
  $("title").textContent = title;
  $("message").textContent = message;
  document.title = title + " – Focus Guard";

  if (reason === "gate") await setupGate(settings);
  if (reason === "gate" && group === "youtube") await setupDoku(settings);
}

// Doku-Modus: Ist das Ziel ein einzelnes YouTube-Video, kann man es für heute freischalten.
async function setupDoku(settings) {
  let videoId = null;
  try {
    videoId = FG.youtubeVideoId(new URL(target));
  } catch (e) {}
  if (!videoId) {
    $("youtubeHint").hidden = false;
    return;
  }

  $("doku").hidden = false;
  const info = await browser.runtime.sendMessage({ type: "gateInfo", group });
  const usage = `Heute ${info.passesToday} von ${info.dayPassLimit} Doku-Freigaben genutzt.`;
  if (info.passLimitReached) {
    $("dokuNote").textContent = "Für heute sind alle Doku-Freigaben verbraucht. " + usage;
    return;
  }

  let wait = settings.waitSeconds;
  const tick = () => {
    $("dokuNote").textContent = (wait > 0 ? `Kurz durchatmen … ${wait} s. ` : "") + usage;
    $("dayPass").disabled = wait > 0;
    if (wait-- > 0) setTimeout(tick, 1000);
  };
  tick();

  $("dayPass").addEventListener("click", async () => {
    $("dayPass").disabled = true;
    const res = await browser.runtime.sendMessage({ type: "dayPass", videoId, title: "" });
    if (res.ok) location.replace(target);
    else $("dokuNote").textContent = res.error;
  });
}

async function setupGate(settings) {
  $("gate").hidden = false;

  // Zweck-Auswahl
  for (const p of settings.purposes) {
    $("purposes").append(chip(p, () => {
      chosenPurpose = p;
      $("customPurpose").value = "";
      select("purposes", p);
    }));
  }
  $("customPurpose").addEventListener("input", (e) => {
    chosenPurpose = e.target.value;
    select("purposes", null);
    update();
  });

  // Dauer-Auswahl
  for (const m of settings.durations) {
    $("durations").append(chip(m + " min", () => {
      chosenMinutes = m;
      select("durations", m + " min");
    }));
  }

  // Abklingzeit und Tageslimit
  const info = await browser.runtime.sendMessage({ type: "gateInfo", group });
  const limitText = info.dailyLimit > 0 ? `Heute ${info.usedToday} von ${info.dailyLimit} Freigaben genutzt.` : `Heute ${info.usedToday} Freigaben genutzt.`;

  if (info.limitReached) {
    gateBlocked = true;
    $("gateNote").textContent = "Tageslimit erreicht. Morgen geht es wieder. " + limitText;
  } else if (info.cooldownLeftMs > 0) {
    gateBlocked = true;
    const until = Date.now() + info.cooldownLeftMs;
    const tick = () => {
      const left = until - Date.now();
      if (left <= 0) return location.reload();
      $("gateNote").textContent = "Abklingzeit: noch " + formatTime(left) + ". " + limitText;
      setTimeout(tick, 1000);
    };
    tick();
  } else {
    // Kleine Wartezeit als Reibung
    waitLeft = settings.waitSeconds;
    const tick = () => {
      $("gateNote").textContent = (waitLeft > 0 ? `Kurz durchatmen … ${waitLeft} s. ` : "") + limitText;
      update();
      if (waitLeft > 0) {
        waitLeft--;
        setTimeout(tick, 1000);
      }
    };
    tick();
  }

  $("unlock").addEventListener("click", unlock);
  update();
}

function chip(label, onClick) {
  const b = document.createElement("button");
  b.className = "chip";
  b.textContent = label;
  b.dataset.value = label;
  b.addEventListener("click", () => {
    onClick();
    update();
  });
  return b;
}

function select(containerId, value) {
  for (const b of $(containerId).children) b.classList.toggle("selected", b.dataset.value === value);
}

function update() {
  $("unlock").disabled = gateBlocked || waitLeft > 0 || !chosenPurpose.trim() || !chosenMinutes;
}

async function unlock() {
  $("unlock").disabled = true;
  const res = await browser.runtime.sendMessage({
    type: "grant",
    group,
    minutes: chosenMinutes,
    purpose: chosenPurpose,
  });
  if (res.ok) {
    location.replace(target);
  } else {
    $("error").textContent = res.error;
  }
}

function formatTime(ms) {
  const s = Math.ceil(ms / 1000);
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

$("back").addEventListener("click", () => {
  if (history.length > 1) history.back();
  else window.close();
});

init();
