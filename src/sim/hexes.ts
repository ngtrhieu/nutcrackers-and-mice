// The hexes of the board as places to stand: one squad to a tile, facing one of its six sides. Only used when a battle asks
// for it (`hexes` and `facing` in world.ts).
import { TW, type Board } from './board.ts';
import { forward, rightOf } from './arrange.ts';
import type { Piece, Place, Point, Spot } from './types.ts';

const TAU = Math.PI * 2;

export interface Hex extends Spot {
  /** The number of its tile. */
  key: number;
  /** Where a squad stands in it: the middle, or in front of the house or the castle. */
  at: Point;
}

/** The turn from one direction to another, the short way round. */
export const turnTo = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
/** The six ways to face, as directions of the battle. */
export const FACES = [0, 1, 2, 3, 4, 5].map((k) =>
  Math.atan2(Math.cos((k * TAU) / 6), Math.sin((k * TAU) / 6)),
);
/** The one of the six that is nearest to this direction. */
export const sideOf = (face: number) =>
  FACES.reduce((a, b) => (Math.abs(turnTo(b, face)) < Math.abs(turnTo(a, face)) ? b : a));

/** Which hex is this point in? -1 beside the board. */
export const hexAt = (board: Board, x: number, z: number) => board.tileAt(x, z)?.id ?? -1;

const known = new WeakMap<Board, Map<number, Hex>>();
/** Every hex a squad can stand in and walk to. */
export function hexes(board: Board): Map<number, Hex> {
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
  const out = new Map<number, Hex>();
  for (const t of board.tiles) {
    if (t.kind === 'peak') continue;
    const d = t.kind === 'castle' ? 2.1 : t.kind === 'village' ? 1.45 : 0;
    // In front of the walls if there is a way to it, or else behind them or beside them.
    for (const [dx, dz] of [
      [0, d],
      [0, -d],
      [d, 0],
      [-d, 0],
    ]) {
      const [x, z] = [t.x + dx, t.z + dz],
        at = board.settle(x, z),
        [i, j] = board.cell(...at);
      if (Math.hypot(at[0] - x, at[1] - z) > 0.6 || !seen[j * gw + i]) continue;
      if (hexAt(board, ...at) !== t.id) continue;
      out.set(t.id, { key: t.id, x: t.x, z: t.z, at });
      break;
    }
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

const WIDE = 3; // squads side by side, before the next row
/** A hex for each squad of a group, around the one that was pointed at. Nobody gets a hex that is `taken`.
 * Fighters go in front, shooters behind them, riders on the wings, as in `arrange`. */
export function muster(
  board: Board,
  taken: Set<number>,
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
  for (const l of [front, back])
    for (let i = 0; i < l.length; i += WIDE) rows.push(l.slice(i, i + WIDE));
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
        const s = c * TW * Math.sqrt(0.75),
          d = (k + (c % 2 ? 0.5 : 0)) * TW,
          h = near(goal.x + rx * s - fx * d, goal.z + rz * s - fz * d);
        if (!h) return;
        free.delete(h.key);
        const n = q.figs.length;
        out.push({ id: q.id, x: h.at[0], z: h.at[1], face, cols: Math.min(n, q.u.cols), n });
      });
  });
  return out;
}
