// What is in the box. The numbers are for a whole squad.
import type { Side, Unit, UnitKey } from './types.ts';

export const TOYS = 0,
  MICE = 1;
export const SIDES = [
  { name: 'The Toys', short: 'Toys', color: '#cf3527' },
  { name: 'The Mice', short: 'Mice', color: '#6b55d8' },
];

const FOOT = { gains: 0.1, turns: 1, bends: 1.6, aims: 0, steps: true, sorts: 1 },
  /** They need a run-up to their speed, and slow down for bends. */
  HORSE = { gains: 0.8, turns: 0.75, bends: 1.2, aims: 0, steps: false, sorts: 2.8 },
  /** They only roll straight ahead. For anything else they stop and turn. */
  WHEEL = { gains: 1.5, turns: 1.4, bends: 0.8, aims: 0.4, steps: false, sorts: 5.5 };
const BASE: Record<UnitKey, Omit<Unit, 'key' | 'name' | 'plural' | 'text'>> = {
  guard: {
    figures: 12,
    health: 110,
    strike: 0.29,
    every: 1.6,
    speed: 0.55,
    moves: FOOT,
    nerve: 60,
    charge: 0.3,
    impact: 1.5,
    leave: 2,
  },
  pike: {
    figures: 12,
    health: 100,
    strike: 0.23,
    every: 1.8,
    speed: 0.52,
    moves: FOOT,
    nerve: 55,
    charge: 0.15,
    impact: 1,
    leave: 2,
  },
  shot: {
    figures: 10,
    health: 75,
    strike: 0.12,
    every: 2,
    speed: 0.55,
    moves: FOOT,
    nerve: 40,
    charge: 0,
    impact: 0,
    leave: 2,
    shoots: { range: 6, least: 0, every: 4, flies: 10, damage: 1.1 },
  },
  rider: {
    figures: 6,
    health: 90,
    strike: 0.26,
    every: 1.4,
    speed: 1.1,
    moves: HORSE,
    nerve: 50,
    charge: 1,
    impact: 4.5,
    leave: 0.5,
  },
  gun: {
    figures: 2,
    health: 70,
    strike: 0.08,
    every: 2,
    speed: 0.35,
    moves: WHEEL,
    nerve: 35,
    charge: 0,
    impact: 0,
    leave: null,
    shoots: { range: 16, least: 5, every: 8, flies: 5, damage: 1.1, wide: true },
  },
  hero: {
    figures: 1,
    health: 140,
    strike: 0.41,
    every: 1.2,
    speed: 0.65,
    moves: FOOT,
    nerve: 100,
    charge: 0.4,
    impact: 2.5,
    leave: 2,
  },
};
const WORDS: Record<UnitKey, [name: string, plural: string, text: string][]> = {
  guard: [
    ['Nutcrackers', 'nutcrackers', 'Solid sabres. They hold the front.'],
    ['Sword Mice', 'sword mice', 'Bottle-cap shields. They hold the front.'],
  ],
  pike: [
    ['Gingerbread Pikes', 'gingerbread men', 'Candy-cane pikes. They stop riders.'],
    ['Fork Mice', 'fork mice', 'Dinner forks. They stop riders.'],
  ],
  shot: [
    ['Tin Fusiliers', 'tin soldiers', 'Volleys over everybody’s heads. Keep them out of a fight.'],
    ['Match Archers', 'match archers', 'Burning matches. Keep them out of a fight.'],
  ],
  rider: [
    ['Rocking Lancers', 'lancers', 'They charge, pull back and charge again.'],
    ['Rat Riders', 'rat riders', 'They charge, pull back and charge again.'],
  ],
  gun: [
    [
      'Sugar-Plum Cannon',
      'cannons',
      'Reaches half the map. Good against a crowd that stands still.',
    ],
    [
      'Mousetrap Catapult',
      'catapults',
      'Reaches half the map. Good against a crowd that stands still.',
    ],
  ],
  hero: [
    ['The Nutcracker Prince', 'prince', 'Friends close to him stand firm.'],
    ['The Mouse King', 'king', 'Seven heads. Friends close to him stand firm.'],
  ],
};
export const ORDER: UnitKey[] = ['guard', 'pike', 'shot', 'rider', 'gun', 'hero'];
// Both sides are alike for now. What sets them apart comes later.
export const UNITS = [TOYS, MICE].map(
  (side) =>
    Object.fromEntries(
      ORDER.map((key) => {
        const [name, plural, text] = WORDS[key][side];
        return [key, { ...BASE[key], key, name, plural, text }];
      }),
    ) as Record<UnitKey, Unit>,
);
/** An army, from left to right as it is dealt. How big armies are is decided here and nowhere else. */
export const ARMY: UnitKey[] = [
  'rider',
  'pike',
  'guard',
  'hero',
  'guard',
  'pike',
  'rider',
  'shot',
  'gun',
  'shot',
  'gun',
  'shot',
];

/** Who strikes whom harder in a close fight. */
export const BONUS: Record<UnitKey, Partial<Record<UnitKey, number>>> = {
  guard: { pike: 1.25 },
  pike: { rider: 2.4 },
  shot: {},
  rider: { shot: 1.6, gun: 1.8 },
  gun: {},
  hero: {},
};
export const nameOf = (type: UnitKey, side: Side) => UNITS[side][type].name;
