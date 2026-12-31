// Getting about: the way to a hex or to an enemy, stepping from hex to hex, turning, and what a squad does by itself.
import { joined, leave, locked, rush, rushes, struck } from './fight.ts';
import { FORM, shape } from './forms.ts';
import {
  GROUND,
  MIDDLE,
  NEAR,
  R,
  W,
  angleOf,
  facing,
  far,
  isEdge,
  isEnd,
  straight,
  toward,
  turnTo,
  way,
  within,
} from './map.ts';
import { shaken } from './morale.ts';
import { along } from './ranks.ts';
import { reaches } from './volley.ts';
import { DT, type World } from './world.ts';
import type { Cell, Facing, Point, Side, Squad } from './types.ts';

/** Hexes a rider pulls back before it charges again, at the least and at the most, and seconds until a charge has worn off. */
const RUNUP = [3, 5],
  FADES = 8;
/** How much faster those are who charge. Whoever flees does so at a walk, or nobody as fast as they are would ever catch them. */
const RUNNING = 1.25;

/** The way to a hex that will do: straight there. Only what nobody can walk through, cliffs and enemies, makes it bend, and it is
 * straight in between. Woods, hills and enemies nearby are the player's business. */
function course(w: World, s: Squad, goal: (c: Cell) => boolean, extra?: (c: Cell) => number) {
  const here = s.into ?? s.cell,
    ok = (c: Cell) => w.free(c, s.side),
    p = way(here, (c) => (ok(c) ? 1 : Infinity), goal, extra, s.side);
  if (!p) return null;
  const all = [here, ...p],
    out: Cell[] = [];
  for (let i = 0; i < all.length - 1;) {
    let j = all.length - 1,
      leg = straight(all[i], all[j], ok, s.side);
    while (!leg && --j > i) leg = straight(all[i], all[j], ok, s.side);
    out.push(...(leg ?? [all[++j]]));
    i = j;
  }
  return out;
}
/** To a hex, or as near to it as one can get. */
export const route = (w: World, s: Squad, cell: Cell) =>
  course(
    w,
    s,
    (c) => c === cell || w.room(c, s),
    (c) => far(c, cell) * 6,
  ) ?? [];
/** The hexes of that squad to go for. Somebody who runs is met where it is going. */
const aims = (t: Squad) => (t.mode === 'rout' && t.into !== null ? [t.into] : t.cells);
/** Whether this squad can fight or shoot that one from a hex, and stay there. */
function meets(w: World, s: Squad, t: Squad) {
  const at = aims(t);
  return (c: Cell) =>
    at.some((e) => (s.u.shoots ? reaches(s, c, e) : far(c, e) === 1)) &&
    (s.u.shoots || !at.includes(c)) &&
    (c === (s.into ?? s.cell) || w.room(c, s));
}
/** Whether somebody is too near for this cannon. */
const nigh = (s: Squad, t: Squad) =>
  !!s.u.shoots && aims(t).every((e) => far(s.into ?? s.cell, e) < s.u.shoots!.least);
