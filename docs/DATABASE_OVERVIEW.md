# Datenbankübersicht

Stand: 18.12.2026. Supabase-Projekt „SKC Nordrach“, Postgres 17, Region eu-north-1 [L]. Zeilenzahlen sind Schätzwerte des Katalogs vom 18.12.2026 [L]. Kennzeichnung wie in PROJECT_AUDIT.md.

## Aktueller Stand (18.12.2026, nachmittags)

Das vollständige Schema liegt jetzt in `supabase/schema.sql`, die Cron-Jobs in `supabase/cron_jobs.sql`, spätere Änderungen in `supabase/migrations/`. Seit dem Audit sind vier Migrationen live dazugekommen: `leere_tabellen_entfernen` (Tabellen `hallen_notizen` und `bericht_pdfs` gelöscht, beide leer und ungenutzt), `rechte_profile_sicherungen`, `freigabe_verknuepfung` (Spalte `profiles.uebernahme_von`, Funktion `registrierung_verknuepfen`) und `geburtstag_einwilligung` (Tabelle `geburtstage` ersetzt die Spalte `profiles.geburtstag`; die Push-Funktion liest nur Geburtstage mit Einwilligung). Der folgende Abschnitt beschreibt den Zustand zum Zeitpunkt des Audits.

## Befund beim Audit: Schema im Repo war nicht vollständig

Das Live-Schema entstand aus 61 Migrationen (27.11.–18.12.2026) [L]. Die Dateien in `supabase/` bilden diesen Stand nur teilweise ab [C]:

| Datei | Inhalt | Problem |
|---|---|---|
| `01_schema.sql` (1 112 Zeilen) | gewachsene Sammlung vieler Migrationen | verweist auf `regel_trainingstag()` und `training_faellt_aus()`, die nirgends angelegt werden; Tabelle `training_tage` fehlt; Funktionen `abwesenheit_eintragen`, `verfuegbarkeit_pruefen` (Trigger) fehlen und sind nur als Kommentar erwähnt |
| `02_spielorte.sql` | 107 Spielorte | in Ordnung |
| `03_cron.sql` | Cron-Jobs mit Platzhaltern | Jobs `stau-check`, `spieltag-ansage`, `aufgaben-erinnerung` fehlen (nur als Kommentar in 01); Zeitplan von `training-ergebnis` wird erst in 06 geändert |
| `05_training_tage.sql` | nur Kommentar | Inhalt der Migration `training_verlegen` fehlt |
| `06_admin_funktionen.sql`, `07_…sql` | vollständig | – |
| `04_…` | fehlt | Nummerierungslücke, Inhalt unbekannt [?] |

Ein Neuaufbau der Datenbank aus dem Repository würde deshalb fehlschlagen bzw. eine unvollständige Datenbank ergeben. Abhilfe ohne Risiko: ein Schema-Dump (`supabase db dump --schema public`) ins Repo legen (siehe Roadmap P1).

## Tabellen

Alle 47 Tabellen haben RLS aktiviert [L]. Spalte „Lesen/Schreiben“ beschreibt die Policies in Kurzform: M = freigeschaltetes Mitglied (`ist_mitglied()`), V = Amtsträger außer Kassenprüfer (`ist_vorstand()`), S = Vorstände und Sportwarte (`ist_sportleitung()`), A = Admin (`ist_admin()`), selbst = eigene Zeile, SR = nur Edge Functions (service_role).

### Mitglieder und Rechte

