// The story, after E. T. A. Hoffmann (1816). The first three levels teach, the fourth asks whether it was learnt, and then the war starts.
// `show` is what is on the table by the end of a level, `first` what is there at the start: the lesson brings out the rest.
import type { Chapter, Side, TableItem } from './types.ts';
import type { World } from './world.ts';

export const ALL: TableItem[] = [
  'map',
  'sugar',
  'cards',
  'second',
  'loop',
  'castles',
  'shops',
  'magic',
];
const TAUGHT = ALL.filter((k) => k !== 'magic' && k !== 'shops');
export const CHAPTERS: Chapter[] = [
  {
    name: 'The Clock Strikes Eleven',
    tag: 'Move, fight, take a village',
    goalText: 'Take the village',
    level: 0,
    passive: true,
    lesson: 'steps',
    first: [],
    show: [],
    look: { x: -4.6, z: 6.4, dist: 19 },
    won: 'You can move, fight and take a village. That is most of a war.',
    story:
      'Everyone has gone up to bed. Marie comes back down for one more look at the Nutcracker, and hears scratching behind the clock. Then the toys climb out of the cabinet by themselves.',
    setup: {
      seed: 33,
      layout: 0,
      income: [0, 0],
      sugar: [0, 0],
      goal: { kind: 'hold', n: 1, secs: 2, which: [2], only: true },
      squads: [[], []],
      pieces: [
        [0, 'guard', -11.4, 5.6],
        [0, 'guard', -10.2, 8],
        [1, 'guard', -1.3, 4.3, 9],
      ],
      allow: [[], []],
    },
  },
  {
    name: 'The Sugar Bowl',
    tag: 'Sugar, and what it buys',
    goalText: 'Hold 3 villages',
    level: 0,
    passive: true,
    lesson: 'sugar',
    first: ['map'],
    show: ['map', 'sugar', 'cards', 'second', 'loop'],
    won: 'Villages make sugar, sugar makes squads, and the loop does the asking.',
    story:
      'Two squads will not be enough. But there is sugar in every house on the board, and the toy box is deeper than it looks.',
    setup: {
      seed: 12,
      layout: 0,
      income: [0.75, 0], // less than the castle can spend, or sugar piles up and villages stop mattering
      sugar: [60, 0],
      goal: { kind: 'hold', n: 3, secs: 2, only: true },
      owned: [[], [1, 3, 4, 5, 6]],
      squads: [['guard', 'guard'], []],
      pieces: [
        [1, 'guard', -1.8, -0.6, 13],
        [1, 'guard', 0.4, -2.2, 13],
        [1, 'guard', 1.8, 0.8, 13],
        [1, 'guard', -13, -6.4],
        [1, 'guard', -12, -8.4],
        [1, 'guard', 0.8, -6.2],
        [1, 'guard', -1.4, -6.4],
        [1, 'guard', 12.4, 6.6],
        [1, 'guard', 12.6, 1.4],
      ],
      allow: [['guard', 'shot'], []],
    },
  },
  {
    name: 'Mice in the Pantry',
    tag: 'Knock down their Keep',
    goalText: 'Knock down the Cheese Keep',
    level: 0,
    passive: true,
    lesson: 'keep',
    first: TAUGHT.filter((k) => k !== 'castles'),
    show: TAUGHT,
    won: 'That is how every battle ends: one castle standing.',
    story:
      'They have been at the sugar figures again. The Keep is only half built, and half eaten. Go now, before they finish either.',
    setup: {
      seed: 25,
      layout: 1,
      goal: { kind: 'castle', only: true },
      income: [1.5, 0],
      castleHp: [1, 0.2],
      squads: [
        ['guard', 'guard', 'shot'],
        ['guard', 'shot'],
      ],
      owned: [[0], [1]],
      allow: [['guard', 'shot'], []],
      waves: [{ at: 40, units: ['guard', 'guard'], raid: true }],
    },
  },
  {
    name: 'On Your Own',
    tag: 'Skill check',
    goalText: 'Knock down the Cheese Keep',
    level: 0,
    patience: 200,
    check: true,
    show: TAUGHT,
    won: 'Nobody told you how, that time.',
    story:
      'The Nutcracker hands you his hat and says nothing at all. The mice have a bowl of sugar too now, and they have been watching how you do it.',
    setup: {
      seed: 6,
      layout: 2,
      income: [1.2, 0.5],
      castleHp: [1, 0.2],
      squads: [
        ['guard', 'guard', 'shot'],
        ['guard', 'guard', 'shot'],
      ],
      allow: [
        ['guard', 'shot'],
        ['guard', 'shot'],
      ],
    },
  },
  {
    name: 'The Long Retreat',
    tag: 'Hold out',
    goalText: 'Keep the castle standing for 5 minutes',
    level: 1,
    charge: true,
    lesson: 'pikes',
    show: TAUGHT,
    story:
      'It was a trap. The whole wainscot is alive with them, and the hussars are still in their box. Fall back to the castle and hold on. Help comes at five to twelve.',
    setup: {
      seed: 8,
      layout: 0,
      income: [1.35, 0],
      sugar: [620, 0],
      castleHp: [0.65, 1],
      goal: { kind: 'survive', secs: 300 },
      owned: [[0], [1, 3, 5]],
      squads: [['guard', 'guard', 'pike', 'shot'], []],
      allow: [['guard', 'pike', 'shot', 'rider'], []],
      waves: [
        { at: 12, units: ['guard', 'guard'] },
        { at: 55, units: ['guard', 'shot', 'rider'] },
        { at: 100, units: ['pike', 'guard', 'shot'] },
        { at: 145, units: ['rider', 'rider', 'guard'] },
        { at: 185, units: ['guard', 'guard', 'shot', 'gun'] },
        { at: 230, units: ['rider', 'guard', 'pike', 'shot', 'gun'] },
        { at: 262, units: ['guard', 'guard', 'rider'] },
      ],
    },
  },
  {
    name: 'The Christmas Wood',
    tag: 'Hold the lights',
    goalText: 'Hold 4 villages for 90 seconds in all',
    level: 0,
    lesson: 'shops',
    show: [...TAUGHT, 'shops'],
    story:
      'Morning would settle it, but morning is hours away. Whoever holds the lights holds the wood. Keep enough windows lit and the rest will come over to our side.',
    setup: {
      seed: 41,
      layout: 2,
      income: [1.3, 0.75],
      goal: { kind: 'hold', n: 4, secs: 90 },
      squads: [
        ['guard', 'guard', 'shot'],
        ['guard', 'guard', 'shot'],
      ],
      allow: [
        ['guard', 'pike', 'shot', 'rider', 'gun'],
        ['guard', 'pike', 'shot', 'rider', 'gun'],
      ],
    },
  },
  {
    name: 'Seven Crowns',
    tag: 'The Mouse King',
    goalText: 'Bring down the Mouse King',
    level: 1,
    kingAt: 120,
    show: [...TAUGHT, 'shops'],
    story:
      'Midnight. He comes out himself, seven heads and seven crowns, squeaking in seven parts. The Nutcracker asks only for a sword. Marie takes off her left slipper, just in case.',
    setup: {
      seed: 63,
      layout: 3,
      income: [1.5, 0.65],
      king: 1.25,
      goal: { kind: 'slay' },
      castleHp: [1.35, 1],
      squads: [
        ['guard', 'guard', 'shot', 'pike', 'hero'],
        ['guard', 'guard', 'guard', 'shot', 'hero'],
      ],
    },
  },
];
// After losing the skill check twice: the one thing that would have helped most.
export function advice(w: World, side: Side = 0) {
  const S = w.sides[side],
    squads = S.trained,
    mins = w.time / 60,
    lands = S.held / Math.max(1, w.time);
  if (lands < 1.5) return 'You held few villages. Take two early: they pay for everything else.';
  if (squads < mins * 2.5)
    return 'Your castle stood idle. Set a loop on both cards at the very start.';
  if (S.lost > S.kills)
    return 'Your squads fought a few at a time. Wait for six, then go together.';
  return 'You had the army for it. Take everybody to the Keep, and mend at home when they break.';
}
