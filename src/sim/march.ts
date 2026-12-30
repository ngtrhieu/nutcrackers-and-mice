// Getting about: the way to a hex or to an enemy, stepping from hex to hex, turning, and what a squad does by itself.
import { joined, leave, locked, struck } from './fight.ts';
import { FORM, shape } from './forms.ts';
import {
  GROUND,
  MIDDLE,
  NEAR,
  W,
  angleOf,
  facing,
  far,
  isEdge,
  isEnd,
  toward,
  turnTo,
  way,
  within,
} from './map.ts';
import { shaken } from './morale.ts';
import { DT, type World } from './world.ts';
import type { Cell, Facing, Point, Squad } from './types.ts';

/** Hexes a rider pulls back before it charges again, and seconds until a charge has worn off. */
export const RUNUP = 5,
  FADES = 8;
const RUNNING = 1.25; // how much faster frightened squads are, and those who charge

/** What it takes this squad to enter a hex. */
function toll(w: World, s: Squad, target = 0) {
  const watched = new Uint8Array(GROUND.length);
  // Better not to walk past the enemy, if there is another way.
  for (const q of w.squads)
    if (q.side !== s.side && q.mode !== 'rout' && q.id !== target)
      for (const c of q.cells) for (const n of NEAR[c]) if (n >= 0) watched[n] = 1;
  return (c: Cell) => {
    if (!w.free(c, s.side)) return Infinity;
    const g = GROUND[c],
      ground = g === 'woods' ? (s.type === 'rider' ? 2.2 : 1.25) : g === 'hill' ? 1.12 : 1;
    return ground + (watched[c] ? 1.4 : 0) + (w.on[c].length ? 0.15 : 0);
  };
}
/** To a hex, or as near to it as one can get. */
export const route = (w: World, s: Squad, cell: Cell) =>
  way(
    s.into ?? s.cell,
    toll(w, s),
    (c) => c === cell || w.room(c, s),
    (c) => far(c, cell) * 6,
    s.side,
  ) ?? [];
/** To where this squad can fight or shoot that one. Empty if it is there already, null if there is no way. */
export function reach(w: World, s: Squad, t: Squad): Cell[] | null {
  const gun = s.u.shoots,
    here = s.into ?? s.cell,
    // Of two places that are as near, the one more straight ahead.
    ahead = (c: Cell) =>
      0.01 * Math.hypot(MIDDLE[c][0] - MIDDLE[here][0], MIDDLE[c][1] - MIDDLE[here][1]);
  if (gun) {
    const d = (c: Cell) => Math.min(...t.cells.map((e) => far(c, e)));
    return way(
      here,
      toll(w, s, t.id),
      (c) => d(c) <= gun.range && d(c) >= gun.least && (c === here || w.room(c, s)),
      ahead,
      s.side,
    );
  }
  return way(
    here,
    toll(w, s, t.id),
    // Somebody who runs is met where it is going.
    (c) =>
      NEAR[c].some((n) =>
        t.mode === 'rout' && t.into !== null ? n === t.into : t.cells.includes(n),
      ) &&
      (c === here || w.room(c, s)),
    ahead,
    s.side,
  );
}

/** One step of the battle for one squad on its feet. */
export function march(w: World, s: Squad) {
  if (s.forming && w.time >= s.forming) {
    s.forming = 0;
    s.form = s.next;
    reshape(w, s);
  }
  if (s.into === null) decide(w, s);
  if (s.into === null) begin(w, s);
  if (s.into === null) {
    if (s.still < 0) s.still = w.time;
    if (w.time - s.still > 0.6 && !s.foe) s.run = 0;
    return;
  }
  s.still = -99;
  s.step += pace(w, s) * DT;
  while (s.step >= 1 && s.into !== null) {
    // It has arrived in the next hex.
    s.step -= 1;
    s.trail.push(s.cell);
    if (s.trail.length > 2) s.trail.shift();
    const old = s.cells;
    w.lift(s);
    s.cell = s.into;
    s.into = null;
    s.run++;
    s.cells = [];
    w.stand(s, s.mode === 'rout' ? [s.cell] : fit(w, s, old));
    if (s.mode === 'rout' && isEdge(s.cell)) {
      w.say({ k: 'fled', side: s.side, x: s.x, z: s.z, id: s.id, type: s.type });
      w.remove(s);
      return;
    }
    decide(w, s);
    if (s.into === null) begin(w, s);
  }
  if (s.into === null) s.step = 0;
}
const fit = (w: World, s: Squad, now: Cell[]) =>
  shape(s.form, s.cell, s.dir, (c) => w.free(c, s.side), now);
