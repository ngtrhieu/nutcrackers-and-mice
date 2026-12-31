// Who of a squad is on which hex, and how many of them are in their places. The rules count them, they don't know them one by one.
import { NEAR } from './map.ts';
import { DT, type World } from './world.ts';
import type { Cell, Post, Squad } from './types.ts';

/** So many of those on a hex have to be in their places before they strike or shoot. A handful waits for the others. */
const ENOUGH = 0.5,
  /** This much of a squad gets to another hex while one figure walks there. */
  CROSSES = 0.8;

/** The share of the squad that is on this hex. */
export const share = (s: Squad, c: Cell) => s.posts.get(c)?.n ?? 0;
/** The share of the squad that can strike or shoot from these hexes, each of them on its own. */
export const ready = (s: Squad, c: Cell) => {
  const p = s.posts.get(c);
  return p && p.set >= p.n * ENOUGH ? p.set : 0;
};
/** The share of the whole squad that is in its place. */
export const settled = (s: Squad) => [...s.posts.values()].reduce((n, p) => n + p.set, 0);
/** How many figures are on this hex, not rounded. */
export const figures = (s: Squad, c: Cell) => (share(s, c) * s.u.figures * s.health) / s.u.health;

/** Everybody is in their place on these hexes. */
export const full = (cells: Cell[]): Map<Cell, Post> =>
  new Map(cells.map((c) => [c, { n: 1 / cells.length, set: 1 / cells.length }]));
/** A squad that walks takes its figures along, evenly. Those who now walk on another side of it than before are not in their places
 * yet. `was` are the hexes it had before this step, the first of them its own. */
export function along(s: Squad, was: Cell[], cells: Cell[]): Map<Cell, Post> {
  const before = settled(s),
    side = (from: Cell[], c: Cell) => (c === from[0] ? -1 : NEAR[from[0]].indexOf(c)),
    kept = was.map((c) => side(was, c)),
    n = 1 / cells.length;
  return new Map(cells.map((c) => [c, { n, set: kept.includes(side(cells, c)) ? n * before : 0 }]));
}
/** Nobody is in their place any more: they take up another formation. */
export function loosen(w: World, s: Squad) {
  s.loose = w.time + s.u.moves.sorts / 2;
  for (const p of s.posts.values()) p.set = 0;
}

/** One step: whoever is on the wrong hex, or on a crowded one, walks over to where somebody is missing, and those who have got to
 * their hex find their places on it. */
export function fallIn(w: World, s: Squad) {
  const { posts, cells } = s;
  if (s.into === null) {
    const due = 1 / cells.length,
      // One figure can't be divided.
      slack = s.u.health / (s.u.figures * s.health) / 2,
      over = [...posts].map(([c, p]): [Post, number] => {
        const more = p.n - (cells.includes(c) ? due : 0);
        return [p, cells.includes(c) && more < slack ? 0 : more];
      }),
      leaves = over.reduce((n, [, k]) => n + k, 0);
    if (leaves > 1e-9) {
      const short = cells.map((c) => Math.max(0, due - share(s, c))),
        missing = short.reduce((n, k) => n + k, 0),
        go = Math.min(leaves, s.u.speed * DT * CROSSES);
      if (missing > 1e-9) {
        for (const [p, k] of over) {
          if (!k) continue;
          const left = p.n - (go * k) / leaves;
          p.set = left > 1e-9 ? (p.set * left) / p.n : 0;
          p.n = Math.max(0, left);
        }
        cells.forEach((c, i) => (posts.get(c)!.n += (go * short[i]) / missing));
      }
    }
    const empty = [...posts].filter(([c, p]) => p.n < 1e-6 && !cells.includes(c));
    if (empty.length) {
      for (const [c] of empty) posts.delete(c);
      w.stand(s, cells);
    }
  }
  if (w.time < s.loose) return;
  const k = DT / (s.u.moves.sorts / 2);
  for (const p of posts.values()) p.set = Math.min(p.n, p.set + p.n * k);
}

/** Takes the losses of this step off the hexes where they fell, evenly from everybody there. What is more than was there, and what
 * hit no hex in particular, everybody bears. */
export function lose(s: Squad, at: Map<Cell, number>) {
  let left = 0,
    most = 0;
  for (const [c, d] of at) {
    const p = s.posts.get(c);
    if (!p?.n) continue;
    const n = Math.max(0, p.n - d / s.health);
    p.set *= n / p.n;
    p.n = n;
    if (d > most) {
      most = d;
      s.sore = c;
    }
  }
  for (const p of s.posts.values()) left += p.n;
  if (left < 1e-9) return;
  for (const p of s.posts.values()) {
    p.n /= left;
    p.set /= left;
  }
}
