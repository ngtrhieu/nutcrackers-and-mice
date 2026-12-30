import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, demoBattle, newBattle } from '../src/sim/battle.ts';
import { colOf, GROUND } from '../src/sim/map.ts';

const play = (seed, each = () => {}) => {
  const b = demoBattle(seed),
    w = b.world;
  while (!w.over && w.time < 1200) {
    advance(b);
    each(w);
    w.events.length = 0;
  }
  return w;
};
const picture = (w) =>
  JSON.stringify([w.time, w.over, w.squads.map((s) => [s.id, s.cell, s.health, s.morale, s.x])]);

test('the same start gives the same battle', () => {
  assert.equal(picture(play(3)), picture(play(3)));
  assert.notEqual(picture(play(3)), picture(play(4)));
});
test('whole battles end, and the books are right at every step', () => {
  for (const seed of [11, 12, 13]) {
    const w = play(seed, (w) => {
      for (const s of w.squads) {
        assert.ok(s.health > 0 && s.health <= s.u.health * s.cap + 1e-6);
        assert.ok(s.morale <= s.u.nerve);
        assert.ok(Number.isFinite(s.x + s.z + s.face));
        assert.ok(s.cells.length >= 1 && s.cells.includes(s.cell));
        for (const c of s.cells) {
          assert.notEqual(GROUND[c], 'cliff');
          assert.ok(w.on[c].includes(s));
          if (s.mode !== 'rout')
            assert.ok(
              !w.on[c].some((q) => q.side !== s.side && q.mode !== 'rout' && q.cells.includes(c)),
            );
        }
      }
      const known = w.on.flat().length,
        due = w.squads.reduce(
          (n, s) => n + s.cells.length + (s.into !== null && !s.cells.includes(s.into) ? 1 : 0),
          0,
        );
      assert.equal(known, due);
    });
    assert.ok(w.over, `battle ${seed} has no end`);
    assert.ok(w.time > 90 && w.time < 900, `${w.time}`);
  }
});
test('the player’s battle waits for the start, then the enemy comes to its three places', () => {
  const b = newBattle({ seed: 27, side: 0 }),
    w = b.world;
  for (let i = 0; i < 40; i++) advance(b);
  assert.equal(w.time, 0);
  w.started = true;
  for (let i = 0; i < 20 * 45; i++) advance(b);
  const cols = w.mine(1).map((s) => colOf(s.cell));
  assert.ok(
    cols.some((c) => c < 13) && cols.some((c) => c > 18 && c < 30) && cols.some((c) => c > 35),
  );
});
