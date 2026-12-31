// Who of a squad is on which hex: they strike and shoot as soon as they are in their places, and get what lands on their hex.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIDDLE, NEAR, W } from '../src/sim/map.ts';
import { figures, settled, share } from '../src/sim/ranks.ts';
import { land } from '../src/sim/volley.ts';
import { Troops } from '../src/view/troops.ts';
import { at, run, world } from './help.mjs';

const FOE = [1, 'guard', at(-20, 0)],
  near = (a, b, by, what) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`),
  // A shot that lands on this hex.
  shot = (w, q, to, damage) => {
    land(w, {
      id: 0,
      side: 1 - q.side,
      squad: 0,
      type: 'shot',
      from: at(-9, 0),
      to,
      target: q.id,
      damage,
    });
    w.step();
  };

test('a squad is divided evenly over its hexes, and nobody gets lost', () => {
  for (const [form, n] of [
    ['compact', 1],
    ['line', 2],
    ['scattered', 3],
  ]) {
    const w = world([0, 'guard', at(4, 0), { form }], FOE),
      s = w.squads[0];
    assert.equal(s.cells.length, n);
    for (const c of s.cells) near(figures(s, c), 12 / n, 1e-9, form);
    // On the march and round corners neither.
    w.go(s, at(-4, 5), 3);
    for (let i = 0; i < 500; i++) {
      w.step();
      const all = [...s.posts.values()];
      near(
        all.reduce((k, p) => k + p.n, 0),
        1,
        1e-6,
        form,
      );
      for (const p of all) assert.ok(p.set >= 0 && p.set <= p.n + 1e-9);
      for (const c of s.posts.keys()) assert.ok(w.on[c].includes(s));
    }
    assert.equal(s.cell, at(-4, 5));
    near(settled(s), 1, 1e-6, `${form}: all in their places again`);
  }
});
test('what lands on a hex hits those who are there, and they are fewer then, until others close up', () => {
  const w = world([0, 'guard', at(4, 0), { form: 'line' }], FOE),
    s = w.squads[0],
    [a, b] = s.cells,
    before = s.health;
  shot(w, s, a, 40);
  near(before - s.health, 20, 0.01, 'half of the squad is there, so half of it lands');
  assert.equal(s.sore, a);
  const [na, nb] = [figures(s, a), figures(s, b)];
  assert.ok(na < 4.5 && nb > 5.5, `${na} and ${nb}`);
  run(w, 4);
  near(figures(s, a), figures(s, b), 1.01, 'they close their ranks');
  near(settled(s), 1, 0.01, 'and stand again');
});
test('a hex where nobody is yet can’t be hit, and one they haven’t left yet can', () => {
  const w = world([0, 'guard', at(4, 0)], FOE),
    s = w.squads[0];
  assert.equal(w.change(s, 'line'), null);
  w.step();
  const b = s.cells[1];
  assert.ok(share(s, b) < 0.1);
  run(w, 4);
  near(share(s, b), 0.5, 0.05, 'half of them went over');
  assert.equal(w.change(s, 'compact'), null);
  w.step();
  assert.deepEqual(s.cells, [s.cell]);
  assert.ok(share(s, b) > 0.4 && w.on[b].includes(s), 'they are still there');
  const before = s.health;
  shot(w, s, b, 10);
  assert.ok(before - s.health > 3);
  run(w, 4);
  assert.ok(!w.on[b].includes(s));
  assert.equal(share(s, s.cell), 1);
});
test('those who are in their places strike before the others are there, and less hard', () => {
  const w = world([0, 'guard', at(0, 0), { dir: 3 }], [1, 'guard', at(-3, 0), { dir: 0 }]),
    [s, t] = w.squads;
  w.change(s, 'line');
  w.step();
  // Somebody comes up while they change.
  const foe = NEAR[s.cell][3];
  w.place(t, [foe], 0);
  const done = s.forming,
    blows = [];
  while (w.time < done + 4) {
    const h = t.health;
    w.step();
    for (const e of w.events)
      if (e.k === 'strike' && e.id === s.id)
        blows.push({ t: w.time, hurt: h - t.health, set: settled(s) });
    w.events.length = 0;
  }
  assert.ok(blows[0].t < done, `the first at ${blows[0].t}, all done at ${done}`);
  assert.ok(blows[0].set < 0.95 && blows[0].set >= 0.25, `${blows[0].set}`);
  assert.ok(blows[0].hurt > 0);
});
test('one cannon shoots while the other one is still on its way, and does half the damage', () => {
  const w = world([0, 'gun', at(8, 0), { dir: 3 }], [1, 'guard', at(-2, 0)]),
    s = w.squads[0];
  s.loaded = 0;
  w.change(s, 'line');
  const v = run(w, 6, () => w.volleys.length).filter((e) => e.k === 'volley');
  assert.ok(w.volleys.length || v.length);
  const full = s.u.shoots.damage,
    d = w.volleys.reduce((n, x) => n + x.damage, 0);
  assert.ok(d < full * 0.8, `${d} of ${full}`);
});
test('the figures on the snow are in their places when the rules count them', () => {
  for (const type of ['guard', 'shot', 'rider', 'gun'])
    for (const [from, to] of [
      ['compact', 'line'],
      ['line', 'compact'],
      ...(type === 'gun' ? [] : [['scattered', 'compact']]),
    ]) {
      const w = world([0, type, at(8, 0), { dir: 3, form: from }], FOE),
        s = w.squads[0],
        troops = new Troops(),
        ready = [];
      s.loaded = Infinity;
      const frame = () => {
        w.step();
        w.events.length = 0;
        troops.update(
          w,
          1,
          0.05,
          w.time,
          () => true,
          () => {},
        );
      };
      for (let i = 0; i < 20; i++) frame();
      w.change(s, to);
      const half = { rules: 0, seen: 0 };
      for (let i = 1; i < 160; i++) {
        frame();
        const { figs } = troops.by.get(s.id),
          there = figs.filter(
            (f) =>
              Math.hypot(f.at[0] - f.x, f.at[1] - f.z) < 0.25 && Math.cos(f.dir - s.face) > 0.8,
          ).length;
        if (!half.rules && i > 5 && settled(s) >= 0.5) half.rules = i / 20;
        if (!half.seen && i > 5 && there >= figs.length / 2) half.seen = i / 20;
        ready.push(there);
      }
      assert.ok(
        Math.abs(half.rules - half.seen) < 0.8,
        `${type}, ${from} to ${to}: ${JSON.stringify(half)}`,
      );
      assert.equal(ready.at(-1), troops.by.get(s.id).figs.length);
      for (const f of troops.by.get(s.id).figs)
        assert.ok(s.cells.some((c) => Math.hypot(f.x - MIDDLE[c][0], f.z - MIDDLE[c][1]) < W));
    }
});