/** Takes the hexes of its formation again, as far as there is room. Standing and turning, it goes straight to those it will have
 * in the end, not by way of others. */
export function reshape(w: World, s: Squad) {
  const cells = w.takes(
    s,
    s.form,
    (s.path.length && !turning(s)) || s.into !== null ? s.dir : s.want,
  );
  if (cells.length === s.cells.length && cells.every((c) => s.cells.includes(c))) return;
  w.stand(s, cells);
  if (!s.order) s.goal = cells;
}
export function pace(w: World, s: Squad) {
  const g = GROUND[s.into ?? s.cell],
    woods = g === 'woods' ? (s.type === 'rider' ? 0.5 : 0.8) : 1,
    up = g === 'hill' && GROUND[s.cell] !== 'hill' ? 0.8 : 1,
    off = s.into === null ? 0 : Math.abs(turnTo(s.face, toward(s.cell, s.into))),
    easy = s.mode === 'rout' || s.form === 'scattered' || arriving(s),
    back = off > 1.35 && !easy ? 0.6 : 1;
  let run = s.mode === 'rout' ? RUNNING : 1;
  if (s.order?.kind === 'attack' && !s.u.shoots) {
    const t = w.byId.get(s.order.target);
    if (t && s.phase === 'in' && w.apart(s, t) <= 4) run = RUNNING;
  }
  return s.u.speed * woods * up * back * run;
}
/** On the last hexes a squad already takes up the front it is to have there: everybody walks straight to their own place, instead of
 * all of them marching there and then wheeling around. A move that is no longer than this needs no turning at all. */
const LAST = 3;
export function arriving(s: Squad): { cell: Cell; dir: Facing; left: number } | null {
  const o = s.order;
  if (o?.kind !== 'go' || o.dir === null || s.mode === 'rout' || s.goal[0] !== o.cell) return null;
  if (s.backs || s.leaving || s.slipped.size || s.forming) return null;
  const steps = s.path.length + (s.into === null ? 0 : 1);
  // Only straight there. Round a corner they would walk through whatever is in the way.
  if (!steps || steps > LAST || far(s.cell, o.cell) !== steps) return null;
  return { cell: o.cell, dir: o.dir, left: steps - s.step };
}
/** It has somewhere to go, but has to turn that way first: nobody walks sideways. Those who run for their lives don't wait. */
export function turning(s: Squad) {
  if (s.into !== null || !s.path.length || s.mode === 'rout' || arriving(s)) return false;
  if (s.form === 'scattered' || s.backs || s.leaving || s.slipped.size || s.phase === 'out')
    return false;
  const off = Math.abs(turnTo(s.face, toward(s.cell, s.path[0])));
  // Who is walking already takes a bend in its stride.
  return off > (s.still < 0 && s.trail.length ? 1.6 : 0.8);
}
/** Whether going there is a step or two straight back from the enemy, face to face with it. */
export function retreats(w: World, s: Squad, to: Cell) {
  const t = w.threat(s, 5);
  return (
    !!t &&
    s.path.length > 0 &&
    s.path.length < 3 &&
    Math.abs(turnTo(toward(s.cell, t.cell), toward(s.cell, to))) > 2.2
  );
}
/** Sets off for the next hex, if it is free. */
function begin(w: World, s: Squad) {
  if (!s.path.length || w.time < s.leaving || s.forming) return;
  // Whoever is struck stops and fights back. Riders ride on, and those who have just left a fight walk on.
  if (s.mode !== 'rout' && s.type !== 'rider' && struck(w, s).some((q) => !s.slipped.has(q.id)))
    return;
  const n = s.path[0];
  if (!NEAR[s.cell].includes(n) || (s.mode !== 'rout' && !w.free(n, s.side))) {
    s.path = [];
    return;
  }
  if (turning(s)) return;
  s.path.shift();
  s.into = n;
  s.foe = 0;
  w.stand(s, s.cells);
}

