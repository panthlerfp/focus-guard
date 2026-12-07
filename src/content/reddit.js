/*
 * reddit.js – merkt sich, welche Art von Seite gerade offen ist.
 * reddit.css blendet dann auf Übersichtsseiten den Feed aus.
 *   post    = einzelner Beitrag (/comments/…) -> bleibt lesbar
 *   search  = Suche -> bleibt nutzbar
 *   listing = alles andere (Startseite, Popular, Subreddit-Feed) -> Feed weg
 */
(function () {
  let last = "";
  function update() {
    if (location.href === last) return;
    last = location.href;
    const p = location.pathname;
    const type = p.includes("/comments/") || p.startsWith("/s/") ? "post" : p.includes("/search") ? "search" : "listing";
    document.documentElement.setAttribute("data-fg-page", type);
  }
  update();
  // Reddit lädt neue Seiten ohne Neuladen -> regelmäßig nachsehen
  setInterval(update, 500);
})();
