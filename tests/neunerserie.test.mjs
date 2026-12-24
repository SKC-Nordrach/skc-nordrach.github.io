import test from 'node:test';
import assert from 'node:assert/strict';
import { neunerListe } from '../js/historie.js';

const d = (profile_id, serie, datum) => ({ profile_id, serie, datum });
test('Meiste Neuner in Folge: bester Durchgang je Person, gleiche Zahl gleicher Platz', () => {
  const l = neunerListe([d('a', 3, '2026-12-01'), d('b', 5, '2026-12-03'), d('a', 5, '2026-12-08'), d('a', 5, '2026-12-02'), d('c', 4, '2026-12-01'), d('e', 1, '2026-12-01'), d(null, 9, '2026-12-01')]);
  assert.deepEqual(l.map(x => [x.platz, x.profile_id, x.serie, x.datum]), [[1, 'a', 5, '2026-12-02'], [1, 'b', 5, '2026-12-03'], [3, 'c', 4, '2026-12-01']]);
});