| Tabelle | Zeilen | Schlüssel | Lesen / Schreiben | Inhalt |
|---|---|---|---|---|
| `profiles` | 28 | PK `id` (= auth.users.id, bei Spielern ohne Konto eigene UUID) | M bzw. selbst / selbst (geschützte Felder per Trigger `profil_schutz`), V, Löschen V | Name, Stammmannschaft, `rolle` (spieler/passiv/vorstand-Altbestand), `amt`, `admin`, `freigegeben`, `konto`, Eintritt, `training_fest`, `push_aus`, Bestleistung, Geschlecht |
| `geburtstage` | 22 | PK `profile_id` (FK `profiles`, Löschen und ID-Wechsel kaskadierend) | selbst; andere M nur bei `sichtbar`; V alle / selbst und V (`sichtbar`, `gefragt` nur selbst, Trigger `geburtstag_einwilligung`) | Datum, Einwilligung `sichtbar`, `gefragt` (seit 18.12.2026, vorher Spalte `profiles.geburtstag`) |
| `push_abos` | 14 | PK `endpoint` | selbst | Web-Push-Abos |
| `kalender_token` | 16 | PK `profile_id`, unique `token` | selbst | Token für iCal-Link |
| `app_nutzung` | 20 | PK `profile_id` | A / über `nutzung_melden()` | letzter Aufruf, Version, Gerät |

### Spielbetrieb

| Tabelle | Zeilen | Schlüssel | Lesen / Schreiben | Inhalt |
|---|---|---|---|---|
| `spielorte` | 107 | PK `id`, unique `name` | M / V | Adresse, km und Minuten einfach, Telefon, lat/lon |
| `spiele` | 53 | PK `id`, FK `spielort_id` | M / S | Spielplan (M1 und M2 je 18, M3 17 Spiele) [L] |
| `aufstellung` | 23 | PK (`spiel_id`,`position`), unique (`spiel_id`,`profile_id`) | M / S, eigene Notiz über `aufstellung_notiz()` | Position 1–6, 7 = Ersatz, Notiz |
| `fahrten` | 9 | PK (`spiel_id`,`profile_id`) | M / S | Fahrer je Auswärtsspiel (Grundlage Fahrgeld) |
| `verfuegbarkeit` | 18 | PK (`saison`,`spieltag`,`profile_id`) | M / selbst, S | Absagen (`status` nein), `nur_tag`, Bezug zu Abwesenheit |
| `absage_gruende` | 4 | PK wie oben | selbst, S / nur über `absage_melden()` | Absagegrund |
| `abwesenheiten` | 1 | PK `id` | M / selbst, S | Zeiträume |
| `abwesenheit_gruende` | 1 | PK `abwesenheit_id` | selbst, S / über `abwesenheit_eintragen()` | Grund |
| `mitfahrt_angebote`, `mitfahrer` | 2 / 1 | zusammengesetzte PKs, FK mit Kaskade | M / selbst, S | Mitfahrbörse, Platzgrenze per Trigger |
| `verkehr` | 0 | PK `spiel_id` | M / SR | letzte Stauprüfung |
| `liveticker` | neu | PK `spiel_id` (FK `spiele`, Löschen kaskadierend) | M / nur über `liveticker_melden()`, `spiel_name_setzen()` und `wurf_zuordnen()`, Löschen Sportleitung | Zwischenstand eines Heimspiels von den Anzeigetafeln, in `namen` die in der App zugeordneten Spieler je Platz, nach 14 Tagen gelöscht, nicht in den Sicherungen |
| `training_live` | neu | PK `datum` | M / nur über `training_live_melden()`, `training_name_setzen()` und `wurf_zuordnen()` | wer im Training gerade spielt, mit Zwischenstand, Durchschnitt und letztem Wurf in km/h, in `namen` die in der App zugeordneten Spieler je Platz, nicht in den Sicherungen |
| `liveticker_geraet` | neu | PK `id` (höchstens eine Zeile) | Sportleitung ohne Prüfsumme / über `liveticker_code()`, Löschen Sportleitung | Prüfsumme des Codes für den Streaming-PC |
| `pokalspiele` | neu | PK `id` | M (Test nur Admin) / Sportleitung (Test nur Admin), `stand` nur über `pokal_melden()` | Pokalspiele mit Zwischenstand, getrennt von `spiele`. `mannschaften`: unsere Pokal-Mannschaften ({1}, {2}, im Finale {1,2}), `gegner`: bis zu drei `{n: Mannschaft, l: Liga}`. Namen anderer Vereine werden 14 Tage nach dem Spiel entfernt, sobald sich der Streaming-PC wieder meldet |
| `spiel_protokolle` | neu | PK `spiel_id` (FK `spiele`, Löschen kaskadierend) | M / nur über `spiel_protokoll_melden()` | Heimspiele mit allen Sätzen und Würfen beider Mannschaften für die PDFs; Löschen nach Saisonende nur von Hand und nur nach bestätigter Sicherung in Google Drive, in den Sicherungen enthalten |
| `wurf_durchgaenge` | neu | PK `id`, `quelle` eindeutig, FK `profiles`, `training_ergebnisse`, `spiele` | M / nur über `wurf_melden()`, `wurf_zuordnen()` und `wurf_loeschen()` | Durchgänge aus Training und Heimspielen mit Summen (`volle` und `abr` leer, wenn Würfe rund um den Wechsel zum Abräumen nicht gesehen wurden) und längster Folge von Neunern (`serie`, setzt der Trigger `wurf_serie_setzen`), ohne Zuordnung nach 14 Tagen gelöscht, nicht in den Sicherungen |
| `wurf_geloescht` | neu | PK `quelle` | niemand / nur über `wurf_loeschen()` und `wurf_melden()` | Kennung, Wurfzahl und Tag vom Admin gelöschter Durchgänge, damit der Streaming-PC sie nicht wieder anlegt, nach 14 Tagen gelöscht |
| `wurf_details` | neu | PK `durchgang_id` | zugeordnete Person, Admin, nach Freigabe M / nur über `wurf_melden()` | einzelne Würfe mit Kegeln, Gasse und Geschwindigkeit, nach einem Jahr gelöscht, nicht in den Sicherungen |
| `wurf_freigaben` | neu | PK `profile_id` | M / nur die Person selbst | wer seine einzelnen Würfe für alle freigegeben hat |
| `bahn_haenger` | neu | PK `datum` | V (`ist_vorstand()`) / nur über `haenger_melden()` | von Hand gelöste Kegel je Bahn und Tag mit Zahl der Würfe, ohne Namen, gemeldet vom Streaming-PC |
| `tipps` | 41 | PK (`spiel_id`,`profile_id`) | eigene immer, fremde ab Anpfiff / selbst bis Anpfiff | Tippspiel |

