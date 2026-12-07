/*
 * youtube.js – schaltet Autoplay (nächstes Video automatisch) aus.
 * Das Ausblenden von Startseite, Vorschlägen und Shorts macht youtube.css.
 */
setInterval(() => {
  if (document.documentElement.getAttribute("data-focusguard") !== "on") return;
  const toggle = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
  if (toggle) toggle.click();
}, 2000);
