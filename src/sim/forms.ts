// The three formations: which hexes a squad stands on, and what that is good for.
import { NEAR } from './map.ts';
import type { Angle, Cell, Facing, Form } from './types.ts';

export const FORMS: Form[] = ['compact', 'line', 'scattered'];
export interface FormRules {
  name: string;
  hexes: number;
  /** Seconds to turn right around. */
  turn: number;
  /** How much of the damage of a close fight gets through. */
  hurt: number;
  /** It can brace itself against a charge. */
  braces: boolean;
}
export const FORM: Record<Form, FormRules> = {
  compact: { name: 'Compact', hexes: 1, turn: 2.5, hurt: 0.8, braces: true },
  line: { name: 'Line', hexes: 2, turn: 6, hurt: 1, braces: true },
  scattered: { name: 'Scattered', hexes: 3, turn: 0.9, hurt: 1.15, braces: false },
};
/** Seconds to go from one formation to another. */
export const CHANGE = 3;

/** The neighbour on this side of a squad: 0 and 5 are in front of it, 1 and 4 beside it, 2 and 3 behind it. */
export const beside = (c: Cell, dir: Facing, k: number): Cell => NEAR[c][(k + dir) % 6];

/** The hexes of a formation around `cell`. Those that `free` refuses are left out: a squad squeezes through where there is no
 * room for all of it. It moves over as little as it can from the hexes it is on `now`. */
export function shape(
  form: Form,
  cell: Cell,
  dir: Facing,
  free: (c: Cell) => boolean,
  now: Cell[] = [],
): Cell[] {
  const ways: Cell[][] =
    form === 'compact'
      ? [[]]
      : form === 'line'
        ? [[beside(cell, dir, 1)], [beside(cell, dir, 4)]]
        : [2, 1, 3, 0, 4, 5].map((k) => [beside(cell, dir, k), beside(cell, dir, k + 1)]);
  let best: Cell[] = [],
    most = -1;
  for (const way of ways) {
    const ok = way.filter((c) => c >= 0 && free(c)),
      worth = ok.length * 10 + ok.filter((c) => now.includes(c)).length;
    if (worth > most) {
      most = worth;
      best = ok;
    }
  }
  return [cell, ...best];
}
/** From which side somebody in the hex `k` directions round from north stands to a squad that faces `dir`. */
export function angle(form: Form, dir: Facing, k: number): Angle {
  if (form === 'scattered') return 'any';
  const r = (k - dir + 6) % 6;
  return r === 0 || r === 5 ? 'front' : r === 1 || r === 4 ? 'flank' : 'rear';
}