/** What next? Only asked when it stands in the middle of a hex. */
function decide(w: World, s: Squad) {
  if (s.mode === 'rout') return flee(w, s);
  const now = w.time,
    o = s.order;
  if (s.slipped.size && now > s.leaving)
    for (const id of s.slipped) {
      const q = w.byId.get(id);
      // Out of reach it is over. It doesn't stop for a blow that came before that.
      if (!q || w.apart(s, q) > 1) {
        s.slipped.delete(id);
        s.by.delete(id);
      }
    }
  if (o?.kind === 'go') {
    if (s.cell === o.cell && !s.path.length) {
      s.order = null;
      if (o.dir !== null) s.want = o.dir;
      reshape(w, s);
      s.goal = s.cells;
      return;
    }
    // Somebody may have taken the place since. Then it goes elsewhere from here, and doesn't find out when it is there.
    const taken = !w.room(o.cell, s) || (now >= s.look && s.goal.some((c) => !w.room(c, s)));
    if (taken || (!s.path.length && now >= s.look)) {
      s.look = now + 0.5;
      if (taken) {
        s.goal = w.spot(s, o.cell, o.dir ?? s.dir);
        o.cell = s.goal[0];
      }
      s.path = route(w, s, o.cell);
      if (!s.path.length && s.cell !== o.cell && w.room(s.cell, s)) {
        // As near as it gets.
        s.order = null;
        s.goal = s.cells;
      }
    }
    return;
  }
  if (o?.kind === 'attack') {
    const t = w.byId.get(o.target);
    if (!t || (t.mode === 'rout' && !o.hunts)) {
      s.order = null;
      s.path = [];
      s.goal = s.cells;
      s.phase = 'in';
      return;
    }
    if (s.cycle && s.type === 'rider' && ride(w, s, t)) return;
    if (now < s.look && (s.path.length || joined(s, t))) return;
    if (now < s.look) return;
    s.look = now + 0.4;
    if (!s.u.shoots && t.mode !== 'rout' && joined(s, t)) {
      s.path = [];
      s.goal = s.cells;
      return;
    }
    const p = reach(w, s, t);
    s.path = p ?? [];
    s.goal = [s.path.at(-1) ?? s.cell];
    if (!s.path.length) reshape(w, s);
    return;
  }
  // Nothing to do.
  if (s.forming) return;
  if (s.goal.length !== s.cells.length || !s.goal.includes(s.cell)) s.goal = s.cells;
  if (now < s.look) return;
  s.look = now + 0.5;
  if (locked(w, s)) return;
  const shared = s.cells.some((c) =>
    w.on[c].some(
      (q) => q !== s && q.side === s.side && q.mode !== 'rout' && !q.order && q.id < s.id,
    ),
  );
  if (shared) {
    s.goal = [];
    const cells = w.spot(s, s.cell, s.dir);
    s.goal = cells;
    if (cells[0] !== s.cell) s.order = { kind: 'go', cell: cells[0], dir: s.dir };
    else w.stand(s, cells);
    return;
  }
  if (s.cells.length < FORM[s.form].hexes) reshape(w, s);
  if (s.type === 'shot' && now > s.stepped) back(w, s);
}
/** Shooters make room between them and whoever comes at them. From an enemy who stands there or is busy they don't: they shoot. */
function back(w: World, s: Squad) {
  const t = w.threat(s, 2, (q) => q.into !== null && far(q.into, s.cell) < far(q.cell, s.cell));
  if (!t || t.u.shoots || joined(s, t)) return;
  const spot = within(s.cell, 3, s.side)
    .filter((c) => far(c, s.cell) > 1 && far(c, t.cell) > w.apart(s, t) + 1 && w.room(c, s))
    .sort((a, b) => far(b, t.cell) - far(a, t.cell) || far(a, s.cell) - far(b, s.cell))[0];
  if (spot === undefined) return;
  s.stepped = w.time + 12;
  w.go(s, spot, facing(toward(spot, t.cell)));
}
/** Charge, fight until it has worn off, pull back, turn, charge again. True if there is nothing else to decide now. */
function ride(w: World, s: Squad, t: Squad) {
  if (s.phase === 'out') {
    if (s.path.length) return true;
    if (s.leaving > w.time) return true;
    if (shaken(s)) return true; // not again, for now
    if (Math.abs(turnTo(s.face, toward(s.cell, t.cell))) > 0.9 && !struck(w, s).length) return true;
    s.phase = 'in';
    s.look = 0;
    s.run = 0;
    return false;
  }
  if (s.foe !== t.id || w.time - Math.max(s.met, s.chargeAt) < FADES) return false;
  const p = way(
    s.cell,
    toll(w, s),
    (c) => far(c, t.cell) === RUNUP && w.room(c, s),
    (c) => far(c, s.from) * 1.5,
    s.side,
  );
  if (!p?.length || !w.free(p[0], s.side)) return false; // no way out
  leave(w, s);
  s.phase = 'out';
  s.path = p;
  s.goal = [p.at(-1)!];
  return true;
}
/** Away from the enemy, to an edge that is near. */
function flee(w: World, s: Squad) {
  if (s.path.length && w.time < s.look) return;
  s.look = w.time + 1.5;
  const foes = w.squads.filter((q) => q.side !== s.side && q.mode !== 'rout');
  s.path =
    way(
      s.cell,
      (c) => {
        if (GROUND[c] === 'cliff') return Infinity;
        let near = 0;
        for (const q of foes) near += Math.max(0, 3 - far(q.cell, c));
        return 1 + near * 2;
      },
      isEdge,
      (c) => (isEnd(c, 1 - s.side) ? 12 : 0),
      s.side,
    ) ?? [];
}

