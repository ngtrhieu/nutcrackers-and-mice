// Links to a board. They have already been sent to people, so what they say can't change: see AGENTS.md.
import type { Quick } from '../sim/battle.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const newBoard = () => Math.floor(Math.random() * 9000) + 1000,
  /** A board number, from whatever somebody typed. */
  boardNumber = (text: string) => clamp(parseInt(text, 10) || 1, 1, 99999999);

/** The part of the address after the page. */
export const toLink = ({ seed, foe, side }: Partial<Quick>) =>
  `?board=${seed}&foe=${foe}&side=${side}`;
/** The battle a link asks for. What it leaves out is as `usual`. Null if it isn't a link to a board. */
export function fromLink(search: string, usual: Quick): Quick | null {
  const q = new URLSearchParams(search);
  if (!q.has('board')) return null;
  const pick = { ...usual, seed: boardNumber(q.get('board')!) };
  if (q.has('foe')) pick.foe = clamp(parseInt(q.get('foe')!, 10) || 0, 0, 2);
  if (q.has('side')) pick.side = q.get('side') === '1' ? 1 : 0;
  return pick;
}
