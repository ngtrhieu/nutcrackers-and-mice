// The switches of issue 19: hexes, facing, and a clock that slows and stops. With all of them off, the other tests hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allOff, fromTry, readSwitches, turn, writeSwitches } from '../src/app/prototype.ts';
import { Tempo } from '../src/app/tempo.ts';
import { fromLink, toLink } from '../src/app/share.ts';
import { advance, quickBattle } from '../src/sim/battle.ts';
import { Board, TW } from '../src/sim/board.ts';
import { FACES, ROOM, hexAt, hexes, sideOf, turnTo } from '../src/sim/hexes.ts';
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
test('every tile is one hex to stand on, except a mountain', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const b = new Board(seed),
      all = hexes(b);
    for (const t of b.tiles) {
      const h = all.get(t.id);
      assert.equal(!!h, t.kind !== 'peak', `${t.kind} on board ${seed}`);
      if (!h) continue;
      assert.equal(hexAt(b, ...h.at), t.id);
      assert.ok(b.open(...h.at));
    }
  }
});
/** Which hex a squad stands on or is on its way to. */
const hexOf = (w, s) =>
  s.order ? hexAt(w.board, s.order.x, s.order.z) : hexAt(w.board, ...s.post);
const most = (l) => Math.max(0, ...l.map((k) => l.filter((q) => q === k).length));
test('three squads share a hex and make room for each other, and the fourth goes next to it', () => {
  const w = open(),
    team = ['guard', 'guard', 'shot', 'guard'].map((t, i) => w.spawn(0, t, -8, i * 2 - 3, 0)),
    here = hexAt(w.board, 0, 0);
  for (const s of team) {
    const shown = w.places(0, [s], 0.2, 0.1);
    assert.equal(shown.length, 1);
    w.order(0, [s.id], { kind: 'go', x: 0.2, z: 0.1 });
    assert.deepEqual(
      [shown[0].x, shown[0].z],
      [s.order.x, s.order.z],
      'what is shown is what is done',
    );
    run(w, 20, () => team.every((q) => !q.order));
    run(w, 1);
  }
  const [a, b, c, d] = team;
  assert.deepEqual(
    team.map((s) => hexAt(w.board, s.x, s.z) === here),
    [true, true, true, false],
  );
  assert.ok(Math.hypot(d.x, d.z) < TW * 1.05);
  for (const [p, q] of [
    [a, b],
    [a, c],
    [b, c],
  ])
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 1.5, 'nobody stands on somebody else');
  assert.ok(c.x < Math.min(a.x, b.x) - 1, 'the one who shoots is behind');
  // Being told to stop counts too.
  const e = w.spawn(0, 'shot', 0.5, 0.5, 0);
  w.order(0, [e.id], { kind: 'halt', hold: true });
  assert.notEqual(hexOf(w, e), here);
  // And whoever leaves makes room.
  w.order(0, [a.id], { kind: 'go', x: 9, z: 0 });
  w.order(0, [e.id], { kind: 'go', x: 0, z: 0 });
  assert.equal(hexOf(w, e), here);
});
test('making room does not turn a squad that was told where to face', () => {
  const w = open(),
    a = w.spawn(0, 'guard', -3, 0, 0),
    b = w.spawn(0, 'guard', -8, 0, 0);
  w.order(0, [a.id], { kind: 'go', x: 0, z: 0, face: FACES[3] });
  run(w, 10);
  const was = [a.x, a.z];
  w.order(0, [b.id], { kind: 'go', x: 0, z: 0 });
  run(w, 10);
  assert.ok(Math.hypot(a.x - was[0], a.z - was[1]) > 0.5);
  assert.ok(near(a.dir, FACES[3]));
  assert.ok(a.kept);
});
test('a village or a castle has room for three around it, on every board', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const w = new World({ seed, layout: 0, squads: [[], []], income: [0, 0] });
    w.hexes[0] = true;
    for (const t of w.board.tiles.filter((t) => t.kind === 'village' || t.kind === 'castle')) {
      const team = [0, 1, 2].map((i) => w.spawn(0, 'guard', w.castles[0].x + 2 + i, 0, 0)),
        places = w.places(0, team, t.x, t.z);
      assert.equal(places.length, 3);
      for (const p of places) {
        assert.equal(hexAt(w.board, p.x, p.z), t.id);
        assert.ok(w.board.open(p.x, p.z));
        for (const q of places)
          assert.ok(
            p === q || Math.hypot(p.x - q.x, p.z - q.z) > 1.2,
            `${t.kind} on board ${seed}`,
          );
      }
      w.squads = [];
      w.byId.clear();
    }
  }
});
test('a group fills as few hexes as it can: fighters in front, shooters behind, riders on the wings', () => {
  const w = open(),
    team = ['shot', 'rider', 'guard', 'guard', 'rider', 'pike', 'shot'].map((t, i) =>
      w.spawn(0, t, -9 + (i % 3), i - 3, 0),
    );
  for (const face of FACES)
    for (let n = 1; n <= team.length; n++) {
      const places = w.places(0, team.slice(0, n), 0, 0, { face }),
        f = [Math.sin(face), Math.cos(face)],
        ahead = (p) => p.x * f[0] + p.z * f[1],
        across = (p) => Math.abs(p.x * f[1] - p.z * f[0]),
        keys = places.map((p) => hexAt(w.board, p.x, p.z));
      assert.equal(places.length, n);
      assert.equal(new Set(keys).size, Math.ceil(n / ROOM));
      assert.ok(most(keys) <= ROOM);
      assert.ok(places.every((p) => p.face === face));
      const type = (p) => w.byId.get(p.id).type;
      places.forEach((p, i) =>
        places.forEach((q, k) => {
          if (keys[i] === keys[k] && type(p) === 'shot' && type(q) !== 'shot')
            assert.ok(ahead(p) < ahead(q) - 1);
        }),
      );
      if (n === 7)
        assert.ok(places.filter((p) => type(p) === 'rider').every((p) => across(p) > TW / 2));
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
  run(w, 2.5);
  assert.ok(s.figs.length > 0);
  assert.equal(s.foe, front);
  assert.ok(near(s.dir, dir, Math.PI / 3)); // it may follow the one in front, but the other is half a turn away
});
test('hexes and facing: nobody leaves the board, no hex gets too many, no number goes bad', () => {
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
          .map((s) => hexAt(w.board, s.order.x, s.order.z));
        assert.ok(most(ends) <= ROOM, `seed ${seed} at ${w.time}`);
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

// ---------- spells ----------
test('without spells, neither side can cast', () => {
  const w = new World({ seed: 5, candles: [100, 100] });
  assert.equal(w.cast(0, 'rush', 0, 0), null);
  w.spells = false;
  for (const side of [0, 1])
    for (const key of ['rush', 'frost', 'gift', 'drop'])
      assert.match(w.cast(side, key, 0, 0), /No spells/);
  assert.equal(w.sides[1].candles, 100);
});

// ---------- the clock ----------
const table = (T, world) => ({
  tries: { ...allOff(), ...T },
  world,
  you: 0,
  sel: [],
  held: false,
  ready() {
    return this.sel;
  },
  holding() {
    return this.held;
  },
});
test('with every switch off, the clock is left alone', () => {
  const g = table({}, new World({ seed: 5 })),
    t = new Tempo(g);
  g.sel = [1];
  g.held = true;
  t.see({ k: 'wave', side: 1, x: 0, z: 0, left: 1 });
  t.watch();
  assert.equal(t.update(0.016), 1);
  assert.equal(t.calm, '');
});
test('time slows while a squad is held, not while it is only selected, and not for a tap', () => {
  const g = table({ slow: true, pace: 10 }, new World({ seed: 5 })),
    t = new Tempo(g),
    after = (secs) => {
      let k;
      for (let i = 0; i < secs * 60; i++) k = t.update(1 / 60);
      return k;
    };
  g.sel = [4, 5];
  assert.equal(after(2), 1);
  g.held = true;
  assert.equal(after(0.1), 1);
  assert.equal(t.calm, '');
  assert.ok(after(1) < 0.105);
  assert.equal(t.calm, 'slow');
  g.held = false;
  t.update(1 / 60);
  assert.equal(t.calm, '');
  assert.equal(after(0.5), 1);
});
test('time stops while a squad is selected, and an order starts it', () => {
  const g = table({ stop: true }, new World({ seed: 5 })),
    t = new Tempo(g);
  g.held = true;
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
          g.held = false;
        }
      } else if (todo[0] && w.tick === todo[0][0] - 20) g.held = true;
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