/** To where this squad can fight or shoot that one. Empty if it is there already, null if there is no way. */
export function reach(w: World, s: Squad, t: Squad): Cell[] | null {
  const here = s.into ?? s.cell,
    there = meets(w, s, t);
  if (there(here)) return [];
  const ok = (c: Cell) => w.free(c, s.side);
  // Straight at them, as far as it has to go.
  let end: Cell | undefined;
  straight(
    here,
    aims(t)[0],
    (c) => {
      if (end === undefined && ok(c) && there(c)) end = c;
      return end === undefined && ok(c);
    },
    s.side,
  );
  const direct = end === undefined ? null : straight(here, end, ok, s.side);
  if (direct) return direct;
  // Too near to shoot: of the hexes as many steps away, the one straight back.
  const foe = aims(t)[0];
  if (nigh(s, t) && foe !== here) {
    const away = toward(foe, here);
    return course(
      w,
      s,
      there,
      (c) => Math.round(Math.abs(turnTo(away, toward(foe, c))) * 1e4) / 1e6,
    );
  }
  return course(
    w,
    s,
    there,
    (c) => 0.01 * Math.hypot(MIDDLE[c][0] - MIDDLE[here][0], MIDDLE[c][1] - MIDDLE[here][1]),
  );
}
/** Where in this hex the squad walks. */
export const place = (s: Squad, c: Cell): Point => s.line.get(c) ?? MIDDLE[c];
/** A way, laid out on the snow: where it bends, and where in each hex it runs. */
export function lay(s: Squad, path: Cell[]) {
  const line = new Map<Cell, Point>(),
    bends: Cell[] = [];
  let from = s.into ?? s.cell,
    a = place(s, from);
  for (let i = 0; i < path.length;) {
    let j = path.length - 1;
    for (; j > i; j--)
      if (far(from, path[j]) === j - i + 1) {
        const leg = path.slice(i, j + 1);
        if (
          [s.side, 1 - s.side].some((q) =>
            straight(from, path[j], (c) => leg.includes(c), q as Side),
          )
        )
          break;
      }
    const b = MIDDLE[path[j]],
      n = j - i + 1;
    for (let k = i; k < j; k++) {
      const f = (k - i + 1) / n;
      const [mx, mz] = MIDDLE[path[k]],
        [dx, dz] = [a[0] + (b[0] - a[0]) * f - mx, a[1] + (b[1] - a[1]) * f - mz],
        // From somewhere at the edge of its hex the line may run beside the others. It has to stay in them, or it could end up on the
        // wrong side of a mountain.
        q = Math.min(1, R / (Math.hypot(dx, dz) || 1));
      line.set(path[k], [mx + dx * q, mz + dz * q]);
    }
    if (j < path.length - 1) bends.push(path[j]);
    from = path[j];
    a = b;
    i = j + 1;
  }
  return { line, bends };
}
/** Sets out on this way. */
export function follow(s: Squad, path: Cell[]) {
  const { line, bends } = lay(s, path);
  for (const c of [...s.trail, s.cell, ...(s.into === null ? [] : [s.into])])
    if (s.line.has(c) && !line.has(c)) line.set(c, place(s, c));
  s.path = path;
  s.line = line;
  s.bends = bends;
}

