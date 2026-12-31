// Links that people were sent. The first game had numbered boards: `?board=27&foe=1&side=0`. There is one map now and one
// opponent, so all that such a link still says is the side. It must keep opening the game: see AGENTS.md.
import type { Side } from '../sim/types.ts';

/** The side a link asks for. Null if it doesn't say. */
export function fromLink(search: string): Side | null {
  const side = new URLSearchParams(search).get('side');
  return side === '0' ? 0 : side === '1' ? 1 : null;
}
