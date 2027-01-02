// Hilfe je Seite: höchstens vier kurze Sätze zu genau der Seite, die gerade offen ist (Knopf „Hilfe“ oben rechts).
// Ändert sich ein Knopf oder ein Name in der App, hier mit anpassen. *Wort* wird fett gezeigt.
// Kein Knopf: Startseite, Absage, Admin-Bereich und Seiten, die selbst nur erklären (OHNE_HILFE).
export const OHNE_HILFE = ['news', 'absage', 'admin', 'profil/hilfe', 'profil/neues', 'profil/regeln', 'profil/teilen'];
const VERWANDT = 'Ein Tipp auf *Mehr* ganz oben führt zurück zur Übersicht.';
export const HILFE = {
  'spiele': ['Spieltag', ['Tippe auf ein Spiel. Dort stehen Treffpunkt oder Abfahrt, Aufstellung und Mitfahren.', 'Oben wählst du einen anderen Spieltag.', 'Alle aktiven Spieler sind automatisch eingeplant. Nur wer nicht kann, tippt auf *Ich kann nicht*.'], { sport: 'Mit *Wer kann, wer nicht* siehst du alle Absagen und trägst sie für andere ein.' }],
  'spiele/spiel': ['Ein Spiel', ['Oben stehen Anpfiff und Treffpunkt oder Abfahrt. *Route in Google Maps* startet die Navigation.', 'Kannst du nicht, tippe auf *Ich kann nicht*.', 'Bei Auswärtsspielen: *Mitfahren* nimmt einen freien Platz. Fährst du selbst, biete Plätze an.'], { sport: '*Aufstellung eintragen*, *Fahrer eintragen* und *Gegner, Zeit oder Ort ändern* siehst nur du mit deinem Amt.' }],
  'spiele/aufstellung': ['Aufstellung eintragen', ['Wähle für jede Position einen Spieler.', '✅ ist eingeplant, ❌ hat abgesagt, 🔒 ist in Männer 1 festgespielt.', '*Vorschlag nach Zusagen* füllt die Liste vor, du kannst alles ändern.', 'Mit *Speichern* bekommen die Aufgestellten eine Push-Nachricht.']],
  'spiele/taktik': ['Taktik', ['Wähle oben das Auswärtsspiel.', 'Die App rechnet aus den bisherigen Ergebnissen, welche Aufstellung die höchste Siegchance hat.', 'Es ist eine Schätzung. Die Aufstellung selbst trägst du beim Spiel ein.']],
  'spiele/pokal': ['Pokal', ['Hier stehen die Pokalspiele mit Rangliste und Durchgängen.', 'In jedem Satz gibt es 4, 3, 2 und 1 Punkt. Die ersten zwei Mannschaften kommen weiter.'], { sport: 'Mit *Pokalspiel eintragen* legst du ein neues an.' }],
  'schnitt/ergebnisse': ['Ergebnisse', ['Jedes Kästchen ist ein Spieltag. Blau ist gewonnen, dunkelgrau verloren.', 'Tippe auf ein Kästchen, dann siehst du die Einzelergebnisse.']],
  'schnitt/bericht': ['Spielbericht', ['Hier stehen alle Duelle des Spiels mit Kegeln und Punkten.', 'MP ist der Mannschaftspunkt. Ihn holt, wer sein Duell gewinnt.', 'Hast du gespielt, macht *Mein Ergebnis als Bild teilen* daraus ein Bild, zum Beispiel für WhatsApp.']],
  'schnitt/tabelle': ['Tabelle', ['Oben wählst du die Mannschaft.', '▲ und ▼ zeigen, wie viele Plätze eine Mannschaft gewonnen oder verloren hat.', 'Unter der Tabelle stehen Heim und auswärts, alle Spiele der Liga und der Verlauf.']],
  'schnitt/rekorde': ['Rekorde', ['Hier stehen die besten Ergebnisse dieser Saison.', 'Oben wählst du alle Mannschaften zusammen oder eine einzelne.']],
  'schnitt/tipp': ['Tippspiel', ['Tippe für jedes Spiel, wie viele Mannschaftspunkte beide Seiten holen.', 'Danach auf *Tipps speichern* tippen.', 'Wie gezählt wird, steht unter *So wird getippt und gezählt*.']],
  'training': ['Training eintragen', ['Tippe bei deiner Uhrzeit auf *Eintragen*. Volle Kegel heißen: Der Platz ist weg.', 'Andere Uhrzeit: auf *Wechseln* tippen. Doch keine Zeit: auf *Austragen*.', 'Eintragen geht ab Sonntag 12 Uhr für den nächsten Dienstag.'], { vorstand: 'Den Trainingsplan ändern Vorstände und Sportwarte unten auf der Seite.' }],
  'training/live': ['Training live', ['Läuft der Streaming-PC, siehst du hier, was gerade auf den Bahnen gespielt wird.', 'Steht dein Durchgang ohne Namen da, tippe auf *Das war ich* oder wähle den Namen von jemand anderem.']],
  'training/schnitt': ['Deine Trainingsergebnisse', ['Oben steht dein Schnitt im Training, darunter jeder Durchgang.', 'Fehlt ein Ergebnis, trägst du es unten selbst ein. Ein Durchgang hat 120 Wurf.', 'Was Gasse und Abräumen bedeuten, zeigt *Gasse und Abräumen erklärt*.']],
  'training/verlauf': ['Trainingsverlauf', ['Oben wählst du, was die Kurve zeigt: *Schnitt*, *Fehlwürfe*, *Gasse* oder *km/h*.', 'Der orange Punkt ist deine letzte Trainingswoche, die gestrichelte Linie dein Mittelwert.', 'Darunter stehen die letzten vier Wochen im Vergleich zu den vier davor.', 'Diese Seite siehst nur du.']],
  'training/duell': ['Duell', ['Tippe auf *Jemanden herausfordern* und wähle ein Mitglied.', 'Es zählt der erste Trainingstag, an dem ihr beide 120 Wurf spielt.', 'Ihr habt dafür 14 Tage Zeit.']],
  'training/liste': ['Trainings-Schnittliste', ['Hier stehen alle mit eingetragenen Trainingsergebnissen, der beste Schnitt zuerst.', 'Die Zeile mit dem orangen Strich bist du.']],
  'schnitt/liste': ['Schnittliste', ['Der Schnitt ist, wie viele Kegel jemand im Spiel durchschnittlich trifft.', 'Tippe auf einen Namen, dann siehst du alle seine Spiele.', '▲ und ▼ zeigen die Plätze seit dem vorigen Spieltag.', 'Die Zeile mit dem orangen Strich bist du.']],
  'schnitt/spieler': ['Ein Spieler', ['Oben stehen Schnitt und Platz, dazu daheim und auswärts.', 'Die Kurve zeigt jedes Spiel der Saison, darunter stehen alle Ergebnisse.']],
  'schnitt/mehr': ['Statistik, Mehr', ['Unter *Über dich* findest du dein Jahr und deine Ziele.', 'Unter *Ranglisten* siehst du, wer am meisten trainiert, Punkte holt und in der Liga vorn liegt.', 'Frühere Saisons stehen unter *Historie*.']],
  'schnitt/liga': ['Liga-Rangliste', ['Alle Spieler der Liga nach ihrem Schnitt, Nordracher fett.', 'Oben wählst du die Mannschaft und ob alle Spiele zählen oder nur daheim oder auswärts.', VERWANDT]],
  'schnitt/punkte': ['Punktesammler', ['Einen Mannschaftspunkt holt, wer sein Duell gewinnt.', 'Oben wechselst du zwischen Mannschaftspunkten und Satzpunkten.', VERWANDT]],
  'schnitt/fleiss': ['Die Fleißigsten', ['Oben wählst du Würfe, Trainings oder Spiele.', 'Würfe zählen nur, wenn das Ergebnis eingetragen ist.', VERWANDT]],
  'schnitt/einsaetze': ['Einsätze und Festspielen', ['Wer oft in Männer 1 spielt, darf ab einem Stichtag nicht mehr in den Mixed-Mannschaften aushelfen.', '*wäre fest* heißt: Nach heutigem Stand trifft es diese Person.', VERWANDT]],
  'schnitt/vergleich': ['Vergleich', ['Wähle oben zwei Spieler, dann stehen ihre Zahlen nebeneinander.', VERWANDT]],
  'schnitt/jahr': ['Dein Jahr', ['Hier steht deine Saison auf einen Blick.', 'Mit *Ziel setzen* nimmst du dir etwas vor. Dein Ziel siehst nur du.', '*Mein Jahr als Bild teilen* macht daraus ein Bild, ohne Geldbeträge.', VERWANDT]],
  'schnitt/historie': ['Historie', ['Oben wählst du Saisons, Spieler oder die Bestenliste.', 'Bei *Saisons* kannst du bis 2018/2019 zurückblättern.', VERWANDT]],
  'schnitt/berichte': ['Spielberichte', ['Tippe auf *PDF hochladen* und wähle eine oder mehrere Dateien von kegel-sport.info.', 'Die App erkennt selbst, was es ist. Prüfe die Angaben und speichere.', 'Schnittliste, Ergebnisse und Fehlwurf-Geld stimmen danach von allein.']],
  'kasse/konto': ['Mein Konto', ['Oben steht, was du noch zahlst oder bekommst.', 'Fehlwurf-Geld zahlst du am Saisonende bei der Generalversammlung.', 'Fahrgeld bekommst du nach der Hinrunde und nach der Rückrunde.', 'Deine Beträge sehen nur du und die Amtsträger.']],
  'kasse/fwgeld': ['Fehlwurf-Geld', ['Hat jemand bezahlt, setze den Haken in seiner Zeile.', '*Alle erinnern* schickt jedem ohne Haken seinen eigenen Betrag aufs Handy.', '*Als PDF* gibt die Liste zum Ausdrucken.']],
  'kasse/fahrgeld': ['Fahrgeld', ['Wähle oben Hinrunde oder Rückrunde.', 'Nach der Auszahlung setzt du den Haken beim Fahrer.', 'Fehlt eine Fahrt, trage den Fahrer beim Spiel nach.']],
  'verein': ['Verein', ['Oben stehen die nächsten Termine. Tippe einen an, um zu- oder abzusagen.', 'Bist du länger weg, trage es unter *Urlaub und Abwesenheit* ein.', 'Schriftgröße und Push-Nachrichten änderst du unter *Einstellungen*.', 'Klemmt etwas an der Bahn, melde es unter *Kegelbahn*.']],
  'einsatz': ['Termine', ['Hier stehen Spiele, Training, Vereinstermine und Geburtstage nach Datum.', 'Tippe auf einen Termin, um mehr zu sehen oder zu antworten.']],
  'einsatz/termine': ['Vereinstermine', ['Tippe auf *Komme*, *Vielleicht* oder *Nein*. Ändern geht jederzeit genauso.', 'Bringst du jemanden mit, trage die Personenzahl ein und tippe auf *Speichern*.'], { vorstand: 'Mit *Neuer Termin* legst du einen an.' }],
  'einsatz/einsaetze': ['Arbeitseinsätze', ['Hier steht, wer wann wobei hilft.', 'Bist du eingeteilt, steht das direkt unter dem Datum.'], { vorstand: 'Mit *Neuer Arbeitseinsatz* legst du einen an und teilst Helfer ein.' }],
  'einsatz/geburtstage': ['Geburtstage', ['Hier stehen alle, die ihren Geburtstag freigegeben haben.', 'Deinen eigenen trägst du unter *Einstellungen*, *Meine Daten* ein.']],
  'mitglieder': ['Mitglieder', ['Oben wählst du eine Mannschaft.', 'Tippe auf einen Namen, um mehr zu sehen.'], { vorstand: 'Wer sich neu anmeldet, steht oben unter *Wartet auf Freigabe*.' }],
  'mitglieder/mitglied': ['Ein Mitglied', ['Hier stehen die Angaben zu diesem Mitglied.'], { vorstand: 'Mannschaft, aktiv oder passiv und Trainingsplatz stellst du hier ein. Ämter vergeben nur der 1. und 2. Vorstand.' }],
  'profil/einstellungen': ['Einstellungen', ['*Push-Nachrichten*: Was auf dein Handy kommt.', '*Schrift und Farben*: Größere Schrift, hell oder dunkel.', '*Handy-Kalender*: Deine Spiele im Kalender des Handys.']],
  'profil/daten': ['Meine Daten', ['Der Geburtstag ist freiwillig. Andere sehen ihn nur mit Haken.', 'Deine Bestleistung erhöht sich von selbst, wenn du sie im Spiel überbietest.', 'Stimmt dein Name nicht, melde dich beim Vorstand.']],
  'profil/push': ['Push-Nachrichten', ['Tippe auf *Push einschalten* und danach auf *Erlauben*.', 'Darunter wählst du, welche Nachrichten du haben willst.', 'Beim iPhone geht es nur, wenn die App vorher auf dem Home-Bildschirm liegt.']],
  'profil/darstellung': ['Schrift und Farben', ['Wähle die Schriftgröße, die du gut lesen kannst.', 'Dunkel schont abends die Augen.', 'Die Wahl gilt nur auf diesem Gerät.']],
  'profil/kalender': ['Handy-Kalender', ['Mit *Abonnieren* kommen deine Spiele, Trainingszeiten und Arbeitseinsätze in den Kalender.', 'Änderungen kommen danach von selbst.', 'Klappt es nicht, hilft *So geht es auf deinem Handy*.']],
  'profil/abwesenheit': ['Urlaub und Abwesenheit', ['Trage den ersten und den letzten Tag ein und tippe auf *Eintragen*.', 'Für alle Spieltage in dieser Zeit bist du dann abgesagt.', 'Löschst du den Eintrag, sind auch die Absagen weg.']],
  'profil/bahn': ['Kegelbahn', ['Klemmt etwas? Schreib kurz, welche Bahn es ist und was fehlt, und tippe auf *Melden*.', 'Der Vorstand bekommt die Meldung sofort als Aufgabe.']],
  'profil/material': ['Material', ['Hier steht, was im Schrank liegt und was knapp wird.'], { vorstand: 'Mit + und − änderst du die Menge.' }],
  'profil/haenger': ['Hänger je Bahn', ['Ein Hänger ist ein verhedderter Kegel, den jemand von Hand lösen musste.', 'Die App zählt ihn, wenn beim Spielen die Tür der Anzeigetafel aufgeht.', 'Oben wählst du 30 Tage oder die ganze Saison.']],
  'profil/wuensche': ['Wünsche an die App', ['Schreib auf, was dir fehlt oder dich stört, und tippe auf *Wunsch abschicken*.', 'Gefällt dir ein Wunsch von anderen, tippe auf *Finde ich auch*.', 'Alle Mitglieder sehen die Wünsche mit Namen.']],
  'profil/kegelstueble': ['Neues aus dem Kegelstüble', ['Hier stehen kurze Meldungen aus dem Kegelstüble, zum Beispiel zu Aktionen.', 'Nach dem letzten Tag verschwinden sie von selbst.', 'Nachrichten aufs Handy schaltest du unter *Einstellungen*, *Push-Nachrichten* ab.']],
  'profil/aufgaben': ['Aufgaben', ['Hier stehen die Aufgaben der Vorstandschaft und Meldungen zur Kegelbahn.', 'Neue Aufgaben legst du unten an. Alle Amtsträger bekommen eine Push-Nachricht.']],
  'profil/verwaltung': ['Spielplan, Orte, Saisonbericht', ['Tippe auf eine Zeile, um sie aufzuklappen.', 'Den Bericht für die Generalversammlung gibt es ganz unten als PDF.']],
  'vorstand': ['Vorstand', ['Unter *Zu erledigen* steht, was gerade offen ist. Ein Tipp führt direkt hin.', 'Unter *Eintragen* legst du Neues an.', 'Darunter stehen Spielbetrieb, Mitglieder und Kasse sowie Kegelstüble und Homepage.']],
  'vorstand/nachricht': ['Nachricht schreiben', ['Titel und Text eintragen, dann auf *Veröffentlichen* tippen.', 'Mit *Später* wählst du einen Zeitpunkt.', 'Mit dem Haken bei *Push an alle senden* bekommen alle eine Benachrichtigung.', 'Auf der Homepage steht die Nachricht nur, wenn du den Haken dafür setzt.']],
  'vorstand/abstimmung': ['Abstimmung anlegen', ['Frage eintragen, darunter jede Antwort in eine eigene Zeile.', 'Kurze Antworten passen nebeneinander und lassen sich leichter antippen.', 'Mit *Abstimmung starten* erscheint sie bei allen auf der Startseite.']],
  'vorstand/anfragen': ['Anfragen von der Homepage', ['Hier stehen Nachrichten von der Homepage, aus *Kontakt* und *Mitglied werden*.', 'Nach sechs Monaten werden sie automatisch gelöscht.']],
  'vorstand/kegelstueble': ['Kegelstüble auf der Homepage', ['Was du hier änderst, steht danach auf der Homepage.', 'Es dauert etwas, bis die Homepage den neuen Stand zeigt.']],
  'vorstand/ehrungen': ['Ehrungen', ['Hier steht, wer im gewählten Jahr eine runde Zahl an Jahren im Verein ist.', 'Hake ab, ob die Urkunde da und überreicht ist. Ein zweiter Tipp nimmt den Haken zurück.', 'Was nicht überreicht ist, steht im nächsten Jahr wieder oben.', 'Fehlt ein Eintrittsdatum, trage es beim Mitglied ein.']],
  'vorstand/saison': ['Saisonwechsel', ['Beginnt drei Wochen nach dem letzten Spieltag. Der Knopf mit dem Pfeil führt zur richtigen Stelle.', '*Erledigt, weiter* hakt den Schritt für alle Amtsträger ab.', '*Später, nächster Schritt* lässt ihn offen.', 'Ein Haken lässt sich zurücknehmen: Schritt antippen, dann *Haken entfernen*.']],
  'vorstand/bahn': ['Bahnbelegung', ['Hier siehst du, wann die Bahnen durch Training, Heimspiele und Vermietungen belegt sind.', 'Vermietungen trägt die Pächterin oder der Pächter ein.']],
  'kegelstueble': ['Kegelstüble', ['*Anfragen*: Wer über die Homepage eine Bahn mieten will.', '*Bahnbelegung*: Was schon belegt ist. Dort trägst du Vermietungen ein.', '*Homepage*: Neues schreiben, Öffnungszeiten, Speisekarte und Fotos.']],
};
// Welche Hilfe gehört zur offenen Seite? sub ist S.sub der App.
export function hilfeSchluessel(tab, sub = {}) {
  const s = sub;
  if (tab === 'spiele') return s.aufst === 'taktik' ? 'spiele/taktik' : s.aufst === 'pokal' ? 'spiele/pokal' : s.bearbeite ? 'spiele/aufstellung' : s.spiel ? 'spiele/spiel' : 'spiele';
  if (tab === 'schnitt') { const u = s.schnitt ?? 'liste'; return u === 'ergebnisse' && s.bericht ? 'schnitt/bericht' : u === 'liste' && s.spieler ? 'schnitt/spieler' : `schnitt/${u}`; }
  const u = { training: s.training === 'umfrage' ? null : s.training, kasse: s.kasse ?? 'konto', einsatz: s.termine === 'uebersicht' ? null : s.termine, mitglieder: s.mitglied ? 'mitglied' : null, profil: s.profil, vorstand: s.vorstand }[tab];
  return u ? `${tab}/${u}` : tab;
}
// [Überschrift, Sätze] oder null; rechte = { vorstand, sport } ergänzt einen Satz für Amtsträger
export function hilfeFuer(tab, sub, rechte = {}) {
  const h = HILFE[hilfeSchluessel(tab, sub)]; if (!h) return null;
  const mehr = Object.entries(h[2] ?? {}).filter(([r]) => rechte[r]).map(([, t]) => t);
  return [h[0], [...h[1], ...mehr]];
}
