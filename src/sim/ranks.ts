// Who of a squad is on which hex, and who is in their place. The rules count heads: where on the hex each of them stands is up to the
// picture.
import { NEAR } from './map.ts';
import type { World } from './world.ts';
import type { Cell, Man, Post, Squad } from './types.ts';

/** So many of those on a hex have to be ready before they strike or shoot. A handful waits for the others. */
const ENOUGH = 0.5,
  /** When those who stay on their hex are in their new places there, and those who go to another one, as parts of the time their kind
   * takes (`sorts`): the first and the last of them. */
  STAYS = [0.4, 0.75],
  GOES = [0.75, 1],
  /** This long before they are in their place they step onto the other hex, by the same measure. */
  STEPS_OVER = 0.45;

/** How many figures stand for a squad with this much health. */
export const heads = (s: Squad) =>
  Math.max(1, Math.ceil((s.u.figures * s.health) / s.u.health - 1e-6));
/** The share of the squad that is on this hex. */
export const share = (s: Squad, c: Cell) => s.posts.get(c)?.n ?? 0;
/** How many figures are on this hex. */
export const figures = (s: Squad, c: Cell) => Math.round(share(s, c) * s.men.length);
/** The share of the squad that can strike from this hex. */
export const ready = (s: Squad, c: Cell) => {
  const p = s.posts.get(c);
  return p && p.set >= p.n * ENOUGH ? p.set : 0;
};
/** Those who can shoot from this hex now: in their places, and loaded. Each of them loads for himself. */
export function loaded(w: World, s: Squad, c: Cell): Man[] {
  const all = s.men.filter((m) => m.cell === c && m.at <= w.time && m.loaded <= w.time);
  return all.length >= figures(s, c) * ENOUGH ? all : [];
}
/** The share of the whole squad that is in its place. */
export const settled = (s: Squad) => [...s.posts.values()].reduce((n, p) => n + p.set, 0);

const on = (w: World, m: Man) => (w.time < m.over ? m.from : m.cell);
/** Counts who is where. */
function tally(w: World, s: Squad) {
  const posts = new Map<Cell, Post>(),
    one = 1 / s.men.length;
  for (const m of s.men) {
    const c = on(w, m),
      p = posts.get(c) ?? { n: 0, set: 0 };
    p.n += one;
    if (m.at <= w.time) p.set += one;
    posts.set(c, p);
  }
  s.posts = posts;
}
const count = (s: Squad, c: Cell) => s.men.filter((m) => m.cell === c).length;
/** The hex among these with the fewest, or the most, of them. */
const least = (s: Squad, cells: Cell[]) =>
  cells.reduce((a, b) => (count(s, b) < count(s, a) ? b : a));
const most = (s: Squad, cells: Cell[]) =>
  cells.reduce((a, b) => (count(s, b) > count(s, a) ? b : a));
const part = ([from, to]: number[], i: number, n: number) => from + ((to - from) * (i + 1)) / n;

/** Everybody is in their place on these hexes. */
export function full(w: World, s: Squad, cells: Cell[]) {
  const n = heads(s),
    old = s.men;
  s.men = Array.from({ length: n }, (_, i) => {
    const cell = cells[i % cells.length];
    return { cell, from: cell, over: 0, at: 0, loaded: old[i]?.loaded ?? 0 };
  });
  tally(w, s);
}
/** A squad that walks takes its figures along. Those who now walk on another side of it than before are not in their places yet. `was`
 * are the hexes it had before this step, the first of them its own. */
export function along(w: World, s: Squad, was: Cell[], cells: Cell[]) {
  const side = (from: Cell[], c: Cell) => (c === from[0] ? -1 : NEAR[from[0]].indexOf(c)),
    now = new Map(cells.map((c) => [side(cells, c), c])),
    late = w.time + s.u.moves.sorts / 2,
    lost: Man[] = [];
  for (const m of s.men) {
    const c = was.includes(m.cell) ? now.get(side(was, m.cell)) : undefined;
    m.over = 0;
    if (c === undefined) {
      m.cell = -1;
      lost.push(m);
    } else m.cell = c;
  }
  const move = (m: Man, to: Cell) => {
    m.cell = to;
    m.at = Math.max(m.at, late);
  };
  for (const m of lost) move(m, least(s, cells));
  for (;;) {
    const [a, b] = [most(s, cells), least(s, cells)];
    if (count(s, a) <= count(s, b) + 1) break;
    move(
      s.men.findLast((m) => m.cell === a)!,
      b,
    );
  }
  tally(w, s);
}

/** One step: whoever is on a hex that the squad has given up, or on a crowded one, goes where somebody is missing. After a change of
 * formation those who stay look for new places too. */
export function fallIn(w: World, s: Squad) {
  const { cells } = s,
    { sorts } = s.u.moves;
  if (s.into === null) {
    const go: Man[] = [];
    for (;;) {
      const to = least(s, cells),
        stray = s.men.find((m) => !cells.includes(m.cell)),
        from = most(s, cells),
        m =
          stray ??
          (count(s, from) > count(s, to) + 1
            ? s.men.findLast((q) => q.cell === from && !go.includes(q))
            : undefined);
      if (!m) break;
      m.from = on(w, m);
      m.cell = to;
      go.push(m);
    }
    go.forEach((m, i) => {
      m.at = w.time + sorts * part(GOES, i, go.length);
      m.over = m.at - sorts * STEPS_OVER;
    });
    if (s.loose) {
      s.loose = false;
      const stay = s.men.filter((m) => !go.includes(m));
      stay.forEach((m, i) => (m.at = w.time + sorts * part(STAYS, i, stay.length)));
    }
  }
  tally(w, s);
  if (s.into === null && s.held.some((c) => !cells.includes(c) && !s.posts.has(c)))
    w.stand(s, cells);
}

/** Remembers on which hexes the losses of this step fell. */
export function lose(s: Squad, at: Map<Cell, number>) {
  for (const [c, d] of at) s.hurts.set(c, (s.hurts.get(c) ?? 0) + d);
}
/** As many figures as the squad has health for. Whoever falls stood where it was hit most. */
export function muster(w: World, s: Squad) {
  const n = heads(s);
  if (n === s.men.length) return;
  while (s.men.length > n) {
    const there = [...s.hurts].filter(([c]) => s.men.some((m) => on(w, m) === c)),
      sore = there.length ? there.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : most(s, s.cells),
      i = Math.max(
        0,
        s.men.findLastIndex((m) => on(w, m) === sore),
      );
    s.hurts.set(sore, Math.max(0, (s.hurts.get(sore) ?? 0) - s.u.health / s.u.figures));
    s.sore = sore;
    s.men.splice(i, 1);
  }
  while (s.men.length < n) {
    const cell = least(s, s.cells);
    s.men.push({
      cell,
      from: cell,
      over: 0,
      at: w.time + s.u.moves.sorts,
      loaded: w.time + (s.u.shoots?.every ?? 0),
    });
  }
  tally(w, s);
}
