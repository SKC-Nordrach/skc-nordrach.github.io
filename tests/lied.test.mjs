// Eigenes Lied für die Probewürfe: Links aus Spotify erkennen, Titel holen
import test from 'node:test';
import assert from 'node:assert/strict';
import { liesLink, holeLied, sauber } from '../js/lied.js';

const ID = '4uLU6hMCjMI75M1A2tKUQC';
test('Links zu einem Lied', () => {
  for (const t of [`https://open.spotify.com/track/${ID}?si=abc123`, `https://open.spotify.com/intl-de/track/${ID}`, `spotify:track:${ID}`, `  Hör mal: https://open.spotify.com/track/${ID} `, `open.spotify.com/embed/track/${ID}`])
    assert.deepEqual(liesLink(t), { id: ID }, t);
  assert.deepEqual(liesLink('https://spotify.link/AbC123'), { kurz: 'https://spotify.link/AbC123' });
});
test('Alles andere wird erklärt', () => {
  assert.equal(liesLink(' '), null);
  assert.match(liesLink(`https://open.spotify.com/album/${ID}`).fehler, /Album/);
  assert.match(liesLink(`https://open.spotify.com/intl-de/playlist/${ID}`).fehler, /Playlist/);
  for (const t of ['Thunderstruck', 'https://example.org/track/' + ID, `https://open.spotify.com/track/${ID}x`, 'https://open.spotify.com/track/kurz', 'javascript:alert(1)']) assert.ok(liesLink(t).fehler, t);
});
test('Titel von Spotify', async () => {
  const antwort = (status, d) => async () => ({ status, ok: status < 300, json: async () => d });
  assert.deepEqual(await holeLied({ id: ID }, antwort(200, { title: ' Jump\n' })), { id: ID, titel: 'Jump' });
  assert.deepEqual(await holeLied({ kurz: 'https://spotify.link/x' }, antwort(200, { title: 'Jump', html: `<iframe src="https://open.spotify.com/embed/track/${ID}?utm">` })), { id: ID, titel: 'Jump' });
  assert.ok((await holeLied({ kurz: 'https://spotify.link/x' }, antwort(200, { title: 'A', html: 'https://open.spotify.com/embed/album/1' }))).fehler);
  assert.ok((await holeLied({ id: ID }, antwort(404))).fehler);
  assert.deepEqual(await holeLied({ id: ID }, async () => { throw new Error('offline'); }), { id: ID, titel: '' });
  assert.ok((await holeLied({ kurz: 'https://spotify.link/x' }, antwort(500))).fehler);
  assert.equal(sauber('a'.repeat(99) + ' b'), 'a'.repeat(99));
});
