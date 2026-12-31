import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, newBattle } from '../src/sim/battle.ts';
import { far } from '../src/sim/map.ts';

/** One pair of hands: an order every eight seconds, to a squad that has nothing to do, for the nearest enemy. */
function fight(seed, side) {
  const b = newBattle({ seed, side }),
    w = b.world;
  w.started = true;
  let next = 2;
  while (!w.over && w.time < 900) {
    if (w.time >= next) {
      next += 8;
      const s = w.mine(side).find((q) => q.mode === 'idle' && !q.order),
        foes = w.foes(side).filter((q) => q.mode !== 'rout');
      if (s && foes.length)
        w.attack(s, foes.reduce((x, y) => (far(y.cell, s.cell) < far(x.cell, s.cell) ? y : x)).id);
    }
    advance(b);
    w.events.length = 0;
  }
  return w;
}
// If this fails, make the machine easier to beat; don't loosen the test.
test('a newcomer with one pair of hands wins, on either side, in four to ten minutes', () => {
  const worlds = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => fight(100 + i, i % 2)),
    won = worlds.filter((w, i) => w.over?.winner === i % 2).length;
  assert.ok(won >= 6, `${won} of 8`);
  for (const w of worlds) assert.ok(w.time < 600, `${w.time}`);
});