/** One step of the battle for one squad on its feet. */
export function march(w: World, s: Squad) {
  if (s.forming && w.time >= s.forming) {
    s.forming = 0;
    s.form = s.next;
    reshape(w, s);
  }
  // It takes the hexes of the new formation at once, and its figures go there one by one.
  if (s.forming && s.into === null) reshape(w, s);
  if (s.into === null) decide(w, s);
  if (s.into === null) begin(w, s);
  rush(w, s);
  if (s.into === null) {
    s.gait = 0;
    if (!s.path.length) s.about = false;
    if (s.still < 0) s.still = w.time;
    if (w.time - s.still > 0.6 && !s.foe) s.run = 0;
    return;
  }
  s.still = -99;
  s.gait = Math.min(1, s.gait + DT / s.u.moves.gains);
  // From where it stopped on its way, the next hex may be further than others are.
  const [a, b] = [place(s, s.cell), place(s, s.into)],
    long = Math.hypot(b[0] - a[0], b[1] - a[1]) / W;
  s.step += (pace(w, s) * DT) / (long > 1.1 ? long : 1);
  while (s.step >= 1 && s.into !== null) {
    // It has arrived in the next hex.
    s.step -= 1;
    s.trail.push(s.cell);
    if (s.trail.length > 2) s.trail.shift();
    const old = s.cells;
    w.lift(s);
    s.cell = s.into;
    s.into = null;
    if (w.time >= s.ready) s.run++;
    s.cells = [];
    const cells = s.mode === 'rout' ? [s.cell] : fit(w, s, old);
    along(w, s, old, cells);
    w.stand(s, cells);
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
    s.forming ? s.next : s.form,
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
    back = off > 1.35 && !easy ? 0.6 : 1,
    // Horses can't take a bend at full speed.
    bend = s.u.moves.steps || off < 0.6 || back < 1 ? 1 : 0.7;
  return (
    s.u.speed * (0.25 + 0.75 * s.gait) * woods * up * back * bend * (rushes(w, s) ? RUNNING : 1)
  );
}
/** On the last hexes a squad already takes up the front it is to have there: everybody walks straight to their own place, instead of
 * all of them marching there and then wheeling around. A move that is no longer than this needs no turning at all. */
const LAST = 3;
export function arriving(s: Squad): { cell: Cell; dir: Facing; left: number } | null {
  const o = s.order;
  if (o?.kind !== 'go' || o.dir === null || s.mode === 'rout' || s.goal[0] !== o.cell) return null;
  if (s.backs || s.leaving || s.slipped.size || s.forming || s.type === 'gun') return null;
  const steps = s.path.length + (s.into === null ? 0 : 1);
  // Only straight there. Round a corner they would walk through whatever is in the way.
  if (!steps || steps > LAST || far(s.cell, o.cell) !== steps) return null;
  return { cell: o.cell, dir: o.dir, left: steps - s.step };
}
/** A new order in the middle of a step that leads somewhere else entirely: the squad doesn't end that step first. It stops where it is,
 * turns once, and goes straight on from there. `path` leads on from the hex it is stepping into, `find` looks for a way from the one it
 * stands on then. Gives the way it takes. */
export function about(w: World, s: Squad, path: Cell[], find: () => Cell[] | null): Cell[] {
  const { into, step, cell } = s;
  if (into === null || !path.length || s.mode === 'rout') return path;
  const off = Math.abs(turnTo(heading(s, into), toward(into, path[0])));
  if (off <= s.u.moves.bends) return path;
  const at: Point = [s.x - s.off[0], s.z - s.off[1]];
  s.into = null;
  const back = find();
  s.into = into;
  // It counts for the hex that is on the shorter way.
  const stays = back && back.length + step <= path.length + 1 - step,
    old = s.cells;
  w.lift(s);
  s.into = null;
  s.step = s.run = 0;
  s.trail = [];
  if (!stays) {
    s.cell = into;
    const cells = fit(w, s, old);
    along(w, s, [cell, ...old.filter((c) => c !== cell)], cells);
    w.stand(s, cells);
  } else w.stand(s, old);
  s.line.set(s.cell, at);
  s.about = true;
  return stays ? back : path;
}
/** It has somewhere to go, but has to turn that way first: nobody walks sideways. Those who run for their lives don't wait. */
export function turning(s: Squad) {
  if (s.into !== null || !s.path.length || s.mode === 'rout' || arriving(s)) return false;
  if (s.form === 'scattered' || s.backs || s.leaving || s.slipped.size || s.phase === 'out')
    return false;
  const off = Math.abs(turnTo(s.face, heading(s, s.path[0])));
  // Who is walking already takes a bend in its stride.
  return off > (s.still < 0 && s.trail.length ? s.u.moves.bends : 0.8);
}
/** Whether going there is a step or two straight back from the enemy, face to face with it. Only those on foot can do that. */
export function retreats(w: World, s: Squad, to: Cell) {
  const t = w.threat(s, 5);
  return (
    s.u.moves.steps &&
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
  s.about = false;
  s.foe = 0;
  along(w, s, s.cells, s.cells);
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
      follow(s, route(w, s, o.cell));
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
    // It keeps to its line as long as that leads there: a new one from every hex would drift to the side.
    const there = meets(w, s, t),
      first = there(s.into ?? s.cell) ? -1 : s.path.findIndex(there);
    if (first >= 0 && !s.bends.length && s.path.every((c) => w.free(c, s.side)))
      s.path = s.path.slice(0, first + 1);
    else follow(s, reach(w, s, t) ?? []);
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
      (q) =>
        q !== s &&
        q.cells.includes(c) &&
        q.side === s.side &&
        q.mode !== 'rout' &&
        !q.order &&
        q.id < s.id,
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
  w.go(s, spot, looking(s, toward(spot, t.cell)));
}
/** Charge, fight until it has worn off, pull back in a straight line, turn, charge again. Without the room for that they stay and
 * fight. True if there is nothing else to decide now. */
function ride(w: World, s: Squad, t: Squad) {
  if (s.phase === 'out') {
    if (s.path.length) return true;
    if (s.leaving > w.time) return true;
    if (shaken(s)) return true; // not again, for now
    if (w.time < s.ready && !struck(w, s).length) return true;
    if (Math.abs(turnTo(s.face, toward(s.cell, t.cell))) > 0.9 && !struck(w, s).length) return true;
    s.phase = 'in';
    s.look = 0;
    s.run = 0;
    return false;
  }
  if (s.foe !== t.id || w.time - Math.max(s.met, s.chargeAt) < FADES) return false;
  const p = runup(w, s, t);
  if (!p) return false;
  leave(w, s);
  s.phase = 'out';
  follow(s, p);
  s.goal = [p.at(-1)!];
  return true;
}
/** Straight back from the enemy, as far as there is room, but far enough for a charge that is worth it. Null if there isn't. */
function runup(w: World, s: Squad, t: Squad): Cell[] | null {
  // Of the sides where it touches them, the one it looks at most.
  const rank = (k: number) => (s.side ? (8 - k) % 6 : k),
    side = [0, 1, 2, 3, 4, 5]
      .filter((k) => t.cells.includes(NEAR[s.cell][k]))
      .map((k) => ({ k, off: Math.abs(turnTo(s.face, toward(s.cell, NEAR[s.cell][k]))) }))
      .sort((a, b) => a.off - b.off || rank(a.k) - rank(b.k))[0],
    out: Cell[] = [];
  if (!side) return null;
  for (let c = s.cell; out.length < RUNUP[1]; out.push(c)) {
    c = NEAR[c][(side.k + 3) % 6];
    if (c < 0 || !w.free(c, s.side)) break;
  }
  while (out.length && !w.room(out.at(-1)!, s)) out.pop();
  return out.length < RUNUP[0] ? null : out;
}
/** Away from the enemy, to an edge that is near. */
function flee(w: World, s: Squad) {
  if (s.path.length && w.time < s.look) return;
  s.look = w.time + 1.5;
  const foes = w.squads.filter((q) => q.side !== s.side && q.mode !== 'rout');
  follow(
    s,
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
    ) ?? [],
  );
}

// ---------- which way to face ----------
/** How fast it turns, in radians a second. */
export const swing = (s: Squad) => {
  let secs = s.mode === 'rout' ? 0.6 : FORM[s.form].turn * s.u.moves.turns;
  // On the way they turn round in a moment, each where it stands, as those of a scattered squad always do.
  if (s.about) secs = Math.min(secs, FORM.scattered.turn * s.u.moves.turns);
  // Getting out of a fight it turns its back in the time that takes.
  if (s.leaving && s.u.leave) secs = Math.min(secs, s.u.leave);
  return Math.PI / secs;
};
export function turn(w: World, s: Squad) {
  s.want = aim(w, s);
  let d = turnTo(s.face, angleOf(s.want));
  if (!d) return;
  s.turned = w.time;
  // Right round: the two armies turn mirrored ways.
  if (Math.abs(d) > Math.PI - 1e-6) d = s.side ? -Math.PI : Math.PI;
  const most = swing(s) * DT;
  s.face = Math.abs(d) <= most ? angleOf(s.want) : s.face + Math.sign(d) * most;
  // Right between two facings it already has the one it turns to, whichever way that is.
  const dir = facing(s.face + Math.sign(d) * 1e-6);
  if (dir === s.dir) return;
  s.dir = dir;
  if (s.form === 'line' && s.mode !== 'rout') reshape(w, s);
}
/** The direction it walks in, to this hex ahead. */
function heading(s: Squad, to: Cell) {
  const [ax, az] = place(s, s.cell),
    [bx, bz] = place(s, to);
  return Math.atan2(bx - ax, bz - az);
}
/** The facing nearest to this direction. One right between two facings, and between hexes many are, depends on how it looks now, and
 * never on rounding: that would favour one of the armies. */
export function looking(s: Squad, a: number): Facing {
  const d = turnTo(a, s.face);
  // It looks just there already: then it stays with the one of the two it has.
  if (Math.abs(d) < 1e-6 && Math.abs(turnTo(angleOf(s.want), a)) < 0.6) return s.want;
  return facing(a + Math.max(-0.02, Math.min(0.02, d)));
}
/** The same, but it only changes its mind for a good reason. */
const lean = (s: Squad, a: number): Facing =>
  Math.abs(turnTo(angleOf(s.want), a)) < 0.72 ? s.want : looking(s, a);
function aim(w: World, s: Squad): Facing {
  const moving = s.into !== null || s.path.length;
  if (s.mode === 'rout')
    return s.into === null ? s.dir : looking(s, toward(s.cell, s.path[0] ?? s.into));
  if (w.time < s.leaving) return s.path.length ? lean(s, heading(s, s.path[0])) : s.want;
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
    if (s.into === null) return lean(s, heading(s, s.path[0]));
    // It looks a little ahead. But a step it has begun it ends before it turns round for a new order.
    const step = heading(s, s.into),
      ahead = s.path[2] ?? end,
      a = ahead === s.cell || ahead === s.into ? step : heading(s, ahead);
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
    for (let i = 0; i < 6; i++) {
      const k = s.side ? (8 - i) % 6 : i;
      if (!t.cells.includes(NEAR[c][k])) continue;
      for (const dir of s.side ? [(k + 1) % 6, k] : [k, (k + 1) % 6]) {
        const d = Math.abs(turnTo(s.face, angleOf(dir)));
        if (d < bd - 1e-6) {
          bd = d;
          best = dir;
        }
      }
    }
  return best;
}

// ---------- where it is drawn, and what it is doing ----------
/** So far from the middle of a hex full of rocks a squad goes round it, if it can. Scattered ones need more room. */
const ROUND = W * 1.35,
  LOOSE = W * 1.75,
  /** The middle of a line isn't in the middle of a hex. It never comes nearer than this, as it doesn't where it stands. */
  BESIDE = W * 0.86;
/** A place on the way, pushed aside by the rocks around this hex, `keep` away from each. All of them push at once, so that none counts
 * more than another. */
function aside(c: Cell, [x, z]: Point, keep: number): Point {
  const all = new Set<Cell>();
  for (const n of NEAR[c])
    if (n >= 0) for (const m of NEAR[n]) if (m >= 0 && m !== c && GROUND[m] === 'cliff') all.add(m);
  if (!all.size) return [x, z];
  for (let n = 0; n < 2; n++) {
    let [px, pz] = [0, 0];
    for (const m of all) {
      const [dx, dz] = [x - MIDDLE[m][0], z - MIDDLE[m][1]],
        d = Math.hypot(dx, dz);
      if (d >= keep || d < 1e-3) continue;
      px += (dx / d) * (keep - d);
      pz += (dz / d) * (keep - d);
    }
    x += px * 0.7;
    z += pz * 0.7;
  }
  return [x, z];
}
/** It walks on straight lines, and round the bends between them: those are smoothed over a hex to each side. */
export function settle(w: World, s: Squad) {
  const way = [...s.trail, s.cell, ...(s.into === null ? [] : [s.into, ...s.path.slice(0, 2)])],
    at = s.trail.length + s.step,
    h = Math.min(1, at, way.length - 1 - at),
    last = s.trail.length + (s.into === null ? 0 : 1) + s.path.length;
  const point = (t: number): Point => {
    const i = Math.min(way.length - 1, Math.max(0, Math.floor(t))),
      a = place(s, way[i]),
      b = place(s, way[Math.min(way.length - 1, i + 1)]),
      f = t - i;
    const p: Point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
      // It begins and ends in the middle of a hex.
      k = Math.min(1, t, last - t);
    if (k <= 0) return p;
    const q = aside(
      way[f < 0.5 ? i : Math.min(way.length - 1, i + 1)],
      p,
      s.form === 'scattered' ? LOOSE : ROUND,
    );
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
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
  if (s.into === null && !s.path.length) {
    s.trail = [];
    // Stopped on its way, it takes up the middle of its hex.
    const p = s.line.get(s.cell);
    if (p) {
      const [mx, mz] = MIDDLE[s.cell],
        d = Math.hypot(mx - p[0], mz - p[1]),
        k = Math.min(1, (s.u.speed * W * 0.5 * DT) / d);
      if (k < 1) s.line.set(s.cell, [p[0] + (mx - p[0]) * k, p[1] + (mz - p[1]) * k]);
      else s.line.delete(s.cell);
    }
  }
  // While it changes formation, its middle goes over slowly, as its figures do.
  const to = w.offset(s, s.forming ? w.takes(s, s.next, s.want) : s.cells),
    // On the march too: the hexes beside it change at once, but nobody walks sideways for that.
    ease = 1 - Math.exp(-DT * (s.forming || s.into !== null ? 1.5 : 5));
  const ox = (to[0] - s.off[0]) * ease,
    oz = (to[1] - s.off[1]) * ease,
    // Slower than it walks, or that would take it backwards.
    slow =
      s.into === null ? 1 : Math.min(1, (s.u.speed * W * 0.5 * DT) / (Math.hypot(ox, oz) || 1));
  s.off = [s.off[0] + ox * slow, s.off[1] + oz * slow];
  // Never faster than it can run: a change of mind bends the way, it doesn't throw anybody across it.
  const [mx, mz] = aside(
      s.into !== null && s.step > 0.5 ? s.into : s.cell,
      [x + s.off[0], z + s.off[1]],
      BESIDE,
    ),
    dx = mx - s.x,
    dz = mz - s.z,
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
      : s.foe || (s.into === null && struck(w, s).length)
        ? 'fight'
        : s.forming
          ? 'form'
          : s.into !== null || s.path.length
            ? 'march'
            : s.u.shoots && s.shotAt > now - s.u.shoots.every - 1
              ? 'shoot'
              : 'idle';
}
