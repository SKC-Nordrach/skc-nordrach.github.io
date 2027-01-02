# Funktionsübersicht

Stand: 18.12.2026, v126. Kennzeichnung wie in PROJECT_AUDIT.md. Status: **fertig** = im Code vollständig vorhanden und plausibel; **teilweise** = vorhanden mit Lücken; **vorbereitet** = Struktur da, Funktion nicht aktiv; **geplant** = nur dokumentiert; **fehlt** = nicht vorhanden. „Fertig“ heißt nicht „auf Geräten getestet“; Gerätetests wurden in diesem Audit nicht durchgeführt.

## Vereins-App

| # | Funktion | Status | Befund |
|---|---|---|---|
| 1 | Login und Benutzerverwaltung | fertig | E-Mail/Passwort (min. 8 Zeichen im Formular), Registrierung offen, Freischaltung durch Amtsträger, erstes Konto wird Admin, Passwort-Reset nur durch Admin über Edge Function `admin-konto` mit Zwangs-Passwortwechsel [C]. „Passwort vergessen“ zeigt ohne SMTP nur den Kontakt (Vorstand oder `KONTAKT_MAIL`) [C]. Namensabgleich mit Spielberichten bei der Freigabe [C]. Spieler ohne Konto als Platzhalter, Verknüpfung bei Registrierung mit identischem Namen [C]. |
| 2 | Spielerprofile | fertig | Name, Stammmannschaft, aktiv/passiv, Amt, Admin, Geburtstag (für andere nur mit Einwilligung, seit v129), Eintritt, Bestleistung, fester Trainingsplatz, Push-Auswahl [C][L]. |
| 3 | Schnittliste Heim/Auswärts/Gesamt | fertig | `logic.js: schnittliste()`; Auswechselspiele zählen nicht, außer „ab Wurf 1“; Trend und Platzveränderung zum Vorwochenende; Kompakt/Alle Werte; PDF [C][T]. Zuordnung zu Mitgliedern über Namenstext (aktuell 19/19 passend) [L]. |
| 4 | Aufstellungen | fertig | Positionen 1–6 + Ersatz, Notiz je Position, Vorschlag nach Zusagen, Speichern atomar per RPC, PDF, Push an Aufgestellte, Taktik-Rechner für Auswärtsspiele [C]. |
| 5 | News und Vereinsinformationen | fertig | Nachrichten, Reaktionen, Abstimmungen mit Enddatum/Mehrfachwahl, Hinweisbanner, Ergebnis- und Bestleistungs-News automatisch [C]. |
| 6 | Arbeitseinsatz und Diensteinteilung | fertig | Einsätze mit Mitgliedern und externen Helfern, Vorlagen, PDF mit freien Zeilen, Push an Eingeteilte [C]. Live noch nie benutzt (0 Einsätze) [L]. |
| 7 | Fahrgeld | fertig | km einfach × 2 × 0,20 €, nur Auswärtsspiele, nur eingetragene Fahrer, getrennt nach Hin-/Rückrunde mit Ausgezahlt-Haken und PDF [C][T]. Siehe Rechenhinweise unten. |
| 8 | Fehlwurf-Geld 0,25 € | fertig | je Fehlwurf aller Spiele inkl. Auswechselspiele, getrennt ausgewiesen; Erinnerungs-Push an offene Beträge; Bezahlt-Haken [C][T]. |
| 9 | Saisonberechnung, Fahrgeld ab Spieltag 4 | fertig | Saison 1.7.–30.6.; Regeln je Saison (`config.js` + Admin-Einstellung `regeln`): 2026/27 ab Spieltag 4, ab 2027/28 ab Spieltag 1 [C][T]. |
| 10 | Trainingsumfrage Dienstag, 4 Plätze je Uhrzeit | fertig | 17/18/19/20 Uhr, max. 4, eine Uhrzeit pro Person, Sperre in der Datenbank (Trigger mit Advisory-Lock), Verlegen/Ausfall, feste Plätze, Push Sonntag 12 Uhr [C][L][T]. Hinweis: Umfrageschluss Dienstag 20 Uhr gilt nur in der Oberfläche; die Datenbank nimmt Einträge für den Trainingstag bis Sonntag 12 Uhr an [L]. |
| 11 | Trainingsauswertung als PDF | fertig | vor der Runde / während der Runde / gesamt, neue Zählung ab 1. Juli, Top-5 nur für Amtsträger [C][T]. |
| 12 | Rollen und Rechte nach Vereinsämtern | teilweise | Ämter und drei Rechtestufen wie gewünscht umgesetzt [C][L]. Nachbesserungsbedarf laut nicht öffentlichem Sicherheitsbericht (Roadmap P1.3). |
| 13 | Mobile Darstellung | fertig, ungetestet | Mobile-first-CSS, 5 Media-Queries, Dunkelmodus, Schriftgröße wählbar [C]. Gerätetests nicht durchgeführt [?]. |
| 14 | PWA und Installation | fertig | Manifest mit maskable Icon, Service Worker, Update-Banner, Web Push inkl. iOS-Hinweis [C]. |
| 15 | Fehlerbehandlung und Datenaktualisierung | teilweise | globales Fehlerprotokoll, Netzabbruch-Erkennung beim Speichern, Rückfall auf zuletzt geladene Daten nach 5 s [C]. Keine Offline-Warteschlange für Schreibvorgänge; gespeicherte Daten tragen den Hinweis „Kein Netz, Stand …“ [C]. |
| 16 | Auswärts-Ticker von Hand (v199) | fertig | Aufgestellte und Sportleitung melden je Durchgang zwei Paare (Kegel, Mannschaftspunkt) über `auswaerts_melden`; Anzeige über die Tabelle `liveticker` mit `hand: true`, Abfrage bei reinen Auswärtstagen einmal je Minute; der Spielbericht ersetzt die Meldung. |
| 17 | Gegner-Vorschau (v199) | fertig | `logic.js: gegnerVorschau()`; Tabellenplatz und letzte Ergebnisse aus `liga_tabellen`, Spieler aus `liga_spieler`, beim Spiel im aufklappbaren Abschnitt. |
| 18 | Punktesammler (v199) | fertig | `logic.js: punkteListe()`; Satz- und Mannschaftspunkte je Spieler (`ergebnisse.sp`, `ergebnisse.mp`) aus dem Spielbericht, bei Auswechslung ohne Mannschaftspunkt. |
| 19 | Saisonziele (v199) | fertig | Tabelle `ziele`, bis zu drei je Saison (Schnitt, Trainings, Fehlwürfe), nur für die Person selbst lesbar; Anzeige in „Dein Jahr“. |
| 20 | Wünsche an die App (v199) | fertig | Tabellen `wuensche` und `wunsch_stimmen`; alle Mitglieder lesen mit Namen und stimmen zu, Stand und Antwort setzt nur der Admin. Unbeantwortete Wünsche stehen bei ihm unter „Zu erledigen“ (v204). |
| 21 | Liga-Rangliste (v200) | fertig | `logic.js: ligaRangliste()`; alle Spieler einer Liga aus `liga_spieler` nach Schnitt, gesamt, daheim, auswärts; Platz ab 3 Spielen (Teilwertung ab 2). |
| 22 | Spieler des Spieltags (v200) | fertig | `logic.js: spielerDesSpieltags()`; ohne Abstimmung, größter Abstand zum eigenen Schnitt vor dem Spieltag, ab drei gewerteten Spielen; im Rückblick auf der Startseite. |
| 23 | Hinspiel in der Aufstellung (v200) | fertig | Gibt es ein Hinspiel, stehen je Aufgestelltem Ergebnis, Satzpunkte und Mannschaftspunkt von damals statt der letzten drei Ergebnisse. |
| 24 | Bahnen (v200) | fertig | `logic.js: bahnSaetze()`, `bahnWerte()`; Volle und Abräumen je Bahn aus Trainingsdurchgängen mit Startbahn, Anzeige ab fünf Sätzen je Bahn; Sätze je Durchgang merkt sich das Gerät. |
| 25 | Saisonbericht mit neuen Auswertungen (v203) | fertig | `app.js: jhvBericht()`; dazu Spieler der Spieltage (`logic.js: spieltagsSieger()`), Punktesammler, Plätze in der Liga, Trainings-Duelle (`duell.js: duellRang()`), Neuner in Folge, Hänger je Bahn; Kapitel ohne Daten fehlen. |

