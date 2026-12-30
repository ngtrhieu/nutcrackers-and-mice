import test from 'node:test';
import assert from 'node:assert/strict';
import { cellOf, far, FRONT, GROUND, HOME, isHome, MIDDLE, NEAR } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';
import { at, run, world } from './help.mjs';

const FOE = [1, 'gun', at(-12, -15)];

test('from the start to the middle takes infantry about twenty seconds and riders half of that', () => {
  const secs = ['guard', 'rider'].map((type) => {
    const w = world([0, type, at(10, 15)], FOE);
    w.squads[1].loaded = Infinity;
    w.go(w.squads[0], at(0, 15));
    run(w, 60, () => w.squads[0].cell === at(0, 15));
    return w.time;
  });
  assert.ok(secs[0] > 14 && secs[0] < 26, `${secs}`);
  assert.ok(Math.abs(secs[0] / secs[1] - 2) < 0.3, `${secs}`);
});
test('it goes around cliffs and never jumps', () => {
  const w = world([0, 'guard', at(12, -9)], FOE),
    s = w.squads[0];
  assert.equal(w.go(s, at(1, -9)), null);
  for (let i = 0; i < 60 * 20 && s.order; i++) {
    w.step();
    assert.notEqual(GROUND[s.cell], 'cliff');
    assert.ok(Math.hypot(s.x - s.px, s.z - s.pz) < 0.3);
  }
  assert.equal(s.cell, at(1, -9));
  assert.ok(Math.hypot(s.x - MIDDLE[s.cell][0], s.z - MIDDLE[s.cell][1]) < 0.05);
});
test('friends walk through each other, but find a hex of their own to stand on', () => {
  const w = world([0, 'guard', at(8, 15)], [0, 'guard', at(4, 15)], [0, 'shot', at(8, 17)], FOE);
  w.go(w.squads[0], at(4, 15));
  w.go(w.squads[2], at(4, 15));
  run(w, 25);
  const cells = w.squads.slice(0, 3).flatMap((s) => s.cells);
  assert.equal(new Set(cells).size, 3);
  for (const c of cells) assert.ok(far(c, at(4, 15)) <= 1);
});
test('an enemy can’t walk through a squad, but can through a gap', () => {
  const row = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24],
    walls = row.map((c) => [0, 'guard', at(0, c)]);
  const w = world(...walls, [1, 'guard', at(-3, 16)]),
    s = w.squads.at(-1);
  w.go(s, at(4, 16));
  run(w, 4);
  for (const c of s.cells) assert.ok(!w.on[c].some((q) => q.side === 0));
  const gap = world(...walls.filter((_, i) => i !== 10), [1, 'guard', at(-2, 16)]);
  assert.ok(gap.plan(gap.squads.at(-1), at(4, 16)).path.includes(at(0, 16)));
});
test('changing formation takes three seconds, and room', () => {
  const w = world([0, 'guard', at(4, 15)], FOE),
    s = w.squads[0];
  assert.equal(w.change(s, 'line'), null);
  run(w, 2);
  assert.equal(s.cells.length, 1);
  run(w, 2);
  assert.equal(s.cells.length, 2);
  w.change(s, 'scattered');
  run(w, 4);
  assert.equal(s.cells.length, 3);
  const tight = world([0, 'guard', at(4, 15)], ...NEAR[at(4, 15)].map((c) => [0, 'guard', c]), FOE);
  assert.match(tight.change(tight.squads[0], 'line'), /room/);
});
test('before the start squads are only placed, at home, and nothing happens', () => {
  const w = new World({ started: false }),
    s = w.mine(0)[0];
  w.step();
  assert.equal(w.time, 0);
  w.go(s, at(-2, 0), 2);
  assert.ok(isHome(s.cell, 0));
  assert.equal(s.dir, 2);
  assert.equal(w.change(s, 'line'), null);
  assert.equal(s.cells.length, 2);
  for (const c of w.mine(0).flatMap((q) => q.cells))
    assert.equal(w.on[c].length, 1, 'nobody on top of somebody');
});
test('the home rows hold a whole army in one front, or in three lines', () => {
  for (const [deep, squads] of [
    [0, 12],
    [2, 4],
  ]) {
    const w = new World({ started: false }),
      mine = w.mine(0);
    for (const s of mine) s.form = s.next = 'line';
    // First out of the way, to the last row, so that nobody is where another one should go.
    mine.forEach((s, i) =>
      w.place(s, [cellOf(FRONT + HOME - 1, 6 + i * 3), cellOf(FRONT + HOME - 1, 7 + i * 3)], 0),
    );
    mine.forEach((s, i) => {
      const row = FRONT + Math.floor(i / squads) * deep,
        cell = cellOf(row, 13 + (i % squads) * 2);
      assert.equal(w.go(s, cell, 0), null);
      assert.equal(s.cell, cell);
      assert.equal(s.cells.length, 2);
      for (const c of s.cells) assert.ok(isHome(c, 0));
    });
    assert.equal(new Set(mine.flatMap((s) => s.cells)).size, 24);
  }
});
test('a held-back squad keeps its face to the enemy', () => {
  const w = world([0, 'guard', at(2, 15)], [1, 'gun', at(-1, 15)]),
    s = w.squads[0];
  w.squads[1].loaded = Infinity;
  w.go(s, at(4, 15));
  run(w, 3);
  assert.ok([2, 3, 4].includes(s.dir));
});
