// Shooting. Everything flies in an arc, over everybody's heads, and is aimed at a hex.
import { struck } from './fight.ts';
import { COUNT, GROUND, MIDDLE, NEAR, far, toward, turnTo } from './map.ts';
import { EFFECT, FIT, affect } from './morale.ts';
import { loaded, share } from './ranks.ts';
import type { World } from './world.ts';
import type { Cell, Man, Side, Squad, Volley } from './types.ts';

/** Up to this share of the range a shot does its full damage. From there it falls off to `EDGE`. */
const SURE = 2 / 3,
  EDGE = 0.7,
  /** How far to each side of straight ahead a squad can shoot: 80 degrees. */
  ARC = 1.4,
  /** What friends get of a shot that lands next to them. */
  SPILL = 0.25,
  /** How far a target may have moved and still be hit, in hexes. */
  SPREAD = 1,
  COVER = 0.6;

export function falloff(distance: number, range: number) {
  const k = (distance / range - SURE) / (1 - SURE);
  return k <= 0 ? 1 : 1 - (1 - EDGE) * Math.min(1, k);
}
/** How far this squad shoots at somebody in that hex: one hex further from a hill. */
export const range = (s: Squad, from: Cell, to: Cell) =>
  s.u.shoots!.range + (GROUND[from] === 'hill' && GROUND[to] !== 'hill' ? 1 : 0);

/** It can shoot from this hex at that one: not too far, and not too near. */
export const reaches = (s: Squad, from: Cell, to: Cell) => {
  const d = far(from, to);
  return d <= range(s, from, to) && d >= s.u.shoots!.least;
};
/** From there it sees this hex in front of it, more or less, when it looks that way. It has to turn to anything else first. */
const inArc = (from: Cell, to: Cell, look: number) =>
  from === to || Math.abs(turnTo(look, toward(from, to))) <= ARC;
/** How high a shot over this distance flies in the middle of its way, and how high it is after a part `t` of it, above the straight
 * line from one end to the other. Only for drawing: it hits what it is aimed at. */
export const rise = (gun: boolean, distance: number, t: number) =>
  (gun ? 0.3 : 0.24) * distance * 4 * t * (1 - t);
/** Every hex the squad can reach from these ones, all around. One of its hexes has to reach it. */
export function cover(s: Squad, from = s.cells): Cell[] {
  const all: Cell[] = [];
  if (s.u.shoots)
    for (let c = 0; c < COUNT; c++) if (from.some((f) => reaches(s, f, c))) all.push(c);
  return all;
}
/** The hexes around these ones that are too near for the squad to hit. Shooters have none. */
export function blind(s: Squad, from = s.cells): Cell[] {
  const all: Cell[] = [],
    least = s.u.shoots?.least ?? 0;
  if (least)
    for (let c = 0; c < COUNT; c++)
      if (from.some((f) => far(f, c) < least) && !from.some((f) => reaches(s, f, c))) all.push(c);
  return all;
}

/** The hexes just before and just behind the one that is shot at, on the line of the shot. Right between two rows of hexes, the two
 * sides take mirrored ones. */
export function line(from: Cell, to: Cell, side: Side): Cell[] {
  const a = toward(from, to);
  let best = 0,
    bd = 9;
  for (let i = 0; i < 6; i++) {
    const k = side ? (8 - i) % 6 : i,
      d = Math.abs(turnTo(a, ((k + 0.5) * Math.PI) / 3));
    if (d < bd - 1e-6) {
      bd = d;
      best = k;
    }
  }
  return [NEAR[to][best], NEAR[to][(best + 3) % 6]].filter((c) => c >= 0);
}
const friends = (w: World, c: Cell, side: number, not = 0) =>
  w.on[c].filter(
    (q) => q.side === side && q.mode !== 'rout' && q.id !== not && q.cells.includes(c),
  );

interface Aim {
  target: Squad;
  cell: Cell;
}
function choose(w: World, s: Squad, from: Cell): Aim | null {
  const gun = s.u.shoots!,
    want = s.order?.kind === 'attack' ? s.order.target : 0;
  let best: Aim | null = null,
    worth = -Infinity;
  for (const q of w.squads) {
    if (q.side === s.side) continue;
    for (const c of q.cells) {
      // Its figures aren't there yet.
      if (share(q, c) < 0.02) continue;
      if (!reaches(s, from, c) || (q.id !== want && !inArc(from, c, s.face))) continue;
      const d = far(from, c);
      // At those who run only if there is nobody else, or if told to.
      let v = q.id === want ? 1000 : q.mode === 'rout' ? -100 : 0;
      if (gun.wide) {
        // The more of them in and around the hex, the better. Those who move will be gone.
        v += q.into === null ? 1 : 0.2;
        for (const n of NEAR[c])
          if (n >= 0)
            for (const o of w.on[n])
              if (o.side !== s.side && o.mode !== 'rout') v += o === q ? 0.1 : 0.5;
        v -= d * 0.01;
      } else v -= d;
      // Of two that are as good, the one where no friend is in the way of it.
      if (line(from, c, s.side).some((n) => friends(w, n, s.side, s.id).length)) v -= 0.4;
      // More than rounding can make of the same numbers, added up in another order.
      if (v > worth + 1e-6) {
        worth = v;
        best = { target: q, cell: c };
      }
    }
  }
  return best;
}

