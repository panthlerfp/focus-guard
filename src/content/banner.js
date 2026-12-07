/*
 * banner.js – läuft auf allen Seiten (zusammen mit rules.js).
 *   1. Schaltet das Ausblenden von Feeds ein (über ein Attribut am <html>-Element,
 *      die eigentlichen Regeln stehen in feeds.js, youtube.css und reddit.css).
 *   2. Zeigt während einer Freigabe einen Countdown oben rechts an.
 *   3. Auf YouTube-Videos: Knopf "Als Lernvideo freigeben", der das Video für den
 *      ganzen Tag freischaltet.
 */
(function () {
  let banner = null;
  let timer = null;
  let lastUrl = location.href;

  async function refresh() {
    const data = await browser.storage.local.get(["settings", "state"]);
    const settings = FG.withDefaults(data.settings);
    const state = FG.withDefaultState(data.state);

    const url = new URL(location.href);
    const group = FG.groupOf(url.hostname.toLowerCase(), settings);

    // Feeds ausblenden, wenn für diese Plattform eingeschaltet
    // Alte Installationen kennen setupDone noch nicht und gelten als eingerichtet
    const setupDone = data.state ? data.state.setupDone !== false : false;
    const hide = settings.enabled && setupDone && group !== null && !settings.hidden.includes(group) && settings.hideFeeds[group] === true;
    if (hide) document.documentElement.setAttribute("data-focusguard", "on");
    else document.documentElement.removeAttribute("data-focusguard");
    FGFeeds.apply(group, hide);
    const grant = group && state.grants[group];
    const activeGrant = grant && grant.until > Date.now() ? grant : null;
    const videoId = group === "youtube" ? FG.youtubeVideoId(url) : null;
    const pinned = videoId !== null && FG.hasDayPass(url, state, Date.now());

    clearInterval(timer);
    if (!settings.enabled || (!activeGrant && !pinned)) {
      if (banner) banner.remove();
      banner = null;
      return;
    }
    render({ group, grant: activeGrant, videoId, pinned });
  }

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  }

  function render({ group, grant, videoId, pinned }) {
    if (!banner) {
      banner = el("div");
      banner.id = "focusguard-banner";
      // document.body gibt es bei document_start evtl. noch nicht
      (document.body || document.documentElement).append(banner);
    }
    banner.replaceChildren();
    banner.classList.remove("fg-urgent");

    if (pinned) banner.append(el("span", "fg-pinned", "Lernvideo · heute freigegeben"));

    if (grant) {
      const time = el("span", "fg-time");
      banner.append(time, el("span", "fg-purpose", grant.purpose));

      if (videoId && !pinned) {
        const pin = el("button", "", "Als Lernvideo freigeben");
        pin.title = "Dieses Video bleibt bis Tagesende erreichbar, auch nach Ablauf der Freigabe";
        pin.addEventListener("click", async () => {
          const title = document.title.replace(/\s*-\s*YouTube$/, "");
          const res = await browser.runtime.sendMessage({ type: "dayPass", videoId, title });
          if (!res.ok) pin.textContent = res.error;
        });
        banner.append(pin);
      }

      const end = el("button", "", "Beenden");
      end.addEventListener("click", () => browser.runtime.sendMessage({ type: "endGrant", group }));
      banner.append(end);

      const tick = () => {
        const left = grant.until - Date.now();
        if (left <= 0) {
          clearInterval(timer);
          browser.runtime.sendMessage({ type: "enforce" });
          return;
        }
        const s = Math.ceil(left / 1000);
        time.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
        banner.classList.toggle("fg-urgent", s <= 60);
      };
      tick();
      timer = setInterval(tick, 1000);
    }
  }

  browser.storage.onChanged.addListener(refresh);
  // Seiten wie YouTube wechseln die Adresse ohne Neuladen -> nachsehen
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      refresh();
    }
  }, 500);
  refresh();
})();
