import test from 'node:test';
import assert from 'node:assert/strict';
import { far, GROUND, isHome, MIDDLE, NEAR, toward, turnTo, W } from '../src/sim/map.ts';
import { arriving, reach } from '../src/sim/march.ts';
import { World } from '../src/sim/world.ts';
import { at, load, run, world } from './help.mjs';

const FOE = [1, 'gun', at(-12, -15)];

test('from the start to the middle takes infantry about twenty seconds and riders half of that', () => {
  const secs = ['guard', 'rider'].map((type) => {
    const w = world([0, type, at(10, 15)], FOE);
    load(w.squads[1], Infinity);
    w.go(w.squads[0], at(0, 15));
    run(w, 60, () => w.squads[0].cell === at(0, 15));
    return w.time;
  });
  assert.ok(secs[0] > 14 && secs[0] < 26, `${secs}`);
  assert.ok(Math.abs(secs[0] / secs[1] - 2) < 0.3, `${secs}`);
});
test('it goes around cliffs and never jumps', () => {
  for (let c = -12; c < -5; c++) GROUND[at(6, c)] = 'cliff';
  const w = world([0, 'guard', at(12, -9)], FOE),
    s = w.squads[0];
  assert.equal(w.go(s, at(1, -9)), null);
  for (let i = 0; i < 60 * 20 && s.order; i++) {
    w.step();
    assert.notEqual(GROUND[s.cell], 'cliff');
    assert.ok(Math.hypot(s.x - s.px, s.z - s.pz) < 0.3);
  }
  assert.equal(s.cell, at(1, -9));
  GROUND.fill('snow');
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
  assert.equal(s.form, 'compact');
  run(w, 2);
  assert.equal(s.form, 'line');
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
test('a held-back squad keeps its face to the enemy', () => {
  const w = world([0, 'guard', at(2, 15)], [1, 'gun', at(-1, 15)]),
    s = w.squads[0];
  load(w.squads[1], Infinity);
  w.go(s, at(4, 15));
  run(w, 3);
  assert.ok([2, 3, 4].includes(s.dir));
});
test('nobody walks sideways: a squad turns first, also after a change of mind in the middle of a step', () => {
  for (const form of ['compact', 'line'])
    for (const [row, col] of [
      [4, 22],
      [4, 8],
      [10, 15],
    ]) {
      const w = world([0, 'guard', at(4, 15), { form, dir: 3 }], FOE),
        s = w.squads[0];
      const watch = (secs) =>
        run(w, secs, () => {
          // On the last hexes the squad has its new front already, and every figure looks where it walks (see the test of the view).
          if (s.into === null || arriving(s)) return false;
          const off = Math.abs(turnTo(s.face, toward(s.cell, s.into)));
          assert.ok(off < 1.3, `${form} to ${row} ${col}: ${off}`);
          return false;
        });
      w.go(s, at(row, col));
      watch(8);
      assert.notEqual(s.cell, at(4, 15), 'it did set off');
      // A change of mind in the middle of a step.
      w.go(s, at(4, 15), 3);
      watch(30);
      assert.equal(s.cell, at(4, 15));
      assert.equal(s.dir, 3);
    }
});
test('a squad has the front it was sent to have when it arrives, or soon after', () => {
  for (const [form, slack] of [
    ['compact', 0.1],
    ['line', 1],
  ])
    for (const dir of [0, 1, 2, 3, 4, 5]) {
      const w = world([0, 'guard', at(4, 15), { form, dir: 3 }], FOE),
        s = w.squads[0];
      w.go(s, at(-4, 15), dir);
      const meant = [...s.goal];
      run(w, 60, () => s.cell === at(-4, 15) && !s.order);
      run(w, slack);
      assert.equal(s.dir, dir, `${form} ${dir}`);
      assert.deepEqual([...s.cells].sort(), meant.sort(), 'on the hexes that were shown');
    }
});
test('nobody is ever thrown across the snow, whatever they are told', () => {
  const w = world([0, 'guard', at(4, 15), { form: 'line' }], [0, 'pike', at(4, 18)], FOE),
    s = w.squads[0],
    most = s.u.speed * W * 1.6 * 0.05;
  for (let i = 0; i < 60; i++) {
    w.go(s, at(4 + ((i * 7) % 5), 12 + ((i * 5) % 9)), i % 3 ? null : i % 6);
    if (i % 10 === 5) w.change(s, ['compact', 'scattered', 'line'][((i / 5) % 3) | 0]);
    for (let k = 0; k < 14; k++) {
      w.step();
      const d = Math.hypot(s.x - s.px, s.z - s.pz);
      assert.ok(d <= most, `${d} in one step`);
    }
  }
});
test('a place that is taken on the way there is given up at once, not on arrival', () => {
  const w = world([0, 'guard', at(4, 4)], [0, 'pike', at(4, 16)], FOE),
    [s, q] = w.squads;
  w.go(s, at(4, 14));
  run(w, 4);
  // Somebody else stands there now.
  w.place(q, [at(4, 14)], 3);
  run(w, 2.5);
  assert.ok(far(s.cell, at(4, 14)) > 4, 'it is still far away');
  assert.notEqual(s.order.cell, at(4, 14));
  const to = s.order.cell;
  run(w, 40, () => {
    assert.ok(s.into !== at(4, 14) || s.path.length, 'it never means to stop there');
    return !s.order;
  });
  assert.equal(s.cell, to);
});
test('whoever attacks takes the shortest way, and the straightest of those, riders too', () => {
  for (const type of ['rider', 'guard'])
    for (const [row, col] of [
      [-8, 0],
      [-6, 5],
      [-7, -6],
      [2, 9],
      [8, 3],
    ])
      for (const dir of [0, 2, 3]) {
        const w = world([0, type, at(0, 0), { dir: 3 }], [1, 'gun', at(row, col), { dir }]),
          [s, t] = w.squads,
          p = reach(w, s, t),
          [ax, az] = MIDDLE[s.cell],
          [bx, bz] = MIDDLE[t.cell],
          long = Math.hypot(bx - ax, bz - az);
        assert.equal(p.length, far(s.cell, t.cell) - 1);
        for (const c of p) {
          const [x, z] = MIDDLE[c],
            aside = Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / long;
          assert.ok(aside < W * 0.75, `${type} to ${row} ${col}: ${aside} beside the line`);
        }
      }
});
test('they walk on a straight line, not from hex to hex, through woods and past enemies', () => {
  for (const [row, col] of [
    [-10, 0],
    [-9, 3],
    [-6, 7],
    [1, 9],
  ]) {
    const w = world([0, 'rider', at(5, 0), { dir: 3 }], [1, 'gun', at(5 + row, col)], FOE),
      [s, t] = w.squads,
      [ax, az] = MIDDLE[s.cell],
      woods = [at(2, 0), at(1, 1), at(2, 2), at(4, 3)];
    for (const c of woods) GROUND[c] = 'woods';
    load(t, Infinity);
    load(w.squads[2], Infinity);
    w.attack(s, t.id);
    w.step();
    const [bx, bz] = MIDDLE[s.path.at(-1)],
      long = Math.hypot(bx - ax, bz - az);
    let worst = 0;
    run(w, 30, () => {
      worst = Math.max(worst, Math.abs((s.x - ax) * (bz - az) - (s.z - az) * (bx - ax)) / long);
      return s.foe;
    });
    for (const c of woods) GROUND[c] = 'snow';
    assert.equal(s.foe, t.id);
    assert.ok(worst < 0.05 * W, `${row} ${col}: ${worst} beside the line`);
  }
});
test('the way of one army is the mirror of the other’s', () => {
  const flip = (c) => {
    const [x, z] = MIDDLE[c];
    return MIDDLE.findIndex(([a, b]) => Math.hypot(a - x, b + z) < 0.01);
  };
  for (const [row, col] of [
    [-8, 0],
    [-6, 5],
    [-7, -6],
    [-9, 3],
  ]) {
    const a = world([0, 'rider', at(0, 0)], [1, 'gun', at(row, col)]),
      b = world([1, 'rider', at(0, 0)], [0, 'gun', flip(at(row, col))]);
    assert.deepEqual(reach(a, ...a.squads).map(flip), reach(b, ...b.squads));
  }
});
