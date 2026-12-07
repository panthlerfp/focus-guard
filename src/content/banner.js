/*
 * banner.js – läuft auf YouTube und Reddit.
 *   1. Schaltet das Ausblenden von Feeds ein (über ein Attribut am <html>-Element,
 *      die eigentlichen Regeln stehen in youtube.css / reddit.css).
 *   2. Zeigt während einer Freigabe einen Countdown oben rechts an.
 */
(function () {
  const host = location.hostname;
  const group = host.endsWith("youtube.com") ? "youtube" : "reddit";

  let banner = null;
  let timer = null;

  async function refresh() {
    const { settings, state } = await browser.storage.local.get(["settings", "state"]);
    const hide = !settings || settings.hideFeeds !== false;
    if (hide) document.documentElement.setAttribute("data-focusguard", "on");
    else document.documentElement.removeAttribute("data-focusguard");

    const grant = state && state.grants && state.grants[group];
    clearInterval(timer);
    if (grant && grant.until > Date.now()) {
      showBanner(grant);
    } else if (banner) {
      banner.remove();
      banner = null;
    }
  }

  function showBanner(grant) {
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "focusguard-banner";
      banner.innerHTML = '<span class="fg-time"></span><span class="fg-purpose"></span><button type="button">Beenden</button>';
      banner.querySelector("button").addEventListener("click", () => {
        browser.runtime.sendMessage({ type: "endGrant", group });
      });
      // document.body gibt es bei document_start evtl. noch nicht
      (document.body || document.documentElement).append(banner);
    }
    banner.querySelector(".fg-purpose").textContent = grant.purpose;

    const tick = () => {
      const left = grant.until - Date.now();
      if (left <= 0) {
        clearInterval(timer);
        browser.runtime.sendMessage({ type: "enforce" });
        return;
      }
      const s = Math.ceil(left / 1000);
      banner.querySelector(".fg-time").textContent = "⏳ " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      banner.classList.toggle("fg-urgent", s <= 60);
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  browser.storage.onChanged.addListener(refresh);
  refresh();
})();
