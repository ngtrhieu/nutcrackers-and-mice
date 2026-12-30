// The map: small hexes, all of one size, with terrain on some of them. It is the same for both sides: the far half is the near
// half in a mirror. Also here: how high the ground is, and finding the way.
import type { Cell, Facing, Point, Rand, Side } from './types.ts';

export const COLS = 49,
  ROWS = 49,
  /** From one hex to the next. */
  W = 1.7,
  /** From the middle of a hex to a corner. */
  R = W / Math.sqrt(3),
  DEEP = 1.5 * R;
export const HALF_W = (COLS / 2 + 0.25) * W,
  HALF_H = ((ROWS - 1) / 2) * DEEP + R;
/** Where an army can stand before the battle: how many rows deep and how many hexes wide. */
export const HOME = 8,
  WIDE = 39,
  /** And how many rows stay empty behind it. Beside it there are at least as many hexes. */
  GAP = 2,
  /** The foremost of those rows for the toys. For the mice it is the same one in the mirror. */
  FRONT = ROWS - GAP - HOME;

export type Ground = 'snow' | 'woods' | 'hill' | 'cliff';
const SIGN: Record<string, Ground> = { '.': 'snow', f: 'woods', h: 'hill', '^': 'cliff' };
// From the far edge to the middle row. The rest is the same, back to front.
const LAND = [
  '.........................ff......................',
  '........................fff......................',
  '.................ff......................ff......',
  'ff..............fff...............hh.....ff......',
  'fff....^........fff.........^^...hhh..........^^.',
  'fff...^^....................^.....hh..........^^^',
  'fff........hh.................................^^^',
  'ff........hhh........................ff........^^',
  '..........hhh.......................fff..........',
  '.....................................ff..........',
  '.................................................',
  '.........hh...................fff................',
  '..ffff..hhh..................ffff...........hh...',
  '..fffff.hhh............................^^...hhh..',
  '..fffff......^^^....ff...........^^^...^^..hhh...',
  '..fffff.....^^^^^..fff.....^^...^^^^^.......hhh..',
  '..fffff.....^^^^^..ff......^^...^^^^^........h...',
  '...ffff.....^^^^^^..........^..^^^^^^............',
  '...ffff......^^^^^.............^^^^^.............',
  '...fff.......^^^^^.............^^^^^.............',
  '..............^^^......hhh......^^^...........ff.',
  '..............^^^.....hhhh......^^^..........fff.',
  '..hh............ff....hhhhh..................fff.',
  '.hhhh.........ffff...hhhhhh....hhh....^.......ff.',
  '.hhhh........fffff...hhhhhhh..hhhh...^^......fff.',
];

