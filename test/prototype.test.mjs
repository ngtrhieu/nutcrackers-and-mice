// The switches of issue 19: hexes, facing, and a clock that slows and stops. With all of them off, the other tests hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allOff, fromTry, readSwitches, turn, writeSwitches } from '../src/app/prototype.ts';
import { Tempo } from '../src/app/tempo.ts';
import { fromLink, toLink } from '../src/app/share.ts';
import { advance, quickBattle } from '../src/sim/battle.ts';
import { Board } from '../src/sim/board.ts';
import { FACES, HEX, hexAt, hexes, sideOf, turnTo } from '../src/sim/hexes.ts';
import { DT, World } from '../src/sim/world.ts';

const near = (a, b, by = 0.01) => Math.abs(turnTo(a, b)) < by;
const run = (w, secs, fn = () => false) => {
  const end = w.time + secs;
  while (w.time < end && !w.over && !fn()) {
    w.step();
    w.events.length = 0;
  }
  return fn();
};
/** Flat snow with nobody on it. */
const open = () => {
  const w = new World({ seed: 3, layout: 0, squads: [[], []], income: [0, 0] });
  for (const t of w.board.tiles) t.kind = 'field';
  w.board.grid();
  w.hexes[0] = true;
  w.facing = true;
  return w;
};

// ---------- switches ----------
test('a link turns switches on, and says nothing about the board', () => {
  assert.equal(fromTry('?board=27&foe=1&side=0'), null);
  assert.deepEqual(fromTry('?try='), allOff());
  assert.deepEqual(fromTry('?try=slow10,cards'), {
    ...allOff(),
    slow: true,
    pace: 10,
    cards: true,
  });
  const all = fromTry('?try=all');
  assert.ok(all.slow && !all.stop && all.moments && all.facing);
  const stopped = fromTry('?try=stop,all');
  assert.ok(stopped.stop && !stopped.slow && stopped.hexes);
  assert.deepEqual(fromTry('?try=nonsense,,pace,7'), allOff());
  const usual = { seed: 5, foe: 0, side: 1 };
  assert.deepEqual(
    fromLink('?board=27&foe=1&side=0&try=all', usual),
    fromLink('?board=27&foe=1&side=0', usual),
  );
  assert.equal(toLink({ seed: 27, foe: 1, side: 0 }), '?board=27&foe=1&side=0');
});
test('slowing and stopping are never on together', () => {
  const slow = turn(allOff(), 'slow', true),
    stop = turn(slow, 'stop', true);
  assert.deepEqual([stop.slow, stop.stop], [false, true]);
  assert.deepEqual([turn(stop, 'slow', true).slow, turn(stop, 'slow', true).stop], [true, false]);
});
test('the switches are kept on their own, away from the save', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  assert.deepEqual(readSwitches(), allOff());
  const T = { ...allOff(), stop: true, cards: true, pace: 50 };
  writeSwitches(T);
  assert.deepEqual([...store.keys()], ['nutcrackers.prototype']);
  assert.deepEqual(readSwitches(), T);
  store.set('nutcrackers.prototype', '{"slow":true,"stop":true,"pace":3,"cards":"yes"');
  assert.deepEqual(readSwitches(), allOff());
  store.set('nutcrackers.prototype', '{"slow":true,"stop":true,"pace":3,"cards":"yes"}');
  assert.deepEqual(readSwitches(), { ...allOff(), stop: true });
  delete globalThis.localStorage;
});