Weitere vorhandene Funktionen [C]: Abwesenheiten, Absage nur mit Grund (Grund nur für Betroffene und Sportleitung, Hinweis gegen Gesundheitsangaben), Absage-Alarm, Mitfahrbörse, Stau-Hinweis (TomTom), Spieltags-Ansage mit Wetter, Kalender-Abo (iCal), Vereinstermine mit Zusagen, Geburtstage/Jubiläen, Tippspiel, Ligatabellen mit Formkurve und Saisonverlauf, Historie ab 2018/19, Spielervergleich, „Dein Jahr“, Saisonbericht-PDF, Aufgaben, Bahnmeldungen, Material, Saisonwechsel-Checkliste, Admin-Bereich (Push-Protokoll, Automatik-Ampel, Änderungsprotokoll, Sicherung zurückspielen, Ansicht als Mitglied), wöchentliche Datensicherung mit Excel-Export.

Liveticker (v148): Bei Heimspielen liest ein Programm am Streaming-PC die Anzeigetafeln und meldet den Zwischenstand über `liveticker_melden()`. Die App zeigt ihn auf der Startseite, unter Spiele und auf der Spielseite, bis der Spielbericht da ist, und fragt alle 20 Sekunden nach (nur im Zeitfenster eines Heimspiels). Ohne neue Meldung seit 5 Minuten steht dort „Zwischenstand“ statt „Live“. Unter den laufenden Duellen stehen die einzelnen Würfe der Nordracher im laufenden Satz (v161, Feld `wf` im gemeldeten Stand), live für alle Mitglieder und ohne Freigabe; Würfe der Gäste werden nicht übertragen. Namen lassen sich während des Spiels zuordnen (v175, Karte „Wer spielt gerade?“ beim Spiel; im Training dieselbe Karte unter Training → Live, Tabelle `training_live`, mit Volle, Abräumen, Gesamt, Restzeit und geschätztem Ende). Geschwindigkeit der Kugel (v183): Das Programm am Streaming-PC misst jeden Wurf per Kamera, von der Vorderkante bis zum Einschlag. Im gemeldeten Stand steht je Spieler der Durchschnitt (`kmh`), im Training dazu der letzte Wurf (`kmh1`), in `wurf_details` je Wurf `kmh`. Fehlt ein Wert, war der Wurf nicht zu messen oder das Programm ist älter; dann zeigt die App nichts bzw. einen Strich. Code: `js/liveticker.js` und Abschnitt „Liveticker“ in `js/app.js`.