### Ergebnisse und Statistik

| Tabelle | Zeilen | Schlüssel | Lesen / Schreiben | Inhalt |
|---|---|---|---|---|
| `spielberichte` | 27 | PK `id`, unique `ks_spiel_id` | M / V | Kopf, Holz, SP, MP, TP je Spiel |
| `ergebnisse` | 140 | PK `id`, FK `bericht_id` (Kaskade) | M / V | Einzelergebnis, `name` als Text, `gewertet` (false = Auswechslung) |
| `liga_tabellen` | 6 | PK (`saison`,`liga`,`spieltag`) | M / V | Tabellenstände als JSON |
| `liga_spieler` | 285 | PK (`saison`,`liga`,`name`,`club`) | M / V | Liga-Schnittlisten (Taktik) |
| `vereins_historie` | 197 | PK (`saison`,`name`) | M / V | Saisons ab 2018/19 |

### Training

| Tabelle | Zeilen | Lesen / Schreiben | Inhalt |
|---|---|---|---|
| `training` | 19 | M / selbst für aktuellen Trainingstag, V | Umfrage; Trigger `training_max4` (Plätze, eine Zeit pro Tag) |
| `training_tage` | 2 | M / über `training_tag_setzen()` (V) | Verlegung oder Ausfall |
| `training_ergebnisse` | 19 | M / selbst (Datum ≤ heute), V | Trainingsergebnisse pro Durchgang |
| `training_fest_lauf` | 3 | M | Merker für feste Plätze |

