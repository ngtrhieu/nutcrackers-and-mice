// How the player's squads are led (issue 19): on hexes, without spells, and on a clock that slows while one is held.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Tempo } from '../src/app/tempo.ts';
import { advance, quickBattle } from '../src/sim/battle.ts';
import { Board, TW } from '../src/sim/board.ts';
import { FACES, ROOM, hexAt, hexes } from '../src/sim/hexes.ts';
import { World } from '../src/sim/world.ts';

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
  return w;
};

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

test('hexes: nobody leaves the board, no hex gets too many, no number goes bad', () => {
  for (const seed of [4, 27]) {
    const battle = quickBattle({ seed, foe: 2, side: 0 }),
      { world: w } = battle;
    w.hexes[0] = true;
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
test('time slows to a tenth while a squad is held, and not for a tap', () => {
  const g = { held: false, holding: () => g.held },
    t = new Tempo(g),
    after = (secs) => {
      let k;
      for (let i = 0; i < secs * 60; i++) k = t.update(1 / 60);
      return k;
    };
  assert.equal(after(2), 1);
  g.held = true;
  assert.equal(after(0.1), 1);
  assert.equal(t.slow, false);
  assert.equal(after(1), 0.1);
  assert.equal(t.slow, true);
  g.held = false;
  t.update(1 / 60);
  assert.equal(t.slow, false);
  assert.equal(after(0.5), 1);
});
