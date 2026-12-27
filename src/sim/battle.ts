// Who meets whom, and on what terms: a level of the story, a quick battle, or the one that plays behind the title.
// A battle is the world and whoever the machine plays in it. Everything that runs one goes through `advance`, and it
// needs no screen: the game, a test or a server gets the same battle from the same start and the same orders.
import { Commander, LEVELS } from './commander.ts';
import type { Chapter, Side } from './types.ts';
import { World } from './world.ts';

export interface Battle {
  world: World;
  /** The machine's players. A side without one waits for somebody's orders. */
  minds: Commander[];
}
/** A quick battle in three numbers. They are what a shared link carries: see AGENTS.md. */
export interface Quick {
  seed: number;
  /** Which of the LEVELS sits across the table. */
  foe: number;
  /** The side the player is on. */
  side: Side;
}

export function quickBattle({ seed, foe, side }: Quick): Battle {
  const { income } = LEVELS[foe],
    world = new World({ seed, income: side ? [income, 1] : [1, income] });
  return { world, minds: [new Commander(world, 1 - side, foe)] };
}
/** The player always has the toys here. */
export function storyBattle(C: Chapter): Battle {
  const world = new World(structuredClone(C.setup)),
    { charge, patience, kingAt } = C;
  return {
    world,
    minds: C.passive
      ? []
      : [new Commander(world, 1, C.level, { charge, patience, kingAt, spells: false })],
  };
}
/** The machine against itself. */
export function demoBattle(seed: number): Battle {
  const world = new World({
    seed,
    sugar: [900, 900],
    squads: [
      ['guard', 'shot', 'pike', 'rider'],
      ['guard', 'shot', 'guard', 'rider'],
    ],
  });
  return { world, minds: [0, 1].map((side) => new Commander(world, side, 1, { charge: true })) };
}

/** One step of a battle, DT seconds long. What happened in it is in `world.events`, for the caller to read and empty. */
export function advance({ world, minds }: Battle) {
  for (const m of minds) m.update();
  world.step();
}