Lied für die Probewürfe (v179, seit v187 nur der Name): Beim Heimspiel trägt jeder Eingeteilte oder Stammspieler den Namen seines Liedes ein, ohne Link (Tabelle `lieder`, ein Lied je Mitglied, gilt bis zum Ändern). Wer auf Platz 1 bis 6 für das nächste Heimspiel steht, wird auf der Startseite je Spieltag einmal gefragt und kann es dort gleich eintragen; die Antwort steht in `lieder.gefragt` und gilt damit auf allen Geräten. Die Lieder stehen in der Aufstellung, während des Livetickers als Liste nach Durchgang; der Streaming-PC holt sie mit seinem Code über `liveticker_lieder()`. Code: Abschnitt „Eigenes Lied“ in `js/app.js`.

Aufstellung im Liveticker (PC-Fassung 8): Am Streaming-PC kommt die Aufstellung von Nordrach auf Knopfdruck aus der App (`liveticker_aufstellung()`), die Gäste kommen aus einer Liste am PC. Namen lassen sich tauschen, Auswechslungen im Spiel eintragen (höchstens zwei je Mannschaft). Passnummern, Altersklassen und Spielplan für den Excel-Spielbericht holt der PC selbst (`liveticker_verband()`).

Bestleistungen im Liveticker (PC-Fassung 5): Am Fernseher steht beim Namen „Best 588“, im Spiel bei beiden Mannschaften, im Training bei eigenen Spielern. Eigene Werte kommen aus Ligaspielen (`liveticker_bestwerte()`), die der Gäste aus den Schnittlisten des Verbands seit 2018/19 (Tabelle `gegner_bestwerte`, Abruf nur mit dem Code des Streaming-PCs über `liveticker_gaeste()`, nur für den Gast eines Heimspiels). Übertrifft ein Gast seinen Wert, kommt die Einblendung „Bestleistung seit 2018“, ab 5 Ligaspielen und nur, wenn die Liste höchstens 21 Tage alt ist. Die Werte selbst gehören nie in dieses Repository.

