# Resell Radar

Persönliches Werkzeug, das Angebote aus erlaubten Quellen sammelt, mit belegten Preisen vergleicht und nur meldet, was sich nach allen Kosten rechnet. Es kauft, bietet und schreibt nie selbst. Laufende Kosten: 0 €, keine KI-API.

Suchbegriffe, Limits, Regeln, Shops und Ergebnisse stehen **nicht** in diesem Projekt. Sie liegen nur verschlüsselt in den Zweigen `config` und `data`.

## Lokal starten

```powershell
npm ci
npm start
```

Dashboard: http://localhost:4747, nur von diesem PC erreichbar. `npm run check` führt Logik- und Sicherheitstests aus. Private Einstellungen gehören in `data/config.json` (`settings`, `watch`, `strategy`). Der Ordner ist von Git ausgeschlossen.

## Auf GitHub betreiben

1. `umzug.cmd` starten: erzeugt den Schlüssel, verschlüsselt die Daten und legt die Secrets einzeln in die Zwischenablage (*Settings → Secrets and variables → Actions*). `RADAR_KEY` im Passwortmanager sichern.
2. *Settings → Pages*: Quelle **GitHub Actions**, **Enforce HTTPS** an.
3. `npm run freigabe` muss ohne Fund enden. Danach zuerst `main` hochladen, dann `node tools/tresor.mjs hochladen`.
4. Unter *Actions* „Suche“, dann „Dashboard“ einmal von Hand starten. Nie gleichzeitig lokal und auf GitHub suchen, sonst kommen Meldungen doppelt.
5. Dashboard öffnen und mit `RADAR_KEY` anmelden. Zum Speichern ist ein Fine-grained Token nur für dieses Projekt nötig (Contents und Actions: Read and write, mit Ablaufdatum).

| Secret | Zweck |
|---|---|
| `RADAR_KEY` | verschlüsselt alle Daten, Passwort fürs Dashboard |
| `MAIL_USER`, `MAIL_PASS` | eigenes Postfach nur für Suchagenten, App-Passwort |
| `MAIL_TO`, `MAIL_HOST`, `MAIL_AUTHSERV` | optional: Empfänger, anderer Mailserver und dessen Name in `Authentication-Results` |
| `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` | optional: offizielle eBay-API |

Geplant ist ein Lauf alle 10 Minuten. GitHub startet geplante Läufe manchmal später oder lässt sie aus.

## Sicherheit

- **Verschlüsselung:** AES-256-GCM, Schlüssel per PBKDF2-SHA-256 mit 600.000 Runden, Salt und Nonce bei jedem Speichern neu, Dateiname mitgesichert, Größe aufgefüllt. Auf GitHub gibt es keinen unverschlüsselten Weg.
- **Rechte:** Der Job mit Zugangsdaten darf nichts schreiben. Der Job mit Schreibrecht kennt keine Zugangsdaten und führt kein npm-Paket aus. Keine Abläufe für Pull Requests, alle Actions auf Commit-SHA festgelegt.
- **Mails:** Nur exakt passende Absender, deren DKIM-Signatur der eigene Mailserver bestätigt. Inhalte gelten immer als nicht vertrauenswürdig, Links werden aus der Anzeigennummer neu gebaut.
- **Dashboard:** Passwort nur im Arbeitsspeicher, Sperre nach 5 Minuten ohne Bedienung oder 1 Minute im Hintergrund, keine fremden Skripte.
- **Sicherung:** `sichern.cmd` legt eine verschlüsselte Kopie außerhalb des Projekts ab (letzte 14). Zurückholen: `node tools/tresor.mjs wiederherstellen`.
- **Schlüsselwechsel:** `schluessel-wechseln.cmd`. Frühere öffentliche Kopien bleiben mit dem alten Schlüssel lesbar. Ist er bekannt geworden, auch das App-Passwort ersetzen.

## Quellen

Shopify-Produktfeeds, mydealz-RSS, reBuy-Ankaufseiten (alle laut robots.txt erlaubt), Cardmarket-Preisdateien, eBay Browse API und Suchagent-Mails. Kleinanzeigen und Vinted werden nicht ausgelesen. Keine Umgehung von Sperren oder Captchas.

„Bestätigt“ heißt: Modell eindeutig, Verkaufspreis belegt, Verfügbarkeit geprüft, keine Warnzeichen, Gewinn und Rendite über den eigenen Mindestwerten. Alles andere ist höchstens „potenziell“.

## Neue Quelle ergänzen

Einkauf: Objekt in `src/buy/index.mjs` mit `id`, `name`, `ready()`, `fetch(ctx)` → `{ offers, coverage }`, optional `verify(offer)`.
Marktpreis: Objekt in `src/price/index.mjs` mit `id`, `name`, `refresh(ctx)`, `prepare(ctx)`, `value(offer, prepared)`.