// ---------- hexes ----------
test('seven small hexes to a tile, but none under a house, a castle or a mountain', () => {
  for (const seed of [1, 27, 33]) {
    const b = new Board(seed),
      n = new Map();
    for (const h of hexes(b).values()) {
      const t = b.tileAt(h.x, h.z);
      n.set(t.id, (n.get(t.id) ?? 0) + 1);
      assert.equal(hexAt(h.x, h.z), h.key);
      assert.equal(hexAt(...h.at), h.key);
      assert.ok(b.open(...h.at));
    }
    for (const t of b.tiles)
      assert.equal(
        n.get(t.id) ?? 0,
        t.kind === 'peak' ? 0 : t.kind === 'village' || t.kind === 'castle' ? 6 : 7,
        `${t.kind} on board ${seed}`,
      );
  }
});
test('one squad to a hex: a second order to it takes the nearest one that is free', () => {
  const w = open(),
    a = w.spawn(0, 'guard', -8, 0, 0),
    b = w.spawn(0, 'guard', -8, 3, 0);
  w.order(0, [a.id], { kind: 'go', x: 0.2, z: 0.1 });
  const shown = w.places(0, [b], 0.2, 0.1)[0];
  w.order(0, [b.id], { kind: 'go', x: 0.2, z: 0.1 });
  assert.equal(hexAt(a.order.x, a.order.z), hexAt(0, 0));
  assert.notEqual(hexAt(b.order.x, b.order.z), hexAt(0, 0));
  assert.ok(Math.hypot(b.order.x, b.order.z) < HEX * 1.01);
  assert.deepEqual([shown.x, shown.z], [b.order.x, b.order.z], 'what is shown is what is done');
  run(w, 20, () => !a.order && !b.order);
  assert.equal(hexAt(a.x, a.z), hexAt(0, 0));
  // Standing there counts too, and so does being told to hold.
  w.order(0, [b.id], { kind: 'halt', hold: true });
  const c = w.spawn(0, 'shot', 6, 0, 0);
  w.order(0, [c.id], { kind: 'go', x: 0, z: 0 });
  const all = [a, b, c].map((s) => (s.order ? hexAt(s.order.x, s.order.z) : hexAt(...s.post)));
  assert.equal(new Set(all).size, 3);
});
test('a group: fighters in front, shooters behind, riders on the wings, each on a hex of its own', () => {
  const w = open(),
    team = ['shot', 'rider', 'guard', 'guard', 'rider', 'pike', 'shot'].map((t, i) =>
      w.spawn(0, t, -9 + (i % 3), i - 3, 0),
    );
  for (const face of FACES) {
    const places = w.places(0, team, 0, 0, { face }),
      f = [Math.sin(face), Math.cos(face)],
      of = (t) => places.filter((p) => w.byId.get(p.id).type === t),
      ahead = (p) => p.x * f[0] + p.z * f[1],
      across = (p) => Math.abs(p.x * f[1] - p.z * f[0]);
    assert.equal(new Set(places.map((p) => hexAt(p.x, p.z))).size, team.length);
    const fighters = [...of('guard'), ...of('pike')];
    assert.ok(Math.max(...of('shot').map(ahead)) < Math.min(...fighters.map(ahead)));
    assert.ok(Math.min(...of('rider').map(across)) > Math.max(...fighters.map(across)));
    assert.ok(places.every((p) => p.face === face));
  }
});
test('nobody stands on a hex unless asked to: the other side is as it was', () => {
  const orders = (on) => {
    const { world: w } = quickBattle({ seed: 27, foe: 0, side: 0 });
    w.hexes[0] = on;
    const m = w.mine(1);
    w.order(1, [m[0].id, m[1].id], { kind: 'go', x: 1.234, z: 2.345 });
    return JSON.stringify(m.map((s) => s.order));
  };
  assert.equal(orders(true), orders(false));
});