Wurfauswertung (v151): Dasselbe Programm liest auch im Training jeden Wurf mit und meldet Durchgänge über `wurf_melden()`. Unter Training ordnet jedes Mitglied sie einem Namen zu, auch für andere; daraus entsteht das Trainingsergebnis (nur bei 120 Wurf, ohne Doppelzählung). Unter Training → Ergebnisse (bis v174 im Reiter „Würfe“) steht nach dem Schnitt jeder Wurf eines Durchgangs, darunter Neuner, Gasse und Abräumen, für die Person selbst, den Admin (Erkennungsfehler prüfen) und nach Freigabe durch die Person für alle Mitglieder (v152, `wurf_freigaben`, Auswahl „Würfe von“). Videos bleiben am Streaming-PC. Code: `js/wurfauswertung.js` (gemeinsam mit dem Programm) und Abschnitt „Würfe von der Kegelbahn“ in `js/app.js`. Meiste Neuner in Folge (v154): eigener Bestwert unter „Meine Ergebnisse“, Liste aller Mitglieder unter Statistik, Mehr, Historie, Bestenliste; gezählt innerhalb einer Bahn, auch im Abräumen auf das volle Bild. Beim Heimspiel (v156): „Würfe ansehen“ auf der Spielseite und beim Spielbericht führt zu den Würfen, Durchgänge ohne Namen lassen sich dort und unter Training → Live auch für Wettkämpfe zuordnen; das Programm meldet dafür das Spiel mit (`spiel_id`). Seit v185 klappt jede Zeile bei Gasse und Abräumen auf und erklärt im Bild, was die Zahl bedeutet. Wer noch keine Würfe hat, sieht dieselbe Erklärung ohne Zahlen (v186). Admins löschen Durchgänge ohne Namen unter „Wer hat das gespielt?“ (v189, `wurf_loeschen()`); der Streaming-PC legt sie nicht wieder an.

Spiel als PDF (v163): Nach einem Heimspiel meldet das Programm beide Mannschaften mit allen Sätzen und Würfen über `spiel_protokoll_melden()`. Auf der Spielseite und beim Spielbericht erstellt jedes Mitglied daraus den Spielbericht und die Wurfliste (Mannschaft oder einzelner Spieler, auch vom Gegner). Code: `spielPdf` in `js/pdf.js` (gemeinsam mit dem Programm) und `spielPdfKarte` in `js/app.js`.

