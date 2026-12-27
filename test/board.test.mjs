import test from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../src/sim/board.ts';
import { arrange, faceAcross } from '../src/sim/arrange.ts';
import { UNITS } from '../src/sim/units.ts';

test('three hundred boards are fair, and everywhere can be reached', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const b = new Board(seed);
    assert.equal(b.tiles.length, 59);
    assert.equal(b.castles.length, 2);
    assert.equal(b.villages.length, 7);
    for (const t of b.tiles) {
      const o = b.twin(t);
      if (t.kind === 'castle') assert.equal(o.kind, 'castle');
      else assert.equal(o.kind, t.kind, `seed ${seed}`);
      assert.ok(Math.abs(o.x + t.x) < 1e-6 && Math.abs(o.z + t.z) < 1e-6);
    }
    const [h] = b.castles;
    for (const v of [...b.villages, b.castles[1]])
      assert.ok(
        b.path(h.x + 3, h.z - 2, v.x, v.z + 1.6)?.length,
        `seed ${seed}: no way to a village`,
      );
  }
});
test('the same number deals the same board', () => {
  const k = (s) => new Board(s).tiles.map((t) => t.kind + t.turn).join();
  assert.equal(k(20261225), k(20261225));
  assert.notEqual(k(1), k(2));
});
test('a line drawn from left to right faces away from you', () => {
  const f = faceAcross(5, 0);
  assert.ok(Math.cos(f) < -0.99);
});
test('fighters stand in front of shooters', () => {
  const b = new Board(1),
    s = (id, type) => ({
      id,
      type,
      u: UNITS[0][type],
      x: 0,
      z: 5,
      dir: Math.PI,
      figs: { length: UNITS[0][type].n },
    }),
    at = arrange(b, [s(1, 'shot'), s(2, 'guard'), s(3, 'rider')], 0, 0, {
      face: Math.PI,
      width: 8,
    });
  const z = Object.fromEntries(at.map((p) => [p.id, p.z]));
  assert.equal(at.length, 3);
  assert.ok(z[2] < z[1], 'guards further along than shooters');
});
