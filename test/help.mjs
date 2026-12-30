// What the tests of the rules share: a small battle, and running it for a while.
import { World } from '../src/sim/world.ts';
import { cellOf } from '../src/sim/map.ts';

/** Open snow on the right half of the map, between the cliffs: rows 11 to 13 are free of everything from column 20 on. */
export const at = (row, col) => cellOf(row, col);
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