export function rng(seed: number): Rand {
  // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const COUNT = COLS * ROWS;
export const rowOf = (c: Cell) => Math.floor(c / COLS),
  colOf = (c: Cell) => c % COLS,
  cellOf = (row: number, col: number): Cell => row * COLS + col;
/** The middle of a hex. */
export const MIDDLE: Point[] = Array.from({ length: COUNT }, (_, c) => [
  (colOf(c) - (COLS - 1) / 2) * W + (rowOf(c) % 2 ? W / 4 : -W / 4),
  (rowOf(c) - (ROWS - 1) / 2) * DEEP,
]);
export const GROUND: Ground[] = Array.from(
  { length: COUNT },
  (_, c) => SIGN[LAND[Math.min(rowOf(c), ROWS - 1 - rowOf(c))][colOf(c)]],
);

/** Which hex is this point in? -1 beside the map. */
export function cellAt(x: number, z: number): Cell {
  let best = -1,
    bd = R * R * 1.02;
  const row = Math.round(z / DEEP + (ROWS - 1) / 2);
  for (let j = row - 1; j <= row + 1; j++) {
    if (j < 0 || j >= ROWS) continue;
    const i = Math.round((x + (j % 2 ? -W / 4 : W / 4)) / W + (COLS - 1) / 2);
    if (i < 0 || i >= COLS) continue;
    const c = cellOf(j, i),
      d = (MIDDLE[c][0] - x) ** 2 + (MIDDLE[c][1] - z) ** 2;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
/** The hex nearest to this point, also from beside the map. */
export const nearest = (x: number, z: number): Cell => {
  const c = cellAt(x, z);
  if (c >= 0) return c;
  return MIDDLE.reduce(
    (b, p, i) =>
      (p[0] - x) ** 2 + (p[1] - z) ** 2 < (MIDDLE[b][0] - x) ** 2 + (MIDDLE[b][1] - z) ** 2 ? i : b,
    0,
  );
};

// ---------- directions ----------
// A direction is an angle a, pointing at [sin a, cos a]. A squad faces a corner of its hex: the six corners are at 0, 60, 120
// degrees and so on. The six neighbours lie between them, at 30, 90, 150: number k is at 30 + 60k.
const TAU = Math.PI * 2;
export const forward = (a: number): Point => [Math.sin(a), Math.cos(a)];
export const rightOf = (a: number): Point => [-Math.cos(a), Math.sin(a)];
/** The turn from one direction to another, the short way round. */
export const turnTo = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const angleOf = (dir: Facing) => (dir * TAU) / 6;
export const facing = (a: number): Facing => ((Math.round((a / TAU) * 6) % 6) + 6) % 6;
/** The neighbour of each hex in each direction, or -1. */
export const NEAR: Cell[][] = MIDDLE.map(([x, z]) =>
  [0, 1, 2, 3, 4, 5].map((k) => {
    const [dx, dz] = forward(((k + 0.5) * TAU) / 6);
    return cellAt(x + dx * W, z + dz * W);
  }),
);
/** Hexes from one to the other, as the crow flies. */
export function far(a: Cell, b: Cell) {
  const q = (c: Cell) => colOf(c) - (rowOf(c) - (rowOf(c) % 2)) / 2,
    dq = q(a) - q(b),
    dr = rowOf(a) - rowOf(b);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}
/** The direction from one hex to another. */
export const toward = (a: Cell, b: Cell) =>
  Math.atan2(MIDDLE[b][0] - MIDDLE[a][0], MIDDLE[b][1] - MIDDLE[a][1]);
/** All hexes at most this far away, the nearest first. Of those that are as near, a side gets the ones towards the enemy first:
 * the map is a mirror, and so must be everything that is chosen on it. */
export function within(c: Cell, r: number, side: Side) {
  const out: Cell[] = [];
  for (let d = 0; d < COUNT; d++) if (far(c, d) <= r) out.push(d);
  const rank = (d: Cell) => (side ? across(d) : d);
  return out.sort((a, b) => far(c, a) - far(c, b) || rank(a) - rank(b));
}
export const isEdge = (c: Cell) =>
  rowOf(c) === 0 || rowOf(c) === ROWS - 1 || colOf(c) === 0 || colOf(c) === COLS - 1;
/** This side's end of the map, up to its edges. */
export const isEnd = (c: Cell, side: number) => (side ? ROWS - 1 - rowOf(c) : rowOf(c)) >= FRONT;
/** Where this side can place its squads, as long as it isn't a cliff. */
export const isHome = (c: Cell, side: number) =>
  isEnd(c, side) &&
  Math.min(rowOf(c), ROWS - 1 - rowOf(c)) >= GAP &&
  Math.abs(colOf(c) - (COLS - 1) / 2) <= (WIDE - 1) / 2;
/** The same hex, seen from the other side of the table. */
export const across = (c: Cell): Cell => cellOf(ROWS - 1 - rowOf(c), colOf(c));

// ---------- height ----------
const FINE = 0.25,
  TOP = 0.95,
  gw = Math.ceil((HALF_W * 2) / FINE) + 3,
  gh = Math.ceil((HALF_H * 2) / FINE) + 3,
  LIFT = new Float32Array(gw * gh);
{
  const hills = MIDDLE.filter((_, c) => GROUND[c] === 'hill');
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const x = -HALF_W + (i - 1) * FINE,
        z = -HALF_H + (j - 1) * FINE;
      let sum = 0;
      for (const p of hills) {
        const d = Math.hypot(p[0] - x, p[1] - z) / (W * 1.45);
        if (d < 1) sum += (1 - d * d) ** 2;
      }
      LIFT[j * gw + i] = TOP * smooth(0, 2.1, sum);
    }
}
/** How high the ground is here. 0 on open snow and beside the map. */
export function height(x: number, z: number) {
  const u = Math.min(gw - 1.001, Math.max(0, (x + HALF_W) / FINE + 1)),
    v = Math.min(gh - 1.001, Math.max(0, (z + HALF_H) / FINE + 1)),
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    n = j * gw + i;
  return (
    (LIFT[n] * (1 - a) + LIFT[n + 1] * a) * (1 - b) +
    (LIFT[n + gw] * (1 - a) + LIFT[n + gw + 1] * a) * b
  );
}

// ---------- the way ----------
/** The hexes on the straight line from one to another, without the first. Null if one of them won't do. A line that runs right between
 * two rows of hexes may use either of them. */
export function straight(from: Cell, to: Cell, ok: (c: Cell) => boolean, side: Side = 0) {
  const n = far(from, to),
    [ax, az] = MIDDLE[from],
    [bx, bz] = MIDDLE[to];
  for (const by of [1e-3, -1e-3]) {
    const out: Cell[] = [];
    for (let i = 1; i <= n; i++) {
      const c = cellAt(
        ax + ((bx - ax) * i) / n + by,
        az + ((bz - az) * i) / n + (side ? by : -by) * 0.7,
      );
      if (c < 0 || !ok(c)) break;
      out.push(c);
    }
    if (out.length === n) return out;
  }
  return null;
}
const best = new Float64Array(COUNT);
/** The cheapest way from a hex to one that will do, without the hex it starts in. Null if there is none.
 * `cost` is what it takes to enter a hex; Infinity if it can't be entered. `extra` is added at the end of the way. Of all the ways
 * that cost the same, and between hexes there are many, it is the one nearest to a straight line. */
export function way(
  from: Cell,
  cost: (c: Cell) => number,
  goal: (c: Cell) => boolean,
  extra: (c: Cell) => number = () => 0,
  side: Side = 0,
): Cell[] | null {
  best.fill(Infinity);
  best[from] = 0;
  // Few hexes, so a plain list of what to look at next is quick enough.
  const todo: Cell[] = [from],
    done = new Uint8Array(COUNT);
  let end = -1,
    total = Infinity;
  while (todo.length) {
    let k = 0;
    for (let i = 1; i < todo.length; i++) if (best[todo[i]] < best[todo[k]]) k = i;
    const c = todo[k];
    todo[k] = todo[todo.length - 1];
    todo.pop();
    if (done[c]) continue;
    done[c] = 1;
    if (best[c] >= total) break;
    if (goal(c) && best[c] + extra(c) < total) {
      total = best[c] + extra(c);
      end = c;
    }
    for (let i = 0; i < 6; i++) {
      const n = NEAR[c][side ? (8 - i) % 6 : i];
      if (n < 0 || done[n]) continue;
      const v = best[c] + cost(n);
      if (v < best[n] - 1e-6) {
        best[n] = v;
        todo.push(n);
      }
    }
  }
  if (end < 0) return null;
  const out: Cell[] = [];
  const [ax, az] = MIDDLE[from],
    [bx, bz] = MIDDLE[end],
    long = Math.hypot(bx - ax, bz - az) || 1,
    aside = (c: Cell) =>
      Math.abs((MIDDLE[c][0] - ax) * (bz - az) - (MIDDLE[c][1] - az) * (bx - ax)) / long;
  for (let c = end; c !== from;) {
    out.push(c);
    const before = best[c] - cost(c);
    let next = -1;
    for (let i = 0; i < 6; i++) {
      const n = NEAR[c][side ? (8 - i) % 6 : i];
      if (n < 0 || !done[n] || Math.abs(best[n] - before) > 1e-5) continue;
      if (next < 0 || aside(n) < aside(next) - 1e-6) next = n;
    }
    c = next;
  }
  return out.reverse();
}
