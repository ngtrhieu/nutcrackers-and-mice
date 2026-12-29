// The hexes of the board as places to stand: a few squads to a tile, each facing one of its six sides. Only used when a battle asks
// for it (`hexes` and `facing` in world.ts).
import { TW, type Board } from './board.ts';
import { forward, rightOf } from './arrange.ts';
import type { Piece, Place, Point, Spot } from './types.ts';

const TAU = Math.PI * 2;

export interface Hex extends Spot {
  /** The number of its tile. */
  key: number;
  /** Where a squad stands that has it to itself: the middle, or in front of the house or the castle. */
  at: Point;
  /** Around a house or a castle: everywhere a squad can stand. Empty on open ground. */
  ring: Point[];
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
    const stands = (dx: number, dz: number): Point | null => {
      const [x, z] = [t.x + dx, t.z + dz],
        at = board.settle(x, z),
        [i, j] = board.cell(...at);
      if (Math.hypot(at[0] - x, at[1] - z) > 0.6 || !seen[j * gw + i]) return null;
      return hexAt(board, ...at) === t.id ? at : null;
    };
    // In front of the walls if there is a way to it, or else behind them or beside them.
    const at = stands(0, d) ?? stands(0, -d) ?? stands(d, 0) ?? stands(-d, 0);
    if (!at) continue;
    const ring: Point[] = [];
    if (d)
      for (let k = 0; k < 12; k++) {
        const p = stands(Math.sin((k * TAU) / 12) * d, Math.cos((k * TAU) / 12) * d);
        if (p) ring.push(p);
      }
    out.set(t.id, { key: t.id, x: t.x, z: t.z, at, ring });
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

/** How many squads of one side fit in a hex. */
export const ROOM = 3;
const BESIDE = 1.12, // from the middle of a hex to a squad that shares it
  AHEAD = 0.85,
  ABREAST = 1.7; // and how wide its ranks may be

/** Where the squads of one hex stand, `rows` of them from front to back, each from left to right. */
function spots(board: Board, h: Hex, rows: number[], face: number): Point[] {
  const n = rows.reduce((a, b) => a + b, 0);
  if (n < 2) return [h.at];
  if (h.ring.length) {
    // Around the building, spread out from the place in front of it.
    const door = Math.atan2(h.at[0] - h.x, h.at[1] - h.z),
      left = [...h.ring];
    return (n === 2 ? [-TAU / 6, TAU / 6] : [0, -TAU / 3, TAU / 3]).map((a) => {
      if (!left.length) return h.at;
      const off = (p: Point) => Math.abs(turnTo(door + a, Math.atan2(p[0] - h.x, p[1] - h.z)));
      const best = left.reduce((p, q) => (off(q) < off(p) - 1e-6 ? q : p));
      left.splice(left.indexOf(best), 1);
      return best;
    });
  }
  const [fx, fz] = forward(face),
    [rx, rz] = rightOf(face);
  return rows.flatMap((many, k) =>
    Array.from({ length: many }, (_, i) => {
      const s = (i - (many - 1) / 2) * 2 * BESIDE,
        d = rows.length > 1 ? (k ? -AHEAD : AHEAD) : 0;
      return board.settle(h.x + rx * s + fx * d, h.z + rz * s + fz * d);
    }),
  );
}

/** A place in a hex for each squad of a group: in the one that was pointed at while there is room, and then in those around
 * it. `there` are the squads that have a hex already, by its key. They stay in it but may have to make room, and come last.
 * Fighters go in front, shooters behind them, riders on the wings, as in `arrange`. */
export function muster(
  board: Board,
  there: Map<number, Piece[]>,
  squads: Piece[],
  x: number,
  z: number,
  { face = null }: { face?: number | null } = {},
): Place[] {
  if (!squads.length) return [];
  const all = hexes(board),
    come = new Map<number, Piece[]>(),
    room = (h: Hex) => ROOM - (there.get(h.key)?.length ?? 0) - (come.get(h.key)?.length ?? 0);
  const near = (px: number, pz: number) => {
    let best: Hex | null = null as Hex | null,
      bd = 1e9;
    for (const h of all.values()) {
      const d = (h.x - px) ** 2 + (h.z - pz) ** 2;
      if (d < bd - 1e-6 && room(h) > 0) {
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
    half = wings.length >> 1;
  front.unshift(...wings.slice(0, half));
  front.push(...wings.slice(half));
  // As few hexes as will hold them, side by side, with as many fighters and as many shooters in each. Those left over go to
  // the hexes at one end if they fight, and at the other if they shoot, so that no hex gets more than it holds.
  const many = Math.ceil(squads.length / ROOM),
    middle = (many - 1) >> 1,
    deal = (l: Piece[], i: number) => {
      const upTo = (k: number) => k * Math.floor(l.length / many) + Math.min(k, l.length % many);
      return l.slice(upTo(i), upTo(i + 1));
    },
    shooters = back.reverse();
  Array.from({ length: many }, (_, i) => ({
    c: i - middle,
    team: [...deal(front, i), ...deal(shooters, many - 1 - i)],
  }))
    .sort((a, b) => Math.abs(a.c) - Math.abs(b.c))
    .forEach(({ c, team }) => {
      // Next to a hex, across the way it faces, there is none: every other one is half a step back.
      const s = c * TW * Math.sqrt(0.75),
        d = c % 2 ? TW / 2 : 0;
      for (const q of team) {
        const h = near(goal.x + rx * s - fx * d, goal.z + rz * s - fz * d);
        if (h) come.set(h.key, [...(come.get(h.key) ?? []), q]);
      }
    });
  const out: Place[] = [],
    stay: Place[] = [];
  for (const [key, team] of come) {
    const h = all.get(key)!,
      old = there.get(key) ?? [],
      across = (q: Piece) => (q.x - h.x) * rx + (q.z - h.z) * rz,
      ahead = (q: Piece) => (q.x - h.x) * fx + (q.z - h.z) * fz,
      // Whoever is there already keeps the front.
      ranks = [...old, ...team].sort(
        (a, b) =>
          Number(!!a.u.ranged) - Number(!!b.u.ranged) ||
          Number(old.includes(b)) - Number(old.includes(a)) ||
          ahead(b) - ahead(a) ||
          a.id - b.id,
      ),
      n = ranks.length,
      fight = ranks.filter((q) => !q.u.ranged).length,
      first = fight && fight < n ? fight : Math.min(n, 2),
      rows = [ranks.slice(0, first), ranks.slice(first)].filter((l) => l.length);
    for (const l of rows) l.sort((a, b) => across(a) - across(b) || a.id - b.id);
    const at = spots(
      board,
      h,
      rows.map((l) => l.length),
      face,
    );
    rows.flat().forEach((q, i) => {
      const m = q.figs.length,
        cols = Math.min(m, q.u.cols, n > 1 ? Math.floor(ABREAST / q.u.gap) + 1 : m);
      (old.includes(q) ? stay : out).push({ id: q.id, x: at[i][0], z: at[i][1], face, cols, n: m });
    });
  }
  return [...out, ...stay];
}
