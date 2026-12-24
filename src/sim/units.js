// What is in the box. Numbers are per figure unless they say otherwise.
export const TOYS = 0, MICE = 1;
export const SIDES = [
  { name: 'The Toys', short: 'Toys', castle: 'Toy Castle', color: '#cf3527' },
  { name: 'The Mice', short: 'Mice', castle: 'Cheese Keep', color: '#6b55d8' },
];

const base = {
  guard: { n: 12, cols: 4, gap: 0.42, hp: 62, dmg: 10, cd: 1.05, range: 0.42, speed: 1.75, cost: 100, time: 9, armor: 1, nerve: 1.1 },
  pike: { n: 12, cols: 4, gap: 0.42, hp: 46, dmg: 8, cd: 1.15, range: 0.85, speed: 1.75, cost: 90, time: 8, armor: 1, nerve: 1 },
  shot: { n: 10, cols: 5, gap: 0.44, hp: 32, dmg: 13, cd: 2.7, range: 6, speed: 1.75, cost: 130, time: 11, armor: 1, nerve: 0.85, ranged: true },
  rider: { n: 6, cols: 3, gap: 0.72, hp: 105, dmg: 17, cd: 1.1, range: 0.62, speed: 3.1, cost: 170, time: 14, armor: 1, nerve: 1, big: 1, charge: 2.6 },
  gun: { n: 2, cols: 2, gap: 1.25, hp: 120, dmg: 62, cd: 5, range: 9.2, least: 2, speed: 1.15, cost: 230, time: 18, armor: 1, nerve: 0.8, ranged: true, splash: 1.05, big: 1.5, needs: 2 },
  hero: { n: 1, cols: 1, gap: 1, hp: 950, dmg: 42, cd: 0.95, range: 0.75, speed: 2.1, cost: 320, time: 24, armor: 1, nerve: 9, splash: 0.55, big: 1.4, needs: 3, one: true },
};
const kind = (key, over, name, plural, text) => ({ ...base[key], ...over, key, name, plural, text });

export const UNITS = [
  {
    guard: kind('guard', {}, 'Nutcrackers', 'nutcrackers', 'Solid sabres. Hold the line against anything.'),
    pike: kind('pike', {}, 'Gingerbread Pikes', 'gingerbread men', 'Candy-cane pikes. Three times the damage to riders.'),
    shot: kind('shot', {}, 'Tin Fusiliers', 'tin soldiers', 'Volleys from far away. Keep them behind somebody.'),
    rider: kind('rider', {}, 'Rocking Lancers', 'lancers', 'Fast, with a terrible charge. Ride down their shooters.'),
    gun: kind('gun', {}, 'Sugar-Plum Cannon', 'cannons', 'Outranges a castle and breaks its walls. Helpless up close.'),
    hero: kind('hero', {}, 'The Nutcracker Prince', 'prince', 'Friends close to him strike harder and stand firm.'),
  },
  {
    guard: kind('guard', { n: 16, hp: 46, dmg: 8.6, speed: 1.9, nerve: 1.12 }, 'Sword Mice', 'sword mice', 'Bottle-cap shields and a lot of friends.'),
    pike: kind('pike', { n: 15, cols: 5, hp: 37, dmg: 6.6, speed: 1.9, nerve: 1 }, 'Fork Mice', 'fork mice', 'Dinner forks. Three times the damage to riders.'),
    shot: kind('shot', { n: 12, cols: 6, hp: 27, dmg: 11, cd: 2.7, range: 5.8, speed: 1.9, nerve: 0.88 }, 'Match Archers', 'match archers', 'Burning matches from far away. Keep them behind somebody.'),
    rider: kind('rider', { n: 7, cols: 4, hp: 86, dmg: 15, speed: 3.35, nerve: 0.95 }, 'Rat Riders', 'rat riders', 'Fast, with a terrible charge. Ride down their shooters.'),
    gun: kind('gun', { dmg: 54, splash: 1.3, cd: 5.2, range: 8.9 }, 'Mousetrap Catapult', 'catapults', 'Outranges a castle and breaks its walls. Helpless up close.'),
    hero: kind('hero', { hp: 1050, dmg: 37, splash: 0.75, speed: 2 }, 'The Mouse King', 'king', 'Seven heads, seven crowns. Friends close to him strike harder.'),
  },
];
export const ORDER = ['guard', 'pike', 'shot', 'rider', 'gun', 'hero'];

// attacker -> defender
export const BONUS = {
  guard: { pike: 1.35 }, pike: { rider: 3, hero: 1.2 }, shot: { pike: 1.25, gun: 0.6 }, rider: { shot: 1.7, gun: 2 }, gun: {}, hero: {},
};
export const VS_WALL = { guard: 0.2, pike: 0.16, shot: 0.07, rider: 0.16, gun: 3.6, hero: 0.45 };

export const POWERS = [
  { key: 'rush', name: 'Sugar Rush', cost: 25, radius: 3.4, text: 'Your squads here march and strike half as fast again, and find their courage.', mine: true },
  { key: 'frost', name: 'Snow Flurry', cost: 30, radius: 3.6, text: 'A small blizzard. Enemies inside are slowed to a crawl.' },
  { key: 'gift', name: ['Special Delivery', 'Tunnel'], cost: 45, radius: 1.5, text: ['The sleigh flies over and drops a squad of nutcrackers.', 'A squad of sword mice comes up through the board.'] },
  { key: 'drop', name: ["Clara's Slipper", 'Gnawed String'], cost: 60, radius: 2.5, text: ['She throws it. It lands on whoever is underneath.', 'A glass bauble falls off the tree. Mind your heads.'] },
];
export const BUILDS = {
  bakery: { name: 'Bakery', cost: 150, time: 12, text: 'Bakes 2.5 more sugar a second.' },
  tower: { name: 'Watchtower', cost: 120, time: 10, text: 'Shoots at any enemy who comes near.' },
  workshop: { name: ['Workshop', 'Nest'], cost: 180, time: 14, text: 'Trains squads here too, close to the fight.' },
};
export const RULES = {
  start: 260, income: 4, village: 1.5, market: 2.8, bakery: 2.5, cap: 12, queue: 5,
  capture: 7, reach: 2.3, castleHp: 15000, castleRange: 6.8, castleDmg: 24, castleCd: 0.36, towerRange: 6, towerDmg: 15, towerCd: 1.1,
  candles: 0.8, candleKill: 0.3, candleMax: 100, mend: 2.2,
};
export const named = (v, side) => (Array.isArray(v) ? v[side] : v);
