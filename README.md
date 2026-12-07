# 🛡️ Focus Guard

Ein Firefox-Add-on gegen Doomscrolling. Es sperrt Konsum-Seiten nicht stumpf, sondern lässt dich
**kurz und bewusst** rein, wenn du sie wirklich brauchst, zum Beispiel für eine Doku für die Schule.

## Was es kann

Jede Seite bekommt einen von vier Modi:

| Modus | Was passiert |
| --- | --- |
| **Zweck & Timer** | Sperrseite: Du wählst einen Zweck und eine Dauer (3 oder 5 min), dann läuft oben rechts ein Countdown. Danach wird wieder gesperrt. |
| **Nur direkte Links** | Einzelne Beiträge, Videos oder Nachrichten per Link gehen. Startseite, Feeds, Reels, Explore bleiben zu. |
| **Komplett gesperrt** | Kein Zugriff. |
| **Nicht eingeschränkt** | Keine Sperre (nur die Abendsperre gilt). |

Standard: **YouTube, Discord** = Zweck & Timer · **Reddit, Instagram, TikTok** = Nur direkte Links · **Twitch** = Komplett gesperrt.
Über **„+ Hinzufügen“** in den Einstellungen kannst du beliebige weitere Seiten mit einem dieser Modi eintragen.

### 📚 Doku-Modus (YouTube)

Für lange Videos, die du für die Schule brauchst: Ein einzelnes Video lässt sich **für den ganzen Tag** freischalten.
Du kannst pausieren, Notizen machen und auch nach einem Absturz, Strom- oder Internetausfall weiterschauen.
Andere Videos und Vorschläge bleiben gesperrt. Standard: höchstens 3 Doku-Videos pro Tag.
Die Freigabe gilt auch während der Abendsperre.

- **Du hast den Link schon:** Link öffnen → auf der Sperrseite „Dieses Video für heute freischalten“.
- **Du musst erst suchen:** Kurz mit Zweck & Timer freischalten, Video suchen und öffnen, dann oben rechts
  auf **„📌 Doku für heute“** klicken. Der Timer endet damit, nur dieses Video bleibt offen.

Außerdem:

- **Feeds ausblenden, immer** (auch während einer Freigabe): YouTube-Startseite, Vorschläge neben dem Video,
  Endbildschirm, Shorts und Autoplay. Bei Reddit die Seitenleiste mit Vorschlägen.
  Die Suche und einzelne Videos/Beiträge funktionieren weiter. `youtube.com/shorts/…` wird als normales Video geöffnet.
- **Abendsperre:** Sonntag bis Freitag ab 20:00 bis 06:00 am nächsten Morgen sind alle Webseiten gesperrt, außer deinen Schul-Tools.
- **Reibung:** 10 Sekunden warten auf der Sperrseite, 10 Minuten Abklingzeit zwischen zwei Freigaben, höchstens 6 Freigaben pro Seite und Tag.
- **Statistik:** Wie oft und wofür du heute und in den letzten 7 Tagen freigeschaltet hast.
- **Einstellungen:** Alles oben lässt sich anpassen (Klick auf das Schild-Symbol in der Symbolleiste).
- **Lockern nur mit 24 h Wartezeit:** Strenger machen gilt sofort. Lockern (Seite freigeben, Abendsperre kürzen,
  Schul-Tool hinzufügen, Add-on ausschalten …) wird als Antrag gespeichert. Erst nach 24 Stunden kannst du ihn
  bestätigen, indem du „ich will das wirklich“ eintippst.

> **Ehrlicher Hinweis:** Kein Add-on ist ein Tresor. Man kann es in `about:addons` entfernen.
> Die 24 Stunden sind Reibung für schwache Momente, keine Mauer.

## Installieren

### Zum Ausprobieren (temporär)

1. Repo herunterladen (grüner Button „Code“ → „Download ZIP“) und entpacken, oder `git clone`.
2. In Firefox `about:debugging#/runtime/this-firefox` öffnen.
3. **„Temporäres Add-on laden…“** klicken und die Datei `manifest.json` auswählen.

Das Add-on bleibt nur bis zum Neustart von Firefox. Gut zum Testen, wenn du am Code etwas änderst
(nach Änderungen dort auf „Neu laden“ klicken).

### Dauerhaft installieren (über AMO, „unlisted“)

Normales Firefox installiert nur signierte Add-ons. Das Signieren ist kostenlos und das Add-on bleibt privat:

1. Konto auf [addons.mozilla.org](https://addons.mozilla.org/developers/) anlegen.
2. Eine ZIP-Datei bauen, in der `manifest.json` **direkt** drin liegt (nicht in einem Unterordner):
   ```sh
   npm run build          # braucht Node.js, legt die ZIP in web-ext-artifacts/ ab
   ```
   Ohne Node: Die Ordner `src`, `icons` und die Datei `manifest.json` markieren und zusammen zippen.
3. Auf AMO **„Neues Add-on einreichen“** → **„Auf eigene Faust“ (On your own / unlisted)** wählen und die ZIP hochladen.
4. Nach der automatischen Prüfung (meist ein paar Minuten) bekommst du eine signierte `.xpi`. Die in Firefox
   öffnen oder auf `about:addons` ziehen, fertig.

Bei einer neuen Version vorher in `manifest.json` die `version` erhöhen (z.B. `0.1.1`).

### Nach dem Installieren

- **Zugriff erlauben:** Falls die Einstellungsseite „Berechtigung fehlt“ zeigt, auf „Zugriff erlauben“ klicken.
  Ohne Zugriff auf alle Seiten kann nichts gesperrt werden.
- **Private Fenster:** Unter `about:addons` → Focus Guard → „In privaten Fenstern ausführen“ auf **Erlauben** stellen.
  Sonst ist ein privates Fenster ein Schlupfloch.
- **Schul-Tools eintragen**, damit sie abends erreichbar bleiben (z.B. `moodle.de`, `office.com`).

## Wie der Code aufgebaut ist

```
manifest.json            Steckbrief des Add-ons: Name, Rechte, welche Dateien wo laufen
src/shared/rules.js      Die Regeln: Darf diese URL gerade auf? Lockert diese Änderung?
src/background.js        Läuft im Hintergrund, leitet gesperrte Seiten um, verwaltet Freigaben
src/blocked/             Die Sperrseite (Zweck + Dauer wählen)
src/options/             Die Einstellungsseite
src/content/             Läuft direkt auf den Seiten: Feeds ausblenden, Countdown und Doku-Knopf anzeigen
tests/rules.test.js      Tests für rules.js
```

Guter Einstieg zum Lesen: erst `rules.js` (reine Logik), dann `background.js`.

**Tests ausführen** (braucht [Node.js](https://nodejs.org/)):

```sh
npm test
```

**Mit automatisch neu ladendem Firefox entwickeln:** `npm start` (startet Firefox mit einem frischen Profil und dem Add-on).

### Wenn auf YouTube/Reddit wieder Vorschläge auftauchen

Die Seiten ändern ab und zu ihren Aufbau. Dann passen die CSS-Regeln in `src/content/youtube.css` bzw.
`reddit.css` nicht mehr. So findest du den neuen Namen: Rechtsklick auf das störende Element →
„Untersuchen“ → den Tag-Namen oder die Klasse in die CSS-Datei eintragen.

## Ideen für später

- Zweck-abhängige Regeln (bei „Schule“ z.B. nur Suche + ein Video)
- Feeds auf Instagram/TikTok-Einzelseiten zusätzlich ausblenden
