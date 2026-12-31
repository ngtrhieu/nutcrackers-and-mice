// Keeping the figures out of the mountains. The rules keep squads off those hexes, but a figure walks beside the middle of its squad and
// would cut the corners. To a figure, a hex full of rocks is round.
import { GROUND, MIDDLE, NEAR, W, cellAt, way } from '../sim/map.ts';
import type { Point } from '../sim/types.ts';

/** How near to the middle of the rocks a figure can stand. */
export const CLEAR = 1.0;
const cliff = (c: number) => c >= 0 && GROUND[c] === 'cliff';

const NONE: Point[] = [];
/** The middles of all the rocks that could be in the way of somebody here. */
export function rocks(x: number, z: number): Point[] {
  const c = cellAt(x, z);
  if (c < 0) return NONE;
  let out = NONE;
  if (cliff(c)) out = [MIDDLE[c]];
  for (const n of NEAR[c])
    if (cliff(n)) {
      if (out === NONE) out = [];
      out.push(MIDDLE[n]);
    }
  return out;
}
/** The nearest place to this one that is clear of rocks. */
export function out([x, z]: Point): Point {
  for (let n = 0; n < 6; n++) {
    let moved = false;
    for (const [a, b] of rocks(x, z)) {
      const d = Math.hypot(x - a, z - b);
      if (d >= CLEAR - 1e-4) continue;
      const k = d > 1e-3 ? CLEAR / d : 0;
      [x, z] = k ? [a + (x - a) * k, b + (z - b) * k] : [a, b + CLEAR];
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}
/** How far one gets from `a` straight towards `b` before a rock of this size is in the way, from 0 to 1, all the way. */
export function open(a: Point, b: Point, size = CLEAR) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]],
    long = Math.hypot(dx, dz);
  if (long < 1e-4) return 1;
  const n = Math.ceil(long / (W / 2)),
    seen = new Set<Point>();
  for (let i = 0; i <= n; i++)
    for (const c of rocks(a[0] + (dx * i) / n, a[1] + (dz * i) / n)) seen.add(c);
  let far = 1;
  for (const [x, z] of seen) {
    const [ex, ez] = [x - a[0], z - a[1]],
      along = (ex * dx + ez * dz) / long,
      side = ex * ex + ez * ez - along * along,
      half = size * size - side;
    if (along <= 0 || half <= 0) continue;
    far = Math.min(far, Math.max(0, along - Math.sqrt(half)) / long);
  }
  return far;
}
/** Places around `middle` that rocks are in the way of come nearer to it, and those who are too close to each other then, closer than
 * `gap`, make room. */
export function squeeze(places: Point[], middle: Point, gap: number): Point[] {
  const from = out(middle);
  let some = false;
  const all = places.map((p): Point => {
    const k = open(from, p);
    if (k >= 1) return p;
    some = true;
    return [from[0] + (p[0] - from[0]) * k, from[1] + (p[1] - from[1]) * k];
  });
  if (!some) return places;
  for (let n = 0; n < 6; n++) {
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [all[i], all[j]],
          [dx, dz] = [b[0] - a[0], b[1] - a[1]],
          d = Math.hypot(dx, dz);
        if (d >= gap || d < 1e-4) continue;
        const k = (gap - d) / d / 2;
        all[i] = [a[0] - dx * k, a[1] - dz * k];
        all[j] = [b[0] + dx * k, b[1] + dz * k];
      }
    for (let i = 0; i < all.length; i++) all[i] = out(all[i]);
  }
  return all;
}
/** Where to walk now to get to `to`: straight there, unless a mountain is in between. Then it goes round. */
export function round(from: Point, to: Point): Point {
  // What it only brushes against it gets past by itself.
  const slim = CLEAR * 0.8;
  if (open(from, to, slim) >= 1) return to;
  const [a, b] = [cellAt(...out(from)), cellAt(...to)];
  if (a < 0 || b < 0 || cliff(b)) return to;
  const path = way(
    a,
    (c) => (cliff(c) ? Infinity : 1),
    (c) => c === b,
  );
  for (const c of path?.reverse() ?? []) if (open(from, MIDDLE[c], slim) >= 1) return MIDDLE[c];
  return path?.length ? MIDDLE[path.at(-1)!] : to;
}