// ---------- which way to face ----------
/** How fast it turns, in radians a second. */
export const swing = (s: Squad) => {
  let secs = s.mode === 'rout' ? 0.6 : FORM[s.form].turn / (s.type === 'rider' ? 1.4 : 1);
  // Getting out of a fight it turns its back in the time that takes.
  if (s.leaving && s.u.leave) secs = Math.min(secs, s.u.leave);
  return Math.PI / secs;
};
export function turn(w: World, s: Squad) {
  s.want = aim(w, s);
  const d = turnTo(s.face, angleOf(s.want));
  if (!d) return;
  const most = swing(s) * DT;
  s.face = Math.abs(d) <= most ? angleOf(s.want) : s.face + Math.sign(d) * most;
  const dir = facing(s.face);
  if (dir === s.dir) return;
  s.dir = dir;
  if (s.form === 'line' && s.mode !== 'rout') reshape(w, s);
}
/** The direction of the next step. Every step goes exactly between two facings. Which of them is meant depends on where the way goes
 * on, or else on how it looks now, and never on rounding: that would favour one of the armies. */
function off(s: Squad, next: Cell) {
  const a = toward(s.cell, next),
    on = turnTo(a, toward(s.cell, s.path[2] ?? s.path.at(-1) ?? next)),
    by = Math.abs(on) > 1e-6 ? on : turnTo(a, s.face);
  return a + Math.max(-0.2, Math.min(0.2, by));
}
/** The facing nearest to this direction. It only changes its mind for a good reason. */
const lean = (s: Squad, a: number): Facing =>
  Math.abs(turnTo(angleOf(s.want), a)) < 0.72 ? s.want : facing(a);
