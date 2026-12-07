/*
 * feeds.js – blendet Feeds und Empfehlungen auf sozialen Netzwerken aus.
 *
 * Für jede Plattform gibt es zwei Listen von CSS-Selektoren:
 *   always:   wird überall ausgeblendet (z. B. Seitenleisten mit Vorschlägen)
 *   feedPage: wird nur auf Feed-Seiten ausgeblendet (z. B. Startseite)
 * YouTube und Reddit haben eigene, ausführlichere Dateien (youtube.css, reddit.css).
 *
 * Wichtig: Die Plattformen ändern ihren Aufbau regelmäßig. Taucht ein Feed wieder auf,
 * mit Rechtsklick -> "Untersuchen" den neuen Selektor finden und hier eintragen.
 */
var FGFeeds = (function () {
  const RULES = {
    x: {
      feedPaths: /^\/(?:home|explore)?\/?$/,
      always: ['[data-testid="sidebarColumn"] section', '[data-testid="sidebarColumn"] aside'],
      feedPage: ['[data-testid="primaryColumn"] section[role="region"]'],
    },
    bluesky: {
      feedPaths: /^\/(?:feeds)?\/?$/,
      always: [],
      feedPage: ['[data-testid$="FeedPage"]', '[data-testid="homeScreenFeedTabs"]', 'main'],
    },
    instagram: {
      feedPaths: /^\/(?:explore|reels)?\/?$/,
      always: [],
      feedPage: ["main"],
    },
    tiktok: {
      feedPaths: /^\/(?:foryou|explore|following|live)?\/?$/,
      always: ['[data-e2e="recommend-list-item-container"]'],
      feedPage: ["main", "#main-content-homepage_hot"],
    },
    facebook: {
      feedPaths: /^\/(?:watch|reel|reels|marketplace|gaming)?\/?$/,
      always: ['[role="complementary"]'],
      feedPage: ['[role="main"]', '[role="feed"]'],
    },
    threads: {
      feedPaths: /^\/(?:for_you|following|search)?\/?$/,
      always: [],
      feedPage: ['[role="main"]', "main"],
    },
    snapchat: {
      feedPaths: /^\/(?:spotlight|discover)?\/?$/,
      always: [],
      feedPage: ["main"],
    },
    pinterest: {
      feedPaths: /^\/(?:today|ideas|videos)?\/?$/,
      always: ['[data-test-id="relatedPins"]', '[data-test-id="related-pins"]'],
      feedPage: ['[role="main"]', '[data-test-id="masonry-container"]'],
    },
    tumblr: {
      feedPaths: /^\/(?:dashboard|explore|for_you|tagged)/,
      always: ["aside"],
      feedPage: ["main"],
    },
    linkedin: {
      feedPaths: /^\/(?:feed)?\/?$/,
      always: ["aside.scaffold-layout__aside", ".feed-follows-module"],
      feedPage: [".scaffold-finite-scroll", "main .feed-shared-update-v2"],
    },
    twitch: {
      feedPaths: /^\/(?:directory.*)?\/?$/,
      always: [".side-nav-section", '[aria-label="Recommended Channels"]'],
      feedPage: ["main"],
    },
  };

  let style = null;

  /** Regeln für `group` ein- oder ausschalten. Wird von banner.js bei jedem Seitenwechsel aufgerufen. */
  function apply(group, on) {
    const rule = RULES[group];
    const root = document.documentElement;
    const isFeedPage = !!rule && rule.feedPaths.test(location.pathname);
    root.toggleAttribute("data-fg-feedpage", isFeedPage);

    if (!rule || !on) {
      if (style) style.remove();
      style = null;
      return;
    }
    if (style) return; // schon aktiv

    const prefix = 'html[data-focusguard="on"] ';
    const feedPrefix = 'html[data-focusguard="on"][data-fg-feedpage] ';
    const css = [
      ...rule.always.map((sel) => prefix + sel),
      ...rule.feedPage.map((sel) => feedPrefix + sel),
    ].join(",\n");
    style = document.createElement("style");
    style.id = "focusguard-feeds";
    style.textContent = css ? css + " { display: none !important; }" : "";
    (document.head || document.documentElement).append(style);
  }

  return { apply };
})();
