// The switches of the prototype in issue 19: ways to make a battle easier to take in and to control. All are off until
// somebody turns them on, in the menu or with a link (`?try=slow,cards`). Kept apart from the save, which can't change.

export interface Switches {
  /** Time runs slower while a finger or a button is down on a squad. */
  slow: boolean;
  /** Time stops while squads are selected. Never together with `slow`. */
  stop: boolean;
  /** Time stops by itself when something big happens. */
  moments: boolean;
  /** A card for each squad along the bottom edge. */
  cards: boolean;
  /** Taps add to what is selected, an order lets go of it, and dragging the ground slides the view. */
  add: boolean;
  /** Every squad shows where it is going. */
  paths: boolean;
  /** Squads are sent to hexes, up to three to a tile. */
  hexes: boolean;
  /** Squads face one of six sides. */
  facing: boolean;
  /** No spells and no candles, for either side. */
  nospells: boolean;
  /** A phone always shows the game lying on its side. */
  wide: boolean;
  /** How slow is slow, in hundredths. */
  pace: number;
}
export type Switch = Exclude<keyof Switches, 'pace'>;

export const PACES = [10, 25, 50];
export const SWITCHES: { key: Switch; name: string; text: string }[] = [
  {
    key: 'slow',
    name: 'Slow while holding a squad',
    text: 'The battle slows down while a finger is on one of your squads, and until you let go.',
  },
  {
    key: 'stop',
    name: 'Stop while choosing',
    text: 'The clock stops while a squad is selected. An order starts it again.',
  },
  {
    key: 'moments',
    name: 'Stop on big moments',
    text: 'A wave, a charge or a siege stops the clock and says so.',
  },
  {
    key: 'cards',
    name: 'Squad cards',
    text: 'A hand of cards. Tap one to choose it, or hold, slide and let go. Tap beside the cards to let go of everybody.',
  },
  {
    key: 'add',
    name: 'Select one, then add',
    text: 'Squads are chosen one by one: taps add them, a tap on the ground sends them. Dragging the ground slides the view.',
  },
  {
    key: 'paths',
    name: 'Paths for every squad',
    text: 'See where everybody is going, and where an order would lead.',
  },
  {
    key: 'hexes',
    name: 'Orders go to hexes',
    text: 'Up to three squads to a tile. The rest go to the tiles around it.',
  },
  {
    key: 'facing',
    name: 'Facing on six sides',
    text: 'See which way squads face, and choose it: tap a side after an order, or right-drag.',
  },
  {
    key: 'nospells',
    name: 'No spells',
    text: 'No candles and no magic, for you or for the other side.',
  },
  {
    key: 'wide',
    name: 'Always sideways',
    text: 'On a phone held upright, the game lies on its side.',
  },
];
const KEY = 'nutcrackers.prototype';
export const allOff = (): Switches => ({
  slow: false,
  stop: false,
  moments: false,
  cards: false,
  add: false,
  paths: false,
  hexes: false,
  facing: false,
  nospells: false,
  wide: false,
  pace: 25,
});

/** Turns one switch, and off the one it can't be on with. */
export function turn(T: Switches, key: Switch, on: boolean): Switches {
  const out = { ...T, [key]: on };
  if (on && key === 'slow') out.stop = false;
  if (on && key === 'stop') out.slow = false;
  return out;
}
/** The switches a link asks for, all others off. `all` is everything but `stop`, and `stop,all` everything but `slow`; `slow10` is slow, at 10%.
 * Null if the link doesn't say. */
export function fromTry(search: string): Switches | null {
  const said = new URLSearchParams(search).get('try');
  if (said === null) return null;
  let T = allOff();
  for (const word of said.toLowerCase().split(/[^a-z0-9]+/)) {
    const [, name, n] = /^([a-z]*)(\d*)$/.exec(word)!;
    if (name === 'all') {
      const { stop } = T;
      for (const { key } of SWITCHES) if (key !== (stop ? 'slow' : 'stop')) T = turn(T, key, true);
    }
    if (SWITCHES.some((s) => s.key === name)) T = turn(T, name as Switch, true);
    if (PACES.includes(Number(n))) T.pace = Number(n);
  }
  return T;
}
/** The player has changed a switch, so what the link asked for no longer counts when the page is opened again. */
export function forgetTry() {
  const q = new URLSearchParams(location.search);
  if (!q.has('try')) return;
  q.delete('try');
  history.replaceState(null, '', location.pathname + (String(q) && `?${q}`));
}
export function readSwitches(): Switches {
  let T = allOff();
  try {
    const was = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    for (const { key } of SWITCHES) if (was[key] === true) T = turn(T, key, true);
    if (PACES.includes(was.pace)) T.pace = was.pace;
  } catch {
    /* all off */
  }
  return T;
}
export function writeSwitches(T: Switches) {
  try {
    localStorage.setItem(KEY, JSON.stringify(T));
  } catch {
    /* private window */
  }
}
