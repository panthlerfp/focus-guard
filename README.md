# Focus Guard

Focus Guard ist ein Firefox-Add-on, das ablenkende Websites gezielt einschränkt. Statt sie vollständig zu
blockieren, ermöglicht es einen **kurzen, bewussten Zugriff**, wenn er tatsächlich gebraucht wird, etwa für ein
Lernvideo.

## Funktionen

Jede Website erhält einen von vier Modi:

| Modus | Verhalten |
| --- | --- |
| **Zweck & Timer** | Eine Sperrseite fragt nach Zweck und Dauer (z. B. 3 oder 5 Minuten). Während der Freigabe zeigt ein Countdown die verbleibende Zeit, danach wird die Website wieder gesperrt. |
| **Nur direkte Links** | Einzelne Beiträge, Videos und Nachrichten sind per Link erreichbar. Startseiten, Feeds, Reels und Explore bleiben gesperrt. |
| **Komplett gesperrt** | Kein Zugriff. |
| **Nicht eingeschränkt** | Keine Einschränkung, nur die Abendruhe gilt. |

### Ersteinrichtung

Beim ersten Start fragt Focus Guard, womit du beginnen möchtest:

- **Standardpaket:** YouTube und Discord mit Zweck & Timer; Reddit, Instagram, TikTok, X, Bluesky, Facebook,
  Threads, Snapchat, Pinterest, Tumblr und LinkedIn nur mit direkten Links; Twitch komplett gesperrt.
  Feeds werden ausgeblendet, die Abendruhe ist aktiv.
- **Leer beginnen:** Keine Vorgaben, alle Websites werden selbst festgelegt.

Anschließend lässt sich alles anpassen. Bis zum Abschluss der Einrichtung gelten Änderungen sofort, ohne
24-Stunden-Wartezeit. Weitere Websites lassen sich jederzeit über **„Hinzufügen“** mit einem beliebigen Modus ergänzen.

### Lernvideos (YouTube)

Für längere Videos, etwa Dokumentationen für die Schule, lässt sich ein einzelnes Video **bis zum Ende des Tages**
freigeben. Es kann pausiert und auch nach einem Absturz, Strom- oder Internetausfall weiter angesehen werden.
Alle anderen Videos und Empfehlungen bleiben gesperrt. Standardmäßig sind drei Lernvideos pro Tag möglich.
Die Freigabe gilt auch während der Abendruhe.

- **Link bereits vorhanden:** Link öffnen und auf der Sperrseite „Video für heute freigeben“ wählen.
- **Video muss erst gesucht werden:** Zugriff kurz über Zweck & Timer freigeben, das Video öffnen und oben rechts
  **„Als Lernvideo freigeben“** wählen. Die zeitlich begrenzte Freigabe endet damit, nur dieses Video bleibt erreichbar.

### Weitere Funktionen

- **Feeds ausblenden**, pro Plattform einstellbar und auch während einer Freigabe: Startseiten-Feeds,
  Empfehlungen und Vorschlagsleisten. Auf YouTube zusätzlich Shorts, Endbildschirm und Autoplay;
  `youtube.com/shorts/…` wird als reguläres Video geöffnet. Suche und einzelne Inhalte bleiben nutzbar.
- **Abendruhe:** Sonntag bis Freitag von 20:00 bis 06:00 Uhr sind alle Websites gesperrt, ausgenommen hinterlegte
  Lernplattformen. Alternativ: alle Websites ohne Ausnahme oder nur die eingeschränkten Websites sperren.
- **Websites entfernen:** Jede Website in der Liste lässt sich über das X entfernen, nach einer Rückfrage
  (abschaltbar mit „Nicht mehr anzeigen“). Bekannte Plattformen lassen sich über „Hinzufügen“ wieder aufnehmen.
- **Bewusste Hürden:** 10 Sekunden Wartezeit vor jeder Freigabe, 10 Minuten Pause zwischen zwei Freigaben und
  höchstens sechs Freigaben pro Website und Tag.
- **Statistik:** Übersicht über Anzahl, Dauer und Zweck der Freigaben von heute und den letzten sieben Tagen.
- **Darstellung:** Hell, Dunkel oder automatisch nach Systemeinstellung, umschaltbar oben in den Einstellungen.
- **Lockerungen mit 24 Stunden Verzögerung:** Strengere Einstellungen gelten sofort. Lockerungen, etwa eine Website
  freigeben, die Abendruhe verkürzen, eine Lernplattform ergänzen oder das Add-on deaktivieren, werden als Anfrage
  gespeichert und können erst nach 24 Stunden durch Eingabe von „ich will das wirklich“ bestätigt werden.

> **Hinweis:** Ein Add-on bietet keinen vollständigen Schutz, es lässt sich über `about:addons` entfernen.
> Die Wartezeit soll impulsive Entscheidungen verhindern, nicht jede Umgehung unmöglich machen.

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

- **Zugriff erteilen:** Falls die Einstellungsseite „Berechtigung erforderlich“ anzeigt, auf „Zugriff erteilen“ klicken.
  Ohne Zugriff auf alle Seiten kann nichts gesperrt werden.
- **Private Fenster:** Unter `about:addons` → Focus Guard → „In privaten Fenstern ausführen“ auf **Erlauben** stellen.
  Sonst ist ein privates Fenster ein Schlupfloch.
- **Lernplattformen eintragen**, damit sie während der Abendruhe erreichbar bleiben (z. B. `website.com`).

## Wie der Code aufgebaut ist

```
manifest.json            Steckbrief des Add-ons: Name, Rechte, welche Dateien wo laufen
src/shared/theme.js      Umschalter Hell/Dunkel
src/shared/bubbles.js    Schwebende Farbblasen im Hintergrund
src/shared/rules.js      Die Regeln: Darf diese URL gerade auf? Lockert diese Änderung?
src/background.js        Läuft im Hintergrund, leitet gesperrte Seiten um, verwaltet Freigaben
src/blocked/             Die Sperrseite (Zweck + Dauer wählen)
src/options/             Die Einstellungsseite
src/content/             Läuft direkt auf den Seiten: Feeds ausblenden (feeds.js, youtube.css, reddit.css),
                         Countdown und Lernvideo-Schaltfläche anzeigen (banner.js)
tests/rules.test.js      Tests für rules.js
```

Guter Einstieg zum Lesen: erst `rules.js` (reine Logik), dann `background.js`.

**Tests ausführen** (braucht [Node.js](https://nodejs.org/)):

```sh
npm test
```

**Mit automatisch neu ladendem Firefox entwickeln:** `npm start` (startet Firefox mit einem frischen Profil und dem Add-on).

### Wenn wieder Feeds oder Vorschläge auftauchen

Die Plattformen ändern ab und zu ihren Aufbau. Dann passen die Regeln in `src/content/feeds.js`,
`youtube.css` oder `reddit.css` nicht mehr. So findest du den neuen Namen: Rechtsklick auf das störende Element →
„Untersuchen“ → den Tag-Namen oder die Klasse in die CSS-Datei eintragen.

## Ideen für später

- Zweck-abhängige Regeln (bei „Schule“ z.B. nur Suche + ein Video)
