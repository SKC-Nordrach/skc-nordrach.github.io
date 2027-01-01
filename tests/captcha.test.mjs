// Sicherheitsprüfung beim Anmelden (js/captcha.js), mit nachgestelltem Turnstile
import test from 'node:test';
import assert from 'node:assert/strict';
import { captcha, istCaptchaFehler } from '../js/captcha.js';
import { anmeldeFehler } from '../js/logic.js';

const bau = async (opt = {}) => {
  const ruf = { reset: 0, lade: 0 };
  const api = { render: (_, o) => { ruf.o = o; return 'w1'; }, reset: () => ruf.reset++, remove: () => { ruf.weg = true; } };
  const p = captcha({ isConnected: true, clientWidth: opt.breite ?? 358 }, { schluessel: 'k', wartezeit: 30,
    lade: async () => { ruf.lade++; if (opt.stoerung) throw new Error('zu'); return api; } });
  await new Promise(r => setTimeout(r));
  return { p, ruf };
};

test('Unsichtbar geprüft: Token kommt an, auch wenn erst darauf gewartet wird', async () => {
  const { p, ruf } = await bau();
  const h = p.hole(); ruf.o.callback('t1');
  assert.deepEqual(await h, { token: 't1' });
  assert.equal(ruf.o.appearance, 'interaction-only');
});
test('Haken verlangt: erst melden, nach dem Setzen Token', async () => {
  const { p, ruf } = await bau();
  ruf.o['before-interactive-callback']();
  assert.deepEqual(await p.hole(), { haken: true });
  ruf.o.callback('t2');
  assert.deepEqual(await p.hole(), { token: 't2' });
});
test('Token gilt nur einmal: neu() fordert einen frischen an', async () => {
  const { p, ruf } = await bau();
  ruf.o.callback('t1'); p.neu();
  assert.equal(ruf.reset, 1);
  assert.deepEqual(await p.hole(), {});   // wartezeit vorbei, nicht der alte Token
});
test('Störung: ohne Token weiter, neu() lädt noch einmal', async () => {
  const { p, ruf } = await bau({ stoerung: true });
  assert.deepEqual(await p.hole(), {});
  p.neu(); assert.equal(ruf.lade, 2);
});
test('Abgelaufener Token wird nicht verwendet, schmale Geräte bekommen das kleine Feld', async () => {
  const { p, ruf } = await bau({ breite: 288 });
  assert.equal(ruf.o.size, 'compact');
  ruf.o.callback('alt'); ruf.o['expired-callback']();
  assert.deepEqual(await p.hole(), {});
});
test('Fehler der Prüfung erkannt, falsches Passwort nicht', () => {
  assert.ok(istCaptchaFehler({ code: 'captcha_failed' }));
  assert.ok(istCaptchaFehler({ message: 'captcha protection: request disallowed (no captcha_token found)' }));
  assert.ok(!istCaptchaFehler({ code: 'invalid_credentials', message: 'Invalid login credentials' }));
});

test('Meldungen beim Anmelden auf Deutsch', () => {
  assert.match(anmeldeFehler({ code: 'invalid_credentials', message: 'Invalid login credentials' }), /^E-Mail oder Passwort stimmt nicht/);
  assert.match(anmeldeFehler({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }), /^Keine Verbindung/);
  assert.match(anmeldeFehler({ status: 429, message: 'Request rate limit reached' }), /^Zu viele Versuche/);
  assert.match(anmeldeFehler({ code: 'neu_und_unbekannt' }), /nicht geklappt.*neu_und_unbekannt/);
});
