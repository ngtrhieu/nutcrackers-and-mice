import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUND, MIDDLE, NEAR, far, toward, turnTo } from '../src/sim/map.ts';
import { blind, cover, falloff, line, targets } from '../src/sim/volley.ts';
import { at, load, run, world } from './help.mjs';

const FROM = at(2, 15),
  TO = at(-3, 15);
const lost = (s) => s.u.health - s.health;
/** One volley at somebody who can't come closer. */
const volley = (type, form = 'compact', more = [], to = TO, whom = 'gun') => {
  const w = world([0, type, FROM], [1, whom, to, { form }], ...more);
  // Only this one volley counts, not a fight between neighbours.
  for (const s of w.squads) {
    load(s, Infinity);
    s.u = { ...s.u, strike: 0 };
  }
  load(w.squads[0], 0);
  run(w, 0.2);
  load(w.squads[0], Infinity);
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
  const one = lost(volley('shot', 'compact', [], TO, 'guard').squads[1]),
    third = lost(volley('shot', 'scattered', [], TO, 'guard').squads[1]);
  assert.ok(Math.abs(one / third - 3) < 0.4, `${one} and ${third}`);
});
test('friends don’t block a shot, but get a quarter of what lands next to them, and don’t mind', () => {
  const [, before] = line(FROM, TO, 0),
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
    load(w.squads[0], 0.5);
    w.go(w.squads[1], at(-2, 14));
    run(w, 0.8);
    load(w.squads[0], Infinity);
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
test('shooters shoot at point blank at whoever lets them, and strike back when struck', () => {
  const next = NEAR[FROM][3],
    shots = (e) => e.filter((x) => x.k === 'volley' && x.side === 0).length;
  // Two squads of shooters next to each other: nobody starts a fight.
  let w = world([0, 'shot', FROM, { dir: 3 }], [1, 'shot', next, { dir: 0 }]);
  assert.ok(shots(run(w, 10)) >= 2);
  assert.ok(w.squads.every((s) => !s.foe && lost(s) > 0));
  // An enemy who is busy with a friend.
  const beyond = NEAR[next][3];
  w = world(
    [0, 'shot', FROM, { dir: 3 }],
    [1, 'guard', next, { dir: 3 }],
    [0, 'guard', beyond, { dir: 0 }],
  );
  assert.ok(shots(run(w, 10)) >= 2);
  assert.equal(w.squads[0].foe, 0);
  assert.equal(w.squads[0].cell, FROM, 'they stay');
  // One who goes for them, shooters and cannons alike.
  for (const type of ['shot', 'gun']) {
    w = world([0, type, FROM, { dir: 3 }], [1, 'guard', next, { dir: 0 }]);
    w.attack(w.squads[1], w.squads[0].id);
    assert.equal(shots(run(w, 6)), 0);
    assert.equal(w.squads[0].foe, w.squads[1].id);
    assert.ok(lost(w.squads[1]) > 0, 'it is struck back');
  }
});
test('shooters told whom to shoot at look there, not at a neighbour who is busy', () => {
  const next = NEAR[FROM][0],
    w = world(
      [0, 'shot', FROM, { dir: 3 }],
      [1, 'gun', TO, { dir: 0 }],
      [1, 'shot', next, { dir: 0 }],
    );
  load(w.squads[2], Infinity);
  load(w.squads[1], Infinity);
  w.attack(w.squads[0], w.squads[1].id);
  run(w, 10);
  assert.ok(lost(w.squads[1]) > 0);
  assert.equal(lost(w.squads[2]), 0);
});
test('what a squad covers is counted in hexes, from each of its own', () => {
  const w = world([0, 'shot', at(0, 0)], [0, 'gun', at(4, 0)]),
    [s, gun] = w.squads,
    all = cover(s);
  // Everything up to 6 hexes away, down to those right next to it.
  assert.equal(all.length, 3 * 6 * 7 + 1);
  assert.ok(all.every((c) => far(c, s.cell) <= 6));
  const cells = [s.cell, NEAR[s.cell][1]],
    wide = cover(s, cells);
  assert.ok(wide.length > all.length, 'a line covers more');
  assert.ok(all.every((c) => wide.includes(c)));
  assert.ok(wide.every((c) => cells.some((f) => far(c, f) <= 6)));
  assert.ok(
    cover(gun).every((c) => far(c, gun.cell) > 4),
    'a cannon has a blind spot',
  );
  assert.equal(blind(gun).length, 3 * 4 * 5 + 1);
  assert.deepEqual(blind(s), []);
  GROUND[s.cell] = 'hill';
  assert.equal(cover(s).length, 3 * 7 * 8 + 1, 'a hex further from a hill');
  GROUND[s.cell] = 'snow';
  assert.deepEqual(cover(world([0, 'guard', at(0, 0)]).squads[0]), []);
});
test('a squad only shoots at what is in front of it, but it reaches as far on every side', () => {
  const all = cover(world([0, 'shot', at(0, 0), { dir: 3 }]).squads[0]);
  assert.ok(all.includes(at(-5, 0)) && all.includes(at(5, 0)));
  // Somebody behind it, before it has turned.
  for (const [row, shoots] of [
    [-4, true],
    [4, false],
  ]) {
    const v = world([0, 'shot', at(0, 0), { dir: 3, form: 'line' }], [1, 'gun', at(row, 0)]);
    load(v.squads[0], 0);
    load(v.squads[1], Infinity);
    assert.equal(
      run(v, 0.5).some((e) => e.k === 'volley'),
      shoots,
      `at ${row}`,
    );
  }
});
test('shooters shoot at those who run only if nobody else is there', () => {
  // The others are far away: when most of an army runs, the battle is over.
  const crowd = [-9, -6, -3].map((col) => [1, 'guard', at(-20, col)]),
    w = world([0, 'shot', FROM, { dir: 3 }], [1, 'guard', at(-1, 15)], [1, 'gun', TO], ...crowd),
    [s, runs, stands] = w.squads;
  load(stands, Infinity);
  w.scare(runs);
  runs.u = { ...runs.u, speed: 0 };
  load(s, 0);
  run(w, 1.5);
  assert.ok(lost(stands) > 0 && !lost(runs), 'at the one that stands, though it is further away');
  w.remove(stands);
  load(s, 0);
  run(w, 1.5);
  assert.ok(lost(runs) > 0);
  assert.ok(runs.causes.has('flanked'), 'and that keeps it frightened');
});
test('whom a squad says it shoots at is whom it shoots at', () => {
  const w = world(
      [0, 'shot', FROM, { dir: 3, form: 'line' }],
      [1, 'guard', at(-1, 14)],
      [1, 'gun', TO],
      [1, 'gun', at(-20, 0)],
    ),
    [s, , far] = w.squads;
  for (const q of w.squads.slice(1)) load(q, Infinity);
  const shots = (secs) => {
    let n = 0;
    for (let i = 0; i < secs * 20; i++) {
      const old = targets(w, s).map((q) => q.id);
      w.events.length = 0;
      w.step();
      for (const e of w.events)
        if (e.k === 'volley') {
          assert.ok(old.includes(e.volley.target), 'the arc goes there');
          n++;
        }
    }
    return n;
  };
  load(s, 0);
  assert.ok(shots(8) > 0);
  // Told to shoot at somebody else, it shows that at once.
  w.attack(s, far.id);
  assert.deepEqual(targets(w, s), [far]);
  assert.ok(shots(10) > 0);
  w.go(s, at(8, 15));
  run(w, 2);
  assert.deepEqual(targets(w, s), [], 'nobody while it walks');
});
test('a cannon told to shoot at somebody too near turns round, goes straight away from them, turns back and shoots', () => {
  for (const side of [0, 1]) {
    const s = side ? -1 : 1,
      dir = side ? 0 : 3,
      w = world(
        [side, 'gun', at(2 * s, 0), { dir }],
        [1 - side, 'shot', at(0, 0), { dir: 3 - dir }],
      ),
      [gun, foe] = w.squads;
    load(foe, Infinity);
    load(gun, 0);
    w.attack(gun, foe.id);
    const e = run(w, 25, () => {
      // It only ever rolls the way it looks, give or take what lies between two facings.
      if (gun.into !== null)
        assert.ok(Math.abs(turnTo(gun.face, toward(gun.cell, gun.into))) < 1.35, `${gun.face}`);
      return false;
    });
    assert.equal(far(gun.cell, foe.cell), 5, 'no further than it has to');
    assert.ok(Math.abs(MIDDLE[gun.cell][0] - MIDDLE[foe.cell][0]) < 1.5, 'straight away');
    assert.ok(Math.abs(turnTo(gun.face, toward(gun.cell, foe.cell))) < 0.8, 'and looks at them');
    assert.ok(e.some((x) => x.k === 'volley' && x.id === gun.id) && lost(foe) > 0);
  }
});
test('told to shoot at somebody too far away, they go as far as they have to', () => {
  for (const type of ['shot', 'gun']) {
    const w = world([0, type, at(10, 0), { dir: 3 }], [1, 'shot', at(-10, 0), { dir: 0 }]),
      [s, foe] = w.squads;
    load(foe, Infinity);
    w.attack(s, foe.id);
    run(w, 60, () => lost(foe) > 0);
    assert.equal(far(s.cell, foe.cell), s.u.shoots.range);
    assert.ok(lost(foe) > 0);
  }
});