### Verein, Kommunikation, Verwaltung

`news` (2), `reaktionen` (0), `umfragen`/`umfrage_stimmen` (0), `termine` (3), `termin_antworten` (38), `einsaetze`/`einsatz_personen`/`einsatz_vorlagen` (0), `kasse_status` (0), `aufgaben` (0), `material` (0), `saisonwechsel` (0), `meldungen` (6), `einstellungen` (1, Schreiben nur A), `fehler_log` (0), `sicherungen` (5, Lesen V), `push_log` (12, Lesen A), `automatik_lauf` (6, Lesen A), `aenderungen` (6, Lesen A).

## Beziehungen

Fast alle personenbezogenen Tabellen verweisen per Fremdschlüssel auf `profiles.id` mit `on update cascade` (für die Verknüpfung „Spieler ohne Konto → registriert sich“) und überwiegend `on delete cascade` [C]. Das Löschen eines Profils entfernt damit Aufstellungen, Fahrten, Verfügbarkeiten, Absagegründe, Abwesenheiten, Trainingseinträge und -ergebnisse, Tipps, Terminantworten, Reaktionen, Mitfahrten und App-Nutzung dieses Mitglieds. `ergebnisse` und `kasse_status` hängen nicht per Fremdschlüssel an Profilen, sondern am Namen als Text; sie bleiben erhalten, verlieren aber bei Namensänderung ihre Zuordnung.

## Funktionen (Auswahl)

| Funktion | Art | Zweck |
|---|---|---|
| `ist_mitglied`, `ist_vorstand`, `ist_sportleitung`, `darf_aemter`, `ist_admin` | SECURITY DEFINER | Rechteprüfung in Policies |
| `neues_profil` (Trigger auf auth.users) | SECURITY DEFINER | legt Profil an; erstes Konto wird Admin; verknüpft mit Platzhalterprofil bei gleichem Namen |
| `profil_schutz` (Trigger) | SECURITY DEFINER | verhindert, dass Mitglieder Rolle/Amt/Freigabe selbst ändern |
| `absage_melden`, `abwesenheit_eintragen`, `verfuegbarkeit_pruefen` | SECURITY DEFINER | Absage nur mit Grund, Gründe getrennt gespeichert |
| `aufstellung_speichern`, `fahrten_speichern`, `spielberichte_speichern` | SECURITY INVOKER | Speichern in einer Transaktion |
| `training_max4`, `aktueller_trainingstag`, `regel_trainingstag`, `training_faellt_aus`, `training_tag_setzen`, `training_feste_eintragen`, `training_regel` | gemischt | Trainingsumfrage |
| `sicherung_anlegen`, `sicherung_jetzt`, `sicherung_vergleich`, `sicherung_zurueck`, `sicherung_diff`, `sicherung_bereich` | SECURITY DEFINER | Sicherung und Wiederherstellung |
| `aenderung_merken` (Trigger) | SECURITY DEFINER | Änderungsprotokoll |
| `tipp_sieger`, `bahn_melden`, `aufstellung_notiz`, `push_uebersicht`, `automatik_status`, `nutzung_melden` | SECURITY DEFINER | Einzelfunktionen |
| `liveticker_code`, `liveticker_spiele`, `liveticker_melden`, `liveticker_code_pruefen` | SECURITY DEFINER | Code erzeugen (Sportleitung); Heimspiele abrufen und Zwischenstand melden (anon, nur mit gültigem Code), Antwort: in der App zugeordnete Namen |
| `liveticker_aufstellung` | SECURITY DEFINER | Aufstellung eines Heimspiels für den Streaming-PC, nur Platz und Name (anon, nur mit gültigem Code, bis 21 Tage vor Beginn) |
| `liveticker_verband` | SECURITY DEFINER | Passnummern, Altersklassen und Spielplan aus `intern.verband` für den Streaming-PC (anon, nur mit gültigem Code, nur Geändertes). Die Tabelle liegt außerhalb von `public`, niemand liest sie direkt, nicht in den Sicherungen |
| `spiel_name_setzen`, `liveticker_name_am_pc` | SECURITY DEFINER, INVOKER (intern) | Platz im laufenden Heimspiel zuordnen (M, ändern nur Betroffene, Zuordnende, Sportleitung); ein Name am PC gilt |
| `pokal_spiele`, `pokal_melden` | SECURITY DEFINER | Pokalspiele abrufen und Zwischenstand melden (anon, nur mit dem Code des Streaming-PCs) |
| `spiel_protokoll_melden` | SECURITY DEFINER | Heimspiel nach dem Ende vom Streaming-PC annehmen (anon, nur mit gültigem Code, bis 14 Tage nach dem Spiel) |
| `wurf_loeschen` | SECURITY DEFINER | Durchgang ohne Namen löschen (nur Admin) |
| `wurf_melden`, `wurf_zuordnen`, `wurf_verknuepfen` | SECURITY DEFINER | Durchgang vom Streaming-PC annehmen (anon, nur mit gültigem Code); einem Mitglied zuordnen (M, ändern nur Betroffene, Zuordnende, Sportleitung); Trainingsergebnis mitführen (intern) |

