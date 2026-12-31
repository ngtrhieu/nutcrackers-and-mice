// What the tests of the rules share: a small battle, and running it for a while.
import { World } from '../src/sim/world.ts';
import { cellOf, COLS, GROUND, ROWS } from '../src/sim/map.ts';

// The rules are tried on open snow, so that the map can be drawn anew without moving every squad in the tests. A test that needs
// cliffs or woods puts them there itself.
GROUND.fill('snow');
/** A hex, counted from the middle of the map. */
export const at = (row, col) => cellOf((ROWS - 1) / 2 + row, (COLS - 1) / 2 + col);
export const world = (...pieces) =>
  new World({ pieces: pieces.map(([side, type, cell, more]) => ({ side, type, cell, ...more })) });
export function run(w, secs, until = () => false) {
  const events = [],
    end = w.time + secs;
  // The clock stands still once a battle is over.
  while (w.time < end && !w.over && !until(w)) {
    w.step();
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}
/** The whole squad can shoot from this time on. */
export const load = (s, time) => {
  for (const m of s.men) m.loaded = time;
};