// ---------- facing ----------
test('a squad ends up facing one of six sides: the way it walked, or the one it was given', () => {
  const w = open(),
    s = w.spawn(0, 'guard', -8, 0, 0);
  w.order(0, [s.id], { kind: 'go', x: 0, z: 0 });
  assert.equal(s.order.face, sideOf(Math.PI / 2));
  run(w, 20, () => !s.order);
  run(w, 3);
  assert.ok(FACES.some((f) => near(s.dir, f)));
  assert.ok(near(s.dir, sideOf(Math.PI / 2)));
  w.order(0, [s.id], { kind: 'go', x: 0, z: 0, face: FACES[3] });
  run(w, 5);
  assert.ok(near(s.dir, FACES[3]));
});
test('idle squads turn to the nearest enemy, each at its own speed, but not when told where to face', () => {
  const turned = (type, kept, secs) => {
    const w = open(),
      s = w.spawn(0, type, 0, 0, FACES[0]);
    if (kept) w.order(0, [s.id], { kind: 'go', x: 0, z: 0, face: FACES[0] });
    else w.order(0, [s.id], { kind: 'halt', hold: true });
    run(w, 1);
    w.spawn(1, 'guard', Math.sin(FACES[2]) * 7, Math.cos(FACES[2]) * 7, 0);
    run(w, secs);
    return Math.abs(turnTo(FACES[0], s.dir));
  };
  assert.ok(near(turned('guard', false, 4), (Math.PI * 2) / 3));
  assert.ok(turned('gun', false, 1) < turned('rider', false, 1) / 2);
  assert.ok(near(turned('guard', true, 4), 0));
});
test('a squad that fights somebody in front does not turn to a second enemy behind it', () => {
  const w = open(),
    s = w.spawn(0, 'guard', 0, 0, FACES[0]),
    at = (k, d) => [Math.sin(FACES[k]) * d, Math.cos(FACES[k]) * d],
    front = w.spawn(1, 'guard', ...at(0, 3), FACES[3]);
  w.order(0, [s.id], { kind: 'halt', hold: true });
  w.order(1, [front.id], { kind: 'attack', target: s.id });
  assert.ok(run(w, 10, () => s.mode === 'fight'));
  run(w, 1);
  const dir = s.dir,
    back = w.spawn(1, 'pike', s.x + at(3, 2)[0], s.z + at(3, 2)[1], FACES[0]);
  w.order(1, [back.id], { kind: 'attack', target: s.id });
  run(w, 4);
  assert.equal(s.foe, front);
  assert.ok(near(s.dir, dir, 0.7));
});
test('hexes and facing: nobody leaves the board, no two squads share a hex, no number goes bad', () => {
  for (const seed of [4, 27]) {
    const battle = quickBattle({ seed, foe: 2, side: 0 }),
      { world: w } = battle;
    w.hexes[0] = w.facing = true;
    w.repeat(0, 'guard', true);
    w.repeat(0, 'shot', true);
    for (let i = 0; i < 20 * 120 && !w.over; i++) {
      if (i % 200 === 0) {
        const m = w.mine(0),
          to = w.villages[(i / 200) % 7];
        w.order(
          0,
          m.filter((_, k) => (k + i / 200) % 3).map((s) => s.id),
          i % 600 ? { kind: 'go', x: to.x, z: to.z + 1.5 } : { kind: 'attack', castle: true },
        );
        const ends = m
          .filter((s) => s.mode !== 'rout' && s.order?.kind === 'go')
          .map((s) => hexAt(s.order.x, s.order.z));
        assert.equal(new Set(ends).size, ends.length, `seed ${seed} at ${w.time}`);
      }
      advance(battle);
      w.events.length = 0;
      if (i % 50 === 0)
        for (const s of w.squads)
          for (const f of s.figs)
            assert.ok(Number.isFinite(f.x + f.z + f.dir + f.hp) && w.board.tileAt(f.x, f.z));
    }
  }
});

