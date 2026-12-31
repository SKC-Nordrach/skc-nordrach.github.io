// Tests der Rechenlogik (Schnitt, Fehlwurf-Geld, Fahrgeld, Training, Geburtstage).
// Ausführen im Repo-Ordner:  TZ=Europe/Berlin node --test tests/
// Die Tests ändern nichts an der App und brauchen keine Datenbank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  saisonVon, geldRegel, setzeRegeln, trainingstag, umfrageOffen, abfahrt,
  schnittliste, rundeVon, fahrgeld, kasseStand, parseSpielplanCsv, importAbgleich, verlauf, trainingsAuswertung, fleissigste, erinnerungStandard,
} from '../js/logic.js';
import { naechstesDatum, jahreImVerein, anstehendeFeste } from '../js/feste.js';

const nah = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// ---------- Saison ----------
test('Saison läuft von Juli bis Juni', () => {
  assert.equal(saisonVon('2026-07-01'), '2026/2027');
  assert.equal(saisonVon('2027-06-30'), '2026/2027');
  assert.equal(saisonVon('2027-07-01'), '2027/2028');
  assert.equal(saisonVon('2026-06-30'), '2025/2026');
});

// ---------- Geldregeln ----------
test('Geldregeln aus config.js: Fehlwurf 0,25 €, 0,20 €/km, Fahrgeld 2026/27 ab Spieltag 4, danach ab 1', () => {
  setzeRegeln(null);
  assert.deepEqual(geldRegel('2026/2027'), { ab: '2026/2027', fehlwurf: 0.25, km: 0.20, abSpieltag: 4 });
  assert.equal(geldRegel('2027/2028').abSpieltag, 1);
  assert.equal(geldRegel('2030/2031').abSpieltag, 1, 'spätere Saisons übernehmen die letzte Regel');
  assert.equal(geldRegel('2025/2026').abSpieltag, 4, 'frühere Saisons fallen auf die erste Regel zurück');
});

// ---------- Fehlwurf-Geld und Schnitt ----------
const erg = [
  { name: 'Muster Max', gewertet: true, volle: 350, abr: 180, fw: 4, ges: 530, heim: true, datum: '2026-10-10', mannschaft: 1, bericht_id: 1 },
  { name: 'Muster Max', gewertet: false, volle: 170, abr: 90, fw: 3, ges: 260, heim: false, datum: '2026-10-17', mannschaft: 1, bericht_id: 2 },
  { name: 'Muster Max', gewertet: true, volle: 360, abr: 160, fw: 2, ges: 520, heim: false, datum: '2026-10-24', mannschaft: 1, bericht_id: 3 },
  { name: 'Beispiel Eva', gewertet: true, volle: 380, abr: 170, fw: 1, ges: 550, heim: true, datum: '2026-10-24', mannschaft: 2, bericht_id: 3 },
];

test('Fehlwurf-Geld: 0,25 € je Fehlwurf, Fehlwürfe aus Auswechslungen getrennt ausgewiesen', () => {
  setzeRegeln(null);
  const z = schnittliste(erg).zeilen.find(x => x.name === 'Muster Max');
  assert.equal(z.fw_euro, 1.5);          // 4 + 2 Fehlwürfe aus gewerteten Spielen
  assert.equal(z.fw_wechsel_euro, 0.75); // 3 Fehlwürfe aus dem Auswechselspiel
  assert.equal(schnittliste(erg).summe, 2.5); // 1,50 + 0,75 + 0,25 (Eva)
});

test('Schnitt: Auswechselspiele zählen nicht, Heim und Auswärts getrennt', () => {
  const z = schnittliste(erg).zeilen.find(x => x.name === 'Muster Max');
  assert.equal(z.gesamt.spiele, 2);
  assert.equal(z.gesamt.ges, 525);
  assert.equal(z.heim.ges, 530);
  assert.equal(z.auswaerts.ges, 520);
  assert.equal(z.heim.spiele + z.auswaerts.spiele, z.gesamt.spiele);
});

