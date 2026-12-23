import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as L from '../logic.js';
import { PROG, LIB } from '../data.js';
const S = (id, date, p, k, ...sets) => ({ id, date, p, ex: [{ k, sets: sets.map(([kg, reps]) => ({ kg, reps })) }] });
const H = [S('b', '2026-12-04', 'A-upper', 'chest_press', [60, 12], [60, 12]), S('a', '2026-11-30', 'A-push', 'chest_press', [60, 10], [65, 8], [65, 7])];

test('programme complet : 15 séances + abdos, photos présentes', () => {
  assert.equal(L.CYCLE.length, 15);
  const count = {push: 5, pull: 6, legs: 6, upper: 6, lower: 6};
  for (const p of L.CYCLE) assert.equal(PROG[p].ex.length, count[PROG[p].d], p);
  for (const k in LIB) for (const j of [0, 1]) assert.ok(existsSync(new URL(`../img/${k}-${j}.webp`, import.meta.url)), k);
});
test('dernière fois et record, toutes séances confondues', () => {
  assert.equal(L.lastTime(H, 'chest_press').date, '2026-12-04');
  assert.equal(L.lastTime(H, 'chest_press', null, '2026-12-01').date, '2026-11-30');
  const r = L.record(H, 'chest_press');
  assert.deepEqual([r.kg, r.reps], [65, 8]);
  assert.equal(L.record(H, 'chest_press', 'a').kg, 60);
  assert.equal(L.record(H, 'presse'), null);
});
test('battre un record', () => {
  assert.ok(L.beats({ kg: 65, reps: 9 }, { kg: 65, reps: 8 }));
  assert.ok(!L.beats({ kg: 65, reps: 8 }, { kg: 65, reps: 8 }));
  assert.ok(!L.beats({ kg: 60, reps: 20 }, { kg: 65, reps: 8 }));
});
test('conseil de charge', () => {
  const l = L.lastTime(H, 'chest_press');
  assert.ok(L.shouldIncrease(l, '8–12'));
  assert.ok(!L.shouldIncrease(l, '10–15'));
  assert.ok(!L.shouldIncrease(null, '8–12'));
  assert.deepEqual(L.range('10 par jambe'), [10, 10]);
});
test('séance suivante', () => {
  assert.equal(L.nextSession([]), 'A-push');
  assert.equal(L.nextSession(H), 'A-lower');
  assert.equal(L.nextSession([S('z', '2026-12-22', 'C-pull', 'x', [1, 1]), S('y', '2026-12-23', 'abdos', 'x', [0, 1])]), 'C-legs');
  assert.equal(L.nextSession([S('z', '2026-12-22', 'C-lower', 'x', [1, 1])]), 'A-push');
});
test('charge proposée : suit la montée de la dernière fois', () => {
  const l = { sets: [{ kg: 130 }, { kg: 140 }, { kg: 145 }] };
  assert.equal(L.hintKg(l, null, 0), 130);
  assert.equal(L.hintKg(l, 130, 1), 140);
  assert.equal(L.hintKg(l, 140, 2), 145);
  assert.equal(L.hintKg(l, 135, 1), 135);
  assert.equal(L.hintKg(l, 145, 3), 145);
  assert.equal(L.hintKg(null, 20, 1), 20);
  assert.equal(L.hintKg(null, null, 0), null);
});
test('nombres', () => {
  assert.equal(L.parseNum('22,5'), 22.5); assert.equal(L.parseNum(' 0 '), 0);
  for (const v of ['', 'abc', '-5', '1000', null]) assert.equal(L.parseNum(v), null);
});
test('avancement : 12 sur 15, puis nouveau programme', () => {
  const mk = (ps, d = 1) => ps.map((p, i) => S(p + d + i, `2026-12-${String(d + i).padStart(2, '0')}`, p, 'presse', [80, 10]));
  const h = mk(L.CYCLE.slice(0, 12));
  assert.equal(L.cycle(h).size, 12);
  assert.deepEqual(L.CYCLE.filter(p => !L.cycle(h).has(p)), ['C-legs', 'C-upper', 'C-lower']);
  const full = mk(L.CYCLE);
  assert.equal(L.cycle(full).size, 15);
  assert.deepEqual([...L.cycle([...full, ...mk(['A-push'], 20)]).keys()], ['A-push']);
  assert.equal(L.cycle([...h, ...mk(['C-pull'], 20)]).size, 12, 'refaire une séance ne compte pas deux fois');
  assert.equal(L.cycle([...h, ...mk(['A-push'], 20)]).size, 1, 'on peut recommencer sans finir la semaine C');
  assert.equal(L.cycle([...h, ...mk(['abdos'], 20)]).size, 12);
});
test('sauvegarde : aller-retour, fusion, refus des mauvais fichiers', () => {
  const t = JSON.stringify({ app: 'muscu', sessions: H });
  assert.deepEqual(L.readBackup(t), H);
  assert.equal(L.merge([H[0]], H).length, 2);
  for (const b of ['', '{}', '{"app":"muscu","sessions":[{}]}', t.replace('A-push', 'zzz')]) assert.equal(L.readBackup(b), null);
});