Pokal (v171): Pokalspiele (Tabelle `pokalspiele`) legen Vorstände und Sportwarte an. Das Programm am Streaming-PC wertet bis zu vier Mannschaften mit je vier Spielern und meldet den Stand über `pokal_melden()`. Die App zeigt Rangliste, laufenden Durchgang und fertige Durchgänge und fragt alle 20 Sekunden nach (3 Stunden vor bis 12 Stunden nach Beginn). Der Probe-Pokal für den Admin läuft ohne Datenbank im Browser. Code: `js/pokal.js`, `pokalSeite` in `js/app.js`. Seit v172 gehört jedes Pokalspiel zu Mannschaft 1, 2 oder (Finale) beiden, mit bis zu drei Gegnern samt Liga; `pokalStart()` wählt höchstens zwei Pokalspiele für den Kopf der Startseite.

Admin-Bereich (v177): Nachrichten lassen sich bearbeiten und planen (`news.geplant`, Cron-Job `nachricht-geplant`, Push-Typ `news_geplant`), geänderte Spiele auf Rückfrage an die Mannschaft melden (Push-Art `spielaenderung`), fehlende Spielberichte stehen unter „Zu erledigen“, Treffpunkte und Links ändert der Admin selbst (`einstellungen`, Schlüssel `orte`, Vorgaben in `js/config.js`).

Aufbau der Seiten (v215): Auf der Startseite wird eine offene Abstimmung direkt unter „Wartet auf deine Antwort“ beantwortet; der Zwischenstand steht erst nach der eigenen Stimme oder nach Antippen unter „Neues aus dem Verein“. Der Homepage-Knopf steht neben dem Vereinsnamen. Statistik → Mehr hat drei Gruppen. Verein zeigt vier Kacheln, darunter „Mehr“ mit den Sammelseiten „Kegelbahn“ (Problem melden, Hänger, Material) und „Hilfe und Neues“ (Anleitung, Datenschutz, App teilen, Was ist neu?, Wünsche). Der Vorstandsbereich hat statt „Verwalten“ die Gruppen Spielbetrieb, Mitglieder und Kasse, Kegelstüble und Homepage. Feste Begriffe: „Kegel“ (nicht „Holz“), „Unentschieden“ (nicht „Remis“), Statistik-Reiter „Schnitt“.

Neues aus dem Kegelstüble (v216): Die Pächterin schreibt im Bereich „Kegelstüble“, Reiter „Homepage“, kurze Meldungen mit Ablaufdatum (Tabelle `kegelstueble_neues`, schreiben nur über `kegelstueble_neues_speichern()`, höchstens drei gleichzeitig). Mitglieder sehen sie unter Verein, Besucher auf der Homepage. Push auf Wunsch, höchstens einmal am Tag, über die Edge Function `kontakt-push` (Art `kegelstueble`, abschaltbar). „Mitglied werden“ auf der Homepage legt über `interesse_senden()` eine Anfrage bei `kontakt_anfragen` ab; im Feld `email` kann dann eine Telefonnummer stehen.

Hilfe je Seite (v217): Der Knopf „Hilfe“ oben rechts öffnet ein Blatt mit höchstens vier kurzen Sätzen zur offenen Seite, Amtsträger bekommen teils einen Satz mehr. Texte in `js/hilfe.js`; wer einen Knopf umbenennt, passt sie dort an. Ohne Knopf: Startseite, Absage, Admin-Bereich und reine Erklärseiten (`OHNE_HILFE`). `tests/hilfe.test.mjs` meldet neue Seiten ohne Text.

Ohne Netz lesbar (v218): Spiele mit Treffpunkt und Aufstellung, Ergebnislisten, Tabelle, Schnittliste, Training (diese und nächste Woche) und Termine liegen immer auf dem Handy. Oben steht „Kein Netz, Stand …“, Knopf „Neu laden“; Knöpfe zum Eintragen sind blass und melden „Kein Netz. Das wurde nicht gespeichert.“. Alles Übrige (z. B. Mein Konto, einzelner Spielbericht, Dein Jahr) ist ohne Netz nur da, wenn es kürzlich geöffnet wurde, sonst steht dort „Diese Seite braucht Netz“. Kommt das Netz zurück, lädt die Seite von selbst, außer es wird gerade etwas ausgefüllt.

