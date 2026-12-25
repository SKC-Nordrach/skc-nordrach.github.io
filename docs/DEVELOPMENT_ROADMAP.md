# Entwicklungs-Roadmap

Stand: 18.12.2026. Grundlage: PROJECT_AUDIT, FEATURES und ein Sicherheitsbericht, der bewusst nicht im öffentlichen Repository liegt. Aufwand: klein (≤ ½ Tag), mittel (1–3 Tage), groß (> 3 Tage). Risiko = Risiko der Änderung selbst für den laufenden Betrieb.

Herkunft jeder Aufgabe: **[TE]** technische Empfehlung aus diesem Audit; **[VW]** bekannter Vereinswunsch laut Projektunterlagen. Neue fachliche Anforderungen wurden nicht erfunden; Erweiterungen in Priorität 3 und 4 sind Vorschläge, die der Verein erst bestätigen muss.

## Priorität 1 – Kritisch

| ID | Aufgabe | Aktueller Zustand | Verbesserungsvorschlag | Betroffen | Aufwand | Risiko | Abhängigkeiten |
|---|---|---|---|---|---|---|---|
| P1.1 [TE] | Schema vollständig ins Repo | `01_schema.sql` unvollständig, `training_tage`, `abwesenheit_eintragen`, `verfuegbarkeit_pruefen`, `regel_trainingstag`, Cron-Jobs fehlen | Schema-Dump (nur Struktur, ohne Daten) als `supabase/schema.sql` ablegen; alte Dateien als Historie markieren; Migrationsliste dokumentieren | `supabase/` | klein | sehr gering (nur lesend) | Supabase-CLI oder Dashboard-Export |
| P1.2 [TE] | Sicherung außerhalb von Supabase | Sicherungen im selben Projekt, Excel-Export nur manuell | monatlicher automatischer Export (z. B. GitHub Action mit `pg_dump` in privates Repo oder Speicher) oder feste Routine „Excel herunterladen“ mit Erinnerung | Cron, ggf. GitHub Actions | mittel | gering | P1.1; Entscheidung, wo Backups liegen dürfen (Datenschutz) |
| P1.3 [TE] | Rechte der Ämter nachschärfen | Befund im nicht öffentlichen Sicherheitsbericht | Policies und Trigger der Mitgliederverwaltung anpassen, App-Knöpfe entsprechend | `profiles`-Policies, `profil_schutz`, `app.js` (Mitgliederverwaltung) | klein | mittel (Rechtelogik) – erst in Supabase-Branch testen | P1.1 |
| P1.4 [TE] | Zugriff auf Datensicherungen einschränken | Befund im nicht öffentlichen Sicherheitsbericht | Leserechte und Umfang der Sicherungen anpassen | `sicherungen`-Policy, `sicherung_anlegen`, `app.js` | klein | gering | – |
| P1.5 [TE] | Registrierung und Freischaltung absichern | Befund im nicht öffentlichen Sicherheitsbericht | Ablauf der Profilverknüpfung bei der Freischaltung überarbeiten | `neues_profil`, Freigabe-Ansicht in `app.js` | mittel | mittel | P1.3 |
| P1.6 [TE] | Grafiken: Unentschieden und spielfreie Mannschaft | Vorlagen zeigen 4:4 als NIEDERLAGE; Abbruch bei weniger als 3 Spielen | Chip „UNENTSCHIEDEN“, Kartenanzahl dynamisch | `claude/animation/*.html` | klein | gering (separat von der App) | – |

## Priorität 2 – Wichtig