// ---------- the clock ----------
const table = (T, world) => ({
  tries: { ...allOff(), ...T },
  world,
  you: 0,
  sel: [],
  down: false,
  ready() {
    return this.sel;
  },
  touching() {
    return this.down;
  },
});
test('with every switch off, the clock is left alone', () => {
  const g = table({}, new World({ seed: 5 })),
    t = new Tempo(g);
  g.sel = [1];
  g.down = true;
  t.see({ k: 'wave', side: 1, x: 0, z: 0, left: 1 });
  t.watch();
  assert.equal(t.update(0.016), 1);
  assert.equal(t.calm, '');
});
test('time slows while a squad is selected, and picks up a moment after the order', () => {
  const g = table({ slow: true, pace: 10 }, new World({ seed: 5 })),
    t = new Tempo(g),
    after = (secs) => {
      let k;
      for (let i = 0; i < secs * 60; i++) k = t.update(1 / 60);
      return k;
    };
  assert.equal(after(1), 1);
  g.sel = [4];
  assert.ok(after(1) < 0.105);
  t.ordered(); // still selected, but it has its order
  assert.ok(after(0.2) < 0.2);
  assert.equal(after(3), 1);
  g.sel = [4, 5]; // choosing again
  assert.ok(after(1) < 0.105);
  g.sel = [];
  assert.equal(after(3), 1);
  g.down = true;
  assert.ok(after(1) < 0.105);
});
test('time stops while a squad is selected, and an order starts it', () => {
  const g = table({ stop: true }, new World({ seed: 5 })),
    t = new Tempo(g);
  g.down = true;
  assert.equal(t.update(0.016), 1);
  g.sel = [4];
  assert.equal(t.update(0.016), 0);
  t.ordered();
  assert.equal(t.update(0.016), 1);
});
test('big moments stop the clock, never twice in fifteen seconds', () => {
  const w = new World({ seed: 5 }),
    g = table({ moments: true }, w),
    t = new Tempo(g),
    wave = { k: 'wave', side: 1, x: 3, z: 4, left: 2 };
  t.see({ ...wave, side: 0 });
  assert.equal(t.moment, null);
  t.see(wave);
  assert.match(t.moment.text, /wave/);
  assert.equal(t.update(0.016), 0);
  t.carryOn();
  assert.equal(t.update(0.016), 1);
  w.time += 14;
  t.now += 14;
  t.see({ k: 'siege', side: 0, x: 0, z: 0 });
  assert.equal(t.moment, null);
  w.time += 2;
  t.see({ k: 'siege', side: 0, x: 0, z: 0 });
  assert.equal(t.moment, null, 'fast forward: not fifteen seconds for the player');
  t.now += 2;
  t.see({ k: 'siege', side: 1, x: 0, z: 0 });
  assert.equal(t.moment, null, 'their castle is no alarm');
  t.see({ k: 'siege', side: 0, x: 0, z: 0 });
  assert.match(t.moment.text, /Toy Castle/);
});
test('a charge is told before it lands', () => {
  const w = open(),
    s = w.spawn(0, 'shot', 0, 0, 0),
    r = w.spawn(1, 'rider', 12, 0, -Math.PI / 2),
    t = new Tempo(table({ moments: true }, w));
  w.order(1, [r.id], { kind: 'attack', target: s.id });
  const hit = run(w, 20, () => {
    t.watch();
    return !!t.moment;
  });
  assert.ok(hit);
  assert.match(t.moment.text, /Rat Riders are charging your Tin Fusiliers/);
  assert.equal(s.figs.length, s.u.n);
});
test('slowing and stopping never change a battle: the same orders at the same times, the same end', () => {
  // The loop of the game, in small: time comes in frames of all lengths, and the tempo decides how much of it counts.
  const play = (T) => {
    const battle = quickBattle({ seed: 27, foe: 1, side: 0 }),
      { world: w } = battle,
      g = table(T, w),
      t = new Tempo(g),
      todo = [
        [200, { kind: 'go', x: -4, z: 2 }],
        [500, { kind: 'go', x: 3, z: 0 }],
        [900, { kind: 'attack', castle: true }],
      ];
    let acc = 0,
      frames = 0;
    while (w.tick < 1600) {
      const dt = [0.016, 0.034, 0.008][frames++ % 3],
        ids = w.mine(0).map((s) => s.id);
      if (todo[0] && w.tick >= todo[0][0]) {
        // Pick them, think for a second, then give the order. With time running that would be later, so the order is due now.
        if (frames % 60 && t.calm === 'stop') g.sel = ids;
        else {
          w.order(0, ids, todo.shift()[1]);
          t.ordered();
          g.sel = [];
        }
      } else if (todo[0] && w.tick === todo[0][0] - 20) g.sel = T.slow ? ids : [];
      acc += dt * 8 * t.update(dt);
      while (acc >= DT && w.tick < (todo[0]?.[0] ?? 1600) && !t.moment) {
        acc -= DT;
        advance(battle);
        for (const e of w.events) t.see(e);
        w.events.length = 0;
        t.watch();
      }
      if (t.moment && !(frames % 7)) t.carryOn();
    }
    return [
      frames,
      JSON.stringify([w.sides, w.squads.map((s) => [s.id, s.x, s.z, s.dir, s.figs.length])]),
    ];
  };
  const [n, plain] = play({}),
    [m, slow] = play({ slow: true, pace: 10, moments: true }),
    [, stop] = play({ stop: true, moments: true });
  assert.equal(slow, plain);
  assert.equal(stop, plain);
  assert.ok(m > n, 'it did take longer');
});
