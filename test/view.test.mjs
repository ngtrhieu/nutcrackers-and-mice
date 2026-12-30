// What can be said about the picture without a browser: where the camera is, how fast the clock runs, how much there is to draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../src/ui/camera.ts';
import { PACE, Tempo } from '../src/app/tempo.ts';
import { Builder } from '../src/gfx/kit.ts';
import { FIGURES } from '../src/gfx/figures.ts';
import { project } from '../src/gfx/renderer.ts';
import { HALF_W } from '../src/sim/map.ts';

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);
/** A camera on a phone, at rest. */
const camera = (o, aspect = 1.8) => {
  const c = new Camera();
  c.update(0, aspect);
  c.go(o, true);
  c.update(0, aspect);
  return c;
};

test('near, it stands where the half past four is on a clock; furthest away, at six', () => {
  for (const yaw of [0, Math.PI]) {
    near(camera({ yaw, dist: 6 }).turn({ yaw, dist: 6 }) - yaw, Math.PI / 4, 0.01, 'near');
    const c = camera({ yaw, dist: 999 });
    near(c.turn(c.now) - yaw, 0, 0.01, 'far');
  }
  // Half past four is to the right of the player and towards them.
  const [x, , z] = camera({ x: 0, z: 0, yaw: 0, dist: 6 }).lens.pos;
  assert.ok(x > 1 && z > 1);
});
test('on its way out it only ever turns back and rises, and never looks straight down', () => {
  const c = camera({});
  let last;
  for (let dist = 6; dist <= c.furthest; dist++) {
    const now = { turn: c.turn({ yaw: 0, dist }), pitch: c.pitch({ tilt: 0, dist }) };
    if (last) assert.ok(now.turn <= last.turn && now.pitch >= last.pitch, `at ${dist}`);
    last = now;
  }
  assert.ok(last.pitch > 1.1 && last.pitch < 1.35);
});
test('two thirds of the width of the board can be seen at most, on any wide screen', () => {
  for (const aspect of [1.5, 1.78, 2.17]) {
    const { lens } = camera({ x: 0, z: 0, dist: 999 }, aspect),
      half = lens.tan[0] * lens.dist;
    near(half / HALF_W, 2 / 3, 0.01, `at ${aspect}`);
  }
});
test('zooming keeps the snow under the finger where it is, though the view swings', () => {
  const c = camera({ x: 3, z: 5, yaw: 0, dist: 40 }),
    spot = [9, -2],
    where = () => project(c.lens, spot[0], c.y, spot[1]);
  const before = where();
  for (const k of [0.8, 0.6, 0.7, 1.9]) {
    c.zoom(k, spot);
    c.go({}, true);
    c.update(0, 1.8);
    near(where()[0], before[0], 1e-3, 'across');
    near(where()[1], before[1], 1e-3, 'up');
  }
});
test('time runs slowly while a squad is held or the whole board is looked at', () => {
  const table = { hold: false, high: false },
    t = new Tempo({ holding: () => table.hold, surveying: () => table.high }),
    run = () => {
      for (let i = 0; i < 60; i++) t.update(1 / 60);
      return t.factor;
    };
  assert.equal(run(), 1);
  table.high = true;
  assert.equal(run(), PACE);
  table.high = false;
  assert.equal(run(), 1);
  table.hold = true;
  assert.equal(run(), PACE);
});
test('from far away every figure is drawn with far fewer corners, and as tall as before', () => {
  for (const [name, fn] of Object.entries(FIGURES)) {
    const [all, few] = [0, 0.075].map((coarse) => {
      const b = new Builder(coarse);
      fn(b);
      let tall = 0;
      for (let i = 1; i < b.d.length; i += 12) tall = Math.max(tall, b.d[i]);
      return { n: b.d.length, tall };
    });
    assert.ok(few.n < all.n * 0.6, `${name}: ${few.n} of ${all.n}`);
    near(few.tall, all.tall, 0.07, name);
  }
});