| ID | Aufgabe | Aktueller Zustand | Verbesserungsvorschlag | Betroffen | Aufwand | Risiko | Abhängigkeiten |
|---|---|---|---|---|---|---|---|
| P2.1 [TE] | Automatische Tests der Rechenlogik | keine Tests; `logic.js` ist bereits testbar | `node --test` mit Fällen für Schnitt, Fehlwurf-Geld, Fahrgeld, Hin/Rückrunde, Trainingstag, Spielbericht-Parser mit Beispiel-PDFs | neuer Ordner `tests/` | klein–mittel | keins | Beispiel-PDFs (anonymisiert) |
| P2.2 [TE] | Prüf-Workflow vor Veröffentlichung | Änderungen direkt auf `main` = sofort live | GitHub Action: Syntaxprüfung + Tests bei jedem Push; Änderungen über Branch und Pull Request | `.github/workflows/` | klein | keins | P2.1 |
| P2.3 [TE] | Bibliotheken lokal statt CDN | pdf.js, jsPDF, SheetJS von Fremd-CDNs | Dateien in `js/vendor/` mit fester Version, CSP-Meta-Tag | `index.html`, `pdf.js`, `app.js`, `sw.js` | klein | gering (PDF-Funktionen danach testen) | – |
| P2.4 [TE] | Hin-/Rückrunde robust | Grenze aus höchstem importiertem Spieltag | feste Spieltagszahl je Mannschaft und Saison (Einstellung) oder Prüfung „Spielplan unvollständig“ mit Warnung | `logic.js: rundeVon`, Admin-Einstellungen | klein | gering | P2.1 |
| P2.5 [TE] | Ausgezahlte Beträge festschreiben (erledigt mit v164) | Haken speichert keinen Betrag | beim Abhaken Betrag mitspeichern, Abweichung später anzeigen | `kasse_status` (Spalte), `app.js` Kasse | mittel | mittel (Kasse) | P1.1 |
| P2.6 [TE] | Umfrageschluss in der Datenbank | Schluss Di 20 Uhr nur in der Oberfläche | Insert-Policy um Zeitprüfung ergänzen | `training`-Policy | klein | gering | P1.1 |
| P2.7 [TE] | Grafik-Pipeline: Daten aus PDF | Daten werden je Spieltag von Hand in die Vorlagen geschrieben | Node-Skript nutzt `js/spielbericht.js` und erzeugt eine JSON-Datei; Vorlagen lesen Daten wie die Vorschau aus `/*DATA*/`; ein Datensatz für Beitrag und Story | `claude/animation/`, `js/spielbericht.js` | mittel | gering | P2.8 |
| P2.8 [TE] | Grafik-Dateien versionieren | nur im Claude-Projekt | Ordner `animation/` im Repo (ohne Logo-Rohdaten, falls Rechte unklar), `requirements.txt`, README | Repo | klein | keins | Entscheidung Daniel |
| P2.9 [TE] | Eine Logo-Liste | App (`design.js`, 35) und Grafik (`gegnerlogos.json`, 37) getrennt | gemeinsame JSON-Datei als Quelle, Logos als Dateien im Repo; fehlende zwei Logos in der App ergänzen | `js/design.js`, `icons/gegner/`, `gegnerlogos.json` | klein | gering | P2.8 |
| P2.10 [TE] | Dokumentation zusammenführen | ANLEITUNG im Repo und im Claude-Projekt weichen ab; Schritt 7 und Region veraltet | eine Quelle (Repo), Projektkopie ersetzen; Fehler korrigieren | `ANLEITUNG.md`, Projekt-Doc | klein | keins | – |
| P2.11 [TE] | Datenschutzhinweis | keiner in der App (Entwurf im Claude-Projekt, zurückgestellt) | Seite „Datenschutz“ im Profil, Inhalt mit Verein abstimmen | `app.js` | klein | keins | Entscheidung Vorstand |
| P2.12 [TE] | Unbekannte Edge Functions klären | `ks-test`, `push-diagnose` live, nicht im Repo | Code sichern oder Funktionen löschen; `tabellen-abruf` ggf. entfernen | Supabase | klein | gering | Rückfrage Daniel |
| P2.13 [TE] | Leaked-Password-Protection, `absage_melden` für anon sperren | Advisor-Warnungen | Einstellung aktivieren (falls Tarif erlaubt), `revoke execute … from anon` | Supabase | klein | gering | – |

## Priorität 3 – Erweiterungen

| ID | Aufgabe | Zustand | Vorschlag | Aufwand | Risiko | Abhängigkeiten |
|---|---|---|---|---|---|---|
| P3.1 [VW] | App Store / Play Store | Überlegung von Daniel | zuerst prüfen, ob PWA reicht; sonst Hülle (z. B. Capacitor/TWA). Kosten: Apple-Entwicklerkonto jährlich, Google einmalig (aktuelle Preise vor Entscheidung prüfen) | groß | mittel | P2.2 |
| P3.2 [VW] | Nutzung durch andere Vereine | Überlegung von Daniel | Vereinsdaten (Name, Mannschaften, Ligen, Treffpunkt, Koordinaten, Shop, Farben) in Konfiguration bzw. Tabelle auslagern; je Verein eigenes Supabase-Projekt. Datenschutz- und Supportfragen vorher klären | groß | hoch | P1.1, P2.1, P2.2, Modularisierung P3.3 |
| P3.3 [TE] | `app.js` in Module aufteilen | 4 499 Zeilen in einer Datei | schrittweise je Reiter ein Modul, gemeinsame Datenschicht | groß | mittel | P2.1, P2.2 |
| P3.4 [TE] | Offline-Schreiben | Schreiben nur online | Warteschlange für Absagen/Trainingseintrag mit späterem Senden | mittel | mittel | P3.3 |
| P3.5 [VW] | Storys direkt in Canva | „Idee für später“ | erst nach P2.7, wenn das Datenformat steht | mittel | gering | P2.7 |

## Priorität 4 – Komfort

