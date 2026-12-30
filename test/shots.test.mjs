import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUND, NEAR, far } from '../src/sim/map.ts';
import { cover, falloff, line } from '../src/sim/volley.ts';
import { at, run, world } from './help.mjs';

const FROM = at(2, 15),
  TO = at(-3, 15);
const lost = (s) => s.u.health - s.health;
/** One volley at somebody who can't come closer. */
const volley = (type, form = 'compact', more = [], to = TO) => {
  const w = world([0, type, FROM], [1, 'gun', to, { form }], ...more);
  // Only this one volley counts, not a fight between neighbours.
  for (const s of w.squads) {
    s.loaded = Infinity;
    s.u = { ...s.u, strike: 0 };
  }
  w.squads[0].loaded = 0;
  run(w, 0.2);
  w.squads[0].loaded = Infinity;
  run(w, 6);
  return w;
};

test('full damage up to two thirds of the range, 70% at the edge', () => {
  assert.equal(falloff(4, 6), 1);
  assert.ok(Math.abs(falloff(6, 6) - 0.7) < 1e-9);
  assert.ok(falloff(5, 6) < 1 && falloff(5, 6) > 0.7);
});
test('shooters shoot by themselves, as far as they reach', () => {
  assert.ok(lost(volley('shot').squads[1]) > 0);
  assert.equal(lost(volley('shot', 'compact', [], at(-6, 15)).squads[1]), 0);
  assert.ok(lost(volley('gun', 'compact', [], at(-9, 15)).squads[1]) > 0);
  assert.equal(lost(volley('gun', 'compact', [], at(0, 15)).squads[1]), 0, 'not so near');
});
test('one volley does a third to a scattered squad', () => {
  const one = lost(volley('shot').squads[1]),
    third = lost(volley('shot', 'scattered').squads[1]);
  assert.ok(Math.abs(one / third - 3) < 0.4, `${one} and ${third}`);
});
test('friends don’t block a shot, but get a quarter of what lands next to them, and don’t mind', () => {
  const [, before] = line(FROM, TO),
    w = volley('shot', 'compact', [[0, 'gun', before]]),
    friend = w.squads[2];
  assert.ok(lost(w.squads[1]) > 0);
  assert.ok(Math.abs(lost(friend) / lost(w.squads[1]) - 0.25) < 0.01);
  assert.equal(friend.morale, friend.u.nerve);
});
test('a cannonball hits the hexes around too, and frightens', () => {
  const w = volley('gun', 'compact', [
    [1, 'gun', NEAR[TO][1]],
    [1, 'gun', NEAR[TO][4]],
  ]);
  for (const s of w.squads.slice(1)) {
    assert.ok(lost(s) > 0);
    assert.ok(s.morale < s.u.nerve);
  }
});
test('shooters aim ahead, so walking on doesn’t save anybody; a cannonball comes too late', () => {
  const chase = (type, from) => {
    const w = world([0, type, from], [1, 'rider', at(-2, 12)]);
    w.squads[0].loaded = 0.5;
    w.go(w.squads[1], at(-2, 14));
    run(w, 0.8);
    w.squads[0].loaded = Infinity;
    run(w, 5);
    return lost(w.squads[1]);
  };
  assert.ok(chase('shot', at(2, 14)) > 0);
  assert.equal(chase('gun', at(10, 14)), 0);
});
test('nobody shoots on the march or in a fight', () => {
  const w = world([0, 'shot', FROM], [1, 'gun', TO], [1, 'guard', NEAR[FROM][3], { dir: 0 }]);
  const e = run(w, 12);
  assert.equal(e.filter((x) => x.k === 'volley' && x.side === 0).length, 0);
});
test('what a squad covers is counted in hexes, from each of its own', () => {
  const w = world([0, 'shot', at(0, 0)], [0, 'gun', at(4, 0)]),
    [s, gun] = w.squads,
    all = cover(s);
  // Everything up to 6 hexes away, but for its own hex and those next to it.
  assert.equal(all.length, 3 * 6 * 7 + 1 - 7);
  assert.ok(all.every((c) => far(c, s.cell) > 1 && far(c, s.cell) <= 6));
  const cells = [s.cell, NEAR[s.cell][1]],
    wide = cover(s, cells);
  assert.ok(wide.length > all.length, 'a line covers more');
  assert.ok(all.every((c) => wide.includes(c)));
  assert.ok(wide.every((c) => cells.some((f) => far(c, f) <= 6 && far(c, f) > 1)));
  assert.ok(
    cover(gun).every((c) => far(c, gun.cell) > 4),
    'a cannon has a blind spot',
  );
  GROUND[s.cell] = 'hill';
  assert.equal(cover(s).length, 3 * 7 * 8 + 1 - 7, 'a hex further from a hill');
  GROUND[s.cell] = 'snow';
  assert.deepEqual(cover(world([0, 'guard', at(0, 0)]).squads[0]), []);
});
