import test from 'node:test';
import assert from 'node:assert/strict';
import { NEAR, far } from '../src/sim/map.ts';
import { at, run, world } from './help.mjs';

const HERE = at(12, 24),
  // A squad here that faces 3 (away from the toys' edge) has this hex in front of it.
  AHEAD = NEAR[HERE][3],
  BEHIND = NEAR[HERE][0];
const lost = (s) => s.u.health - s.health;

test('two alike that face each other lose the same', () => {
  const w = world([0, 'guard', HERE], [1, 'guard', AHEAD, { dir: 0 }]);
  run(w, 10);
  const [a, b] = w.squads;
  assert.ok(lost(a) > 1);
  assert.ok(Math.abs(lost(a) - lost(b)) < 0.01);
});
test('from behind hurts more, and frightens', () => {
  const front = world([0, 'guard', HERE], [1, 'guard', AHEAD, { dir: 0 }]),
    rear = world([0, 'guard', HERE], [1, 'guard', BEHIND, { dir: 3 }]);
  // Before it has had the time to turn round.
  for (const w of [front, rear]) run(w, 0.5);
  assert.ok(lost(rear.squads[0]) > lost(front.squads[0]) * 1.4);
  assert.ok(rear.squads[0].morale <= front.squads[0].morale - 15);
});
test('who is locked in a fight can’t turn or change formation, but turns if only struck from behind', () => {
  const w = world(
    [0, 'guard', HERE],
    [1, 'guard', AHEAD, { dir: 0 }],
    [1, 'guard', BEHIND, { dir: 3 }],
  );
  run(w, 5);
  assert.equal(w.squads[0].dir, 3);
  assert.ok(w.change(w.squads[0], 'line'));
  const alone = world([0, 'guard', HERE], [1, 'guard', BEHIND, { dir: 3 }]);
  run(alone, 5);
  assert.notEqual(alone.squads[0].dir, 3);
  assert.equal(alone.squads[0].foe, alone.squads[1].id);
});
test('turning round takes the longest in a line and the shortest scattered', () => {
  const secs = ['scattered', 'compact', 'line'].map((form) => {
    const w = world([0, 'guard', HERE, { form }], [1, 'gun', at(1, 2)]);
    w.go(w.squads[0], w.squads[0].cell, 0);
    run(w, 20, () => w.squads[0].dir === 0 && w.squads[0].face % (Math.PI * 2) < 0.001);
    return w.time;
  });
  assert.ok(secs[0] < 1 && secs[0] < secs[1] && secs[1] < secs[2], secs.join(' '));
});
test('compact takes less in a close fight than scattered, and strikes back harder', () => {
  const trade = (form) => {
    const w = world([0, 'guard', HERE, { form }], [1, 'guard', AHEAD, { dir: 0 }]);
    run(w, 10);
    return w.squads.map(lost);
  };
  const compact = trade('compact'),
    scattered = trade('scattered');
  assert.ok(compact[0] < scattered[0]);
  assert.ok(compact[1] > scattered[1]);
});
test('leaving a fight costs a blow and takes a while; riders get off lightly', () => {
  const out = (type) => {
    const w = world([0, type, HERE], [1, 'guard', AHEAD, { dir: 0 }]),
      s = w.squads[0];
    s.cycle = false;
    run(w, 3);
    const before = s.health;
    assert.equal(w.go(s, at(16, 24)), null);
    w.step();
    const blow = before - s.health;
    run(w, 1);
    const still = s.cell === HERE && s.into === null;
    run(w, 14);
    assert.ok(far(s.cell, HERE) >= 3, `${type} got away`);
    return { blow, still };
  };
  const foot = out('guard'),
    horse = out('rider');
  assert.ok(foot.blow > horse.blow * 2);
  assert.ok(foot.still && !horse.still);
});
test('who is surrounded can’t leave, and a cannon never can', () => {
  const w = world(
    [0, 'guard', HERE],
    ...NEAR[HERE].map((c, k) => [1, 'guard', c, { dir: (k + 3) % 6 }]),
  );
  run(w, 0.5);
  assert.match(w.go(w.squads[0], at(16, 24)), /surrounded/);
  const g = world([0, 'gun', HERE], [1, 'guard', AHEAD, { dir: 0 }]);
  run(g, 0.5);
  assert.match(g.go(g.squads[0], at(16, 24)), /cannon/);
});
test('a charge needs a run, and those who are braced for it get less of it', () => {
  // Riders from five hexes away, at somebody who stands still, or who has only just stopped.
  const charge = (away, form = 'compact', type = 'guard') => {
    const w = world(
      [0, type, at(7, 24), { form, dir: 0 }],
      [1, 'rider', at(7 + away, 24), { dir: 3 }],
    );
    w.squads[1].cycle = false;
    run(w, 3);
    w.attack(w.squads[1], w.squads[0].id);
    const e = run(w, 15, () => w.squads[1].foe).find((x) => x.k === 'impact');
    return { ...e, rider: lost(w.squads[1]) };
  };
  assert.equal(charge(2).k, undefined);
  assert.equal(charge(7).strength, 1);
  assert.equal(charge(7).braced, true);
  assert.equal(charge(7, 'scattered').braced, false);
  assert.ok(charge(7, 'compact', 'pike').rider > 4, 'pikes turn it against the riders');
});
test('riders charge, pull back and charge again by themselves', () => {
  const w = world([0, 'guard', HERE, { dir: 0 }], [1, 'rider', at(19, 24), { dir: 3 }]);
  w.attack(w.squads[1], w.squads[0].id);
  const e = run(w, 70);
  assert.ok(e.filter((x) => x.k === 'impact' && x.side === 1).length >= 3);
  assert.ok(e.filter((x) => x.k === 'leave' && x.side === 1).length >= 2);
  const stay = world([0, 'guard', HERE, { dir: 0 }], [1, 'rider', at(19, 24), { dir: 3 }]);
  stay.squads[1].cycle = false;
  stay.attack(stay.squads[1], stay.squads[0].id);
  assert.equal(run(stay, 40).filter((x) => x.k === 'leave').length, 0);
});
