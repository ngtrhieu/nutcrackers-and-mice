// The small hexes squads can be sent to: seven to a tile, each about one squad wide. The same grid gives the six ways a
// squad can face. Only used when a battle asks for it (`hexes` and `facing` in world.ts).
import { TH, TW, type Board } from './board.ts';
import { forward, rightOf } from './arrange.ts';
import type { Piece, Place, Point, Spot } from './types.ts';

/** From the middle of one hex to the middle of the next. */
export const HEX = TW / Math.sqrt(7);
/** One edge, and also from the middle to a corner. */
export const EDGE = HEX / Math.sqrt(3);
const TAU = Math.PI * 2,
  // Seven small hexes make one flower. For the flowers to sit on the tiles, the small grid is turned by this much.
  TWIST = Math.atan(Math.sqrt(3) / 5),
  way = (k: number): Point => [
    Math.cos((k * TAU) / 6 - TWIST) * HEX,
    Math.sin((k * TAU) / 6 - TWIST) * HEX,
  ],
  [ax, az] = way(0),
  [bx, bz] = way(1),
  STEPS = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ];

export interface Hex extends Spot {
  key: string;
  q: number;
  r: number;
  /** Where a squad stands in it. Next to a wall that isn't quite the middle. */
  at: Point;
}
const keyOf = (q: number, r: number) => `${q},${r}`;

/** The turn from one direction to another, the short way round. */
export const turnTo = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
/** The six ways to face, as directions of the battle. */
export const FACES = STEPS.map((_, k) => Math.atan2(...way(k)));
/** The one of the six that is nearest to this direction. */
export const sideOf = (face: number) =>
  FACES.reduce((a, b) => (Math.abs(turnTo(b, face)) < Math.abs(turnTo(a, face)) ? b : a));

/** Which hex is this point in? */
export function hexAt(x: number, z: number) {
  const det = ax * bz - az * bx,
    q = (x * bz - z * bx) / det,
    r = (z * ax - x * az) / det;
  let i = Math.round(q),
    j = Math.round(r);
  const k = Math.round(-q - r),
    di = Math.abs(i - q),
    dj = Math.abs(j - r),
    dk = Math.abs(k + q + r);
  if (di > dj && di > dk) i = -j - k;
  else if (dj > dk) j = -i - k;
  return keyOf(i, j);
}
export const neighbours = (h: Hex) => STEPS.map(([q, r]) => keyOf(h.q + q, h.r + r));

const known = new WeakMap<Board, Map<string, Hex>>();
/** Every hex a squad can stand in and walk to. */
export function hexes(board: Board): Map<string, Hex> {
  const had = known.get(board);
  if (had) return had;
  // Mountains can shut a corner off, so spread out over the ground from a castle's door and see what is reached.
  const { gw, gh, cost } = board,
    seen = new Uint8Array(gw * gh),
    home = board.castles[0],
    [i0, j0] = board.cell(...board.settle(home.x + 2.2, home.z)),
    todo = [j0 * gw + i0];
  seen[todo[0]] = 1;
  while (todo.length) {
    const n = todo.pop()!,
      i = n % gw;
    for (const [m, ok] of [
      [n - 1, i > 0],
      [n + 1, i < gw - 1],
      [n - gw, n >= gw],
      [n + gw, n < gw * (gh - 1)],
    ] as [number, boolean][])
      if (ok && !seen[m] && cost[m] > 0) {
        seen[m] = 1;
        todo.push(m);
      }
  }
  const out = new Map<string, Hex>(),
    far = Math.ceil((TH * 7) / HEX) + 4;
  for (let q = -far * 2; q <= far * 2; q++)
    for (let r = -far * 2; r <= far * 2; r++) {
      const x = q * ax + r * bx,
        z = q * az + r * bz,
        t = board.tileAt(x, z);
      if (!t || t.kind === 'peak') continue;
      const at = board.settle(x, z),
        [i, j] = board.cell(...at);
      if (Math.hypot(at[0] - x, at[1] - z) > 0.6 || !seen[j * gw + i]) continue;
      out.set(keyOf(q, r), { key: keyOf(q, r), q, r, x, z, at });
    }
  known.set(board, out);
  return out;
}

/** Which way a squad would be walking when it gets there. */
export function arrival(board: Board, from: Spot & { dir: number }, x: number, z: number) {
  const all: Point[] = [[from.x, from.z], ...(board.path(from.x, from.z, x, z) ?? [])];
  for (let i = all.length - 2; i >= 0; i--)
    if (Math.hypot(x - all[i][0], z - all[i][1]) > 1.2)
      return Math.atan2(x - all[i][0], z - all[i][1]);
  return from.dir;
}

/** A hex for each squad of a group, around the one that was pointed at. Nobody gets a hex that is `taken`.
 * Fighters go in front, shooters behind them, riders on the wings, as in `arrange`. */
export function muster(
  board: Board,
  taken: Set<string>,
  squads: Piece[],
  x: number,
  z: number,
  { face = null }: { face?: number | null } = {},
): Place[] {
  if (!squads.length) return [];
  const free = new Map([...hexes(board)].filter(([k]) => !taken.has(k)));
  const near = (px: number, pz: number) => {
    let best: Hex | null = null as Hex | null,
      bd = 1e9;
    for (const h of free.values()) {
      const d = (h.x - px) ** 2 + (h.z - pz) ** 2;
      if (d < bd - 1e-6) {
        bd = d;
        best = h;
      }
    }
    return best;
  };
  const goal = near(x, z);
  if (!goal) return [];
  const cx = squads.reduce((s, q) => s + q.x, 0) / squads.length,
    cz = squads.reduce((s, q) => s + q.z, 0) / squads.length;
  face = sideOf(
    face ??
      (squads.length === 1
        ? arrival(board, squads[0], ...goal.at)
        : Math.hypot(goal.x - cx, goal.z - cz) > 0.6
          ? Math.atan2(goal.x - cx, goal.z - cz)
          : squads[0].dir),
  );
  const [fx, fz] = forward(face),
    [rx, rz] = rightOf(face),
    side = (q: Piece) => (q.x - cx) * rx + (q.z - cz) * rz,
    line = (l: Piece[]) => l.sort((a, b) => side(a) - side(b) || a.id - b.id),
    front = line(squads.filter((q) => !q.u.ranged && q.type !== 'rider')),
    back = line(squads.filter((q) => q.u.ranged)),
    wings = line(squads.filter((q) => q.type === 'rider')),
    rows: Piece[][] = [];
  for (const l of [front, back]) for (let i = 0; i < l.length; i += 5) rows.push(l.slice(i, i + 5));
  if (!rows.length) rows.push([]);
  rows[0] = [...wings.slice(0, wings.length >> 1), ...rows[0], ...wings.slice(wings.length >> 1)];
  const out: Place[] = [];
  rows.forEach((row, k) => {
    // Next to a hex, across the way it faces, there is none: every other one is half a step back.
    const middle = (row.length - 1) >> 1;
    row
      .map((q, i) => ({ q, c: i - middle }))
      .sort((a, b) => Math.abs(a.c) - Math.abs(b.c))
      .forEach(({ q, c }) => {
        const s = c * HEX * Math.sqrt(0.75),
          d = (k + (c % 2 ? 0.5 : 0)) * HEX,
          h = near(goal.x + rx * s - fx * d, goal.z + rz * s - fz * d);
        if (!h) return;
        free.delete(h.key);
        const n = q.figs.length;
        out.push({ id: q.id, x: h.at[0], z: h.at[1], face, cols: Math.min(n, q.u.cols), n });
      });
  });
  return out;
}
