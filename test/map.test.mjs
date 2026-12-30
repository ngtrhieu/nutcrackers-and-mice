import test from 'node:test';
import assert from 'node:assert/strict';
import { angle, FORMS, shape } from '../src/sim/forms.ts';
import {
  across,
  cellAt,
  COUNT,
  far,
  GROUND,
  height,
  isHome,
  MIDDLE,
  NEAR,
  way,
  within,
} from '../src/sim/map.ts';
import { lineUp } from '../src/sim/world.ts';

test('every hex is found again from its middle, and knows its neighbours', () => {
  for (let c = 0; c < COUNT; c++) {
    assert.equal(cellAt(...MIDDLE[c]), c);
    NEAR[c].forEach((n, k) => {
      if (n < 0) return;
      assert.equal(far(c, n), 1);
      assert.equal(NEAR[n][(k + 3) % 6], c, 'and back again');
    });
  }
  assert.equal(cellAt(99, 0), -1);
});
test('the map is the same for both sides', () => {
  for (let c = 0; c < COUNT; c++) {
    assert.equal(GROUND[c], GROUND[across(c)]);
    assert.ok(Math.abs(height(...MIDDLE[c]) - height(...MIDDLE[across(c)])) < 0.02);
  }
  assert.deepEqual(
    lineUp(1)
      .map((p) => `${p.type} ${p.cell}`)
      .sort(),
    lineUp(0)
      .map((p) => `${p.type} ${across(p.cell)}`)
      .sort(),
  );
  for (const side of [0, 1]) for (const p of lineUp(side)) assert.ok(isHome(p.cell, side));
});
test('one can walk from everywhere to everywhere, around the cliffs', () => {
  const open = [...GROUND.keys()].filter((c) => GROUND[c] !== 'cliff');
  for (const to of open) {
    const p = way(
      open[0],
      (c) => (GROUND[c] === 'cliff' ? Infinity : 1),
      (c) => c === to,
    );
    assert.ok(p && p.every((c) => GROUND[c] !== 'cliff'), `no way to ${to}`);
  }
});
test('the nearest hexes come first', () => {
  const d = within(387, 3, 0).map((c) => far(387, c));
  assert.equal(d.length, 37);
  assert.deepEqual(
    d,
    [...d].sort((a, b) => a - b),
  );
});
test('formations take 1, 2 and 3 hexes that touch, and squeeze where there is no room', () => {
  const sizes = FORMS.map((f) => {
    const cells = shape(f, 400, 3, () => true);
    for (const a of cells) for (const b of cells) assert.ok(far(a, b) <= 1);
    return cells.length;
  });
  assert.deepEqual(sizes, [1, 2, 3]);
  assert.deepEqual(
    shape('scattered', 400, 3, () => false),
    [400],
  );
});
test('two neighbours are in front, two beside and two behind; scattered has no sides', () => {
  for (let dir = 0; dir < 6; dir++) {
    const sides = [0, 1, 2, 3, 4, 5].map((k) => angle('compact', dir, k)).sort();
    assert.deepEqual(sides, ['flank', 'flank', 'front', 'front', 'rear', 'rear']);
  }
  assert.equal(angle('scattered', 0, 3), 'any');
});
