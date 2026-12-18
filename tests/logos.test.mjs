// Gegnerlogos: icons/gegner/logos.json ist die gemeinsame Liste für App und Grafiken
// (key = Dateiname, match = Suchmuster, asset = Canva-Asset für die Grafik-Vorlagen).
// Die App hat dieselbe Liste in js/design.js (LOGOS). Dieser Test hält beide gleich
// und prüft, dass zu jedem Eintrag die Datei icons/gegner/<key>.webp existiert.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gegnerLogo } from '../js/design.js';

const liste = JSON.parse(readFileSync(new URL('../icons/gegner/logos.json', import.meta.url), 'utf8'));
const src = readFileSync(new URL('../js/design.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const LOGOS = ['), src.indexOf('.map(([m, d])'));
const app = [...block.matchAll(/\['((?:[^'\\]|\\.)*)', '([a-z0-9_]+)'\]/g)].map(m => ({ match: m[1].replace(/\\\\/g, '\\'), key: m[2] }));

test('App und logos.json haben dieselben Einträge in derselben Reihenfolge', () => {
  assert.deepEqual(app, liste.map(({ key, match }) => ({ match, key })));
});

test('Zu jedem Logo gibt es die Bilddatei', () => {
  for (const { key } of liste) assert.ok(existsSync(new URL(`../icons/gegner/${key}.webp`, import.meta.url)), key);
});

test('Gegnernamen aus dem Spielplan finden ihr Logo', () => {
  const faelle = { 'SKC Scherzh./Helmlingen X1': 'skc_scherzheim_helmlingen', 'SKC Unterharmersbach X1': 'skc_unterharmersbach', 'Unbekannter Verein 1': null, 'SKC Scherzheim/Helmlingen X1': 'skc_scherzheim_helmlingen', 'SG RW Unterk./Post Furtw. 1': 'skc_rw_unterkirnach',
    'SKC 87 Lahr X1': 'skc_87_lahr', 'SKF 93 Lahr 1': 'skf_93_lahr', 'KSC Wehr-Öflingen X1': 'ksc_wehr_oeflingen', 'SG ESV FR/Buggingen 1': 'sg_esv_freiburg_buggingen' };
  for (const [name, key] of Object.entries(faelle)) assert.equal(gegnerLogo(name), key ? `icons/gegner/${key}.webp` : '', name);
});