function aim(w: World, s: Squad): Facing {
  const moving = s.into !== null || s.path.length;
  if (s.mode === 'rout')
    return s.into === null ? s.dir : facing(toward(s.cell, s.path[0] ?? s.into));
  if (w.time < s.leaving) return s.path.length ? lean(s, toward(s.cell, s.path[0])) : s.want;
  if (s.into === null) {
    // Told to strike at somebody next to it, it turns there, whoever else is fighting it.
    const t = s.order?.kind === 'attack' && !s.u.shoots ? w.byId.get(s.order.target) : null;
    if (t && t.mode !== 'rout' && joined(s, t)) return meet(s, t);
    // In a fight it can't turn otherwise. Struck only from the side or from behind, it can.
    if (s.foe) return s.want;
    // Shooters who were told whom to shoot at look there, whoever stands next to them.
    const told = s.u.shoots && s.order?.kind === 'attack',
      by = struck(w, s)[0] ?? (moving || told ? undefined : w.threat(s, 1));
    if (by) return meet(s, by);
  }
  if (moving) {
    const end = s.path.at(-1) ?? s.into!;
    // A squad that is pulled back a little keeps its face to the enemy.
    if (s.backs) {
      const t = w.threat(s, 5);
      return t ? lean(s, toward(s.cell, t.cell)) : s.want;
    }
    const there = arriving(s);
    if (there) return there.dir;
    if (s.into === null) return lean(s, off(s, s.path[0]));
    // It looks a little ahead. But a step it has begun it ends before it turns round for a new order.
    const step = off(s, s.into),
      ahead = s.path[2] ?? end,
      a = ahead === s.cell || ahead === s.into ? step : toward(s.cell, ahead);
    return lean(s, Math.abs(turnTo(step, a)) > 1 ? step : a);
  }
  const t =
    (s.order?.kind === 'attack' && w.byId.get(s.order.target)) ||
    w.threat(s, s.u.shoots ? s.u.shoots.range + 1 : 5);
  return t ? lean(s, toward(s.cell, t.cell)) : s.want;
}
/** Turns so that this neighbour is in front of it. */
function meet(s: Squad, t: Squad): Facing {
  let best = s.want,
    bd = 99;
  for (const c of s.cells)
    NEAR[c].forEach((n, k) => {
      if (!t.cells.includes(n)) return;
      for (const dir of [k, (k + 1) % 6]) {
        const d = Math.abs(turnTo(s.face, angleOf(dir)));
        if (d < bd - 1e-6) {
          bd = d;
          best = dir;
        }
      }
    });
  return best;
}

// ---------- where it is drawn, and what it is doing ----------
/** From hex to hex would be a zigzag. The way it really walks is that line, smoothed over a hex to each side. */
export function settle(w: World, s: Squad) {
  const way = [...s.trail, s.cell, ...(s.into === null ? [] : [s.into, ...s.path.slice(0, 2)])],
    at = s.trail.length + s.step,
    h = Math.min(1, at, way.length - 1 - at);
  const point = (t: number): Point => {
    const i = Math.min(way.length - 1, Math.max(0, Math.floor(t))),
      a = MIDDLE[way[i]],
      b = MIDDLE[way[Math.min(way.length - 1, i + 1)]],
      f = t - i;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  };
  let x = 0,
    z = 0;
  for (const [t, k] of [
    [-1, 1],
    [-0.5, 2],
    [0, 2],
    [0.5, 2],
    [1, 1],
  ]) {
    const p = point(at + t * h);
    x += (p[0] * k) / 8;
    z += (p[1] * k) / 8;
  }
  if (s.into === null && !s.path.length) s.trail = [];
  // While it changes formation, its middle goes over slowly, as its figures do.
  const to = w.offset(s, s.forming ? w.takes(s, s.next, s.want) : s.cells),
    ease = 1 - Math.exp(-DT * (s.forming ? 1.5 : 5));
  s.off = [s.off[0] + (to[0] - s.off[0]) * ease, s.off[1] + (to[1] - s.off[1]) * ease];
  // Never faster than it can run: a change of mind bends the way, it doesn't throw anybody across it.
  const dx = x + s.off[0] - s.x,
    dz = z + s.off[1] - s.z,
    d = Math.hypot(dx, dz),
    // A little faster than it walks, so that it can catch up.
    most = s.u.speed * W * RUNNING * 1.2 * DT;
  s.x += d > most ? (dx / d) * most : dx;
  s.z += d > most ? (dz / d) * most : dz;
  if (s.mode === 'rout') return;
  const now = w.time;
  s.mode =
    now < s.leaving
      ? 'leave'
      : s.forming
        ? 'form'
        : s.foe || (s.into === null && struck(w, s).length)
          ? 'fight'
          : s.into !== null || s.path.length
            ? 'march'
            : s.u.shoots && s.shotAt > now - s.u.shoots.every - 1
              ? 'shoot'
              : 'idle';
}