„Neu in der App“ steht höchstens einmal am Tag auf der Startseite: beim ersten Öffnen, bis zum Neustart der App; ungelesen am nächsten Tag wieder.

Ehrungen (v219): Verein → Vorstand, runde Vereinsjahre je Kalenderjahr mit Haken „Urkunde da“ und „Überreicht“ (Tabelle `ehrungen`, nur `ist_vorstand()`), Nachzügler, fehlende Eintrittsdaten, PDF. Ergebnis als Bild (v220): Knopf im Spielbericht und in „Dein Jahr“, Bild entsteht im Handy (`js/teilbild.js`). Trainingsverlauf (v221): zwölf Wochen unter Training → Ergebnisse, nur für einen selbst (`js/verlauf.js`). Saisonwechsel (v222): eigene Seite beim Vorstand, acht Punkte mit Knopf zur Stelle.

Entfernt am 18.12.2026: der frühere automatische Abruf von kegel-sport.info (Funktion `tabellen-abruf` aus dem Repository, Tabelle `bericht_pdfs`) und die nie genutzte Tabelle `hallen_notizen`. Die Funktion `tabellen-abruf` ist in Supabase noch angelegt und wird nicht mehr aufgerufen.
Nicht vorhanden: Datenschutzhinweis/Impressum in der App, Mehrvereinsfähigkeit, Excel-Import, Offline-Schreiben, automatisierte Tests.

## Rechenhinweise (geprüft)

Fehlwurf-Geld: Summe Fehlwürfe × Satz der jeweiligen Saison; Auswechselspiele werden bahngenau aufgeteilt, wenn der Wechsel auf einem Bahnwechsel liegt, sonst hälftig mit Warnung zur Handkorrektur [C]. Testfall 6 + 3 Fehlwürfe → 1,50 € + 0,75 € [T].

Fahrgeld: Testfall 8 Auswärtsfahrten (Spieltage 1, 2, 3, 4, 5, 9, 10, 18) à 25,4 km einfach in 2026/27 → 5 zählen, 50,80 € [T]; dieselben Fahrten in 2027/28 → alle 8 [T].

Auffälligkeiten:
1. Hin-/Rückrunde wird aus dem höchsten Spieltag im importierten Spielplan berechnet (`rundeVon`). Ist der Spielplan einer Mannschaft unvollständig (z. B. nur Hinrunde importiert), verschiebt sich die Grenze; Testfall: nur Spieltage 1–9 vorhanden → Spieltag 6 wird als Rückrunde gewertet [T]. Aktuell sind alle Spielpläne vollständig (max. Spieltag 18 je Mannschaft) [L].
2. Beträge werden bei jedem Aufruf neu berechnet; der Bezahlt-Haken speichert seit v164 den Betrag, was danach dazukommt, ist wieder offen.
3. Der Admin kann die Geldregeln in der App ändern; wird dort eine Liste ohne frühere Saison gespeichert, gilt für frühere Saisons die erste vorhandene Regel (`geldRegel`, Rückfall `GELD[0]`) [C].
4. Abfahrt = Anpfiff − 60 min − Fahrtzeit, abgerundet auf 15 min; gleiche Formel in App, Push und Kalender (dreifach implementiert) [C].

## Grafikautomatisierung

Ort: ausschließlich Claude-Projekt `claude/animation/` [C]; der im Auftrag genannte Ordner „animation“ existiert im Git-Repository nicht.

