// Die Ablage für Updates des Liveticker-Programms muss zu ihrer unterschriebenen Liste passen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const ordner = new URL('../liveticker/', import.meta.url);
const huelle = JSON.parse(readFileSync(new URL('stand.json', ordner)));
const stand = JSON.parse(huelle.inhalt);
const da = readdirSync(new URL('programm/', ordner), { recursive: true, withFileTypes: true })
  .filter(d => d.isFile()).map(d => `${d.parentPath}/${d.name}`.replaceAll('\\', '/').split('/liveticker/programm/').pop().replace(/^\/+/, '').replace('//', '/'));

test('jede Datei entspricht ihrer Prüfsumme', () => {
  assert.deepEqual(da.sort(), Object.keys(stand.dateien).sort());
  for (const [p, summe] of Object.entries(stand.dateien)) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(`programm/${p}`, ordner))).digest('hex'), summe, p);
  }
});

test('die Unterschrift passt zum Schlüssel im Programm', () => {
  const py = readFileSync(new URL('programm/update.py', ordner), 'utf8').match(/SCHLUESSEL = int\(([^,]+), 16\)/)[1];
  const n = Buffer.from(py.replace(/[^0-9A-F]/g, ''), 'hex').toString('base64url');
  const key = createPublicKey({ key: { kty: 'RSA', n, e: 'AQAB' }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(huelle.inhalt), key, Buffer.from(huelle.unterschrift, 'hex')));
});

test('die Spielerliste liegt nicht im öffentlichen Repository', () => {
  assert.ok(!da.some(p => p.endsWith('spieler.txt')));
});
