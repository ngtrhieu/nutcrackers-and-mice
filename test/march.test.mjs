import test from 'node:test';
import assert from 'node:assert/strict';
import { far, GROUND, isHome, MIDDLE, NEAR } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';
import { at, run, world } from './help.mjs';

const FOE = [1, 'gun', at(0, 0)];

test('from the start to the middle takes infantry about twenty seconds and riders half of that', () => {
  const secs = ['guard', 'rider'].map((type) => {
    const w = world([0, type, at(22, 24)], FOE);
    w.squads[1].loaded = Infinity;
    w.go(w.squads[0], at(12, 24));
    run(w, 60, () => w.squads[0].cell === at(12, 24));
    return w.time;
  });
  assert.ok(secs[0] > 14 && secs[0] < 26, `${secs}`);
  assert.ok(Math.abs(secs[0] / secs[1] - 2) < 0.3, `${secs}`);
});
test('it goes around cliffs and never jumps', () => {
  const w = world([0, 'guard', at(20, 9)], FOE),
    s = w.squads[0];
  assert.equal(w.go(s, at(13, 9)), null);
  for (let i = 0; i < 60 * 20 && s.order; i++) {
    w.step();
    assert.notEqual(GROUND[s.cell], 'cliff');
    assert.ok(Math.hypot(s.x - s.px, s.z - s.pz) < 0.3);
  }
  assert.equal(s.cell, at(13, 9));
  assert.ok(Math.hypot(s.x - MIDDLE[s.cell][0], s.z - MIDDLE[s.cell][1]) < 0.05);
});
test('friends walk through each other, but find a hex of their own to stand on', () => {
  const w = world([0, 'guard', at(20, 24)], [0, 'guard', at(16, 24)], [0, 'shot', at(20, 26)], FOE);
  w.go(w.squads[0], at(16, 24));
  w.go(w.squads[2], at(16, 24));
  run(w, 25);
  const cells = w.squads.slice(0, 3).flatMap((s) => s.cells);
  assert.equal(new Set(cells).size, 3);
  for (const c of cells) assert.ok(far(c, at(16, 24)) <= 1);
});
test('an enemy can’t walk through a squad, but can through a gap', () => {
  const row = [21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
    walls = row.map((c) => [0, 'guard', at(12, c)]);
  const w = world(...walls, [1, 'guard', at(9, 25)]),
    s = w.squads.at(-1);
  w.go(s, at(16, 25));
  run(w, 4);
  for (const c of s.cells) assert.ok(!w.on[c].some((q) => q.side === 0));
  const gap = world(...walls.filter((_, i) => i !== 4), [1, 'guard', at(10, 25)]);
  assert.ok(gap.plan(gap.squads.at(-1), at(16, 25)).path.includes(at(12, 25)));
});
test('changing formation takes three seconds, and room', () => {
  const w = world([0, 'guard', at(16, 24)], FOE),
    s = w.squads[0];
  assert.equal(w.change(s, 'line'), null);
  run(w, 2);
  assert.equal(s.cells.length, 1);
  run(w, 2);
  assert.equal(s.cells.length, 2);
  w.change(s, 'scattered');
  run(w, 4);
  assert.equal(s.cells.length, 3);
  const tight = world(
    [0, 'guard', at(16, 24)],
    ...NEAR[at(16, 24)].map((c) => [0, 'guard', c]),
    FOE,
  );
  assert.match(tight.change(tight.squads[0], 'line'), /room/);
});
test('before the start squads are only placed, at home, and nothing happens', () => {
  const w = new World({ started: false }),
    s = w.mine(0)[0];
  w.step();
  assert.equal(w.time, 0);
  w.go(s, at(10, 15), 2);
  assert.ok(isHome(s.cell, 0));
  assert.equal(s.dir, 2);
  assert.equal(w.change(s, 'line'), null);
  assert.equal(s.cells.length, 2);
  for (const c of w.mine(0).flatMap((q) => q.cells))
    assert.equal(w.on[c].length, 1, 'nobody on top of somebody');
});
test('a held-back squad keeps its face to the enemy', () => {
  const w = world([0, 'guard', at(14, 24)], [1, 'gun', at(11, 24)]),
    s = w.squads[0];
  w.squads[1].loaded = Infinity;
  w.go(s, at(16, 24));
  run(w, 3);
  assert.ok([2, 3, 4].includes(s.dir));
});
