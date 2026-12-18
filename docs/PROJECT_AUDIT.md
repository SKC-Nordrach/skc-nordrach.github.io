# Projekt-Audit SKC Nordrach

Stand: 18.12.2026, geprüfter Commit `0f89920` (App-Version v126, Branch `main`).
Art der Prüfung: reine Bestandsaufnahme. Es wurde kein Programmcode geändert, nichts committet und nichts in Supabase verändert.

## Grundlage und Kennzeichnung

Geprüft wurden das Repository `SKC-Nordrach/skc-nordrach.github.io` (136 Commits seit 27.11.2026), das Supabase-Projekt „SKC Nordrach“ (nur lesend: Tabellenliste, Policies, Funktionsdefinitionen, Cron-Jobs, Migrationsliste, Edge-Function-Liste, Security- und Performance-Advisor; Datenabfragen nur als Zählungen, keine personenbezogenen Inhalte) sowie die Dokumente im Claude-Projekt „SKC Nordrach“ (`claude/animation/*`, `claude/canva-vorlagen-social-media.md`, `claude/ANLEITUNG-Einrichtung.md`).

In allen Dokumenten unter `docs/` gelten diese Kennzeichnungen:

| Kürzel | Bedeutung |
|---|---|
| **[C]** | direkt im Code des Repositorys geprüft |
| **[L]** | live im Supabase-Projekt lesend geprüft |
| **[T]** | durch einen eigenen, nicht im Repo abgelegten Testlauf bestätigt |
| **[D]** | nur aus vorhandener Dokumentation übernommen, nicht im Code nachvollzogen |
| **[?]** | anhand von Repository und Datenbank nicht feststellbar |

Durchgeführte Prüfungen: Syntaxprüfung aller JS-Module mit Node 22 (fehlerfrei) [T]; Testlauf der Rechenlogik `js/logic.js` mit eigenen Testfällen (Saison, Fahrgeld ab Spieltag 4, Fehlwurf-Geld inkl. Auswechslung, Heim-/Auswärtsschnitt, Trainingstag, Umfrageschluss) [T]; Durchsuchen der gesamten Git-Historie nach versehentlich eingecheckten Geheimnissen (keine gefunden) [T]. Nicht durchgeführt: Rendern der Grafikvorlagen, Tests im Browser bzw. auf Geräten, Lasttests.

## Tatsächliche Projektstruktur

```
skc-nordrach.github.io/          (GitHub Pages, öffentlich)
├── index.html, manifest.webmanifest, sw.js      PWA-Hülle, Service Worker (Cache v126, Push)
├── css/app.css, css/fonts/                      ein Stylesheet (1 037 Zeilen), Anton + Inter lokal
├── icons/, icons/gegner/*.webp                  App-Icons, 35 Gegnerlogos (WebP)
├── js/app.js                                    gesamte Oberfläche (4 499 Zeilen, eine Datei)
├── js/logic.js                                  Rechenlogik (Schnitt, Fahrgeld, Training)
├── js/spielbericht.js, ligatabelle.js, ligaliste.js, historie.js   PDF-Parser kegel-sport.info
├── js/pdf.js, design.js, taktik.js, feste.js, config.js, supabase.js
├── supabase/01_schema.sql … 07_*.sql            SQL-Skripte (unvollständig, siehe DATABASE_OVERVIEW)
├── supabase/functions/{push,kalender,training-erinnerung,admin-konto,tabellen-abruf}/index.ts
└── ANLEITUNG.md                                 Einrichtung + Funktionsbeschreibung (262 Zeilen)

Claude-Projekt „SKC Nordrach“ (nicht im Git):
├── claude/animation/  HTML-Vorlagen, render_*.py, logos_inject.py, gegnerlogos.json, Logo als Base64
├── claude/canva-vorlagen-social-media.md
└── claude/ANLEITUNG-Einrichtung.md              Zweitkopie der ANLEITUNG.md, inzwischen abweichend
```

Nicht vorhanden [C]: `package.json`, Build-Schritt, automatisierte Tests, CI (`.github/`), Linter-Konfiguration, ein Ordner `animation` im Repository, Excel-Vorlagen, Canva-Dateien.

## Umsetzungsstand der Themenbereiche

