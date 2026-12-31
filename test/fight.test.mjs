import test from 'node:test';
import assert from 'node:assert/strict';
import { GROUND, NEAR, far } from '../src/sim/map.ts';
import { AGAIN, LASTS, charging } from '../src/sim/fight.ts';
import { pace } from '../src/sim/march.ts';
import { at, run, world } from './help.mjs';

const HERE = at(0, 15),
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
    const w = world([0, 'guard', HERE, { form }], [1, 'gun', at(-11, -13)]);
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
/** The blows of one squad in this time: when they landed, and what each of them cost the other one. */
const blows = (w, s, on, secs) => {
  const out = [];
  for (let i = 0; i < secs * 20; i++) {
    const before = on.health;
    w.events.length = 0;
    w.step();
    if (w.events.some((e) => e.k === 'strike' && e.id === s.id))
      out.push({ t: w.time, cost: before - on.health });
  }
  return out;
};
test('a squad strikes, waits, and strikes again', () => {
  const w = world([0, 'guard', HERE], [1, 'guard', AHEAD, { dir: 0 }]),
    [s, q] = w.squads,
    all = blows(w, s, q, 10);
  assert.ok(all.length >= 6 && all.length <= 7, `${all.length} blows`);
  for (let i = 1; i < all.length; i++)
    assert.ok(Math.abs(all[i].t - all[i - 1].t - s.u.every) < 0.06);
  assert.ok(all.every((b) => b.cost > 0));
  // Going away and coming back doesn't make it any faster.
  const next = s.strikes;
  w.go(s, at(4, 15));
  assert.equal(s.strikes, next);
});
test('whoever is left goes on striking as before, until the other one is out of reach', () => {
  const out = (type) => {
    const w = world([0, type, HERE], [1, 'guard', AHEAD, { dir: 0 }]),
      [s, q] = w.squads;
    s.cycle = false;
    const before = blows(w, q, s, 3).at(-1).t;
    assert.equal(w.go(s, at(4, 15)), null);
    const health = s.health,
      all = blows(w, q, s, 1);
    const still = s.cell === HERE && s.into === null;
    all.push(...blows(w, q, s, 14));
    assert.ok(far(s.cell, HERE) >= 3, `${type} got away`);
    assert.ok(all.length, `${type} was struck on its way out`);
    // It never missed a beat, and stopped when nobody was there any more.
    [before, ...all.map((b) => b.t)].reduce((a, b) => {
      assert.ok(Math.abs(b - a - q.u.every) < 0.06, `${type}: ${b - a}`);
      return b;
    });
    assert.ok(all.at(-1).t < 9);
    return { n: all.length, cost: health - s.health, still };
  };
  const foot = out('guard'),
    horse = out('rider');
  assert.ok(foot.n > horse.n, `${foot.n} and ${horse.n}`);
  assert.ok(foot.still && !horse.still);
});
test('told to strike at another one next to it, a squad turns there, and the first one goes on', () => {
  // The second one stands at its side, where it can't strike.
  const w = world(
      [0, 'guard', HERE, { dir: 3 }],
      [1, 'guard', AHEAD, { dir: 0 }],
      [1, 'pike', NEAR[HERE][1], { dir: 4 }],
    ),
    [s, a, b] = w.squads;
  w.attack(s, a.id);
  run(w, 3);
  assert.equal(s.foe, a.id);
  assert.equal(lost(b), 0);
  assert.equal(w.attack(s, b.id), null);
  assert.equal(s.leaving, 0, 'it doesn’t have to get away for that');
  const beat = blows(w, a, s, 8);
  assert.equal(s.foe, b.id);
  assert.ok(lost(b) > 0);
  assert.equal(s.cell, HERE);
  assert.ok(beat.length >= 4);
});
test('who is surrounded can’t leave, and a cannon never can', () => {
  const w = world(
    [0, 'guard', HERE],
    ...NEAR[HERE].map((c, k) => [1, 'guard', c, { dir: (k + 3) % 6 }]),
  );
  run(w, 0.5);
  assert.match(w.go(w.squads[0], at(4, 15)), /surrounded/);
  const g = world([0, 'gun', HERE], [1, 'guard', AHEAD, { dir: 0 }]);
  run(g, 0.5);
  assert.match(g.go(g.squads[0], at(4, 15)), /cannon/);
});
test('a charge needs a run, and those who are braced for it get less of it', () => {
  // Riders from five hexes away, at somebody who stands still, or who has only just stopped.
  const charge = (away, form = 'compact', type = 'guard') => {
    const w = world(
      [0, type, at(-5, 15), { form, dir: 0 }],
      [1, 'rider', at(-5 + away, 15), { dir: 3 }],
    );
    w.squads[1].cycle = false;
    run(w, 3);
    w.attack(w.squads[1], w.squads[0].id);
    const e = run(w, 15, () => w.squads[1].foe).find((x) => x.k === 'impact');
    return { ...e, rider: lost(w.squads[1]) };
  };
  assert.equal(charge(2).k, undefined);
  assert.equal(charge(7).strength, 1);
  assert.equal(charge(7).landed, 0.4);
  assert.equal(charge(7, 'scattered').landed, 1);
  assert.equal(charge(7, 'compact', 'pike').landed, 0);
  assert.ok(charge(7, 'compact', 'pike').rider > 4, 'pikes turn it against the riders');
});
test('riders charge, pull back and charge again by themselves', () => {
  const w = world([0, 'guard', HERE, { dir: 0 }], [1, 'rider', at(7, 15), { dir: 3 }]);
  w.attack(w.squads[1], w.squads[0].id);
  const e = run(w, 70);
  assert.ok(e.filter((x) => x.k === 'impact' && x.side === 1).length >= 3);
  assert.ok(e.filter((x) => x.k === 'leave' && x.side === 1).length >= 2);
  const stay = world([0, 'guard', HERE, { dir: 0 }], [1, 'rider', at(7, 15), { dir: 3 }]);
  stay.squads[1].cycle = false;
  stay.attack(stay.squads[1], stay.squads[0].id);
  assert.equal(run(stay, 40).filter((x) => x.k === 'leave').length, 0);
});
test('riders pull back three to five hexes in a straight line, and stay if they can’t', () => {
  // How far they get, with a cliff this many hexes behind them.
  const back = (cliff) => {
    const line = [HERE];
    for (let i = 0; i < 8; i++) line.push(NEAR[line.at(-1)][3]);
    if (cliff) GROUND[line[1 + cliff]] = 'cliff';
    try {
      const w = world([0, 'guard', HERE, { dir: 3 }], [1, 'rider', line[1], { dir: 0 }]),
        r = w.squads[1],
        seen = new Set();
      w.attack(r, w.squads[0].id);
      let again = false;
      run(w, 30, () => {
        if (r.phase === 'out') seen.add(r.cell);
        else if (seen.size) again = true;
        return again && r.foe;
      });
      assert.ok(
        [...seen].every((c) => line.includes(c)),
        'straight back',
      );
      assert.equal(r.cell, line[1], 'and straight in again');
      return seen.size - 1;
    } finally {
      GROUND.fill('snow');
    }
  };
  assert.equal(back(0), 5);
  assert.equal(back(5), 4);
  assert.equal(back(4), 3);
  assert.equal(back(3), -1, 'they never left');
});
test('whoever is knocked down can’t strike until they are up again', () => {
  // Riders with a full run at somebody. When does each of them strike, counted from the impact, and how much does the first blow cost?
  const meet = (type, dir, side = 0) => {
    const w = world(
        ...(side ? [] : [[0, type, at(-5, 15), { dir }]]),
        [1, 'rider', at(2, 15), { dir: 3 }],
        ...(side ? [[0, type, at(-5, 15), { dir }]] : []),
      ),
      r = w.squads.find((s) => s.type === 'rider'),
      t = w.squads.find((s) => s !== r);
    r.cycle = false;
    run(w, 3);
    w.attack(r, t.id);
    // It doesn't turn round to them.
    if (dir) t.order = { kind: 'go', cell: t.cell, dir };
    const first = {};
    let hit = 0;
    for (let i = 0; i < 400 && (!hit || w.time < hit + 4); i++) {
      const health = [r, t].map((s) => s.health);
      w.events.length = 0;
      w.step();
      const now = w.events.some((e) => e.k === 'impact');
      if (now) hit = w.time;
      if (!hit) continue;
      for (const e of w.events)
        if (e.k === 'strike' && !(e.id in first))
          first[e.id] = {
            after: w.time - hit,
            cost: e.id === t.id ? health[0] - r.health : health[1] - t.health,
          };
    }
    return { rider: first[r.id], other: first[t.id], down: [r.floored, t.floored] };
  };
  const pikes = meet('pike', 0);
  assert.deepEqual(pikes.down, [1, 0]);
  assert.ok(pikes.other.after < 0.1, 'the pikes strike at once');
  assert.ok(pikes.rider.after > 1.9 && pikes.rider.after < 2.1, `${pikes.rider.after}`);
  // Braced, four in ten go down, and the others strike.
  const braced = meet('guard', 0);
  assert.deepEqual(braced.down, [0, 0.4]);
  assert.ok(braced.other.after < 0.1);
  const whole = world([0, 'guard', HERE], [1, 'rider', AHEAD, { dir: 0 }]);
  whole.squads[1].cycle = false;
  whole.step();
  assert.ok(Math.abs(braced.other.cost / lost(whole.squads[1]) - 0.6) < 0.01);
  // Scattered can't brace: all of them. And it is the same whoever comes first in the list.
  for (const side of [0, 1]) {
    const loose = meet('shot', 3, side);
    assert.equal(loose.down[1], 1);
    assert.ok(!loose.other || loose.other.after > 1.9, `${loose.other?.after}`);
    assert.ok(loose.rider.after < 0.1);
  }
});
/** Goes for somebody who always stays four hexes ahead. For each step: the time, how fast it was, and how strong its charge. */
const chase = (secs, each = () => {}) => {
  const ahead = (c) => [0, 1, 2, 3].reduce((n) => NEAR[n][3], c),
    from = at(16, 15),
    w = world([0, 'guard', from, { dir: 3 }], [1, 'guard', ahead(from), { dir: 3 }]),
    [s, t] = w.squads,
    all = [];
  w.attack(s, t.id);
  while (w.time < secs) {
    w.place(t, [ahead(s.cell)], 3);
    each(w, s);
    w.step();
    all.push([w.time, pace(w, s) / s.u.speed, charging(w, s)]);
  }
  return all;
};
test('a charge is a little faster than a walk, ends by itself, and has to wait before the next', () => {
  const all = chase(26),
    began = all.find((a) => a[1] > 1)[0],
    ended = all.find((a) => a[0] > began && a[1] === 1)[0],
    again = all.find((a) => a[0] > ended && a[1] > 1)[0];
  assert.equal(Math.max(...all.map((a) => a[1])), 1.25);
  assert.ok(Math.abs(ended - began - LASTS) < 0.2, `${ended - began}`);
  assert.ok(Math.abs(again - ended - AGAIN) < 0.2, `${again - ended}`);
  for (const [time, , power] of all) if (time >= ended && time < again) assert.equal(power, 0);
});
test('a charge that lands or is called off has to wait just the same', () => {
  const w = world([0, 'guard', HERE, { dir: 0 }], [1, 'rider', at(7, 15), { dir: 3 }]),
    [t, r] = w.squads,
    hits = [];
  w.attack(r, t.id);
  while (w.time < 70 && !w.over && t.mode !== 'rout') {
    w.step();
    for (const e of w.events) if (e.k === 'impact' && e.id === r.id) hits.push(w.time);
    if (hits.at(-1) === w.time) assert.ok(Math.abs(r.ready - w.time - AGAIN) < 1e-9);
    w.events.length = 0;
  }
  assert.ok(hits.length >= 2);
  hits.slice(1).forEach((time, i) => assert.ok(time - hits[i] > AGAIN, `${time - hits[i]}`));
  let off = 0;
  chase(4, (w, s) => {
    if (off || w.time < 2) return;
    assert.ok(s.rush > 0);
    w.go(s, at(14, 20));
    w.step();
    off = s.ready - w.time;
  });
  assert.ok(Math.abs(off - AGAIN) < 0.1, `${off}`);
});
test('whoever flees is caught by somebody as fast as they are, if they charge', () => {
  // They flee from right in front of it.
  const w = world(
      [0, 'guard', at(8, 15), { dir: 3 }],
      [1, 'guard', at(6, 15), { dir: 3 }],
      // Others, or the battle would be over at once.
      ...[-20, -17, -14, -11].map((col) => [1, 'guard', at(-20, col)]),
    ),
    [s, t] = w.squads;
  w.scare(t);
  w.attack(s, t.id);
  const e = run(w, 3);
  assert.ok(t.mode === 'rout' && e.some((x) => x.k === 'strike' && x.id === s.id), 'caught');
  assert.equal(s.rush, 0);
  assert.ok(s.ready > w.time + AGAIN - 3, 'and that was the charge');
  // From then on it keeps up and strikes again and again.
  assert.ok(run(w, 9).filter((x) => x.k === 'strike' && x.id === s.id).length >= 4);
});