test('Schnittliste: Platz nach Gesamtschnitt, Stammmannschaft aus dem Profil', () => {
  const { zeilen } = schnittliste(erg, [{ vorname: 'Max', nachname: 'Muster', mannschaft: 3 }]);
  assert.deepEqual(zeilen.map(z => [z.platz, z.name]), [[1, 'Beispiel Eva'], [2, 'Muster Max']]);
  assert.equal(zeilen[1].mannschaft, 3, 'Profil geht vor der meistgespielten Mannschaft');
  assert.equal(zeilen[0].mannschaft, 2, 'ohne Profil die Mannschaft, in der am häufigsten gespielt wurde');
  assert.equal(zeilen[0].vorsprung, 25);
});

test('Verlauf: laufender Schnitt nur aus gewerteten Spielen', () => {
  const v = verlauf('Muster Max', erg);
  assert.deepEqual(v.map(x => x.schnitt), [530, 530, 525]);
});

// ---------- Fahrgeld ----------
const orte = [{ id: 1, km_einfach: 25.4 }, { id: 2, km_einfach: 0, heim: true }];
const spiele = (saisonDatum, tage = [1, 2, 3, 4, 5, 9, 10, 18]) =>
  tage.map((t, i) => ({ id: i + 1, spieltag: t, mannschaft: 1, heim: false, spielort_id: 1, anpfiff: saisonDatum }));

test('Fahrgeld 2026/27: erst ab Spieltag 4, km hin und zurück × 0,20 €', () => {
  setzeRegeln(null);
  const sp = spiele('2026-10-10T12:00:00Z');
  const p = fahrgeld(sp, sp.map(s => ({ spiel_id: s.id, profile_id: 'a' })), orte).get('a');
  assert.equal(p.fahrten, 5);
  assert.equal(p.km, 254);
  nah(p.euro, 50.8);
});

test('Fahrgeld 2027/28: ab Spieltag 1', () => {
  const sp = spiele('2027-10-10T12:00:00Z');
  assert.equal(fahrgeld(sp, sp.map(s => ({ spiel_id: s.id, profile_id: 'a' })), orte).get('a').fahrten, 8);
});

test('Fahrgeld: Heimspiele zählen nie', () => {
  const sp = [{ id: 1, spieltag: 10, mannschaft: 1, heim: true, spielort_id: 2, anpfiff: '2026-11-01T12:00:00Z' }];
  assert.equal(fahrgeld(sp, [{ spiel_id: 1, profile_id: 'a' }], orte).size, 0);
});

test('Fahrgeld: Hinrunde = erste Hälfte der Spieltage (bei 18 Spieltagen 1–9)', () => {
  const sp = spiele('2026-10-10T12:00:00Z');
  const fahrten = sp.map(s => ({ spiel_id: s.id, profile_id: 'a' }));
  assert.equal(fahrgeld(sp, fahrten, orte, 'hin').get('a').fahrten, 3);  // 4, 5, 9
  assert.equal(fahrgeld(sp, fahrten, orte, 'rueck').get('a').fahrten, 2); // 10, 18
});

