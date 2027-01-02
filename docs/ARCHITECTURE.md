# Technische Architektur

Stand: 18.12.2026, Commit `0f89920` (v126). Kennzeichnung [C]/[L]/[T]/[D]/[?] wie in PROJECT_AUDIT.md.

## Überblick

```
 Handy/PC (Browser, als PWA installiert)
 ├─ index.html + js/app.js (ES-Module, kein Build)            GitHub Pages: https://skc-nordrach.github.io
 ├─ sw.js  Cache der Programmdateien, Cache für REST-Lesezugriffe, Push-Empfang
 └─ supabase-js 2.49.4 (lokal gebündelt in js/supabase.js)
        │  HTTPS, anon-Schlüssel + Benutzer-JWT
        ▼
 Supabase-Projekt „SKC Nordrach“ (Ref ceernszwvpddpexnjmuj, Region eu-north-1, Postgres 17) [L]
 ├─ Auth (E-Mail + Passwort)
 ├─ PostgREST: 47 Tabellen im Schema public, alle mit RLS, 37 Funktionen (RPC) [L]
 ├─ pg_cron: 11 Jobs (Push-Auslöser, Sicherung, Aufräumen, feste Trainingsplätze) [L]
 ├─ pg_net: HTTP-Aufrufe der Cron-Jobs an Edge Functions [L]
 └─ Edge Functions (Deno): push, kalender, training-erinnerung, admin-konto, tabellen-abruf (+ live: ks-test, push-diagnose) [L]
        │
        ├─ Web Push (VAPID) an Apple/Google/Mozilla
        ├─ TomTom Routing API (Stau-Hinweis, Spieltags-Ansage)
        └─ Open-Meteo (Wetter in der Spieltags-Ansage)

 Zur Laufzeit nachgeladen aus CDNs [C]:
   pdfjs-dist 4.10.38 (jsdelivr)  – PDF-Import
   jspdf 2.5.2 + jspdf-autotable 3.8.4 (jsdelivr) – PDF-Export
   xlsx 0.20.3 (cdn.sheetjs.com)  – Excel-Export der Sicherungen

 Getrennt davon, ohne Verbindung zur App: Grafikautomatisierung im Claude-Projekt
   HTML-Vorlage + Daten → Playwright/Chrome (Python) → PNG bzw. Frames → ffmpeg → MP4
```

## Frontend

Technik [C]: Vanilla JavaScript als ES-Module, kein Framework, kein Bundler, kein TypeScript. Versionierung über den Query-Parameter `?v=…` in `index.html` und (seit v145) an allen Importen eigener Module sowie über den Cache-Namen `skc-v…` in `sw.js`; `node tools/version.mjs` erhöht alle Stellen gemeinsam, ein Test prüft sie. Ohne Versionsnummer an den Importen lieferte der alte Service Worker beim ersten Öffnen nach einem Update alte Module zur neuen `app.js`.

Aufbau von `js/app.js` [C]:

| Teil | Inhalt |
|---|---|
| globaler Zustand `S` | Sitzung, eigenes Profil, Mitgliederliste, aktiver Reiter, Unterseiten, Zwischenspeicher, Admin-Ansicht |
| Gliederung `MENUE`, `REITER` (seit v145) | fünf Punkte für alle: Start, Spiele, Training, Statistik, Verein. Die Ansichten behalten ihre alten Schlüssel in `S.tab` (`news`, `spiele`, `training`, `schnitt`, `kasse`, `einsatz`, `profil`, `mitglieder`, `admin`, neu `absage`, `verein`, `vorstand`) und Unterseiten in `S.sub`; `haupt()` ordnet sie einem Punkt zu. Dadurch gelten alte Push-Links (`?tab=…`) weiter. Jedes Element mit `data-zu` (Helfer `zu()` in `design.js`) öffnet über `geheZu()` eine Ansicht |
| Kopf | `zeigeKopf()` verschiebt `.kopfteil`, `.zurueck` und `.seitentitel` der gezeichneten Seite in `<header id="kopf">` |
| Rendering | Funktionen erzeugen HTML-Strings und setzen `innerHTML`; Nutzereingaben laufen durch `esc()` (Stichprobe ohne Befund) |
| Datenzugriff | direkt `sb.from(...)` bzw. `sb.rpc(...)` in den Ansichtsfunktionen, keine eigene Datenschicht; Hilfsfunktion `pruef()` für Fehlermeldungen |
| Fehler | `window.onerror`/`unhandledrejection` → Tabelle `fehler_log` (max. 5 pro Sitzung) |

Ausgelagerte Module [C]: `logic.js` (reine Rechenlogik, testbar), `spielbericht.js`, `ligatabelle.js`, `ligaliste.js`, `historie.js` (PDF-Parser und Auswertung), `taktik.js` (Siegwahrscheinlichkeit Auswärts), `pokal.js` (Pokalwertung, Anzeige und Probe-Pokal), `pdf.js` (PDF-Layout), `design.js` (Emoji→Symbol, Gegnerlogo-Zuordnung, Bausteine der Oberfläche: `ab`, `rz`, `seitenkopf`, `standBalken`, `kegelBild`), `feste.js` (Geburtstage, Jubiläen), `config.js` (Supabase-URL, anon-Schlüssel, VAPID-Public-Key, Geldregeln als Vorgabe).

