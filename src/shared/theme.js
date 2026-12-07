/*
 * theme.js – Hell- oder Dunkelmodus.
 * Wird im <head> geladen, damit die Seite nicht erst kurz im falschen Modus aufblitzt.
 * Die Wahl ("system", "light" oder "dark") liegt im localStorage der Erweiterung,
 * damit sie sofort und ohne Wartezeit verfügbar ist.
 */
var Theme = {
  get() {
    return localStorage.getItem("fg-theme") || "system";
  },
  apply(choice) {
    if (choice === "light" || choice === "dark") document.documentElement.dataset.theme = choice;
    else delete document.documentElement.dataset.theme;
  },
  set(choice) {
    localStorage.setItem("fg-theme", choice);
    Theme.apply(choice);
  },
};
Theme.apply(Theme.get());
// Wenn in einem anderen Tab umgeschaltet wird, hier mitziehen
window.addEventListener("storage", (e) => {
  if (e.key === "fg-theme") Theme.apply(Theme.get());
});