test('Hinrunde bei unvollständigem Spielplan (bekannte Schwäche, Roadmap P2.4)', { todo: 'Grenze hängt vom höchsten importierten Spieltag ab' }, () => {
  const nurHinrunde = spiele('2026-10-10T12:00:00Z', [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(rundeVon(nurHinrunde)({ spieltag: 6, mannschaft: 1 }), 'hin');
});

// ---------- Abfahrt ----------
test('Abfahrt = Anpfiff − 1 Stunde − Fahrtzeit, auf 15 Minuten abgerundet', () => {
  assert.equal(abfahrt('2026-12-12T15:00:00Z', 35).toISOString(), '2026-12-12T13:15:00.000Z');
  assert.equal(abfahrt('2026-12-12T15:00:00Z', 30).toISOString(), '2026-12-12T13:30:00.000Z');
  assert.equal(abfahrt(null, 30), null);
});

// ---------- Training ----------
test('Trainingstag: ab Sonntag 12 Uhr der nächste Dienstag, vorher der laufende', () => {
  assert.equal(trainingstag(new Date('2026-12-20T10:59:00Z')), '2026-12-15'); // So 11:59 MEZ
  assert.equal(trainingstag(new Date('2026-12-20T11:00:00Z')), '2026-12-22'); // So 12:00 MEZ
  assert.equal(trainingstag(new Date('2026-12-22T18:00:00Z')), '2026-12-22'); // Di abends
  assert.equal(trainingstag(new Date('2027-07-04T10:00:00Z')), '2027-07-06'); // Sommerzeit: So 12:00 MESZ
});

test('Umfrage offen bis Dienstag zur letzten Trainingszeit (20 Uhr)', () => {
  setzeRegeln(null);
  assert.equal(umfrageOffen(new Date('2026-12-22T18:59:00Z')), true);
  assert.equal(umfrageOffen(new Date('2026-12-22T19:00:00Z')), false);
  assert.equal(umfrageOffen(new Date('2026-12-21T12:00:00Z')), true);
});

test('Trainingsauswertung: vor der Runde, während der Runde, gesamt', () => {
  const umfrage = [{ profile_id: 'a', datum: '2026-08-04' }, { profile_id: 'a', datum: '2026-10-06' }, { profile_id: 'b', datum: '2026-10-06' }];
  const tr = [{ profile_id: 'a', datum: '2026-10-06', ges: 500, volle: 330, abr: 170, fw: 5 }, { profile_id: 'a', datum: '2026-10-06', ges: 520, volle: null, abr: null, fw: null }];
  const vor = trainingsAuswertung(umfrage, tr, 'vor', '2026-09-19', '2026-12-18');
  const waehrend = trainingsAuswertung(umfrage, tr, 'waehrend', '2026-09-19', '2026-12-18');
  const gesamt = trainingsAuswertung(umfrage, tr, 'gesamt', '2026-09-19', '2026-12-18');
  assert.equal(vor.teilnahmen, 1);
  assert.equal(waehrend.teilnahmen, 2);
  assert.equal(gesamt.teilnahmen, 3);
  assert.equal(waehrend.durchgaenge, 2);
  assert.equal(waehrend.wuerfe, 240);
  assert.equal(waehrend.schnitt, 510);
  assert.equal(waehrend.spieler.find(s => s.id === 'a').volle, 330, 'freiwillige Felder nur aus vorhandenen Werten');
});

// ---------- Die Fleißigsten ----------
test('Die Fleißigsten: Würfe, Trainings und Spiele über alle Mannschaften, gleiche Zahl teilt den Platz', () => {
  const namen = { a: 'Muster Max', b: 'Becker Peter', c: 'Wolf Sabine' };
  const f = fleissigste({
    umfrage: [['a', '2026-12-01'], ['a', '2026-12-01'], ['b', '2026-12-01'], ['b', '2026-12-08'], ['c', '2026-12-08'], ['c', '2026-12-22']].map(([profile_id, datum]) => ({ profile_id, datum })),
    ergebnisse: [['a', '2026-12-01'], ['a', '2026-12-01'], ['a', '2026-12-09'], ['b', '2026-12-01']].map(([profile_id, datum]) => ({ profile_id, datum, ges: 500 })),
    spiele: [['Muster Max', 1], ['Muster Max', 1], ['Muster Max', 2], ['Becker Peter', 3], ['Wolf Sabine', 2]].map(([name, mannschaft], i) => ({ name, mannschaft, gewertet: i > 0 })),
    nameVon: id => namen[id], heute: '2026-12-22' });
  assert.deepEqual(f.wuerfe.map(x => [x.platz, x.name, x.wert, x.durchgaenge]), [[1, 'Muster Max', 360, 3], [2, 'Becker Peter', 120, 1]], 'ohne Ergebnis keine Würfe');
  assert.deepEqual(f.trainings.map(x => [x.platz, x.name, x.wert]), [[1, 'Becker Peter', 2], [1, 'Muster Max', 2], [3, 'Wolf Sabine', 1]], 'zwei Uhrzeiten sind ein Training, heute zählt noch nicht');
  assert.deepEqual(f.spiele.map(x => [x.platz, x.name, x.wert]), [[1, 'Muster Max', 3], [2, 'Becker Peter', 1], [2, 'Wolf Sabine', 1]], 'Einwechslungen zählen mit');
  assert.deepEqual(f.spiele[0].je, { 1: 2, 2: 1, 3: 0 });
  assert.deepEqual([f.wochen, f.summe], [2, 480]);
});

test('Die Fleißigsten: ohne Daten leere Listen', () => {
  const f = fleissigste({ umfrage: [], ergebnisse: [], spiele: [], nameVon: () => '?', heute: '2026-12-22' });
  assert.deepEqual([f.wuerfe, f.trainings, f.spiele, f.summe], [[], [], [], 0]);
});

// ---------- Spielplan-Import ----------
test('Spielplan-Import aus der Excel-Zeile', () => {
  const orteListe = [{ id: 1, name: 'Hans-Jakob Kegelstüble Nordrach', heim: true }, { id: 7, name: 'Ninepin Kegelcenter Lahr' }];
  const { zeilen, fehler } = parseSpielplanCsv(
    'Spieltag;Datum;Uhrzeit;Mannschaft;H/A;Gegner;Spielort\n' +
    '9;12.12.2026;13:00;Männer 1;Heim;SG Unterkirnach;\n' +
    '10;19.12.2026;16:15;2;Auswärts;SG Lahr;Ninepin Kegelcenter Lahr\n' +
    '11;09.01.2027;14:00;Mixed 3;A;Unbekannt;Gibtsnicht', orteListe);
  assert.equal(zeilen.length, 3);
  assert.deepEqual([zeilen[0].mannschaft, zeilen[0].heim, zeilen[0].spielort_id], [1, true, 1]);
  assert.deepEqual([zeilen[1].mannschaft, zeilen[1].heim, zeilen[1].spielort_id], [2, false, 7]);
  assert.equal(fehler.length, 2, 'unbekannte Mannschaft und unbekannter Spielort werden gemeldet');
});

test('Spielplan-Import meldet fehlendes Datum und doppelte Zeilen', () => {
  const orte = [{ id: 1, name: 'Nordrach', heim: true }];
  const { fehler } = parseSpielplanCsv('9;;13:00;1;H;A;\n9;12.12.2026;13:00;1;H;A;\n9;13.12.2026;13:00;1;H;B;', orte);
  assert.equal(fehler.length, 2); assert.match(fehler[0], /Datum/); assert.match(fehler[1], /doppelt/);
});
test('Zweiter Import ändert vorhandene Spiele statt sie doppelt anzulegen', () => {
  const orte = [{ id: 1, name: 'Nordrach', heim: true }, { id: 7, name: 'Lahr' }];
  const lies = t => parseSpielplanCsv(t, orte).zeilen;
  const plan = lies('9;12.12.2026;13:00;1;Heim;SG A;\n10;09.01.2027;13:00;1;A;SG B;Lahr').map((s, i) => ({ ...s, id: i + 100, hinweis: 'x', anpfiff: s.anpfiff.replace('.000Z', '+00:00') }));
  assert.deepEqual(importAbgleich(lies('9;12.12.2026;13:00;1;Heim;SG A;'), plan), { neu: [], anders: [], gleich: 1 });
  const a = importAbgleich(lies('10;16.01.2027;13:00;1;A;SG B;Lahr\n10;09.01.2027;13:00;2;A;SG C;Lahr\n9;11.12.2027;13:00;1;H;SG A;'), plan);
  assert.deepEqual([a.anders.length, a.anders[0].id, a.anders[0].was], [1, 101, ['Termin']]);
  assert.ok(!('hinweis' in a.anders[0].werte), 'der Hinweis bleibt');
  assert.equal(a.neu.length, 2, 'andere Mannschaft und nächste Saison sind neue Spiele');
});

// ---------- Geburtstage und Jubiläen ----------
test('Geburtstag am 29.2. wird in Nicht-Schaltjahren am 28.2. gefeiert', () => {
  const d = naechstesDatum('2000-02-29', new Date(2027, 0, 10));
  assert.deepEqual([d.getFullYear(), d.getMonth() + 1, d.getDate()], [2027, 2, 28]);
});

test('Jahre im Verein zählen volle Jahre', () => {
  assert.equal(jahreImVerein('2016-12-19', new Date(2026, 11, 18)), 9);
  assert.equal(jahreImVerein('2016-12-18', new Date(2026, 11, 18)), 10);
  assert.equal(jahreImVerein(null), null);
});

test('Anstehende Feste: nur runde Jubiläen, sortiert nach Tagen', () => {
  const heute = new Date(2026, 11, 18);
  const l = anstehendeFeste([
    { nachname: 'A', geburtstag: '1990-12-20', eintritt: '2016-12-25' },
    { nachname: 'B', eintritt: '2013-12-21' },
  ], 30, heute);
  assert.deepEqual(l.map(x => [x.art, x.p.nachname, x.inTagen]), [['geburtstag', 'A', 2], ['jubilaeum', 'A', 7]]);
});

// ---------- Erinnerung an Termine und Arbeitseinsätze ----------
test('Standard-Zeitpunkt der Erinnerung', () => {
  assert.equal(erinnerungStandard({ tag: '2027-01-22', frist: '2027-01-20' }), '2027-01-18T18:00');   // zwei Tage vor der Frist
  assert.equal(erinnerungStandard({ tag: '2027-01-22' }), '2027-01-19T18:00');                          // ohne Frist: drei Tage vorher
  assert.equal(erinnerungStandard({ tag: '2027-03-01', einsatz: true }), '2027-02-28T18:00');           // Einsatz: Vorabend
  assert.equal(erinnerungStandard({ tag: '2027-03-29' }), '2027-03-26T18:00');                          // über die Zeitumstellung
  assert.equal(erinnerungStandard({ tag: '' }), null);
});

test('Kasse: nach dem Abhaken dazugekommene Beträge sind wieder offen', () => {
  assert.deepEqual(kasseStand(24.3, undefined), { erledigt: 0, offen: 24.3 });
  assert.deepEqual(kasseStand(24.3, { betrag: 24.3 }), { erledigt: 24.3, offen: 0 });
  assert.deepEqual(kasseStand(0.1 + 0.2, { betrag: 0.3 }), { erledigt: 0.3, offen: 0 });   // Rundung zählt nicht als Rest
  assert.deepEqual(kasseStand(30, { betrag: '24.30' }), { erledigt: 24.3, offen: 5.7 });
  assert.deepEqual(kasseStand(20, { betrag: 24.3 }), { erledigt: 20, offen: 0 });            // Bericht nach dem Abhaken nach unten korrigiert
  assert.deepEqual(kasseStand(20, { betrag: null }), { erledigt: 20, offen: 0 });            // ältere Haken ohne Betrag
});

test('Eingaben gelten als deutsche Zeit, egal wie das Gerät eingestellt ist', async () => {
  const { berlinZeit, berlinInput, parseSpielplanCsv } = await import('../js/logic.js');
  assert.equal(berlinZeit('2027-01-09T14:00').toISOString(), '2027-01-09T13:00:00.000Z');   // Winterzeit
  assert.equal(berlinZeit('2027-07-09T14:00').toISOString(), '2027-07-09T12:00:00.000Z');   // Sommerzeit
  assert.equal(berlinZeit('2027-03-28T03:00').toISOString(), '2027-03-28T01:00:00.000Z');   // Tag der Umstellung
  assert.equal(berlinZeit('2027-10-31T03:00').toISOString(), '2027-10-31T02:00:00.000Z');
  assert.equal(berlinZeit('2027-01-09').toISOString(), '2027-01-08T23:00:00.000Z');
  assert.ok(Number.isNaN(+berlinZeit('')));
  for (const t of ['2027-01-09T14:00', '2027-07-09T09:05', '2026-12-31T23:59']) assert.equal(berlinInput(berlinZeit(t)), t);
  assert.equal(berlinInput(null), '');
  const { zeilen } = parseSpielplanCsv('1;9.1.2027;14:00;1;H;KSC Test;', [{ id: 1, heim: true, name: 'Nordrach' }]);
  assert.equal(zeilen[0].anpfiff, '2027-01-09T13:00:00.000Z');
});