Offline-Verhalten [C]: Programmdateien „cache first“ je Version; Startseite „network first“ mit 1,5 s Zeitlimit; Supabase-Lesezugriffe (`/rest/v1/`, GET) „network first“ mit 5 s Zeitlimit und Rückfall auf den Gerätecache `skc-daten-2` (max. 150 Einträge). Meldet das Handy „offline“, liest die App ohne Wartezeit selbst aus diesem Cache (Hülle um `sb.rest.fetch` in `js/app.js`, Auswahl der Antwort in `js/netz.js`), auch mit abgelaufener Anmeldung. `vorratLaden()` holt höchstens alle 6 Stunden im Hintergrund die Abfragen von Spieltag, Spielen, Ergebnissen, Tabelle, Schnitt, Training, Terminen und Verein (rund 90 Antworten, rund 100 KB). Abfragen mit Uhrzeit in der Adresse werden nie abgelegt, daher Zeitgrenzen nur als Datum angeben. Schreibzugriffe gehen nur online. Beim Abmelden wird der Datencache gelöscht.

## Backend

Es gibt keinen eigenen Server. Geschäftslogik liegt verteilt auf:

1. Browser (`logic.js`, `app.js`): Schnittliste, Fehlwurf-Geld, Fahrgeld, Trainingsauswertung, Aufstellungsvorschlag, Taktik, Bestleistungsprüfung, Ergebnis-News. Ergebnisse werden nicht in der Datenbank gespeichert, sondern bei jedem Aufruf neu berechnet.
2. Datenbank (RLS-Policies, Trigger, SECURITY-DEFINER-Funktionen): Rechte, Plätze pro Trainingszeit, Absage nur mit Grund, Mitfahrplätze, Protokolle, Sicherungen.
3. Edge Functions: Push-Versand und alle zeitgesteuerten Nachrichten, Kalender-Abo (iCal), Passwort-Reset durch den Admin.

Folge: Beträge (Fehlwurf-Geld, Fahrgeld) sind nur im Browser berechnet. Der Bezahlt-Haken (`kasse_status`) speichert seit v164 den Betrag beim Abhaken. Ändert sich nachträglich ein Spielbericht oder ein km-Wert, zeigt die App den dazugekommenen Teil als offen (`kasseStand` in `js/logic.js`). Haken ohne Betrag gelten für alles.

## Datenfluss Spielbericht

```
PDF von kegel-sport.info → Upload in der App (Amtsträger) → pdf.js im Browser
→ spielbericht.js: Kopf, Einzelergebnisse, Auswechslung („ab Wurf n“), Mannschaftsergebnis
→ Entwurf mit Warnungen → Prüfen → „Alle speichern“ → Tabellen spielberichte + ergebnisse
→ Schnittliste, Fehlwurf-Geld, Rekorde, Tippspiel-Wertung, Ergebnis-News/Push (alles im Browser berechnet)
```

Zuordnung Ergebnis → Mitglied erfolgt über den Namen als Text „Nachname Vorname“ [C]. Aktuell passen alle 19 Namen der Saison exakt zu Profilen [L]; bei Schreibvarianten (Doppelnamen, Umlaute, zweiter Vorname) fällt ein Spieler aus Stammmannschaft und Kasse-Zuordnung heraus.

## Grafikautomatisierung (separat)

Liegt nur im Claude-Projekt unter `claude/animation/` [C]. Drei HTML-Vorlagen im „Bundesliga Style“, Python-Skripte steuern Chrome über Playwright, Videos entstehen über ffmpeg (30 fps, H.264, CRF 18). Logos werden zur Laufzeit als Base64 eingebettet. Details und Bewertung in FEATURES.md, Abschnitt Grafik.

## Architekturbewertung

| Kriterium | Bewertung |
|---|---|
| Einfachheit/Kosten | sehr gut: kostenloser Betrieb, kein Build, Änderungen per Datei-Upload |
| Wartbarkeit | schwach: 4 499 Zeilen in einer Datei, Datenzugriff und Darstellung vermischt, keine Tests |
| Reproduzierbarkeit | schwach: Datenbankschema im Repo unvollständig, zwei Edge Functions nur live |
| Wiederverwendbarkeit für andere Vereine | gering ohne Umbau: Vereinsname, Mannschaften, Ligen-IDs, Treffpunkt, Koordinaten, Shop-URL und Spielorte sind fest im Code |
| Performance | angemessen für 28 Profile; Startseite lädt parallel und aus Cache; große Tabellen (Ergebnisse) werden vollständig geladen und im Browser gerechnet, unkritisch bei Vereinsgröße |
| Abhängigkeiten | drei Bibliotheken zur Laufzeit von Fremd-CDNs ohne Integritätsprüfung; supabase-js lokal |
