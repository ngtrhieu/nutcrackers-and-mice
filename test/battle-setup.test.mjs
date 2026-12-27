import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, demoBattle, quickBattle, storyBattle } from '../src/sim/battle.ts';
import { CHAPTERS } from '../src/sim/chapters.ts';
import { LEVELS } from '../src/sim/commander.ts';

const played = (battle, steps = 1200) => {
  for (let i = 0; i < steps; i++) {
    advance(battle);
    battle.world.events.length = 0;
  }
  const { time, squads, sides } = battle.world;
  return JSON.stringify([time, sides, squads.map((s) => [s.id, s.type, s.x, s.z, s.figs.length])]);
};

test('a quick battle seats the opponent across the table, with their own pocket money', () => {
  for (const side of [0, 1])
    for (const [foe, L] of LEVELS.entries()) {
      const { world, minds } = quickBattle({ seed: 27, foe, side });
      assert.equal(world.seed, 27);
      assert.deepEqual(
        minds.map((m) => [m.side, m.L.key, m.spells]),
        [[1 - side, L.key, true]],
      );
      assert.equal(world.sides[side].rate, 1);
      assert.equal(world.sides[1 - side].rate, L.income);
    }
});
test('a level has the mice it asks for, and leaves the story as it was', () => {
  const before = JSON.stringify(CHAPTERS);
  for (const C of CHAPTERS) {
    const battle = storyBattle(C);
    assert.deepEqual(
      battle.minds.map((m) => [m.side, m.L.key, m.spells, m.kingAt]),
      C.passive ? [] : [[1, LEVELS[C.level].key, false, C.kingAt ?? 0]],
    );
    played(battle);
  }
  assert.equal(JSON.stringify(CHAPTERS), before);
});
test('the same start gives the same battle, whoever sets it up', () => {
  for (const start of [
    () => quickBattle({ seed: 27, foe: 2, side: 0 }),
    () => storyBattle(CHAPTERS.at(-1)),
    () => demoBattle(5),
  ])
    assert.equal(played(start()), played(start()));
});