| Bereich | Stand | Beleg |
|---|---|---|
| Vereins-App (PWA) | vollständig umgesetzt | [C][L] |
| Frontend | vollständig umgesetzt, Vanilla-JS ohne Framework | [C] |
| Backend/Supabase | umgesetzt; Schema im Repo aber nicht vollständig reproduzierbar | [C][L] |
| Authentifizierung, Freischaltung | vollständig umgesetzt (E-Mail/Passwort, Freischaltung durch Amtsträger) | [C][L] |
| Rollen und Rechte nach Vereinsämtern | umgesetzt, mit Lücke beim Schutz höherer Ämter | [C][L] |
| GitHub Pages Deployment | umgesetzt (Branch `main`, Root), ohne Pipeline | [C][D] |
| HTML-Vorlagen Social Media | umgesetzt, aber nur im Claude-Projekt, nicht versioniert | [C] |
| Python-Skripte Grafikerstellung | umgesetzt (Rendern), Datenübernahme manuell | [C] |
| Gegner- und Vereinslogos | umgesetzt, an zwei Stellen gepflegt, nicht deckungsgleich | [C] |
| Animierte Instagram-Storys | umgesetzt (Vorschau 7 s, Ergebnis ca. 19 s) | [C] |
| Spieltagsvorschau / Ergebnisbeitrag | umgesetzt, nur für genau 3 Mannschaften | [C] |
| Automatische Übernahme aus Spielbericht-PDF in Grafiken | nicht vorhanden (Parser existiert nur in der App) | [C] |
| Canva-Vorlagen | dokumentiert (Design-IDs), Inhalt nicht prüfbar | [D][?] |
| PDF-Verarbeitung (Import) | umgesetzt im Browser (pdf.js): Spielbericht, Tabelle, Liga- und Vereinsschnittliste | [C] |
| PDF-Erzeugung (Export) | umgesetzt (jsPDF): Schnittliste, Kasse, Aufstellung, Training, Termine, Saisonbericht | [C] |
| Trainingsauswertung als PDF | umgesetzt (vor/während/gesamt) | [C][T] |
| Excel | Export der Datensicherung (SheetJS) umgesetzt; kein Excel-Import | [C] |
| Tests und Qualitätssicherung | nicht vorhanden | [C] |

## Wichtigste Ergebnisse

1. Die App ist funktional sehr weit und deckt alle bekannten Vereinswünsche ab; die Rechenregeln (Fehlwurf-Geld 0,25 €, Fahrgeld ab Spieltag 4 in 2026/27, Heim-/Auswärts-/Gesamtschnitt ohne Auswechselspiele) sind im Code korrekt umgesetzt [C][T].
2. Sicherheit: Row Level Security ist auf allen 47 Tabellen aktiv [L], Geheimnisse liegen nicht im Repo [T]. Einzelne Rechte- und Datenschutzlücken sind im Sicherheitsbericht beschrieben, der bewusst nicht im öffentlichen Repository liegt (Roadmap P1.3–P1.5).
3. Wiederherstellbarkeit: Das Datenbankschema im Repo ist nicht vollständig. Mehrere live genutzte Tabellen und Funktionen existieren nur als Migration in Supabase. Fällt das Supabase-Projekt aus, lässt sich die Datenbank aus dem Repo nicht neu aufbauen; die Sicherungen liegen im selben Projekt.
4. Wartbarkeit: Die Oberfläche steckt in einer einzigen Datei mit 4 499 Zeilen, es gibt keine Tests; jede Änderung ist manuell zu prüfen.
5. Grafikautomatisierung: Rendern funktioniert per Skript, die Ergebnisdaten werden aber pro Spieltag von Hand (bzw. durch Claude) in die Vorlagen geschrieben. Vorlagen setzen genau drei Spiele voraus und kennen kein Unentschieden.

Details: ARCHITECTURE.md, DATABASE_OVERVIEW.md, FEATURES.md, DEVELOPMENT_ROADMAP.md, SETUP_AND_DEPLOYMENT.md. Der Sicherheitsbericht (SECURITY_AUDIT.md) liegt nur im Claude-Projekt „SKC Nordrach“, weil das Repository öffentlich ist.

## Dokumentation im Abgleich mit dem Code

| Dokument | Zustand |
|---|---|
| `ANLEITUNG.md` (Repo) | sehr ausführlich und inhaltlich weitgehend aktuell [C]. Veraltet: Schritt 7 nennt Repo `skc-nordrach-app` und Adresse `…github.io/skc-nordrach-app/`; Schritt 1 nennt Region Frankfurt, live ist `eu-north-1` [L]; „Das Cron-Geheimnis ist schon eingetragen“ trifft nicht zu (Platzhalter) [C]; Tabelle der Dateien nennt `05_training_tage.sql` nicht, das nur einen Kommentar enthält. |
| `claude/ANLEITUNG-Einrichtung.md` | Zweitkopie, enthält zusätzlich den Abschnitt „Push kommt verspätet (Android)“, der im Repo fehlt. Zwei Quellen für denselben Text. |
| `claude/canva-vorlagen-social-media.md` | aktuell zum Stand 15.12.2026; Kommentar in `render_vorschau.py` („grauer Kreis bleibt“) widerspricht inzwischen Vorlage und Doku. |
| Architektur, Datenbank, Rechte, Wartung | bisher nicht als eigene Dokumente vorhanden, nur verstreut in ANLEITUNG.md. |

## Offene Fragen

1. Was tun die nur live vorhandenen Edge Functions `ks-test` und `push-diagnose`? Werden sie noch gebraucht? [?]
2. Wie lauten die Auth-Einstellungen in Supabase (Mindestpasswortlänge, offene Registrierung, Rate-Limits)? Über die vorhandenen Werkzeuge nicht lesbar [?].
3. Gibt es eine Datenschutzerklärung bzw. ein Impressum außerhalb der App? In der App ist keins verlinkt [C].
4. Wer außer Daniel hat Zugriff auf GitHub-Organisation und Supabase-Projekt (Bus-Faktor)? [?]
5. Sollen die Grafikvorlagen ins Repository (z. B. Ordner `animation/`) übernommen werden?
6. Ist es gewollt, dass alle Mitglieder Geburtsdatum mit Jahrgang aller anderen sehen? Laut Doku ja [D]; Einwilligung der Mitglieder ist nicht feststellbar [?].
