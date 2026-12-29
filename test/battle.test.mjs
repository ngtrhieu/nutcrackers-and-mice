import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.ts';
import { Commander } from '../src/sim/commander.ts';
import { UNITS, RULES } from '../src/sim/units.ts';

const until = (w, fn, secs = 120) => {
  while (!fn() && w.time < secs && !w.over) {
    w.step();
    w.events.length = 0;
  }
  return fn();
};
// A clean fight in the open: `a` toys against `b` mice, both attacking. Returns how much of each is left.
const duel = (a, b, seed = 3) => {
  const w = new World({ seed, layout: 0, squads: [[], []], income: [0, 0] });
  w.board.height = () => 0;
  w.board.solid = () => false;
  for (const t of w.board.tiles) t.kind = 'field';
  const f = w.board.tiles[29],
    p = w.spawn(0, a, f.x - 2.6, f.z, Math.PI / 2),
    q = w.spawn(1, b, f.x + 2.6, f.z, -Math.PI / 2);
  w.order(0, [p.id], { kind: 'attack', target: q.id });
  w.order(1, [q.id], { kind: 'attack', target: p.id });
  until(w, () => !p.figs.length || !q.figs.length || p.mode === 'rout' || q.mode === 'rout', 90);
  return [
    p.mode === 'rout' ? 0 : p.figs.length / p.u.n,
    q.mode === 'rout' ? 0 : q.figs.length / q.u.n,
  ];
};
const wins = (a, b) => {
  let n = 0;
  for (let s = 1; s <= 9; s++) {
    const [x, y] = duel(a, b, s);
    if (x > y) n++;
  }
  return n;
};

test('pikes beat riders, on both sides', () => {
  assert.ok(wins('pike', 'rider') >= 7);
  assert.ok(wins('rider', 'pike') <= 2);
});
test('riders beat shooters', () => {
  assert.ok(wins('rider', 'shot') >= 7);
  assert.ok(wins('shot', 'rider') <= 2);
});
test('swords beat pikes', () => {
  assert.ok(wins('guard', 'pike') >= 6);
  assert.ok(wins('pike', 'guard') <= 3);
});
test('like against like is close: whoever wins has lost most of the squad', () => {
  for (let n = 1; n <= 9; n++) {
    const [x, y] = duel('guard', 'guard', n);
    assert.ok(Math.max(x, y) < 0.62, `${x} to ${y}`);
  }
});

