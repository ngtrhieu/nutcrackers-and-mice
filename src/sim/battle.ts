// Who meets whom: the battle a player fights, or the one that goes on behind the title.
// A battle is the world and whoever the machine plays in it. Everything that runs one goes through `advance`, and it
// needs no screen: the game, a test or a server gets the same battle from the same start and the same orders.
import { Machine } from './machine.ts';
import { COLS, FRONT, GROUND, HOME, WIDE, across, cellOf, rng } from './map.ts';
import { World, lineUp } from './world.ts';
import type { Side } from './types.ts';

export interface Battle {
  world: World;
  /** The machine's players. A side without one waits for somebody's orders. */
  minds: Machine[];
}
/** The nerve of an army that fights a player, as a part of what its squads have otherwise. With all of it, one pair of hands needs more
 * than ten minutes now and then. */
const TIMID = 0.8;
/** A battle against the machine. It waits until the player has placed the squads: `world.started` begins it. */
export function newBattle({ seed, side }: { seed: number; side: Side }): Battle {
  const world = new World({ seed, started: false });
  for (const s of world.squads) {
    if (s.side === side) continue;
    s.u = { ...s.u, nerve: s.u.nerve * TIMID };
    s.morale = s.u.nerve;
  }
  return { world, minds: [new Machine(world, 1 - side)] };
}
/** The machine against itself. Both armies are dealt in the same disorder, one in the mirror of the other, so it is fair. */
export function demoBattle(seed: number): Battle {
  const rand = rng(seed),
    taken = new Set<number>(),
    toys = lineUp(0).map((p) => {
      do
        p.cell = cellOf(
          FRONT + Math.floor(rand() * HOME),
          (COLS - WIDE) / 2 + Math.floor(rand() * WIDE),
        );
      while (taken.has(p.cell) || GROUND[p.cell] === 'cliff');
      taken.add(p.cell);
      return p;
    }),
    mice = toys.map((p) => ({ ...p, side: 1, cell: across(p.cell) })),
    // Whoever comes first in the list goes first in half of the steps, so that takes turns too.
    world = new World({ seed, pieces: seed % 2 ? [...mice, ...toys] : [...toys, ...mice] });
  return { world, minds: [0, 1].map((side) => new Machine(world, side, { patience: 45 })) };
}
/** One step of a battle, DT seconds long. What happened in it is in `world.events`, for the caller to read and empty. */
export function advance({ world, minds }: Battle) {
  // They take turns at thinking first: whoever thinks last knows more.
  for (const m of world.tick % 2 ? minds : [...minds].reverse()) m.update();
  world.step();
}
