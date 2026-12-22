# Einrichtung, Deployment und Wartung

Stand: 18.12.2026. Ergänzt `ANLEITUNG.md` (Einrichtung für Nicht-Entwickler) um den technischen Ist-Zustand. Kennzeichnung wie in PROJECT_AUDIT.md.

## Ist-Zustand

| Baustein | Ort | Stand |
|---|---|---|
| Web-App | GitHub-Organisation `SKC-Nordrach`, Repo `skc-nordrach.github.io`, öffentlich, Branch `main`, Pages aus Root | https://skc-nordrach.github.io [C][D] |
| Datenbank, Auth, Cron | Supabase-Projekt „SKC Nordrach“, Ref `ceernszwvpddpexnjmuj`, Region eu-north-1, Free-Plan laut Doku | [L][D] |
| Edge Functions | `push` (v37), `kalender` (v4), `training-erinnerung` (v3), `admin-konto` (v1), `tabellen-abruf` (v8, ungenutzt), `ks-test` (v9), `push-diagnose` (v1); alle außer den letzten beiden mit „Verify JWT“ aus | [L] |
| Edge-Function-Secrets | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (wird nicht mehr genutzt, Absender ist fest im Code), `CRON_SECRET`, `TOMTOM_KEY`; `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` stellt Supabase bereit | [C][D] |
| Grafikautomatisierung | Claude-Projekt „SKC Nordrach“, `claude/animation/` | [C] |

Abweichungen von `ANLEITUNG.md`: Region ist nicht Frankfurt, sondern eu-north-1 [L]; Repo-Name und Adresse in Schritt 7 sind veraltet; `03_cron.sql` enthält Platzhalter für das Cron-Geheimnis, nicht den echten Wert [C]; einige Cron-Jobs stehen nur als Kommentar in `01_schema.sql` [C].

## Deployment der App (heute)

1. Datei ändern (in der Praxis über Claude Code mit Commit auf `main`).
2. Version erhöhen mit `node tools/version.mjs` (setzt `?v=` in `index.html`, `js/app.js`, `js/logic.js` und `CACHE` in `sw.js`), sonst bekommen installierte Apps das Update nicht zuverlässig [C].
3. Push auf `main` → GitHub Pages veröffentlicht nach ca. 1–2 Minuten [D].
4. Die App zeigt „Neue Version verfügbar“ [C].

Es gibt keine Testumgebung, keine automatische Prüfung und keinen Rücksprung außer `git revert` [C]. Jeder Commit auf `main` ist sofort produktiv.

## Deployment der Datenbank (heute)

Änderungen werden als Migration direkt im Live-Projekt angewendet (61 Migrationen seit 27.11.2026) [L]; die SQL-Dateien im Repo werden nur teilweise nachgezogen [C]. Empfohlen (Roadmap P1.1, P2.2): Schema-Dump im Repo, Migrationen zusätzlich als Dateien unter `supabase/migrations/`, größere Änderungen zuerst in einem Supabase-Branch.

## Deployment der Edge Functions

Über das Supabase-Dashboard („Via Editor“) oder Supabase-CLI. Nach Änderung prüfen, dass „Verify JWT“ für `push`, `kalender`, `training-erinnerung`, `admin-konto` aus bleibt, da sie selbst prüfen bzw. per Cron-Geheimnis aufgerufen werden [C][D]. Der deployte Code von `push` ist Version 37; ob er exakt dem Repo-Stand entspricht, wurde nicht verglichen [?].

## Grafikerstellung

Voraussetzungen: Python 3 mit `playwright`, Google Chrome unter `/usr/bin/google-chrome`, ffmpeg, Schriften Anton und Inter im System, optional Pillow [C]. In der Claude-Arbeitsumgebung vorhanden [T].

```
# alle Dateien aus claude/animation/ in einen Ordner legen; Logos als logos/<key>.png (aus Canva laut gegnerlogos.json)
python3 render_vorschau.py vorschau_stil2_vorlage.html daten.json vorschau.mp4 gegnerlogos.json logos
python3 render_ergebnis.py beitrag ergebnis_beitrag_vorlage.html Spieltag9 gegnerlogos.json logos   # 4 PNG
python3 render_ergebnis.py story  ergebnis_story_stil2_vorlage.html ergebnis.mp4 gegnerlogos.json logos
```

Für Ergebnisgrafiken muss vorher in beiden Ergebnisvorlagen das Array `M` sowie Saison/Spieltag, Datum und Intro-Text ersetzt werden [C]; Format siehe `claude/canva-vorlagen-social-media.md`. Fehlt eine Mannschaft am Spieltag, funktionieren die Vorlagen derzeit nicht (FEATURES.md).

## Wartung und Fehlersuche

| Symptom | Wo nachsehen |
|---|---|
| App-Fehler bei Mitgliedern | 🛡️ Admin → Fehlerprotokoll (Tabelle `fehler_log`, 90 Tage) |
| Push kommt nicht | Admin → Push-Protokoll (`push_log`), „Wer hat Push aktiviert“; Android: Akku-Einstellung „Nicht eingeschränkt“ (Hinweis nur in der Projektkopie der Anleitung) |
| Automatische Nachrichten fehlen | Admin → Automatik (Ampel aus `cron.job_run_details` und `automatik_lauf`) |
| Versehentlich gelöscht | Admin → Datensicherung → Sicherung zurückspielen (nicht für Mitglieder, Absagen, Trainingsumfrage, Spielorte) |
| Wer hat was geändert | Admin → Änderungsprotokoll (`aenderungen`, 12 Monate) |
| Supabase pausiert (Free-Plan) | Dashboard → Projekt wiederherstellen; in der Saison durch Cron-Jobs unwahrscheinlich [D] |
| Neuer Gegner ohne Logo | WebP 128 × 128 nach `icons/gegner/`, Muster in `js/design.js` (App) und `gegnerlogos.json` (Grafik) ergänzen |
| Saisonwechsel | Verwaltung → Verein → Checkliste „Saisonwechsel“ |

## Lokale Prüfungen ohne Änderung am Projekt

```
for f in js/*.js; do node --input-type=module --check < "$f"; done   # Syntax
node -e "import('./js/logic.js').then(L => console.log(L.saisonVon('2027-06-30')))"
```

Ein lokaler Testserver ist nicht nötig für Syntaxprüfungen; für Oberflächentests `python3 -m http.server` im Repo-Ordner, Anmeldung erfolgt dabei gegen die Live-Datenbank (Vorsicht: echte Daten).

## Zugänge (Bus-Faktor)

Nicht feststellbar, wer außer Daniel Admin-Zugriff auf GitHub-Organisation, Supabase-Projekt, TomTom-Konto und Canva hat [?]. Empfehlung: mindestens eine zweite Vertrauensperson aus dem Vorstand mit dokumentiertem Notfallzugang.