test('the same orders give the same battle', () => {
  const run = () => {
    const w = new World({ seed: 77 }),
      a = new Commander(w, 0, 1),
      b = new Commander(w, 1, 2);
    for (let i = 0; i < 20 * 150; i++) {
      a.update();
      b.update();
      w.step();
      w.events.length = 0;
    }
    return JSON.stringify([
      w.time,
      w.sides.map((s) => [s.sugar, s.kills, s.lost]),
      w.squads.map((s) => [s.type, s.x, s.z, s.figs.length]),
    ]);
  };
  assert.equal(run(), run());
});
test('a village changes hands, and pays', () => {
  const w = new World({ seed: 12, layout: 0 }),
    v = [...w.villages].sort(
      (a, b) =>
        Math.hypot(a.x - w.castles[0].x, a.z - w.castles[0].z) -
        Math.hypot(b.x - w.castles[0].x, b.z - w.castles[0].z),
    )[0],
    [s] = w.mine(0);
  w.step();
  const before = w.sides[0].income;
  w.order(0, [s.id], { kind: 'go', x: v.x, z: v.z + 1.4 });
  assert.ok(
    until(w, () => v.owner === 0, 60),
    'never taken',
  );
  w.step();
  assert.ok(w.sides[0].income > before);
});
test('squads do what they are told', () => {
  const w = new World({ seed: 12, layout: 0 }),
    [a, b] = w.mine(0);
  w.order(0, [a.id], { kind: 'go', x: -4, z: 2, face: 1 });
  assert.equal(b.order, null);
  assert.equal(w.order(1, [a.id], { kind: 'halt' }), false, 'not yours to order');
  const end = a.order;
  until(w, () => !a.order, 60);
  assert.ok(Math.hypot(a.x - end.x, a.z - end.z) < 0.5);
  w.order(0, [a.id], { kind: 'go', x: -8, z: 4 });
  w.order(0, [a.id], { kind: 'go', x: -4, z: 4, queue: true });
  assert.equal(a.next.length, 1);
});
test('the shop keeps its rules', () => {
  const w = new World({ seed: 5 });
  assert.match(w.cannot(0, 'gun'), /villages/);
  assert.equal(w.train(0, 'guard'), null);
  assert.equal(w.sides[0].sugar, RULES.start - UNITS[0].guard.cost);
  w.cancel(0, w.castles[0], 0);
  assert.equal(w.sides[0].sugar, RULES.start);
  w.sides[0].sugar = 99999;
  let n = 0;
  while (!w.train(0, 'pike') && n < 40) n++;
  assert.equal(w.army(0), Math.min(RULES.cap, 2 + RULES.queue));
});
test('nobody leaves the board, and no number goes bad', () => {
  for (const seed of [4, 9]) {
    const w = new World({ seed }),
      a = new Commander(w, 0, 2),
      b = new Commander(w, 1, 2);
    for (let i = 0; i < 20 * 200 && !w.over; i++) {
      a.update();
      b.update();
      w.step();
      w.events.length = 0;
      if (i % 50 === 0)
        for (const s of w.squads)
          for (const f of s.figs)
            assert.ok(
              Number.isFinite(f.x + f.z + f.hp) && w.board.tileAt(f.x, f.z),
              `seed ${seed} at ${w.time}`,
            );
    }
  }
});
test('a standing order keeps the castle busy with one kind, and never beyond the sugar', () => {
  const w = new World({ seed: 5, sugar: [600, 0], income: [2, 0] });
  assert.ok(w.repeat(0, 'guard', true));
  assert.ok(!w.repeat(0, 'hero', true), 'there is only one of him');
  assert.equal(w.castles[0].loop, 'guard');
  assert.ok(w.repeat(0, 'shot', true));
  assert.equal(w.castles[0].loop, 'shot', 'the new kind takes the place of the old one');
  const n = (t) => w.mine(0).filter((s) => s.type === t).length,
    guards = n('guard');
  while (w.time < 70) {
    w.step();
    w.events.length = 0;
    assert.ok(w.sides[0].sugar >= 0);
    assert.ok(w.castles[0].queue.length <= 1);
  }
  assert.ok(n('shot') > 2 && n('guard') <= guards, `${n('shot')} and ${n('guard')}`);
  assert.ok(!w.repeat(0, 'shot', false));
  until(w, () => !w.castles[0].queue.length, 200);
  const had = w.sides[0].trained;
  for (let i = 0; i < 400; i++) w.step();
  assert.equal(w.sides[0].trained, had);
});
test('a workshop has a queue and a loop of its own, and they work at the same time', () => {
  const w = new World({ seed: 5, sugar: [3000, 0], squads: [[], []] }),
    [c] = w.castles,
    v = w.villages[0];
  assert.ok(!w.repeat(0, 'pike', true, v), 'not without a workshop');
  Object.assign(v, { owner: 0, by: 0, hold: 1, build: 'workshop' });
  for (let i = 0; i < RULES.queue; i++) assert.equal(w.train(0, 'guard', c), null);
  assert.match(w.train(0, 'guard', c), /full/, 'and it does not spill into the other');
  assert.equal(v.queue.length, 0);
  assert.equal(w.train(0, 'pike', v), null);
  while (w.sides[0].trained < 2) w.step();
  assert.ok(w.time < UNITS[0].guard.time * 1.5, 'side by side, not one after the other');
  c.queue.length = 0;
  w.repeat(0, 'guard', true, c);
  w.repeat(0, 'pike', true, v);
  w.step();
  assert.deepEqual(
    [c, v].map((s) => s.queue.map((q) => q.type).join()),
    ['guard', 'pike'],
  );
  // Turned into something else, it stops, and the sugar for what it hadn't finished comes back.
  v.left = 0;
  v.making = 'tower';
  const had = w.sides[0].sugar;
  w.towns();
  assert.ok(w.sides[0].sugar >= had + UNITS[0].pike.cost);
  assert.equal(v.queue.length, 0);
  assert.equal(v.loop, null);
});
test('squads with nothing to do help a friend, unless told to hold', () => {
  const run = (hold) => {
    const w = new World({ seed: 3, squads: [[], []], income: [0, 0] });
    for (const t of w.board.tiles) t.kind = 'field';
    w.board.height = () => 0;
    w.board.solid = () => false;
    w.spawn(0, 'guard', 0, 0, 0);
    const idle = w.spawn(0, 'guard', -6.5, 0, 0),
      foe = w.spawn(1, 'guard', 2.5, 0, 0);
    if (hold) w.order(0, [idle.id], { kind: 'halt', hold: true });
    w.order(1, [foe.id], { kind: 'attack', target: w.squads[0].id });
    for (let i = 0; i < 20 * 5; i++) w.step();
    return Math.hypot(idle.x + 6.5, idle.z);
  };
  assert.ok(run(false) > 2);
  assert.ok(run(true) < 0.5);
});
