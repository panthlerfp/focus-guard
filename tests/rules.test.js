// Tests für die Regeln. Ausführen mit:  node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const FG = require("../src/shared/rules.js");

const S = () => JSON.parse(JSON.stringify(FG.DEFAULT_SETTINGS));
const ST = () => FG.withDefaultState();
// Montag, 7.12.2026, 15:00 (Ortszeit) – keine Abendsperre
const MON_DAY = new Date(2026, 11, 7, 15, 0).getTime();
const MON_NIGHT = new Date(2026, 11, 7, 21, 0).getTime();
const SAT_MORNING = new Date(2026, 11, 12, 5, 0).getTime(); // nach Freitagabend
const SAT_NIGHT = new Date(2026, 11, 12, 21, 0).getTime();
const SUN_NIGHT = new Date(2026, 11, 13, 21, 0).getTime();

test("Discord und Twitch sind komplett gesperrt", () => {
  assert.equal(FG.decide("https://discord.com/channels/@me", S(), ST(), MON_DAY).reason, "block");
  assert.equal(FG.decide("https://www.twitch.tv/", S(), ST(), MON_DAY).reason, "block");
});

test("Instagram: nur direkte Links", () => {
  assert.equal(FG.decide("https://www.instagram.com/p/Cabc123/", S(), ST(), MON_DAY).action, "allow");
  assert.equal(FG.decide("https://www.instagram.com/reel/Cabc123/", S(), ST(), MON_DAY).action, "allow");
  assert.equal(FG.decide("https://www.instagram.com/", S(), ST(), MON_DAY).reason, "linksOnly");
  assert.equal(FG.decide("https://www.instagram.com/explore/", S(), ST(), MON_DAY).reason, "linksOnly");
  assert.equal(FG.decide("https://www.instagram.com/reels/", S(), ST(), MON_DAY).reason, "linksOnly");
});

test("TikTok: nur direkte Links", () => {
  assert.equal(FG.decide("https://www.tiktok.com/@someone/video/7312345678901234567", S(), ST(), MON_DAY).action, "allow");
  assert.equal(FG.decide("https://vm.tiktok.com/ZMabc/", S(), ST(), MON_DAY).action, "allow");
  assert.equal(FG.decide("https://www.tiktok.com/foryou", S(), ST(), MON_DAY).reason, "linksOnly");
});

test("YouTube: Sperrseite, mit Freigabe erlaubt, Shorts werden umgeleitet", () => {
  assert.equal(FG.decide("https://www.youtube.com/watch?v=abc", S(), ST(), MON_DAY).reason, "gate");
  const st = ST();
  st.grants.youtube = { until: MON_DAY + 60000 };
  assert.equal(FG.decide("https://www.youtube.com/watch?v=abc", S(), st, MON_DAY).action, "allow");
  assert.deepEqual(FG.decide("https://www.youtube.com/shorts/xyz", S(), st, MON_DAY), {
    action: "redirect",
    to: "https://www.youtube.com/watch?v=xyz",
  });
  // abgelaufen
  assert.equal(FG.decide("https://www.youtube.com/watch?v=abc", S(), st, MON_DAY + 120000).reason, "gate");
});

test("Abendsperre: So–Fr ab 20 Uhr alles gesperrt außer Schul-Tools", () => {
  const s = S();
  s.whitelist = ["moodle.de"];
  assert.equal(FG.decide("https://example.org/", s, ST(), MON_DAY).action, "allow");
  assert.equal(FG.decide("https://example.org/", s, ST(), MON_NIGHT).reason, "night");
  assert.equal(FG.decide("https://schule.moodle.de/kurs", s, ST(), MON_NIGHT).action, "allow");
  assert.equal(FG.decide("https://example.org/", s, ST(), SAT_MORNING).reason, "night");
  assert.equal(FG.decide("https://example.org/", s, ST(), SAT_NIGHT).action, "allow");
  assert.equal(FG.decide("https://example.org/", s, ST(), SUN_NIGHT).reason, "night");
});

test("Ausgeschaltet = alles erlaubt", () => {
  const s = S();
  s.enabled = false;
  assert.equal(FG.decide("https://discord.com/", s, ST(), MON_NIGHT).action, "allow");
});

test("Verschärfen ist sofort erlaubt, Lockern nicht", () => {
  const a = S();
  const stricter = S();
  stricter.modes.youtube = "block";
  stricter.night.start = "19:00";
  stricter.durations = [3];
  stricter.purposes = ["Nur Schule"];
  assert.deepEqual(FG.looserChanges(a, stricter), []);

  const looser = S();
  looser.whitelist = ["moodle.de"];
  looser.night.start = "21:00";
  looser.durations = [3, 5, 15];
  looser.enabled = false;
  assert.equal(FG.looserChanges(a, looser).length, 4);
});

test("Abklingzeit und Tageslimit", () => {
  const s = S();
  const st = ST();
  st.lastUntil.youtube = MON_DAY - 5 * 60000;
  assert.ok(FG.gateInfo("youtube", s, st, MON_DAY).cooldownLeftMs > 0);
  st.lastUntil.youtube = 0;
  st.log = Array.from({ length: 6 }, () => ({ at: MON_DAY - 1000, group: "youtube", minutes: 3 }));
  assert.ok(FG.gateInfo("youtube", s, st, MON_DAY).limitReached);
  assert.ok(!FG.gateInfo("reddit", s, st, MON_DAY).limitReached);
});