| Baustein | Status | Befund |
|---|---|---|
| Spieltagsvorschau (Story, MP4 7 s + PNG) | fertig | `vorschau_stil2_vorlage.html` + `render_vorschau.py`, Daten als JSON (Beispiel Spieltag 9) [C] |
| Titel-Intro (Stil 2) | fertig | in allen Story-Vorlagen fest eingestellt (`STYLE=2`); Stile 1 und 3 als toter Code enthalten [C] |
| Animierte Ergebnis-Story (ca. 19,3 s) | fertig | `ergebnis_story_stil2_vorlage.html`, Übersicht + je Mannschaft eine Seite mit allen Duellen [C] |
| Instagram-Beitrag (4 PNG, 1080 × 1350) | fertig | `ergebnis_beitrag_vorlage.html` [C]; laut Canva-Doku ist die Canva-Post-Vorlage 1080 × 1440 [D], also ein anderes Format |
| Übernahme aus Spielbericht-PDF | fehlt | die Vorlagen enthalten das Datenarray `M` fest im HTML (Beispiel Spieltag 8); es gibt kein Skript, das PDFs liest und `M` erzeugt. Der PDF-Parser der App (`js/spielbericht.js`) wird nicht genutzt. Heute füllt Claude die Daten von Hand [C][D]. |
| Alle drei Mannschaften | teilweise | Vorlagen sind fest auf drei Spiele ausgelegt (`tops` mit drei Werten, `[0,1,2].forEach`, vier Bilder). Spielt eine Mannschaft nicht (z. B. Mixed 2 an Spieltag 1, live ohne Spiel [L]), bricht die Animation mit einem Skriptfehler ab bzw. es fehlen Bilder [C]. |
| Einzelergebnisse | fertig | Duelle mit Kegel und Satzpunkten, 6er- und 4er-Mannschaft, Auswechslung als „A / B“ [C] |
| Ergebnis „Unentschieden“ | fehlt | Ergebnis-Chip kennt nur `S` (SIEG) und sonst NIEDERLAGE; ein 4:4 würde als Niederlage gezeigt [C] |
| Gegnerlogos | teilweise | 37 Muster in `gegnerlogos.json`, Logodateien müssen pro Lauf aus Canva geladen werden; die App pflegt eine eigene Liste in `js/design.js` (35 Muster, WebP) – Scherzheim/Helmlingen und RW Bühl fehlen in der App [C] |
| Vereinslogo | fertig | Base64 in `nordrach_logo_b64.txt`, wird per `logos_inject.py` eingesetzt [C] |
| Schriften, Farben, Layout | fertig, konsistent | Navy #0A1F44, Orange #FF6A13, Blau #1546D8, Grau #5B6472, Anton + Inter in allen Vorlagen und in der App [C]. Die Vorlagen binden Schriften nicht ein, sondern erwarten sie im System; fehlt Anton, fällt die Darstellung still auf eine Ersatzschrift zurück [C]. |
| Renderverfahren | fertig | Playwright + Chrome (`/usr/bin/google-chrome` fest), Bild-für-Bild-Seek, ffmpeg H.264 CRF 18, 30 fps [C]; Voraussetzungen in der Claude-Umgebung vorhanden (Playwright, Chrome, ffmpeg, Schriften) [T] |
| Python-Abhängigkeiten | – | `playwright`, optional `Pillow`; keine `requirements.txt` [C] |
| Wiederverwendbarkeit | gering | Daten doppelt in Beitrag und Story, Saison/Datum fest im HTML, kein gemeinsames Datenformat mit der Vorschau, keine Fehlerprüfung der Eingaben [C] |

Bewertung „ohne manuelle Nachbearbeitung“: nicht gegeben. Zuverlässig automatisch sind Layout, Logo-Einbindung und Rendern. Datenübernahme, Sonderfälle (Unentschieden, spielfreie Mannschaft, Nichtantritt, mehr als ein Wechsel) und die Logo-Beschaffung aus Canva brauchen heute Handarbeit.

## Bekannte Vereinswünsche (aus Gesprächen, nicht aus dem Code)

Laut den Projektunterlagen gewünscht und umgesetzt: alle Punkte 1–15 oben, Bundesliga-Design in App und PDFs, untere Leiste hell [D]. Genannte, noch offene Überlegungen: Veröffentlichung in App Store / Play Store und Angebot für andere Vereine [D]; Nachbau der animierten Storys direkt in Canva („Idee für später“) [D].
