# SKC Nordrach App – Einrichtung

Die App läuft unter **https://skc-nordrach.github.io**. Den Code verwaltet die GitHub-Organisation „SKC-Nordrach“ im Repository „skc-nordrach.github.io“.

Die App ist eine Web-App (PWA). Sie läuft kostenlos auf **GitHub Pages** (Webseite) und **Supabase** (Datenbank, Login, Push). Rechne für die Einrichtung mit etwa einer Stunde. Am besten machst du sie am PC.

Was im Ordner liegt:

| Datei/Ordner | Wofür |
|---|---|
| `index.html`, `css/`, `js/`, `icons/`, `sw.js`, `manifest.webmanifest` | die App selbst, kommt auf GitHub |
| `js/config.js` | hier trägst du die Supabase-Adresse und den Schlüssel ein |
| `supabase/schema.sql` | legt alle Tabellen, Funktionen und Rechte an (vollständiger Stand, aus der Live-Datenbank ausgelesen) |
| `supabase/01_schema.sql` … `07_*.sql` | älterer Verlauf, unvollständig, nicht mehr für die Einrichtung verwenden |
| `supabase/02_spielorte.sql` | alle 107 Kegelbahnen des Verbands mit km, Fahrtzeit und Telefon |
| `supabase/cron_jobs.sql` | alle zeitgesteuerten Aufgaben (Pushs, Sicherung, Aufräumen) |
| `supabase/06_admin_funktionen.sql`, `supabase/07_speichern_in_einem_schritt.sql` | Admin-Funktionen; Aufstellung und Fahrer in einem Schritt speichern |
| `supabase/functions/push/index.ts` | verschickt die Push-Nachrichten |
| `supabase/functions/kalender/index.ts` | liefert das persönliche Kalender-Abo (wie `push` anlegen, „Verify JWT“ aus) |
| `supabase/functions/training-erinnerung/index.ts` | Push 1 Stunde nach der Trainingszeit (wie `push` anlegen, „Verify JWT“ aus) |
| `GEHEIM_Schluessel.txt` (liegt separat) | geheime Schlüssel, **nicht** auf GitHub hochladen |

---

## 1. Supabase-Projekt anlegen

1. Auf **supabase.com** auf „Start your project“ klicken und mit **„Continue with GitHub“** anmelden.
2. **New project**. Als Name `skc-nordrach` eingeben und als Region eine EU-Region wählen, z. B. **Central EU (Frankfurt)**. Das bestehende Projekt „SKC Nordrach“ liegt in **eu-north-1 (Stockholm)**. Ein Datenbank-Passwort erzeugen und notieren. Den Plan **Free** lassen.
3. Warten, bis das Projekt fertig ist (1 bis 2 Minuten).

## 2. Datenbank einrichten

1. Links auf **SQL Editor**, dann auf **New query**.
2. Den kompletten Inhalt von `supabase/schema.sql` einfügen und **Run** drücken. Es sollte „Success“ erscheinen.
3. Eine neue Abfrage öffnen, `supabase/02_spielorte.sql` einfügen und **Run** drücken.

## 3. Schlüssel in die App eintragen

1. Links unten auf **Project Settings** (Zahnrad), dann auf **API Keys** bzw. **Data API**.
2. Die **Project URL** kopieren, z. B. `https://abcdefgh.supabase.co`.
3. Den **anon / public**- bzw. **publishable**-Schlüssel kopieren. Den **service_role / secret**-Schlüssel **nicht** nehmen.
4. In `js/config.js` beide Werte bei `SUPABASE_URL` und `SUPABASE_ANON_KEY` eintragen. Der VAPID-Schlüssel steht schon drin.

Der öffentliche Schlüssel darf auf GitHub stehen. Die Rechte in der Datenbank sorgen dafür, dass nur freigeschaltete Mitglieder etwas sehen.

## 4. Login einstellen

1. Links auf **Authentication**, dann **Sign In / Providers**, dann **Email**: **„Confirm email“ ausschalten** und speichern.
   Grund: Ohne eigenen Mailserver schickt Supabase Mails nur an Mitglieder deines Supabase-Teams, also nicht an die Spieler. Neue Konten musst du in der App ohnehin selbst freischalten.
2. Unter **Authentication → URL Configuration** bei **Site URL** die spätere App-Adresse aus Schritt 7 eintragen. Das kannst du auch nachholen.
3. Ohne eigenen Mailserver verschickt die App keine Mails zum Zurücksetzen. „Passwort vergessen?“ auf der Anmeldeseite zeigt deshalb nur den Hinweis, sich beim Vorstand oder unter skcnordrach@gmail.com zu melden (Adresse in `js/config.js`, `KONTAKT_MAIL`). Dann vergibst du unter 🛡️ Admin → „Passwort zurücksetzen“ ein Startpasswort. Willst du die Funktion trotzdem haben, geht das kostenlos mit Brevo: Unter Authentication → Emails → SMTP Settings tragen. Das ist optional.

## 5. Push-Funktion anlegen

1. Links auf **Edge Functions**, dann **Deploy a new function** und **Via Editor**.
2. Als Name genau `push` eingeben. Den Beispielcode löschen, den Inhalt von `supabase/functions/push/index.ts` einfügen und **Deploy** drücken.
3. In den Details der Funktion die Option **„Verify JWT“ / „Enforce JWT verification“ ausschalten**. Die Funktion prüft selbst, wer sie aufruft.
4. **Edge Functions → Secrets**: Die vier Werte aus `GEHEIM_Schluessel.txt` als Secrets anlegen: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mit deiner E-Mail, z. B. `mailto:daniel@...`) und `CRON_SECRET`.

## 6. Sonntags-Push um 12 Uhr

1. **Database → Extensions**: **pg_cron** und **pg_net** suchen und aktivieren.
2. In `supabase/cron_jobs.sql` `<PROJEKT>` (der Teil vor `.supabase.co`) und `<CRON_SECRET>` (derselbe Wert wie das Secret `CRON_SECRET` aus Schritt 5) ersetzen.
3. Die Datei im **SQL Editor** ausführen.

Die Umfrage selbst braucht keinen Zeitplan. Die App zeigt ab Sonntag 12 Uhr automatisch den nächsten Dienstag an. Der Cron-Job verschickt nur die Push-Nachricht.

## 7. App auf GitHub veröffentlichen

So ist es beim SKC eingerichtet: Die GitHub-Organisation heißt `SKC-Nordrach`, das Repository `skc-nordrach.github.io`. Ein Repository mit genau dem Namen `<organisation>.github.io` erscheint direkt unter `https://<organisation>.github.io`, ohne Unterordner.

