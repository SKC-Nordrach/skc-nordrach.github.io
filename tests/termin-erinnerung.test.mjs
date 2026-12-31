// Führt die echte Push-Funktion mit nachgebauter Datenbank aus: Wer zu- oder abgesagt hat, bekommt keine Termin-Erinnerung,
// wer für den Spieltag abgesagt hat, keine Montags-Erinnerung. Beides gilt auch für den Admin
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const QUELLE = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/push/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '');
const PERSONEN = ['admin', 'anna', 'bernd', 'carla'];

// antworten: { Person: 'ja' | 'nein' }; liefert, wer eine Push bekommt
async function erinnere(antworten, typ = 'termin_erinnerung') {
  const bald = new Date(Date.now() + 3 * 864e5).toISOString(), eben = new Date(Date.now() - 6e4).toISOString();
  const termin = { id: 1, titel: 'Feier', beginn: bald, ort: '', zusage_bis: null, erinnerung_am: eben, erinnert_am: null,
    termin_antworten: Object.entries(antworten).map(([profile_id, status]) => ({ profile_id, status })) };
  const TABELLEN = {
    termine: [termin], einsaetze: [], einstellungen: [],
    spiele: [{ spieltag: 10, anpfiff: bald }],
    verfuegbarkeit: Object.entries(antworten).filter(([, status]) => status === 'nein').map(([profile_id, status]) => ({ profile_id, status, nur_tag: null })),
    profiles: PERSONEN.map(id => ({ id, admin: id === 'admin', rolle: id === 'admin' ? 'passiv' : 'aktiv', konto: true, freigegeben: true })),
    push_abos: PERSONEN.map(id => ({ endpoint: id, profile_id: id, p256dh: '', auth: '', profiles: { freigegeben: true, push_aus: [] } })),
  };
  const from = tabelle => {
    let zeilen = TABELLEN[tabelle] ?? [];
    const q = {
      eq: (f, w) => { if (!f.includes('.') && f !== 'saison' && f !== 'spieltag') zeilen = zeilen.filter(z => z[f] === w); return q; },
      neq: (f, w) => { zeilen = zeilen.filter(z => z[f] !== w); return q; },
      in: (f, w) => { zeilen = zeilen.filter(z => w.includes(z[f])); return q; },
      single: async () => ({ data: zeilen[0] ?? null, error: null }),
      maybeSingle: async () => ({ data: zeilen[0] ?? null, error: null }),
      then: (ok, nein) => Promise.resolve({ data: zeilen, error: null }).then(ok, nein),
    };
    for (const m of ['select', 'is', 'lte', 'gte', 'gt', 'update', 'insert', 'upsert', 'delete', 'order']) q[m] = () => q;
    return q;
  };
  const an = [];
  let handler;
  new Function('Deno', 'createClient', 'webpush', QUELLE)(
    { serve: f => { handler = f; }, env: { get: () => 'x' } },
    () => ({ from, auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) }, rpc: async () => ({ data: true, error: null }) }),
    { setVapidDetails() {}, sendNotification: async a => { an.push(a.endpoint); } });
  const r = await handler(new Request('https://test.invalid', { method: 'POST', 
    // die Montags-Erinnerung läuft per Cron nur montags um 18 Uhr, deshalb hier wie über „Jetzt senden“
    ...(typ === 'rueckmeldung' ? { body: JSON.stringify({ typ, jetzt: true }) } : { headers: { 'x-cron-secret': 'x' }, body: JSON.stringify({ typ }) }) }));
  assert.equal(r.status, 200, await r.clone().text());
  return an.sort();
}

test('Termin-Erinnerung: Admin mit Zusage bekommt keine', async () => {
  assert.deepEqual(await erinnere({ admin: 'ja', anna: 'ja' }), ['bernd', 'carla']);
});
test('Termin-Erinnerung: Admin mit Absage bekommt keine', async () => {
  assert.deepEqual(await erinnere({ admin: 'nein', anna: 'nein' }), ['bernd', 'carla']);
});
test('Termin-Erinnerung: ohne Antwort bekommt sie auch der Admin', async () => {
  assert.deepEqual(await erinnere({ anna: 'ja' }), ['admin', 'bernd', 'carla']);
});
test('Termin-Erinnerung: haben alle geantwortet, geht nichts raus', async () => {
  assert.deepEqual(await erinnere({ admin: 'ja', anna: 'nein', bernd: 'ja', carla: 'ja' }), []);
});

test('Montags-Erinnerung: Admin mit Absage bekommt keine', async () => {
  assert.deepEqual(await erinnere({ admin: 'nein', anna: 'nein' }, 'rueckmeldung'), ['bernd', 'carla']);
});
test('Montags-Erinnerung: ohne Absage bekommt sie auch der Admin, selbst als Passiver', async () => {
  assert.deepEqual(await erinnere({ anna: 'nein' }, 'rueckmeldung'), ['admin', 'bernd', 'carla']);
});
