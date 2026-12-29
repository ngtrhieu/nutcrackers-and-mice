import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, ALL, advice } from '../src/sim/chapters.ts';
import { UNITS } from '../src/sim/units.ts';
import { World } from '../src/sim/world.ts';
import { play } from '../tools/chapters.mjs';
import { march, trepak, plum, read } from '../src/audio/scores.ts';

for (const [i, C] of CHAPTERS.entries())
  test(`chapter ${i + 1} can be won, and does not win itself`, () => {
    const r = [0, 1, 2, 3].map((n) => play(i, n % 2 ? 2 : 1, n));
    assert.ok(r.filter((q) => q.won).length >= 2, `${C.name}: ${JSON.stringify(r)}`);
    assert.ok(r.every((q) => q.time > (C.passive ? 8 : 25)));
  });
for (const i of CHAPTERS.keys())
  test(`chapter ${i + 1} does not need fast hands: one order every eight seconds will do`, () => {
    const r = [0, 1, 2, 3].map((n) => play(i, { every: 8, repeat: true }, n)),
      n = r.filter((q) => q.won).length;
    assert.ok(n >= [4, 4, 4, 3, 3, 3, 3][i], `${n} of 4: ${JSON.stringify(r)}`);
  });
test('the skill check asks for what was taught: without training anybody it is lost', () => {
  const i = CHAPTERS.findIndex((C) => C.check);
  for (const n of [0, 1, 2]) assert.ok(!play(i, { every: 8, lazy: true }, n).won);
});
test('nothing is on the table before its level, and no spells in the story yet', () => {
  for (const C of CHAPTERS) {
    for (const k of [...(C.first ?? []), ...C.show]) assert.ok(ALL.includes(k), k);
    for (const k of C.first ?? []) assert.ok(C.show.includes(k), `${C.name}: ${k}`);
    assert.ok(!C.show.includes('magic'));
  }
  for (let i = 1; i < CHAPTERS.length; i++)
    for (const k of CHAPTERS[i - 1].show)
      assert.ok(CHAPTERS[i].show.includes(k), `${CHAPTERS[i].name} takes ${k} away again`);
});
test('advice after losing says the most useful thing first', () => {
  const w = (o) => ({ time: 240, sides: [{ trained: 12, held: 800, lost: 10, kills: 20, ...o }] });
  assert.match(advice(w({ held: 200 })), /villages/);
  assert.match(advice(w({ trained: 3 })), /loop/);
  assert.match(advice(w({ lost: 60 })), /together/);
  assert.match(advice(w({})), /Keep/);
});
test('in the level about sugar, the loop spends it faster than two villages bring it in', () => {
  const C = CHAPTERS.find((c) => c.lesson === 'sugar'),
    w = new World(structuredClone(C.setup)),
    S = w.sides[0],
    guard = UNITS[0].guard;
  for (const i of [0, 2]) {
    w.villages[i].owner = 0;
    w.villages[i].hold = 1;
  }
  w.step();
  assert.ok(S.income < (guard.cost / guard.time) * 0.6, `${S.income} a second`);
  S.sugar = 300; // saved up while listening
  w.repeat(0, 'guard', true);
  while (w.time < 60) w.step();
  assert.ok(S.sugar < 150, `${S.sugar} left`);
  assert.ok(w.mine(0).length >= 6, `${w.mine(0).length} squads`);
});
test('the teaching levels end on their own goal, not because the mice ran out', () => {
  for (const [i, C] of CHAPTERS.entries())
    if (C.passive) {
      const r = play(i, { every: 8, repeat: true });
      assert.equal(r.why, C.setup.goal.kind, C.name);
      assert.ok(r.won);
    }
});
test('every bar of music is two beats long', () => {
  for (const s of [march, trepak, plum]) {
    assert.equal(s.tune.length, s.bass.length);
    assert.equal(s.tune.length % 4, 0);
    [...s.tune, ...s.bass].forEach(read);
  }
});