/** It stands there and nobody bothers it, so it shoots if it can. */
const free = (w: World, s: Squad) =>
  s.mode !== 'rout' &&
  s.into === null &&
  !s.path.length &&
  !s.leaving &&
  !s.foe &&
  w.time >= s.down &&
  !struck(w, s).length;
/** Whom this squad is shooting at. Each of its hexes looks for itself, so it can be more than one. */
export function targets(w: World, s: Squad): Squad[] {
  if (!s.u.shoots || !free(w, s)) return [];
  return [...new Set(s.cells.flatMap((c) => choose(w, s, c)?.target ?? []))];
}
export function volleys(w: World, s: Squad) {
  const gun = s.u.shoots;
  if (!gun || w.time < s.turned + s.u.moves.aims || !free(w, s)) return;
  const shot: Man[] = [];
  for (const from of s.cells) {
    const men = loaded(w, s, from),
      a = men.length ? choose(w, s, from) : null;
    if (!a || !inArc(from, a.cell, s.face)) continue;
    const t = a.target,
      d = far(from, a.cell);
    let to = a.cell;
    if (!gun.wide && t.into !== null) {
      // Aim ahead, to where it will be.
      const steps = Math.round((d / gun.flies) * t.u.speed + t.step);
      if (steps) to = [t.into, ...t.path][steps - 1] ?? t.path.at(-1) ?? t.into;
    }
    const v: Volley = {
      id: ++w.ids,
      side: s.side,
      squad: s.id,
      type: s.type,
      from,
      to,
      target: t.id,
      t0: w.time,
      t1: w.time + Math.max(0.35, d / gun.flies),
      damage:
        gun.damage * FIT[s.cap] * falloff(d, range(s, from, a.cell)) * (men.length / s.men.length),
      men: men.length,
    };
    w.volleys.push(v);
    w.say({ k: 'volley', side: s.side, x: s.x, z: s.z, id: s.id, type: s.type, volley: v });
    shot.push(...men);
  }
  if (!shot.length) return;
  const again = w.time + gun.every * (0.95 + w.rand() * 0.1);
  for (const m of shot) m.loaded = again;
  s.shotAt = w.time;
}

export function land(w: World, v: Volley) {
  const gun = w.byId.get(v.squad)?.u.shoots,
    wide = v.type === 'gun';
  // It hits those on the hex, all alike. The fewer of a squad are there, the less it loses.
  const strike = (q: Squad, c: Cell, k: number) =>
    w.hit(q, v.damage * k * (GROUND[c] === 'woods' ? COVER : 1) * share(q, c), c);
  const enemy = (q: Squad) => {
    if (gun) q.shotBy = v.squad;
    // They were shot in the back, and run on.
    if (q.mode === 'rout') affect(q, 'flanked', EFFECT.rear, w.time);
    w.say({ k: 'hurt', side: q.side, x: q.x, z: q.z, id: q.id, shot: true });
  };
  w.say({ k: 'land', side: v.side, type: v.type, x: MIDDLE[v.to][0], z: MIDDLE[v.to][1] });
  if (wide) {
    for (const [i, c] of [v.to, ...NEAR[v.to]].entries()) {
      if (c < 0) continue;
      const k = i ? 0.5 : 1;
      for (const q of w.on[c]) {
        if (!share(q, c)) continue;
        if (q.side === v.side) {
          if (q.mode !== 'rout') strike(q, c, k * SPILL);
          continue;
        }
        strike(q, c, k);
        enemy(q);
        if (q.mode !== 'rout') affect(q, 'shelled', EFFECT.shelled, w.time);
      }
    }
    return;
  }
  const t = w.byId.get(v.target);
  let hit = [...(t?.posts.keys() ?? [])]
    .filter((c) => far(c, v.to) <= SPREAD && share(t!, c) >= 0.02)
    .sort((a, b) => far(a, v.to) - far(b, v.to))[0];
  let who = t;
  if (hit === undefined) {
    who = w.on[v.to].find((q) => q.side !== v.side && share(q, v.to) > 0);
    if (who) hit = v.to;
  }
  if (who && hit !== undefined) {
    strike(who, hit, 1);
    enemy(who);
  }
  for (const c of line(v.from, v.to, v.side))
    for (const q of friends(w, c, v.side, v.squad)) strike(q, c, SPILL);
}
