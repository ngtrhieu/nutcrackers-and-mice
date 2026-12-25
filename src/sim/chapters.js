// The story, after E. T. A. Hoffmann (1816): five short battles, each with its own way to win.
export const CHAPTERS = [
  { name: 'The Clock Strikes Eleven', goalText: 'Hold 3 villages for 20 seconds', level: 0, passive: true,
    story: 'Everyone has gone up to bed. Marie comes back down for one more look at the Nutcracker, and hears scratching behind the clock. Then the toys climb out of the cabinet by themselves.',
    setup: { seed: 12, layout: 0, income: [1.25, 0], sugar: [220, 0], goal: { kind: 'hold', n: 3, secs: 20 }, squads: [['guard', 'guard'], ['guard', 'guard']], allow: [['guard', 'shot'], []] } },
  { name: 'Mice in the Pantry', goalText: 'Knock down the Cheese Keep', level: 0, patience: 300,
    story: 'They have been at the sugar figures again. The Keep is only half built, and half eaten. Go now, before they finish either.',
    setup: { seed: 27, layout: 1, income: [1.4, 0.5], castleHp: [1, 0.25], squads: [['guard', 'guard', 'guard', 'shot'], ['guard', 'guard']], allow: [['guard', 'pike', 'shot', 'rider'], ['guard', 'pike', 'shot']] } },
  { name: 'The Long Retreat', goalText: 'Keep the castle standing for 5 minutes', level: 1, charge: true,
    story: 'It was a trap. The whole wainscot is alive with them, and the hussars are still in their box. Fall back to the castle and hold on. Help comes at five to twelve.',
    setup: { seed: 8, layout: 0, income: [1.35, 0], sugar: [620, 0], castleHp: [0.65, 1], goal: { kind: 'survive', secs: 300 }, owned: [[0], [1, 3, 5]], squads: [['guard', 'guard', 'pike', 'shot'], []], allow: [['guard', 'pike', 'shot', 'rider'], []],
      waves: [{ at: 12, units: ['guard', 'guard'] }, { at: 55, units: ['guard', 'shot', 'rider'] }, { at: 100, units: ['pike', 'guard', 'shot'] }, { at: 145, units: ['rider', 'rider', 'guard'] }, { at: 185, units: ['guard', 'guard', 'shot', 'gun'] }, { at: 230, units: ['rider', 'guard', 'pike', 'shot', 'gun'] }, { at: 262, units: ['guard', 'guard', 'rider'] }] } },
  { name: 'The Christmas Wood', goalText: 'Hold 4 villages for 90 seconds in all', level: 0,
    story: 'Morning would settle it, but morning is hours away. Whoever holds the lights holds the wood. Keep enough windows lit and the rest will come over to our side.',
    setup: { seed: 41, layout: 2, income: [1.3, 0.75], goal: { kind: 'hold', n: 4, secs: 90 }, squads: [['guard', 'guard', 'shot'], ['guard', 'guard', 'shot']], allow: [['guard', 'pike', 'shot', 'rider', 'gun'], ['guard', 'pike', 'shot', 'rider', 'gun']] } },
  { name: 'Seven Crowns', goalText: 'Bring down the Mouse King', level: 1, kingAt: 120,
    story: 'Midnight. He comes out himself, seven heads and seven crowns, squeaking in seven parts. The Nutcracker asks only for a sword. Marie takes off her left slipper, just in case.',
    setup: { seed: 63, layout: 3, income: [1.5, 0.65], candles: [80, 20], king: 1.25, goal: { kind: 'slay' }, castleHp: [1.35, 1], squads: [['guard', 'guard', 'shot', 'pike', 'hero'], ['guard', 'guard', 'guard', 'shot', 'hero']] } },
];