1. Auf **github.com** oben rechts auf **+**, dann **New repository**. Als Besitzer die Organisation wählen, als Name `<organisation>.github.io` (für den SKC `skc-nordrach.github.io`) eingeben und **Public** wählen. GitHub Pages ist im kostenlosen Konto nur für öffentliche Repositories möglich. Ein anderer Name geht auch, dann liegt die App in einem Unterordner (siehe Punkt 4).
2. Im neuen Repository auf **„uploading an existing file“** klicken. Alle Dateien und Ordner aus diesem Paket hineinziehen, also `index.html`, `sw.js`, `manifest.webmanifest`, `css`, `js`, `icons` und gerne auch `supabase` und diese Anleitung. **`GEHEIM_Schluessel.txt` nicht hochladen.** Danach **Commit changes** drücken.
3. **Settings → Pages**: Bei Source **„Deploy from a branch“** wählen, Branch **main** und Ordner **/(root)**, dann **Save**.
4. Nach 1 bis 2 Minuten läuft die App unter `https://<organisation>.github.io` (beim SKC https://skc-nordrach.github.io), bei einem anderen Repository-Namen unter `https://<organisation>.github.io/<name>/`. Diese Adresse in Schritt 4.2 als Site URL eintragen.

Änderungen laufen beim SKC über einen eigenen Branch und einen Pull Request. Die automatische Prüfung („Prüfen“, `.github/workflows/pruefen.yml`) testet Syntax und Rechenlogik; erst nach dem Zusammenführen in `main` ist die Änderung nach 1 bis 2 Minuten live. Bei jeder Änderung an Dateien der App die Version erhöhen, mit `node tools/version.mjs` (setzt `?v=…` an zwei Stellen in `index.html` und `CACHE` in `sw.js` gemeinsam). Die automatische Prüfung schlägt fehl, wenn die drei Stellen voneinander abweichen.

## 8. Loslegen

1. Die App-Adresse öffnen und auf **Neues Konto** tippen. **Das erste Konto wird automatisch Admin.** Deshalb musst du dich als Erster registrieren.
2. Unter 👤 → **Push einschalten**. Auf dem iPhone geht das erst, wenn die App über Teilen → „Zum Home-Bildschirm“ installiert und von dort geöffnet wurde.
3. Den Link an die Spieler schicken. Jeder registriert sich mit Vor- und Nachnamen **genau so, wie sie im Spielbericht stehen**. Unter 👤 → **Verwaltung** schaltest du die Spieler frei, legst die Stammmannschaft (M.) fest und vergibst die Ämter (siehe „Ämter und Rechte“). Mitglieder, die nicht mehr spielen, stellst du auf „Passiv“: Sie sehen die App weiter, tauchen aber nicht mehr bei Aufstellung, Zu- und Absagen, Fahrern, Taktik und in der Trainings- und Rückmelde-Erinnerung auf. Beim Arbeitseinsatz kannst du sie weiter einteilen, ihre Stammmannschaft wird entfernt.
4. **Spielplan**: Unter 👤 → Verwaltung → „Spielplan importieren“ die Spiele einfügen, eine Zeile pro Spiel:
   `Spieltag;Datum;Uhrzeit;Mannschaft;Heim/Auswärts;Gegner;Spielort`
   Das geht direkt aus dem Tab „Spielplan“ deiner Excel. Einzelne Spiele kannst du auch unter „Aufstellung → Spiel hinzufügen“ anlegen.
5. **PDFs hochladen**: Es gibt einen gemeinsamen Upload für alle PDFs von kegel-sport.info, für den Vorstand auf der Startseite („📥 PDF“) und unter Verwaltung → Spielberichte; auch die Upload-Felder bei Tabelle, Taktik und Historie nehmen jedes PDF an. Die App erkennt die Art am Inhalt (auch hinter den Werbeseiten des Verbands): Spielbericht (Einzelergebnisse mit Volle, Abräumen, Fehlwürfen, Gesamt) landet als Entwurf unter Verwaltung → Spielberichte und wird nach dem Prüfen mit „Alle speichern“ übernommen; daraus entstehen Schnittliste und Fehlwurf-Geld. Tabelle wird sofort gespeichert. Einzelschnittliste einer Liga geht in die Taktik, die des Vereins in die Historie. Mehrere und gemischte PDFs auf einmal sind möglich; danach springt die App zum passenden Bereich.

## Was die App rechnet

**Schnitt:** Heim, Auswärts und Gesamt, jeweils mit Anzahl Spiele, Volle, Abräumen, Fehlwürfen und Gesamt. Spiele mit Auswechslung zählen nicht zum Schnitt, weil dann keiner der beiden 120 Wurf gespielt hat. Ausnahme: Steht im Bericht „ab Wurf 1“ (Wechsel vor dem ersten Wurf), hat der Eingewechselte alle 120 Wurf gespielt; er zählt dann voll zum Schnitt, und der Ausgewechselte erscheint gar nicht.

**Auswechslung:** Die App liest „ab Wurf 61“ aus dem Bericht. Die Bahnen davor gehören dem ausgewechselten Spieler, die Bahnen danach dem eingewechselten. Die Fehlwürfe zählen extra; beim Fehlwurf-Geld steht unter dem Namen „davon … bei Auswechslung“, im PDF die Spalte „F. Auswechseln“. Liegt der Wechsel mitten in einer Bahn, trägt der Vorstand die Fehlwürfe beim Hochladen von Hand ein.

**Fehlwurf-Geld:** 0,25 € pro Fehlwurf.

**Saisons:** Schnittliste, Fehlwurf-Geld, Fahrgeld und Aufstellung zeigen immer eine Saison, von Juli bis Juni. Die Saison ergibt sich aus dem Datum des Spiels bzw. Spielberichts. Alte Saisons bleiben erhalten und lassen sich oben über „Saison“ auswählen, sobald es mehr als eine gibt.

**Fahrgeld:** 0,20 € pro km, hin und zurück, für jeden Fahrer, den der Vorstand unter „Aufstellung“ beim jeweiligen Auswärtsspiel mit „Fahrer eintragen“ erfasst. Das geht auch nach dem Spieltag. Es gilt nur für Auswärtsspiele, in der Saison 2026/2027 ab Spieltag 4, ab der Saison 2027/2028 ab Spieltag 1. Spiele bis 30.06.2027 zählen zur Saison 2026/2027. Ausgezahlt wird nach der Hinrunde und nach der Rückrunde. Die Hinrunde ist je Mannschaft die erste Hälfte der Spieltage laut Spielplan (bei 18 Spieltagen 1–9). Die Übersicht steht unter 💶 Kasse → Fahrgeld, mit Umschalter Hinrunde/Rückrunde und eigenem Ausgezahlt-Haken und PDF je Runde.

**Spielorte:** Alle 107 Kegelbahnen aus der Kegelbahnen-Liste des Verbands sind hinterlegt, mit Adresse, Telefon und km bzw. Fahrtzeit ab Nordrach (TomTom, schnellste Route). Bei Spielen wird die Telefonnummer zum Antippen angezeigt. Unter 👤 → Verwaltung → Spielorte gibt es eine Suche; dort lassen sich Adresse, Telefon, km und Fahrtzeit korrigieren.

**Abfahrt:** Spielbeginn minus 1 Stunde minus Fahrtzeit, auf 15 Minuten abgerundet. Treffpunkt ist die Hansjakob-Halle. Bei Heimspielen ist Treffpunkt 1 Stunde vor Spielbeginn im Kegelstüble; das steht beim Spiel unter „Aufstellung“, in der Erinnerung am Vortag und in der Push-Nachricht zur Aufstellung.

**Absagen:** Alle aktiven Spieler sind für jeden Spieltag automatisch eingeplant, auch die ohne App-Konto; einen Zusage-Knopf gibt es nicht. Wer nicht kann, tippt unter „Aufstellung“ auf „Ich kann nicht“ bzw. auf der Startseite auf „Absagen“ und muss einen Grund angeben (2 bis 120 Zeichen); ohne Grund lässt die Datenbank keine Absage zu. Am Eingabefeld steht der Hinweis, dass keine Angaben zur Gesundheit nötig sind („privat“ oder „verhindert“ reicht). „Absage zurücknehmen“ (bzw. ↩ beim Vorstand) macht sie rückgängig. Vorstände und Sportwarte sagen über ❌ auch für andere ab, z. B. für Spieler ohne App. Den Grund sehen nur der Betroffene selbst sowie Vorstände und Sportwarte (auch im Absage-Alarm), alle anderen sehen nur ✅ oder ❌. Passive sind nie eingeplant. Technisch: Tabelle `absage_gruende`, Funktion `absage_melden`, Trigger `verfuegbarkeit_pruefen`.

**Abwesenheiten:** Unter „Aufstellung“ → Reiter „Abwesenheit“ oder unter 👤 → „Abwesenheiten“ trägt jeder Urlaub o. Ä. einmal als Zeitraum ein; der Grund ist Pflicht und nur für den Betroffenen sowie Vorstände und Sportwarte sichtbar (Tabelle `abwesenheit_gruende`, Funktion `abwesenheit_eintragen`). Für alle Spieltage mit einem Spiel in diesem Zeitraum ist er automatisch abgesagt; in den Rückmeldungen steht dann 🏖️ (mit Grund nur für Berechtigte), und er bekommt keine Rückmelde-Erinnerung. War er schon aufgestellt, geht wie bei einer normalen Absage der Absage-Alarm an Vorstände und Sportwarte. Löschen nimmt die automatischen Absagen wieder zurück; wer zwischendurch doch selbst zu- oder absagt, behält diese Antwort. Vorstände und Sportwarte können Abwesenheiten auch für andere eintragen. Spiele, die erst nach dem Eintragen in den Spielplan kommen, werden nicht nachträglich abgesagt.

**Montags-Hinweis:** Montag um 18 Uhr bekommt jeder Aktive mit Konto, der für das kommende Wochenende nicht abgesagt hat, den Push „Du bist eingeplant – wer nicht kann, sagt mit Grund ab“.

**Mitfahrbörse:** Bei jedem Auswärtsspiel steht sie unter „Aufstellung“ immer aufgeklappt. Über „＋ Ich biete eine Fahrt an“ kann jeder eine Fahrt mit freien Plätzen anbieten, andere tragen sich als Mitfahrer ein und können einen Kommentar dazuschreiben, z. B. „warte am Sonnenparkplatz“ (später änderbar). Beim „Fahrer eintragen“ sind die Anbieter vorausgewählt, der Vorstand bestätigt.

**Ergebnisse:** Unter Statistik → Ergebnisse stehen pro Mannschaft Bilanz, Punkte, Holzschnitt und alle Spiele, dazu Rekorde und der Spieler des Spieltags. Die Rekorde der Saison lassen sich mit dem Umschalter für alle zusammen (Gesamt) oder einzeln für Männer 1, Mixed 1 und Mixed 2 anzeigen; gezählt wird ein Ergebnis bei der Mannschaft, in der es gespielt wurde. Den Vereinsrekord über alle Saisons gibt es nur unter Gesamt.

**Tabelle:** Unter Statistik → Tabelle steht für jede Mannschaft die aktuelle Ligatabelle (Gesamt, Heim, Auswärts), die Ergebnisse des Spieltags und der nächste Spieltag; unsere Mannschaft ist hervorgehoben, dazu der Platzverlauf. Ältere Stände bleiben auswählbar.

**Tabellen und Spielberichte von kegel-sport.info:** Beides lädt der Vorstand als PDF hoch (Statistik → Tabelle bzw. Verwaltung → Spielberichte oder der gemeinsame Upload auf der Startseite). Den früheren automatischen Abruf (Edge Function `tabellen-abruf`, Cron-Jobs `tabellen-abruf-sa/-so/-mo`) gibt es seit Dezember 2026 nicht mehr; die Cron-Jobs sind gelöscht, der Code ist seit 18.12.2026 aus dem Repository entfernt; in Supabase kann die Funktion im Dashboard gelöscht werden.


**Historie:** Unter Statistik → Mehr → Historie stehen alle früheren Saisons ab 2018/2019 (aus den Einzelschnittlisten des Vereins von kegel-sport.info) und die laufende Saison aus den Spielberichten. „Saisons“ zeigt die Liste einer Saison, „Spieler“ die Entwicklung eines Spielers mit Kurve und Veränderung zum Vorjahr, „Bestenliste“ die Rekorde über alle Jahre (bester Saisonschnitt, höchstes Einzelergebnis, Vereinsbester, bester Heim- und Auswärtsschnitt, meiste Spiele). In der Wertung ist, wer mindestens 10 Spiele hat (kegel-sport.info wertet schon ab 9, die Plätze werden deshalb neu vergeben); die Zahl steht in `js/historie.js` (`MIN_SPIELE`). In der Schnittliste zeigt der Verlauf eines Spielers zusätzlich seine früheren Saisons. Weitere alte Saisons lädt der Vorstand unten im Reiter als PDF hoch.

**Nicht angetreten:** Für Spiele ohne Spielbericht trägt der Vorstand unter Verwaltung → Spielberichte → „Spiel ohne Spielbericht eintragen“ ein, wer nicht angetreten ist. Gewertet wird mit allen Mannschaftspunkten (8:0, bei Mixed 2 6:0) und 2:0 Tabellenpunkten; Holz und Schnittliste bleiben unberührt.

**Abstimmungen:** Auf der Startseite startet der Vorstand Abstimmungen, auf Wunsch mit Enddatum und mehreren Antworten. Wer wie abgestimmt hat, zeigt ein Tipp auf „… Mitglieder haben abgestimmt“.

**Trainingsbeteiligung:** Unter Training steht, wer in dieser Saison wie oft eingetragen war.

**Erinnerung:** Am Vortag um 18 Uhr bekommt jeder Aufgestellte eine Push-Nachricht mit Spielbeginn und Abfahrt.

**Schnittliste:** „Kompakt“ zeigt Platz, Name, Mannschaft, Spiele sowie Heim-, Auswärts- und Gesamtschnitt, „Alle Werte“ die volle Tabelle mit Volle, Abräumen, Fehlwürfen und Vorsprung; die Wahl merkt sich das Gerät. ▲ bzw. ▼ mit Zahl zeigt, um wie viele Plätze sich jemand seit dem vorigen Spieltag verbessert (grün) oder verschlechtert (rot) hat. „Vorspr.“ ist der Abstand zum nächsten Platz. Ein Tipp auf den Namen öffnet den Verlauf mit allen Spielen und einer Kurve.

**Erinnerung an offenes Fehlwurf-Geld:** Unter 💶 Kasse → Fehlwurf-Geld haben Amtsträger den Knopf „🔔 An offene Beträge erinnern“. Jeder ohne Bezahlt-Haken bekommt eine Push-Nachricht mit seinem eigenen offenen Betrag; andere sehen davon nichts. Wer kein Konto in der App hat, wird vor dem Senden genannt und muss persönlich angesprochen werden.

**Spielervergleich:** Unter Statistik → Mehr → „Vergleich“ stehen zwei Spieler nebeneinander (Spiele, Schnitt gesamt/Heim/Auswärts, Ø Volle, Ø Abräumen, Ø Fehlwürfe, bestes Spiel, Platz) mit Balken; der bessere Wert ist grün. Darunter: wie oft beide im selben Spiel gespielt haben und wer dabei mehr Holz hatte, und der Saisonschnitt beider über alle Jahre aus der Historie.

**Bezahlt-Haken:** Bei Fehlwurf-Geld und Fahrgeld hakt der Vorstand ab, wer bezahlt hat bzw. wem ausgezahlt wurde. Oben stehen Erledigt und Offen. Die Listen aller Beträge und Haken sehen nur Amtsträger und Kassenprüfer; jedes andere Mitglied sieht unter „Mein Konto“ nur seine eigenen Beträge (auch in der Datenbank so abgesichert, Funktion `ist_kassensicht()`).

**Datenschutzhinweise:** Die Seite `datenschutz.html` ist ohne Anmeldung erreichbar, verlinkt auf der Anmeldeseite, beim Erstellen eines Kontos und im Profil unter Verein → Datenschutz. Ändert sich, welche Daten die App verarbeitet oder wer sie sieht, muss die Seite mit angepasst werden (Stand-Datum oben). Ausgearbeitet und geprüft im Dokument „Datenschutzhinweis Vereins-App SKC Nordrach“ im Claude-Projekt.

**Datensicherung:** Die App legt jeden Sonntag nachts automatisch eine Sicherung aller Tabellen in der Datenbank an, die letzten 12 bleiben erhalten. Unter 👤 → Verwaltung → Datensicherung (beim Admin unter 🛡️ Admin) lässt sich jede als Excel herunterladen, mit „Jetzt sichern“ legst du sofort eine an, mit „Aktuellen Stand als Excel“ lädst du den Stand direkt herunter. Die Sicherungen liegen im selben Supabase-Projekt und schützen vor versehentlichem Löschen, nicht vor dem Verlust des Projekts; deshalb am Saisonende zusätzlich eine Excel-Datei herunterladen und aufheben. Zusätzlich legt eine geplante Aufgabe von Claude am 1. jedes Monats eine Sicherung aller Tabellen (außer Zugangsschlüsseln und Push-Abos) als JSON-Datei in einem Google-Drive-Ordner ab, auf den nur Daniel Zugriff hat.

**Vereinstermine:** Unter 📅 Termine legt der Vorstand mit „＋ Termin“ Termine wie Weihnachtsfeier oder Jahreshauptversammlung an (Datum, Uhrzeit, Ort, Beschreibung, optional „Zusagen bis“, auf Wunsch mit Push). Jeder antwortet im Reiter „Termine“ mit „Komme“, „Vielleicht“ oder „Nein“ und kann bei einer Zusage die Personenzahl (inkl. Begleitung) und einen Kommentar angeben. Die Karte zeigt, wie viele Personen kommen; ein Tipp auf „… kommen“ zeigt alle Antworten und wer noch nicht geantwortet hat. Über „···“ an der Terminkarte kann der Vorstand einen Termin bearbeiten (alle Angaben, auf Wunsch mit Push „Geändert: …“; die bisherigen Antworten bleiben erhalten) oder löschen. Jede Terminkarte hat für alle den Knopf „📄 PDF“: Angaben zum Termin, Zusagen mit Personenzahl und Kommentar, Vielleicht, Absagen und wer noch nicht geantwortet hat. Termine erscheinen im Kalender-Abo, außer man hat abgesagt.

**Geburtstage und Vereinszugehörigkeit:** Den Geburtstag trägt jeder unter 👤 → Mein Profil ein (freiwillig), der Vorstand kann ihn in der Verwaltung bei jedem Mitglied pflegen. Andere Mitglieder sehen ihn mit Alter nur, wenn das Mitglied selbst den Haken „Andere Mitglieder dürfen meinen Geburtstag sehen“ gesetzt hat; sonst sehen ihn nur das Mitglied und der Vorstand. Freigeben kann nur das Mitglied selbst, nicht der Vorstand. Wer schon einen Geburtstag eingetragen hat, wird beim nächsten Öffnen der App einmal gefragt. Der Push um 8 Uhr und die Übersichten berücksichtigen nur freigegebene Geburtstage. Technisch: Tabelle `geburtstage` (seit Version 129, vorher Spalte in `profiles`), Trigger `geburtstag_einwilligung`. Das Eintrittsdatum („Mitglied seit“) pflegt nur der Vorstand in der Verwaltung. Für viele auf einmal gibt es in der Verwaltung „Geburtstage und Eintrittsdaten importieren“ (importierte Geburtstage sind zunächst nur für den Vorstand sichtbar) (eine Zeile pro Mitglied: `Nachname, Vorname; Geburtstag; Eintritt`). Unter 📅 Termine → Geburtstage stehen alle Geburtstage und runde Vereinsjubiläen (10, 20, 25, 30, 40, 50, 60, 70 Jahre) der nächsten zwölf Monate; am Tag selbst erscheint auf der Startseite eine Glückwunschkarte. Um 8 Uhr gibt es eine Push-Nachricht an alle (nur bei freigegebenem Geburtstag), das Geburtstagskind bekommt einen eigenen Glückwunsch. Im Profil steht „Mitglied seit … · X Jahre im Verein“.

**Dein Jahr:** Unter Statistik → Mehr → „Dein Jahr“ steht der persönliche Saisonrückblick in drei Bereichen. „Spiele“: Anzahl, Schnitt mit Vergleich zum Vorjahr, Platz in der Schnittliste, bestes Spiel, meiste Volle, bestes Abräumen, Fehlwürfe, Kilometer zu Auswärtsspielen und Fahrgeld. „Training“ (zählt nicht in den Spielschnitt): Trainings laut Umfrage, Durchgänge, Trainingsschnitt mit Abstand zum Spielschnitt, bester Durchgang, Volle, Abräumen und Fehlwürfe sowie die Liste aller Trainingsergebnisse (die eigenen; bei anderen Spielern nur für Amtsträger). „Verein“: Arbeitseinsätze, Vereinstermine und Jahre im Verein. Andere Spieler lassen sich oben auswählen; mit „Mein Jahr teilen“ geht eine Kurzfassung z. B. in die WhatsApp-Gruppe.

**Trainingsergebnisse:** Unter Training → Reiter „Schnittliste“ trägt jeder nach dem Training sein Gesamtergebnis pro Durchgang (120 Wurf) ein, bei mehreren Durchgängen mit „+ Durchgang“; Volle, Abräumen und Fehlwürfe sind freiwillig. Daraus entsteht eine eigene Trainings-Schnittliste je Saison mit Schnitt pro Durchgang. Darunter gibt es für alle die „Trainingsauswertung“ als PDF, einzeln für „Vor der Runde“ (1. Juli bis zum ersten Spiel laut Spielplan), „Während der Runde“ (ab dem ersten Spiel) und „Gesamt“: Trainings, Beteiligung, Durchgänge, Würfe, Ø Volle/Abräumen/Fehlwürfe, bestes Ergebnis und Trainingsschnitt im Vergleich zum Spielschnitt; die fünf besten Durchgänge stehen nur im PDF der Amtsträger. Jede neue Saison beginnt am 1. Juli von vorn, frühere bleiben über „Saison“ abrufbar.

**Ergebnis direkt bei der Umfrage:** Wer für das Training eingetragen war, sieht ab 1 Stunde nach seiner Trainingszeit oben unter Training → Umfrage die Karte „Dein Ergebnis vom …“ und trägt dort sein Gesamtergebnis ein (Volle, Abräumen und Fehlwürfe zum Aufklappen). Nach dem Speichern verschwindet sie, spätestens am Sonntag um 12 Uhr mit der nächsten Umfrage. Das Datum im Formular unter „Schnittliste“ ist der letzte tatsächliche Trainingstag; verlegte und ausgefallene Trainings (Tabelle `training_tage`) sind berücksichtigt.

**Schutz vor doppelten Trainingsergebnissen:** Über dem Formular steht, was für den Tag schon gespeichert ist. Wird das gleiche Gesamtergebnis nochmal eingetragen, fragt die App nach. Kommen nur Volle, Abräumen oder Fehlwürfe dazu, lässt sich der vorhandene Eintrag ergänzen. Ein echter weiterer Durchgang mit gleichem Ergebnis bleibt möglich.

**Erinnerung ans Trainingsergebnis:** Wer sich in der Trainingsumfrage eingetragen hat, bekommt 1 Stunde nach seiner Trainingszeit einen Push, sein Ergebnis einzutragen (17 Uhr → 18 Uhr, 18 → 19, 19 → 20, 20 → 21 Uhr). Ein Tipp darauf öffnet Training → Schnittliste. Wer für den Tag schon ein Ergebnis eingetragen hat, bekommt nichts. Edge Function `training-erinnerung` („Verify JWT“ aus), Cron-Job `training-ergebnis`.

**Termine:** Der Reiter 📅 Termine (früher „Einsatz“) hat vier Bereiche: Übersicht, Termine (Vereinstermine), Einsätze (Arbeitseinsätze) und Geburtstage. „Übersicht“ listet nach Monaten alles mit Datum: Spiele (Farbe der Mannschaft), Vereinstermine (orange), Arbeitseinsätze (grau) sowie Geburtstage und Jubiläen der nächsten 120 Tage (rosa). Rechts steht der eigene Stand („spielst“, „Ersatz“, „zugesagt“, „komme“, „eingeteilt“, orange „antworten“). Ein Tipp öffnet das Spiel unter Aufstellung bzw. springt zur Karte im passenden Bereich. Vergangenes der letzten 60 Tage ist unten aufklappbar. Trainings stehen nicht in der Übersicht. Die Bereiche „Termine“, „Einsätze“ und „Geburtstage“ zeigen die vollen Karten bzw. das ganze Jahr. Oben gibt es „＋ Termin“ und „＋ Arbeitseinsatz“ für den Vorstand und „📅 Kalender-Abo“ für alle.

**Arbeitseinsatz:** Der Vorstand teilt Mitglieder ein oder trägt über „✏️ Name eingeben“ Helfer von außerhalb ein; mit „+ 3 weitere Zeilen“ gibt es beliebig viele Plätze. Mit „Auch als Vorlage speichern“ wird der Einsatz samt Einteilung als Vorlage abgelegt und lässt sich beim nächsten Mal über „Aus Vorlage“ laden; „Als Vorlage nutzen“ kopiert außerdem jeden bisherigen Einsatz in ein neues Formular. Jeder Einsatz und alle anstehenden zusammen lassen sich als PDF mit freien Zeilen für Nachträge ausdrucken.

**Taktik (auswärts):** Unter „Aufstellung → Taktik (auswärts)“ wählst du das Auswärtsspiel und trägst ein, was der Gegner auf den Zettel geschrieben hat (unbekannte Positionen bleiben „unbekannt“). Die App zeigt für jede Position die Siegchance unseres Spielers und schlägt die statistisch beste Aufstellung aus dem angehakten Kader vor, mit Chance auf Sieg, Unentschieden und Niederlage. Spieler lassen sich von Hand tauschen, die Prozente rechnen sich sofort neu. Der Vorstand kann die Aufstellung mit „In Aufstellung übernehmen“ eintragen. Grundlage sind die Einzelschnittlisten der Ligen von kegel-sport.info; der Vorstand lädt sie unten im Reiter als PDF hoch (mehrere auf einmal, die alte Liste derselben Liga wird ersetzt). Gerechnet wird mit Heimschnitt der Gegner und unserem Auswärtsschnitt, ein Duell zählt dabei nach Gesamtholz statt nach Satzpunkten, die Prozente sind also eine Näherung.

**Ämter und Rechte:** „Spielt“ (Aktiv/Passiv) und das Amt sind getrennt. Ämter sind 1./2. Vorstand, 1./2. Sportwart, Kassierer, Schriftführer und 1./2. Kassenprüfer, jedes Amt gibt es nur einmal. Dazu kommt der Haken „Admin“ mit allen Rechten. Aufstellung, Spielplan, Fahrer, Mitfahrbörse und Zu- oder Absagen für andere dürfen nur Admin, Vorstände und Sportwarte; sie bekommen auch den Absage-Alarm. Alles andere (PDF-Upload, Freischalten, Verwaltung, News, Termine, Abstimmungen, Bezahlt-Haken, Arbeitseinsatz, Push) dürfen zusätzlich Kassierer und Schriftführer. Kassenprüfer haben die Rechte normaler Mitglieder; Fehlwurf-Geld und Fahrgeld sehen ohnehin alle. Amtsträger und den Admin sperren oder löschen dürfen nur der Admin und der 1./2. Vorstand, den Admin nur ein Admin; Kassierer, Schriftführer und Eventmanager löschen nur Spieler ohne App-Konto und abgelehnte Registrierungen. Die Datensicherungen sehen nur Admin, Vorstände und Sportwarte. Ämter und Admin vergeben dürfen nur der Admin und der 1./2. Vorstand, unter 👤 → Verwaltung → Mitglied. Das Amt steht in der Mitgliederliste und im Profil; ist bei einem Mitglied unter „Im Verein“ die Anrede „weiblich“ gewählt, erscheint die weibliche Form (Sportwartin, Kassiererin, Schriftführerin, Kassenprüferin, Eventmanagerin). Wer noch die alte Rolle „Vorstand“ hat, behält vorerst alle Rechte, bis Amt bzw. Admin gesetzt und Aktiv/Passiv gewählt ist. In der Datenbank prüfen `ist_vorstand()`, `ist_sportleitung()` und `darf_aemter()` die Rechte.

**Push-Einstellungen:** Unter 👤 → Push wählt jeder selbst, welche Nachrichten er bekommt: Trainingsumfrage, Erinnerung ans Trainingsergebnis, Erinnerung am Vortag eines Spiels, Montags-Erinnerung zum Zu-/Absagen, Nachrichten und Abstimmungen, Ergebnisse und Bestleistungen, Vereinstermine, Geburtstage und Jubiläen. Die Wahl gilt für alle Geräte. Immer kommen die eigene Aufstellung, die Einteilung zum Arbeitseinsatz, persönliche Erinnerungen (z. B. offenes Fehlwurf-Geld), Trainingsausfall und die Hinweise für Amtsträger.

**Admin-Tab:** Wer den Haken „Admin“ hat, sieht oben rechts neben dem Profil ein Schild-Symbol. Dort steht alles für den Admin, jede Funktion auf einer eigenen Seite. Fehlerprotokoll und Datensicherung finden die anderen Amtsträger weiter unter Verwaltung. Datenbank-Teil: `supabase/06_admin_funktionen.sql`.

- **Wer hat Push aktiviert:** je Mitglied Anzahl und Art der Geräte, seit wann, was selbst abgewählt ist.
- **Push-Protokoll:** jede Nachricht mit Zeit, Auslöser und Empfängern (zugestellt, kein Push, selbst abgewählt, Fehler), 90 Tage. Der Text wird nicht gespeichert, weil er Persönliches enthalten kann. Tabelle `push_log`.
- **Passwort zurücksetzen:** erzeugt ein Startpasswort (wird nur einmal angezeigt). Beim nächsten Anmelden muss das Mitglied ein eigenes wählen. Edge Function `admin-konto` („Verify JWT“ aus, prüft selbst auf Admin).
- **App-Nutzung:** letzter Aufruf, Version und Geräteart je Mitglied. Im Profil steht für alle ein Hinweis darauf. Tabelle `app_nutzung`.
- **Ansicht als Mitglied:** zeigt die App wie für ein Amt, einen Spieler oder ein bestimmtes Mitglied. Gespeichert oder verschickt wird dabei nichts; geladen wird weiter mit den Rechten des Admins.
- **Beträge und Regeln:** Fehlwurf-Geld, Kilometersatz und erster Fahrgeld-Spieltag je Saison (frühere Saisons bleiben unverändert), Trainingszeiten (8 bis 21 Uhr) und Plätze je Uhrzeit. Gespeichert in `einstellungen`, Schlüssel `regeln`.
- **Hinweisbanner:** kurzer Text oben in der App für alle, mit Ablaufdatum und auf Wunsch mit Push. Jeder kann ihn für sich ausblenden.
- **Automatik:** alle Cron-Jobs mit letztem und nächstem Lauf und Ampel (rot: fehlgeschlagen oder nicht gelaufen). Tabelle `automatik_lauf`, Funktion `automatik_status()`.
- **Änderungsprotokoll:** wer wann Aufstellung, Spielplan, Kasse, Fahrer, Ämter und Mitgliederstatus oder Admin-Einstellungen geändert hat, 12 Monate. Tabelle `aenderungen`.
- **Sicherung zurückspielen:** unter Datensicherung bei jeder Sicherung. Die App zeigt je Bereich, was heute fehlt oder anders ist, und holt Fehlendes zurück oder setzt den Bereich auf den alten Stand. Neuere Einträge bleiben erhalten, vorher wird automatisch gesichert. Mitglieder, Absagen mit Gründen, Trainingsumfrage und Spielorte gehen so nicht.

**Push-Arten abschalten (Admin):** Unter 🛡️ Admin → „🔔 Push-Arten vereinsweit“ schaltet der Admin jede Push-Art vereinsweit ein oder aus, gegliedert in Automatisch (Trainingsumfrage, Erinnerung ans Trainingsergebnis, Vortags-Erinnerung, Montags-Erinnerung, Spieltags-Ansage, Stau-Hinweis, Geburtstage, Aufgaben-Erinnerung), vom Vorstand ausgelöst (Aufstellung, Nachrichten/Abstimmungen, Termine, Ergebnisse/Rückblick, Bestleistungen, Arbeitseinsatz, Fehlwurf-Erinnerung, neue Aufgabe, Bahnmeldung erledigt) und von Mitgliedern ausgelöst (Absage-Alarm, Notiz eines Aufgestellten, Bahnmeldung, neue Registrierung). Eine abgeschaltete Art geht an niemanden mehr, unabhängig von den persönlichen Push-Einstellungen; der Test-Push geht immer. Gespeichert in der Tabelle `einstellungen` (Schlüssel `push_aus`), geprüft in der Push-Funktion. Bei den automatischen Arten (außer Stau-Hinweis und Trainingsergebnis) steht dort zusätzlich „Jetzt senden“: Der Admin löst die Nachricht damit sofort aus, mit dem Inhalt, den sie zur geplanten Zeit hätte (Trainingsumfrage für den nächsten Dienstag, Vortags-Erinnerung für die Spiele von morgen, Spieltags-Ansage für die Spiele von heute, Rückmelde-Erinnerung für den nächsten Spieltag, Geburtstage von heute, fällige Aufgaben), auch wenn die Art abgeschaltet ist. Das prüft die Push-Funktion serverseitig (nur Admin).

**Reaktionen:** Unter jeder Nachricht kann jeder mit 👍 🎉 💪 😂 reagieren; nochmal tippen nimmt die Reaktion zurück. Die Zahl zeigt, wie viele reagiert haben. Zeichen, die noch niemand benutzt hat, stecken hinter dem Plus.

**Persönliche Bestleistung:** Unter 👤 → Name und Geburtstag trägt jeder seine bisherige Bestleistung (Holz, 120 Wurf) und optional wann/wo ein. Sie steht in der Mitgliederliste beim Mitglied und zählt bei der Bestleistungsprüfung mit: Wer beim Speichern von Spielberichten darüber liegt, bekommt eine Glückwunsch-Meldung (auch ohne 5 Spiele Vorlauf), und der Wert im Profil wird automatisch erhöht. Neue Bestleistungen stehen 7 Tage lang hervorgehoben oben auf der Startseite.

**Schriftgröße:** Unter 👤 → Darstellung lässt sich die Schrift auf „Groß“ oder „Sehr groß“ stellen (gilt pro Gerät).

**Einführung:** Wer neu freigeschaltet wird, sieht beim ersten Öffnen fünf kurze Hinweise (Start, Training, Termine/Abwesenheit, Push).

**Saisonwechsel:** Unter 👤 → Verwaltung → Verein steht die Checkliste „🔄 Saisonwechsel“ (ab Mai für die kommende Saison, Mai bis September aufgeklappt): Spielplan importiert, Fehlwurf-Geld und Fahrgeld der alten Saison, Tippspiel-Sieger, Saisonbericht, Excel-Sicherung, Mitglieder und Trainingsplätze. Was die App selbst erkennt, ist automatisch abgehakt, den Rest hakt der Vorstand ab (mit Name und Datum).


**Wochenend-Rückblick:** Bis 4 Tage nach einem Spieltag zeigt die Startseite die Karte „🎳 Rückblick Spieltag …“ mit Sieg/Unentschieden/Niederlage, Mannschaftspunkten, Holz und dem besten Spieler jeder Mannschaft. Sind beim Speichern alle bisher gespielten Spiele des Spieltags erfasst und ist „Ergebnis als Push“ angehakt, geht statt der Einzelmeldung einmalig ein Push „Rückblick Spieltag …“ mit allen Ergebnissen raus (Kategorie Ergebnisse). Dass er schon verschickt wurde, merkt sich die Tabelle `meldungen`.

**Aufgaben:** Unter 👤 → 📋 Aufgaben (nur für Amtsträger) legt die Vorstandschaft To-dos mit optionalem Fälligkeitsdatum und Notiz an, hakt sie ab oder löscht sie. Jede Aufgabe gehört der ganzen Vorstandschaft, eine einzelne Person wird nicht ausgewählt (seit 19.12.2026; die Spalte `zustaendig` bleibt in der Datenbank, wird aber nicht mehr gesetzt). Filter: Offen, 🔧 Bahn, Alle. Alle Amtsträger mit App-Konto außer dem Ersteller bekommen sofort einen Push, bei Aufgaben mit Datum alle Amtsträger eine Erinnerung zwei Tage vorher und am Fälligkeitstag um 8 Uhr (Cron-Job `aufgaben-erinnerung`, Push-Funktion Typ `aufgaben`). Offene Aufgaben, die in den nächsten 7 Tagen fällig sind oder kein Datum haben, stehen bei jedem Amtsträger auf der Startseite unter „Offen für dich“ (Bahnmeldungen nicht, die haben eine eigene Karte).

**Stau-Hinweis:** Vor jedem Auswärtsspiel fragt die Push-Funktion (Typ `stau`, Cron-Job `stau-check` alle 15 Minuten) in der letzten Stunde vor der geplanten Abfahrt alle 15 Minuten (60, 45, 30 und 15 Minuten vorher und zur Abfahrt) bei TomTom die aktuelle Fahrzeit von Nordrach zur Halle ab. Braucht man mindestens 10 Minuten länger als hinterlegt, bekommen die Aufgestellten einen Push mit der neuen, früheren Abfahrtszeit; einen weiteren Push gibt es nur, wenn es seit der letzten Meldung nochmal mindestens 10 Minuten schlimmer geworden ist. Ist die frühere Abfahrtszeit schon vorbei, steht dort „Am besten sofort losfahren“. Dafür braucht die Funktion den TomTom-Schlüssel als Edge-Function-Secret `TOMTOM_KEY` (kostenloses Konto unter my.tomtom.com → API & SDK Keys). Die Koordinaten der Hallen holt sie beim ersten Mal selbst und speichert sie in `spielorte`. Pro Auswärtsspiel sind das 5 Abfragen. Das Ergebnis jeder Prüfung steht zusätzlich unter „Aufstellung“ beim Spiel, sichtbar für alle Mitglieder: grün „Kein Stau“ mit Fahrzeit oder orange „Stau: … Minuten länger“ mit neuer Abfahrtszeit (die alte ist oben durchgestrichen), jeweils mit Uhrzeit der Prüfung. Die Anzeige erscheint frühestens 60 Minuten vor der Abfahrt, wird bis zur Abfahrt alle 15 Minuten erneuert und verschwindet mit Spielbeginn (Tabelle `verkehr`). Schaltet der Admin die Push-Art „Stau-Hinweis“ ab, wird nicht mehr geprüft und es erscheint auch keine Anzeige.

**Spieltags-Ansage:** Am Spieltag um 7 Uhr bekommt jeder Aufgestellte einen Push mit Gegner, Spielbeginn und Treffpunkt bzw. Abfahrt, dazu das Wetter zur Spielzeit am Spielort (Open-Meteo, kostenlos ohne Schlüssel) und bei Auswärtsspielen die voraussichtliche Fahrzeit zur Abfahrtszeit laut TomTom. Liegt die 10 Minuten oder mehr über der hinterlegten Fahrzeit, steht „Plant etwas mehr Zeit ein“ dabei. Cron-Job `spieltag-ansage`, Kategorie „Erinnerung“ (abschaltbar unter Push).

**Notiz in der Aufstellung:** Beim Bearbeiten einer Aufstellung steht neben jeder Position ein Feld „Notiz“ (bis 60 Zeichen), z. B. „kommt 15 Min später“ oder „muss um 19 Uhr weg“. Die Notiz erscheint in der App hinter dem Namen und im Aufstellungs-PDF in der Spalte „info“, zusammen mit „Fahrer“. Zu lange Texte werden im PDF kleiner bzw. zweizeilig gesetzt. Jeder Aufgestellte kann seine eigene Notiz bis Spielbeginn selbst setzen: unter „Aufstellung“ hinter dem eigenen Namen auf „✏️ Notiz“ tippen (Datenbank-Funktion `aufstellung_notiz`, ändert nur das Notizfeld der eigenen Zeile). Vorstände, Sportwarte und die anderen Aufgestellten desselben Spiels bekommen dazu einen Push, z. B. „📝 Hubert Müller: komme 15 Min später – Mixed 2 gegen GSV Freiburg X1 12.12. (Pos. 1)“. Wird die Aufstellung danach vom Sportwart neu gespeichert, bleibt die Notiz erhalten, solange er sie im Feld stehen lässt.

**Formbarometer:** Unter „Aufstellung“ stehen bei jedem Aufgestellten rechts seine letzten 3 Spielergebnisse (ältestes links) und ein Pfeil. ▲ heißt: die letzten 3 Spiele liegen im Mittel mindestens 8 Holz über dem eigenen Saisonschnitt, ▼ mindestens 8 darunter, ► dazwischen; der Pfeil erscheint ab 3 Saisonspielen. Beim Aufstellen gibt es unter den Positionen die aufklappbare Tabelle „📊 Form der Spieler“ mit allen Spielern, Zusagen zuerst; nur dort steht auch „Ø Training“ (Trainingsschnitt der letzten 6 Wochen pro 120 Wurf).

**Saisonverlauf:** Unter Statistik → Tabelle zeigt die Karte „📈 Saisonverlauf“ für die gewählte Mannschaft den Tabellenplatz nach jedem Spieltag (aus den gespeicherten Tabellen) und das Holz der Mannschaft je Spiel (aus den Spielberichten). Mit „Vorjahre zum Vergleich einblenden“ kommen bis zu zwei Vorjahre gestrichelt dazu; nach Auf- oder Abstieg war die Liga eine andere.

**Bahnzustand melden:** Unten im Reiter Training kann jedes Mitglied unter „🔧 Problem an der Bahn melden“ kurz beschreiben, was nicht passt (nur Text). Die Meldung landet bei den Amtsträgern unter 📋 Aufgaben (ohne Zuständigen, Titel „🔧 Bahn: …“, mit Namen des Melders) und sie bekommen einen Push. Höchstens 5 Meldungen pro Person und Tag. Darüber steht für alle die Karte „🔧 Meldungen zur Bahn“: offene Meldungen mit Datum und Melder, aufklappbar die erledigten der letzten 4 Monate mit Erledigt-Datum. Amtsträger haken direkt dort oder unter 📋 Aufgaben (Filter „🔧 Bahn“) ab; der Melder bekommt dann den Push „🔧 Erledigt“.

**Material:** Unter 👤 → 📦 Material sehen alle, was im Lager liegt (Bezeichnung, Bestand, Mindestbestand, Lagerort, Notiz, wer zuletzt geändert hat). Amtsträger legen Material an, ändern den Bestand mit − und + und bearbeiten oder löschen es über ✏️. Fällt ein Bestand unter den Mindestbestand, erscheint oben der Hinweis „Knapp“ und die App legt einmalig die Aufgabe „📦 Nachkaufen: …“ an (eine neue erst, wenn die alte abgehakt ist).

**Speichern bei schlechtem Netz:** Aufstellung und Fahrer werden in einem Schritt gespeichert (Datenbank-Funktionen `aufstellung_speichern` und `fahrten_speichern`, nur Vorstände und Sportwarte). Bricht das Netz ab, bleibt der bisherige Stand stehen, und die App meldet „Kein Netz“.

**Aufstellungs-Vorschlag:** Beim Bearbeiten einer Aufstellung setzt „🪄 Vorschlag nach Zusagen“ die Positionen automatisch: zuerst die Zusagen der Stammmannschaft nach Saisonschnitt, dann Zusagen ohne Stammmannschaft, dann Überzählige anderer Mannschaften (deren Mannschaft an dem Spieltag nicht spielt oder mehr Zusagen als Plätze plus Ersatz hat). Wer schon in einem anderen Spiel des Spieltags steht, ohne Rückmeldung ist oder abgesagt hat, wird nicht eingeplant. Der Vorschlag wird erst mit „Speichern“ übernommen.

**Vereinsshop:** Das Taschen-Symbol „Shop“ oben rechts öffnet den JAKO-Teamshop des Vereins (team.jako.com) in einem neuen Fenster. Die Adresse steht in `js/app.js` (`SHOP_URL`).

**Schneller Start und Funkloch:** Die Programmdateien liegen nach dem ersten Laden auf dem Gerät; die App startet daraus sofort und holt nur die Startseite neu, damit Updates ankommen. Die Startseite erscheint sofort mit den zuletzt auf diesem Gerät geladenen Daten und frischt sich kurz danach von selbst auf; alle Abfragen dafür laufen gleichzeitig. Kommt die App nach mehr als 30 Sekunden wieder in den Vordergrund, frischt sie sich ebenso leise auf, außer man füllt gerade etwas aus. Die anderen Bereiche laden ihre Daten immer frisch; antwortet der Server nicht innerhalb von 5 Sekunden (z. B. schlechtes Netz in der Halle), zeigt die App auch dort die zuletzt geladenen Daten. Dann steht unter dem orangen Balken „Kein Netz · Stand …“ mit der Uhrzeit, zu der diese Daten geladen wurden, und dem Knopf „Neu laden“; beim nächsten Seitenwechsel verschwindet der Hinweis wieder. Beim Wechsel des Reiters bleibt die bisherige Seite stehen, bis die neue fertig geladen ist; einen Ladetext gibt es nicht. Die Supabase-Bibliothek liegt als `js/supabase.js` in der App. Beim Abmelden werden diese gelöscht. Große, selten geänderte Daten (Spielplan mit Aufstellungen und Fahrten, alle Spielberichte und Einzelergebnisse) hält die App zusätzlich kurz im Speicher: den Spielplan 1 Minute, Spielberichte und Ergebnisse 5 Minuten. Speichert man selbst etwas in diesen Tabellen, wird der Zwischenspeicher sofort verworfen, ebenso jedes Mal, wenn die App wieder in den Vordergrund kommt. Änderungen anderer Mitglieder erscheinen also spätestens nach dieser Zeit oder beim nächsten Öffnen der App.

**Fehlerprotokoll:** Stürzt die App bei jemandem ab, speichert sie die Fehlermeldung mit Zeit, Version, Bereich, Gerätetyp und Mitglied in der Tabelle `fehler_log` (keine eingegebenen Inhalte, höchstens 5 Meldungen pro Sitzung, Netzwerkabbrüche werden nicht gemeldet). Amtsträger sehen die letzten 50 unter 👤 → Verwaltung → Daten → „🐞 Fehlerprotokoll“ (der Admin unter 🛡️ Admin) und können es leeren. Einträge älter als 90 Tage löscht die Datenbank selbst.

**Kopfzeile:** Oben rechts stehen die Symbole Shop, Mitglieder, Profil und (nur für den Admin) Admin, jeweils mit Beschriftung darunter. Das geöffnete Symbol ist orange gefüllt. Links stehen Vereinslogo, Name und Saison. Der orange Balken darunter nennt den Bereich oder die Unterseite und rechts das Datum, auf der Startseite den nächsten Spieltag.

**Design:** Die App sieht aus wie die Ergebnisbilder auf Instagram (Navy #0A1F44, Orange #FF6A13 in den Grafiken, in der App etwas dunkler #F26010 für besseren Kontrast, Blau #1546D8, Überschriften in Anton, Text in Inter; beide Schriften liegen in `css/fonts`). Hat das Gerät „Bewegung reduzieren“ eingestellt, verzichtet die App auf Aufleuchten und sanftes Scrollen. Emojis in der Oberfläche ersetzt `js/design.js` automatisch durch Liniensymbole; Nachrichtentexte und Reaktionen bleiben unverändert. Gegnerlogos liegen in `icons/gegner` (128 × 128, WebP). Für ein neues Logo die Datei dort ablegen, in `icons/gegner/logos.json` und gleichlautend in `js/design.js` unter `LOGOS` ein Namensmuster ergänzen, genaue Muster vor allgemeinen (die automatische Prüfung meldet, wenn beide Listen abweichen). Für die Grafiken danach `claude/animation/gegnerlogos.json` im Claude-Projekt durch den Inhalt von `logos.json` ersetzen. Gegner ohne Logo erscheinen nur mit Namen.

**Sicherheit der Datenbank:** Alle Zugriffsregeln gelten nur für angemeldete Nutzer; die Prüffunktionen (`ist_mitglied()` usw.) sind ohne Anmeldung nicht aufrufbar. Im Supabase-Dashboard unter Authentication → Passwortschutz kann zusätzlich „Leaked password protection“ eingeschaltet werden (je nach Tarif verfügbar).

**Profil oben rechts:** Das Profil ist gruppiert in Meine Daten (Name und Geburtstag, Mein Konto), Einstellungen (Push, Kalender-Abo, Darstellung) und Verein (App teilen, Verwaltung für den Vorstand).

**Startseite:** Der erste Reiter „Start“ ist bewusst aufgeräumt. Im orangen Balken steht der nächste Spieltag mit Datum, darunter die Spiele. Wer dort nicht aufgestellt ist, sieht die Karte „Nächste Spiele“ mit einer Zeile je Mannschaft (Gegner, Uhrzeit, Treffpunkt bzw. Abfahrt) und kann direkt mit Ja/Nein zu- oder absagen; Passive sehen nur die Spiele. Sobald man aufgestellt ist, zeigt die Karte nur noch die eigenen Spiele, bei zwei Mannschaften am selben Spieltag zwei Karten, jeweils mit Tagen bis zum Spiel, Treffpunkt bzw. Abfahrt und „du spielst (Pos. …)“ oder „Ersatz“. Eine feste Mannschaft ist dafür nicht nötig. „Offen für dich“ steht seit v139 ganz oben, noch vor dem Spieltag, und sammelt alles, was noch eine Antwort braucht: Training am Dienstag, solange die Umfrage offen ist und man nicht eingetragen ist (Knopf „Eintragen“ führt zur Umfrage), fehlende Rückmeldungen der nächsten Spieltage („Ich kann“ / „Ich kann nicht“), Termine ohne Antwort („Ich komme“ / „Ich komme nicht“ direkt auf der Startseite, „Vielleicht“ und Personenzahl weiter unter Termine), offene Tipps und beim Vorstand fällige Aufgaben. Darunter kleine Kacheln für Training, Tabellenplatz, „Mein Schnitt“ (nur Aktive mit Ergebnissen in der Saison, Tipp öffnet den eigenen Verlauf), Tippspiel und den nächsten Geburtstag oder das nächste Jubiläum; Geburtstage am selben Tag erscheinen zusätzlich als Glückwunschkarte. Der Vorstand hat eine Leiste mit „📥 PDF“, „＋ Nachricht“, „＋ Umfrage“ (klappt das Formular auf) und „＋ Termin“ (öffnet Termine). Unter „Aktuelles“ folgen Abstimmungen und Nachrichten (lange Texte mit „Weiterlesen“); Vereinstermine stehen unter 📅 Termine, „Offen für dich“ springt direkt dorthin. Löschen steckt beim Vorstand im Menü „···“ oben rechts an jeder Karte.

**Statistik:** Der Reiter hieß bis Dezember 2026 „Schnitt“. Oben stehen Schnittliste, Ergebnisse, Tabelle und „Mehr“; unter „Mehr“ liegen Tippspiel, Vergleich, Dein Jahr und Historie.

**Mannschaftsfarben:** Männer 1 ist blau, Mixed 1 türkis, Mixed 2 lila; Randfarbe, Punkt oder Etikett zeigen das in Terminen, Tabelle und Tippspiel. Auf den Spielkarten (Start, Aufstellung) steht die Mannschaft im dunklen Band, rechts „Heimspiel“ (blau) oder „Auswärts“ (grau).

**Formkurve:** In der Tabelle steht bei jeder Mannschaft die Form der letzten fünf Spiele (grün Sieg, grau Unentschieden, rot Niederlage, neuestes rechts) und neben dem Platz ▲/▼, um wie viele Plätze sich die Mannschaft seit dem vorher hochgeladenen Stand verändert hat. Beides stammt aus den hochgeladenen Tabellen; fehlt eine Woche, fehlen deren Spiele in der Form.

**Tippspiel:** Unter Statistik → Mehr → Tippspiel tippt jeder die Mannschaftspunkte unserer Spiele (8 MP, bei Mixed 2 6 MP; die zweite Zahl ergänzt sich). Wie im Spielplan steht links die Heim-, rechts die Gastmannschaft, unter jedem Feld „Nordrach“ bzw. „Gegner“. Angezeigt werden immer nur die Spiele des nächsten Wochenendes (Woche Mo–So des nächsten Spiels); auch „Tipps offen“ auf der Startseite zählt nur diese. Exakt 3 Punkte, richtige Tendenz 1 Punkt. Tippschluss ist Spielbeginn, fremde Tipps sind erst ab dann sichtbar. Gewertet wird, sobald der Spielbericht hochgeladen ist. Ist das letzte Spiel der Saison 3 Tage vorbei, steht der Sieger fest und trägt dauerhaft einen 🏆 am Namen (bei mehreren Siegen 🏆×2 usw.).

**Letzte Duelle und Hallenschnitt:** Unter „Aufstellung“ hat jedes Spiel eine aufklappbare Zeile „📈“. Darin stehen die letzten Ergebnisse gegen diesen Gegner (Sieg/Unentschieden/Niederlage, MP, Holz) und bei Auswärtsspielen der Schnitt, das Bestergebnis und die Zahl der Spiele unserer Spieler in genau dieser Halle; Aufgestellte stehen oben mit ★. Grundlage sind die hochgeladenen Spielberichte, die Halle kommt aus dem Spielplan.

**Bestleistungen:** Beim Speichern von Spielberichten prüft die App jedes gewertete Ergebnis: neuer Vereinsrekord (über alle Jahre inkl. Historie), persönliche Bestleistung (ab 5 bisherigen Spielen, inkl. Historie) oder beste Leistung der Saison (ab 3 bisherigen Saisonspielen). Gibt es eine, entsteht automatisch eine Glückwunsch-News mit Push an alle. Abschaltbar mit dem Haken „Bestleistungen automatisch als News mit Push“.

**Saisonbericht für die Jahreshauptversammlung:** Unter 👤 → Verwaltung → Verein „Bericht für die Jahreshauptversammlung“ Saison wählen und „Als PDF“ tippen. Das PDF enthält Bilanz, Mannschaftspunkte, Holzschnitt und Tabellenplatz jeder Mannschaft, höchstes Mannschaftsergebnis, Schnittliste, die fünf besten Einzelergebnisse, Trainingsbeteiligung, Arbeitseinsätze mit Helfern, Fehlwurf-Geld und Fahrgeld, die Tippspiel-Rangliste, runde Vereinsjubiläen der Saison und die Vereinstermine.

**Dunkelmodus:** Die App folgt automatisch der Hell-/Dunkel-Einstellung des Handys. Unter 👤 → Darstellung lässt sich Automatisch, Hell oder Dunkel fest wählen (gilt pro Gerät).

**Neue Version:** Kommt ein Update, erscheint oben „Neue Version verfügbar – Jetzt aktualisieren“; ein Tipp lädt die App neu.

**Kasse:** Unten im Reiter 💶 Kasse steht alles rund ums Geld: „Mein Konto“, „Fehlwurf-Geld“ und „Fahrgeld“. Mitglieder ohne Amt haben seit v139 keinen Reiter „Kasse“ mehr (nur fünf Reiter, „Aufstellung“ heißt bei ihnen „Spiele“); ihr Konto erreichen sie über 👤 Profil → „Mein Konto“. Dort sieht jeder sein Fehlwurf-Geld und Fahrgeld je Saison und ob es schon erledigt ist. Fahrgeld wird nach der Hinrunde und nach der Rückrunde ausgezahlt, Fehlwurf-Geld wird am Saisonende bei der Generalversammlung bezahlt; beides wird getrennt abgerechnet, nicht gegengerechnet.

**Neue Registrierung:** Öffnet jemand nach der Registrierung die App, bekommen alle Vorstände eine Push-Nachricht zum Freischalten (höchstens einmal am Tag pro Person).

**Absage-Alarm:** Sagt jemand ab, der für den Spieltag schon aufgestellt ist, bekommt der Vorstand sofort eine Push-Nachricht mit Mannschaft, Position und den Spielern, die zugesagt haben und noch frei sind.

**Kalender-Abo:** Unter 👤 → „Kalender-Abo“ kommen Spiele der Stammmannschaft und alle Spiele, in denen man aufgestellt ist (auswärts ab Abfahrtszeit), die eigenen Trainingszeiten und Arbeitseinsätze in den Handy-Kalender. Der Link ist persönlich und lässt sich neu erzeugen.

**Ergebnis-News:** Beim Speichern von Spielberichten entsteht auf Wunsch automatisch eine News mit Ergebnis, Mannschaftspunkten, Holz und dem besten Spieler jeder Mannschaft, dazu eine Push-Nachricht.

**PDF-Export:** Schnittliste, Fehlwurf-Geld, Aufstellung (pro Spieltag) und Trainings-Schnittliste haben einen Knopf „📄 Als PDF“ (bei der Aufstellung nur „PDF“, neben der Spieltagwahl), ebenso das Fahrgeld (mit Übersicht je Fahrer und allen Fahrten). Alle PDFs haben das Design der App: dunkler Kopf mit Logo, oranger Balken mit dem Titel, Überschriften in Anton (`css/fonts/anton.ttf`). Im Aufstellungs-PDF steht jedes Spiel mit Logos, Heim links und Gast rechts, „Heimspiel“ blau und „Auswärts“ grau. Kopf, Farben und Fußzeile stehen in `js/pdf.js`.

**Training:** Die Umfrage ist von Sonntag 12 Uhr bis Dienstag 20 Uhr offen. Es gibt die Zeiten 17, 18, 19 und 20 Uhr mit maximal 4 Spielern pro Uhrzeit. Neben der Uhrzeit steht die Belegung, z. B. „3/4“. Die Datenbank lässt keinen fünften Eintrag zu. Außerhalb der Umfragezeit lässt sie auch keinen neuen Eintrag zu (Funktion `training_umfrage_offen()`), austragen geht immer. Jeder kann sich pro Trainingstag nur für eine Uhrzeit eintragen; wer wechseln will, trägt sich erst aus und dann neu ein. Wer immer zur selben Zeit kommt, bekommt unter 👤 → Verwaltung → „Spieler und Mitglieder“ einen festen Platz („Training: immer 17 Uhr“). Er wird dann jeden Sonntag um 12 Uhr automatisch eingetragen, sofern die Uhrzeit noch frei ist, und trägt sich aus, wenn er nicht kann. Spieler ohne Konto trägt der Vorstand über „entfernen“ aus.

Beträge, Trainingszeiten und Plätze änderst du unter 🛡️ Admin → „Beträge und Regeln“. Die Vorgaben dafür stehen in `js/config.js` (`EINSTELLUNGEN`).

## Kosten

Für einen Verein dieser Größe ist alles kostenlos. Eine Einschränkung gibt es: Supabase pausiert Gratis-Projekte nach einer Woche ohne Nutzung. Während der Saison passiert das durch die wöchentliche Umfrage nicht. Nach einer langen Sommerpause startest du das Projekt im Supabase-Dashboard mit einem Klick wieder.

**Lesbarkeit und Einstieg (v139):** Auf der Anmeldeseite lässt sich das Passwort mit „Anzeigen“ prüfen, beim Registrieren steht ein Hinweis mit Beispiel, dass der Name genau wie im Spielbericht geschrieben werden muss. Beim Freischalten vergleicht die App den Namen mit den Spielberichten: „✓ Im Spielbericht gefunden“, ein Vorschlag bei ähnlichem Namen (Tippfehler, vertauschte Felder) mit „Übernehmen“, der den Namen ändert, oder der Hinweis, dass die Person wohl neu ist. Bei Schriftgröße „Groß“ oder „Sehr groß“ (👤 → Darstellung) zeigt die Schnittliste in der Ansicht „Kompakt“ eine Karte pro Spieler statt der Tabelle, die eigene Karte ist orange umrandet. Nach dem Speichern erscheint eine große grüne Bestätigung in der Mitte; Fehler und Hinweise bleiben unten.

**Name nach der Freigabe fest (v140):** Vor- und Nachname verbinden ein Mitglied mit Ergebnissen und Kasse. Nach der Freigabe ändern ihn deshalb nur noch Amtsträger (außer Kassenprüfer) unter Mitglieder → Name. Unter Profil → Name und Geburtstag steht er für alle anderen als fester Text.