| ID | Aufgabe | Vorschlag | Aufwand | Risiko |
|---|---|---|---|---|
| P4.1 [TE] | Barrierefreiheit | `prefers-reduced-motion`, Fokus-Rahmen überall, Alternativtexte für Logos, Kontrastprüfung Orange auf Weiß | klein | gering |
| P4.2 [TE] | Toter Code in Vorlagen | Stil 1 und 3 aus den Story-Vorlagen entfernen, Schriften einbetten | klein | gering |
| P4.3 [TE] | Versionsnummer automatisch | `?v=` und Cache-Name aus einer Stelle erzeugen | klein | gering |
| P4.4 [TE] | Abfahrtsformel zentral | dreifach implementiert (App, Push, Kalender) | klein | gering |
| P4.5 [TE] | Ungenutzte Indizes und Tabellen | `hallen_notizen`, `bericht_pdfs`, 14 ungenutzte Indizes prüfen | klein | gering |
| P4.6 [TE] | Veraltete Daten kennzeichnen | Hinweis „Stand von …“, wenn aus Gerätecache geladen | klein | gering |

## Erledigt (Stand 18.12.2026)

P1.1 Schema im Repo (PR #2). P1.3, P1.4, P1.5 Rechte und Freigabe (live, PR #2 und #4, App-Version 127). P2.1 und P2.2 Tests und automatische Prüfung (PR #3). P2.13 teilweise: `absage_melden` nicht mehr für `anon` ausführbar. P1.2 monatliche Sicherung außerhalb von Supabase als JSON-Datei in Google Drive (geplante Aufgabe, ab 18.12.2026; Speicherort vom Vorstand noch zu bestätigen). P1.6 Grafiken mit Unentschieden und spielfreier Mannschaft (Claude-Projekt). P2.3 Bibliotheken lokal in `js/vendor/` (PR #6, App-Version 128; ohne CSP). P2.4 entfällt: Die Spieltage im Spielplan sind laut Daniel vollständig, die Hinrunden-Grenze stimmt so (PR #7 geschlossen).

Teil von P2.11: Geburtstage nur mit Einwilligung des Mitglieds (Tabelle `geburtstage`, einmalige Abfrage in der App) und Hinweis gegen Gesundheitsangaben bei Absagegründen (PR #8, App-Version 129). Der eigentliche Datenschutzhinweis ist zurückgestellt. P2.10 Anleitung zusammengeführt: `ANLEITUNG.md` im Repository ist die einzige Quelle, die Projektkopie verweist nur noch darauf (PR #10). P2.5 (Beträge beim Abhaken festschreiben) nach Vergleichsbild vom Verein abgelehnt, die Kasse bleibt wie sie ist. P4.3 Versionsnummer: `node tools/version.mjs` erhöht alle drei Stellen, ein Test prüft, dass sie gleich sind. P4.5: leere Tabellen `hallen_notizen` und `bericht_pdfs` gelöscht, `tabellen-abruf` aus dem Repository entfernt; die 15 unbenutzten Indizes bleiben, weil sie fast alle Fremdschlüssel abdecken und bei den kleinen Tabellen nichts kosten. P4.2: Die Story-Vorlagen enthalten keinen Code für Stil 1 und 3 mehr; die Schriften Anton und Inter sind jetzt eingebettet (`schriften_b64.json` im Claude-Projekt, gleiche Dateien wie `css/fonts`), damit das Rendern nicht von installierten Schriften abhängt. P2.6: Umfrageschluss auch in der Datenbank (Funktion `training_umfrage_offen`, live seit 18.12.2026). P4.4 anders gelöst: Die Formel bleibt in App, Push- und Kalender-Funktion, weil die Serverfunktionen getrennt veröffentlicht werden; `tests/abfahrt.test.mjs` prüft, dass alle drei gleich rechnen (auch am Tag der Zeitumstellung). Der Stau-Hinweis in der Push-Funktion rechnet die neue Abfahrt noch einmal inline nach derselben Formel. P2.9: `icons/gegner/logos.json` ist die gemeinsame Logo-Liste (Dateiname, Suchmuster, Canva-Asset); `tests/logos.test.mjs` hält `js/design.js` gleich und prüft die Bilddateien. Scherzheim/Helmlingen und RW Bühl sind in der App ergänzt (Version 130). Die Grafik-Vorlagen lesen weiter `gegnerlogos.json` im Claude-Projekt, eine Kopie dieser Liste. P4.1: Orange im Balken #F26010 (Weiß darauf 3,3 : 1 statt 2,9 : 1), Text-Orange #B03F00 (Abzeichen 4,8 : 1), „Bewegung reduzieren“ wird beachtet (Version 131). Beschriftungen der Kopfknöpfe und Alternativtexte der Logos waren schon in Ordnung. P4.6: Hinweis „Kein Netz · Stand …“, wenn der Service Worker nach 5 s gespeicherte Daten liefert (Uhrzeit im Header `x-skc-stand`, Nachricht an die App), Version 132.

## Empfohlene Reihenfolge

1. P1.1 Schema ins Repo und P1.2 externe Sicherung – kein Eingriff in die App, schafft die Grundlage für alles Weitere.
2. P2.1/P2.2 Tests und Prüf-Workflow, damit spätere Rechte- und Rechenänderungen abgesichert sind.
3. P1.3–P1.5 Rechte- und Datenschutzkorrekturen in einem Supabase-Branch, dann live.
4. Grafik: P1.6, P2.8, P2.9, P2.7.
5. Danach Erweiterungen nach Entscheidung des Vereins.
