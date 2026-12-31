// Training im Video: richtiges Video und richtige Stelle
import test from 'node:test';
import assert from 'node:assert/strict';
import { videoLink, videoLive } from '../js/logic.js';

const v = (id, von, bis = null) => ({ id, datum: '2027-01-05', beginn: `2027-01-05T${von}:00Z`, ende: bis && `2027-01-05T${bis}:00Z` });
const sek = zeit => Date.parse(`2027-01-05T${zeit}Z`) / 1000;
const A = v('aaaaaaaaaaa', '16:00', '17:00'), B = v('bbbbbbbbbbb', '17:10');

test('springt 20 Sekunden vor den Wurf', () => assert.equal(videoLink([A, B], sek('16:30:00')), 'https://www.youtube.com/watch?v=aaaaaaaaaaa&t=1780s'));
test('nach einer Unterbrechung im zweiten Video', () => assert.match(videoLink([A, B], sek('17:20:00')), /bbbbbbbbbbb&t=580s$/));
test('nie vor dem Anfang', () => assert.match(videoLink([A], sek('16:00:05')), /t=0s$/));
test('kein Video zu dieser Zeit', () => { for (const z of ['15:59:00', '17:05:00']) assert.equal(videoLink([A, B], sek(z)), null); assert.equal(videoLink([], sek('16:30:00')), null); });
test('ohne Stelle das ganze Video, falsche Kennung nie', () => { assert.equal(videoLink([A]), 'https://www.youtube.com/watch?v=aaaaaaaaaaa'); assert.equal(videoLink([{ ...A, id: '"><script>x' }]), null); });
test('live ist nur ein offenes Video von heute', () => {
  const um = z => sek(z) * 1000;
  assert.equal(videoLive([A, B], '2027-01-05', um('18:00:00')), B); assert.equal(videoLive([A], '2027-01-05', um('16:30:00')), null);
  assert.equal(videoLive([B], '2027-01-06', um('18:00:00')), null);
});
