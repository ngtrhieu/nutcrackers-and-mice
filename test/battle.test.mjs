import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, demoBattle, newBattle } from '../src/sim/battle.ts';
import { across, cellOf, colOf, far, FRONT, GROUND, HOME, isHome, rng } from '../src/sim/map.ts';
import { Machine } from '../src/sim/machine.ts';
import { World } from '../src/sim/world.ts';

const play = (seed, each = () => {}) => {
  const b = demoBattle(seed),
    w = b.world;
  while (!w.over && w.time < 1200) {
    advance(b);
    each(w);
    w.events.length = 0;
  }
  return w;
};
const picture = (w) =>
  JSON.stringify([w.time, w.over, w.squads.map((s) => [s.id, s.cell, s.health, s.morale, s.x])]);

test('the same start gives the same battle', () => {
  assert.equal(picture(play(3)), picture(play(3)));
  assert.notEqual(picture(play(3)), picture(play(4)));
});
test('whole battles end, and the books are right at every step', () => {
  for (const seed of [11, 12, 13]) {
    const w = play(seed, (w) => {
      for (const s of w.squads) {
        assert.ok(s.health > 0 && s.health <= s.u.health * s.cap + 1e-6);
        assert.ok(s.morale <= s.u.nerve);
        assert.ok(Number.isFinite(s.x + s.z + s.face));
        assert.ok(s.cells.length >= 1 && s.cells.includes(s.cell));
        assert.ok(Math.abs([...s.posts.values()].reduce((n, p) => n + p.n, 0) - 1) < 1e-6);
        for (const p of s.posts.values()) assert.ok(p.set >= 0 && p.set <= p.n + 1e-9);
        for (const c of s.cells) {
          assert.notEqual(GROUND[c], 'cliff');
          assert.ok(w.on[c].includes(s));
          if (s.mode !== 'rout')
            assert.ok(
              !w.on[c].some((q) => q.side !== s.side && q.mode !== 'rout' && q.cells.includes(c)),
            );
        }
      }
      const known = w.on.flat().length,
        due = w.squads.reduce(
          (n, s) => n + new Set([...s.cells, ...s.posts.keys(), s.into ?? s.cell]).size,
          0,
        );
      assert.equal(known, due);
    });
    assert.ok(w.over, `battle ${seed} has no end`);
    assert.ok(w.time > 90 && w.time < 900, `${w.time}`);
  }
});
test('the player’s battle waits for the start, then the enemy comes to its three places', () => {
  const b = newBattle({ seed: 27, side: 0 }),
    w = b.world;
  for (let i = 0; i < 40; i++) advance(b);
  assert.equal(w.time, 0);
  w.started = true;
  for (let i = 0; i < 20 * 45; i++) advance(b);
  const cols = w.mine(1).map((s) => colOf(s.cell));
  assert.ok(
    cols.some((c) => c < 13) && cols.some((c) => c > 18 && c < 30) && cols.some((c) => c > 35),
  );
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
test('a fight and its mirror image go the same way, to the last step', () => {
  // Compact squads only: a line has its second hex on its own right, on both sides of the table.
  const rand = rng(11),
    some = (n) => Math.floor(rand() * n),
    types = ['guard', 'pike', 'rider', 'hero'];
  for (let n = 0; n < 40; n++) {
    const pieces = [];
    for (const side of [0, 1, 0, 1]) {
      let cell;
      do cell = cellOf(20 + some(12), 20 + some(12));
      while (pieces.some((p) => far(p.cell, cell) < 3));
      pieces.push({ side, type: types[some(4)], cell, dir: some(6), form: 'compact' });
    }
    const flip = (p) => ({ ...p, side: 1 - p.side, cell: across(p.cell), dir: (9 - p.dir) % 6 }),
      a = new World({ pieces }),
      b = new World({ pieces: pieces.map(flip) });
    for (const w of [a, b])
      w.squads.forEach((s, i) => w.attack(s, w.squads[(i + 1) % w.squads.length].id));
    for (let i = 0; i < 1000 && !a.over; i++) {
      a.step();
      b.step();
      a.squads.forEach((s, k) => {
        const q = b.squads[k];
        assert.ok(
          Math.hypot(s.x - q.x, s.z + q.z) < 0.01 &&
            Math.abs(s.health - q.health) < 0.01 &&
            q.dir === (9 - s.dir) % 6,
          `fight ${n}, ${a.time.toFixed(2)} s: ${s.type} ${s.mode}`,
        );
      });
    }
  }
});
test('whole battles with shooters, hills and both machines have a mirror image too', () => {
  for (const seed of [2, 3, 4, 14, 17]) {
    const a = demoBattle(seed),
      // The same squads in the same order, each on the other side of the table.
      world = new World({
        seed,
        pieces: a.world.squads.map((s) => ({
          side: 1 - s.side,
          type: s.type,
          cell: across(s.cell),
        })),
      }),
      b = { world, minds: [1, 0].map((side) => new Machine(world, side, { patience: 45 })) };
    while (!a.world.over && a.world.time < 1200) {
      advance(a);
      advance(b);
    }
    assert.equal(b.world.over?.winner, 1 - a.world.over.winner, `battle ${seed}`);
    assert.equal(b.world.time, a.world.time, `battle ${seed}`);
  }
});
