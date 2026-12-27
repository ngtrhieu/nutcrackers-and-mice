// Where each squad of a group should stand. The same sum is done for the ghosts you see while dragging and for the
// order that follows, so what you see is what you get. Fighters go in front, shooters behind them, riders on the wings.

import type { Board } from './board.ts';
import type { Piece, Place, Point, Stats } from './types.ts';

export const wide = (u: Stats, cols: number, n: number) => (Math.min(cols, n) - 1) * u.gap + 0.5;
export const deep = (u: Stats, cols: number, n: number) => (Math.ceil(n / cols) - 1) * u.gap + 0.5;
export const forward = (a: number): Point => [Math.sin(a), Math.cos(a)];
export const rightOf = (a: number): Point => [-Math.cos(a), Math.sin(a)];
export const faceAcross = (dx: number, dz: number) => Math.atan2(dz, -dx); // stand along this line, looking across it

// Figure i of n, in ranks of `cols`: sideways and forwards from the middle of the squad.
export function slot(i: number, n: number, cols: number, gap: number): Point {
  const rows = Math.ceil(n / cols),
    row = Math.floor(i / cols),
    inRow = row === rows - 1 ? n - row * cols : cols;
  return [((i % cols) - (inRow - 1) / 2) * gap, ((rows - 1) / 2 - row) * gap];
}

export function arrange(
  board: Board,
  squads: Piece[],
  x: number,
  z: number,
  { face = null, width = 0 }: { face?: number | null; width?: number } = {},
): Place[] {
  if (!squads.length) return [];
  const cx = squads.reduce((s, q) => s + q.x, 0) / squads.length,
    cz = squads.reduce((s, q) => s + q.z, 0) / squads.length;
  if (face === null)
    face = Math.hypot(x - cx, z - cz) > 0.6 ? Math.atan2(x - cx, z - cz) : squads[0].dir;
  const [fx, fz] = forward(face),
    [rx, rz] = rightOf(face);
  const side = (q: Piece) => (q.x - cx) * rx + (q.z - cz) * rz;
  const front = squads.filter((q) => !q.u.ranged && q.type !== 'rider'),
    back = squads.filter((q) => q.u.ranged),
    wings = squads.filter((q) => q.type === 'rider').sort((a, b) => side(a) - side(b));
  const rows: Piece[][] = [];
  for (const list of [front, back]) {
    list.sort((a, b) => side(a) - side(b));
    const per = list.length > 5 ? Math.ceil(list.length / Math.ceil(list.length / 4)) : 5;
    for (let i = 0; i < list.length; i += per) rows.push(list.slice(i, i + per));
  }
  if (!rows.length) rows.push([]);
  rows[0] = [...wings.slice(0, wings.length >> 1), ...rows[0], ...wings.slice(wings.length >> 1)];
  const out: Place[] = [];
  let depth = 0;
  rows.forEach((row, k) => {
    const share = width && row.length ? (width - 0.45 * (row.length - 1)) / row.length : 0;
    const cols = row.map((q) => {
      const n = q.figs.length;
      return share
        ? Math.max(Math.min(2, n), Math.min(n, Math.round((share - 0.5) / q.u.gap) + 1))
        : Math.min(n, q.u.cols);
    });
    const w = row.map((q, i) => wide(q.u, cols[i], q.figs.length)),
      total = w.reduce((s, v) => s + v, 0) + 0.45 * Math.max(0, row.length - 1);
    const d = Math.max(0, ...row.map((q, i) => deep(q.u, cols[i], q.figs.length)));
    if (k) depth += d / 2 + 0.55;
    let at = -total / 2;
    row.forEach((q, i) => {
      const s = at + w[i] / 2;
      at += w[i] + 0.45;
      const [px, pz] = board.settle(x + rx * s - fx * depth, z + rz * s - fz * depth);
      out.push({ id: q.id, x: px, z: pz, face, cols: cols[i], n: q.figs.length });
    });
    depth += d / 2;
  });
  return out;
}