## Cron-Jobs (live)

| Job | Zeitplan (UTC) | Aktion |
|---|---|---|
| `trainingsumfrage` | So 10, 11 Uhr | Push Umfrage (sendet nur um 12 Uhr deutscher Zeit) |
| `training-feste-plaetze` | So 9–11 Uhr, je Minute 1 und 59 | `training_feste_eintragen()`, trägt um 11:59 Uhr deutscher Zeit ein, spätere Läufe nur als Rückfall |
| `training-ergebnis` | täglich 7–21 Uhr stündlich | Edge Function `training-erinnerung` |
| `spiel-erinnerung` | täglich 16, 17 Uhr | Vortags-Erinnerung |
| `rueckmelde-erinnerung` | Mo 16, 17 Uhr | Montags-Hinweis |
| `spieltag-ansage` | täglich 5:30, 6:30 | Ansage 7 Uhr |
| `stau-check` | alle 15 Minuten | TomTom-Prüfung |
| `geburtstag-jubilaeum` | täglich 6, 7 Uhr | Geburtstage (nur mit Einwilligung) und Vereinsjubiläen |
| `aufgaben-erinnerung` | täglich 6:05, 7:05 | Aufgaben |
| `termin-erinnerung` | alle 15 Minuten | Erinnerung an Termine ohne Antwort und an Arbeitseinsätze |
| `wurf-nachricht` | alle 2 Minuten | Nachricht „Deine Würfe sind da“, ruft die Push-Funktion nur auf, wenn etwas fällig ist |
| `sicherung-woechentlich` | So 2:17 | Sicherung, 12 bleiben |
| `protokolle-aufraeumen` | So 2:37 | Push-Log 90 Tage, Änderungen 12 Monate, Cron-Log 30 Tage |

Die Jobs rufen die Edge Functions über `cron_senden()` auf, der Schlüssel dafür liegt im Tresor (Vault) der Datenbank. Die Edge Functions prüfen ihn mit `cron_pruefen()`. Beide Funktionen sind für Mitglieder und Gäste gesperrt.

## Advisor-Hinweise (18.12.2026) [L]

Security: `pg_net` im Schema `public`; `absage_melden` für die Rolle `anon` ausführbar (prüft intern auf Anmeldung, daher nicht ausnutzbar, aber unsauber); 19 SECURITY-DEFINER-Funktionen für angemeldete Nutzer aufrufbar (gewollt, jede prüft selbst); Leaked-Password-Protection aus.
Performance: 14 ungenutzte Indizes, 1 Tabelle mit mehreren permissiven Policies für dieselbe Aktion (unkritisch bei der Datenmenge).
