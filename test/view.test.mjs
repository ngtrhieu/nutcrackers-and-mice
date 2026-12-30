// What can be said about the picture without a browser: where the camera is, how fast the clock runs, how much there is to draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../src/ui/camera.ts';
import { PACE, Tempo } from '../src/app/tempo.ts';
import { Builder } from '../src/gfx/kit.ts';
import { FIGURES } from '../src/gfx/figures.ts';
import { project } from '../src/gfx/renderer.ts';
import { HALF_W, MIDDLE, height, turnTo } from '../src/sim/map.ts';
import { arriving } from '../src/sim/march.ts';
import { Troops } from '../src/view/troops.ts';
import { Field } from '../src/view/field.ts';
import { at, world } from './help.mjs';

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
    near(camera({ yaw, dist: 6 }).turn({ yaw, own: 0, dist: 6 }) - yaw, Math.PI / 4, 0.01, 'near');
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
    const now = { turn: c.turn({ yaw: 0, own: 0, dist }), pitch: c.pitch({ tilt: 0, dist }) };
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
test('the player can turn the view all the way round, and gets the old one back', () => {
  for (const yaw of [0, Math.PI]) {
    const c = camera({ x: 0, z: 0, yaw, dist: 14 }),
      rest = () => (c.go({}, true), c.update(0, 1.8)),
      before = c.turn(c.now);
    c.rotate(0);
    near(c.turn(c.now), before, 1e-9, 'taking it in the hand moves nothing');
    c.rotate(2);
    rest();
    near(c.turn(c.now), before + 2, 1e-9, 'turned');
    c.zoom(4);
    rest();
    near(c.turn(c.now), before + 2, 1e-9, 'zooming doesn’t turn it any more');
    c.zoom(0.25);
    c.rotate(20);
    rest();
    c.back();
    near(
      Math.abs(c.turn(c.now) - before) % Math.PI,
      Math.abs(c.turn(c.now) - before),
      1e-9,
      'not the long way',
    );
    rest();
    near(c.turn(c.now), before, 1e-6, 'and back');
    // A new battle starts from the player's side again.
    c.rotate(1);
    c.go({ yaw }, true);
    assert.equal(c.want.own, 0);
  }
});
test('the player can tilt the view from almost level to almost straight down, near and far', () => {
  for (const dist of [6, 30, 999]) {
    const c = camera({ x: 0, z: 0, yaw: 0, dist }),
      usual = c.pitch(c.now);
    c.lower(9);
    near(c.pitch(c.want), 0.2, 1e-9, 'level');
    // No slack: it comes back as soon as the stick does.
    c.lower(-0.1);
    near(c.pitch(c.want), 0.3, 1e-9, 'and up at once');
    c.lower(-9);
    near(c.pitch(c.want), 1.45, 1e-9, 'straight down');
    assert.equal(c.want.own, 0, 'that doesn’t turn it');
    c.back();
    near(c.pitch(c.want), usual, 1e-9, 'and back');
  }
});
test('what two fingers took hold of stays under them, however they slide, spread and twist', () => {
  const c = camera({ x: 2, z: 3, yaw: 0, dist: 999 }),
    seen = (x, z) => {
      c.go({}, true);
      c.update(0, 1.8);
      const p = project(c.lens, x, c.y, z);
      // As on a screen: as many pixels to the right as down.
      return [p[0] * 1.8, -p[1]];
    },
    angle = ([ax, ay], [bx, by]) => Math.atan2(by - ay, bx - ax);
  const [a, b] = [seen(4, 2), seen(9, 2)];
  c.rotate(0.5);
  c.zoom(0.8);
  c.hold([4, c.y, 2], 0.2, -0.1);
  const [p, q] = [seen(4, 2), seen(9, 2)];
  near(p[0], 0.2 * 1.8, 1e-6, 'across');
  near(p[1], 0.1, 1e-6, 'down');
  // Clockwise, as the fingers went. Seen at a slant it isn't quite the same angle.
  near(angle(p, q) - angle(a, b), 0.5, 0.06, 'twisted');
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
/** A squad, its figures, and one frame of both. Tells how far the figure went that went furthest. */
const drawn = (form, dir = 0) => {
  const w = world([0, 'guard', at(4, 15), { form, dir }], [1, 'gun', at(-20, 0)]),
    s = w.squads[0],
    troops = new Troops(),
    spots = () => troops.by.get(s.id)?.figs.map((f) => ({ f, x: f.x, z: f.z })) ?? [],
    went = (old) => old.map(({ f, x, z }) => Math.hypot(f.x - x, f.z - z)),
    frame = () => {
      const old = spots();
      w.step();
      troops.update(
        w,
        1,
        0.05,
        w.time,
        () => true,
        () => {},
      );
      return Math.max(0, ...went(old));
    };
  for (let i = 0; i < 20; i++) frame();
  return { w, s, spots, went, frame };
};
test('at the end of a march every figure walks straight to its own place, and looks where it walks', () => {
  for (const form of ['compact', 'line', 'scattered'])
    for (const to of [at(-4, 15), at(4, 17), at(9, 19)])
      for (const dir of [0, 2, 3, 5]) {
        const { w, s, frame, spots } = drawn(form, 3),
          what = `${form} to ${to}, ${dir}`,
          ways = new Map(spots().map(({ f }) => [f, []]));
        w.go(s, to, dir);
        let aside = 0,
          all = 0;
        for (let i = 0; i < 600; i++) {
          const near = !!arriving(s);
          frame();
          for (const [f, way] of ways) {
            const old = way.at(-1);
            if (!near && !old) continue;
            way.push([f.x, f.z]);
            if (!old || !s.order) continue;
            const [x, z] = [f.x - old[0], f.z - old[1]];
            if (Math.hypot(x, z) < 0.02) continue;
            all++;
            if (Math.abs(turnTo(f.dir, Math.atan2(x, z))) > 1) aside++;
          }
        }
        assert.equal(s.cell, to);
        assert.ok(aside < all * 0.12, `${what}: ${aside} of ${all} steps aside`);
        for (const way of ways.values()) {
          const [x, z] = way.at(-1);
          let least = Infinity;
          for (const p of way) {
            const d = Math.hypot(p[0] - x, p[1] - z);
            assert.ok(d < least + 0.12, `${what}: past its place and back, ${d - least}`);
            least = Math.min(least, d);
          }
        }
      }
});
test('while a squad changes formation its figures walk there together, and are there when it is done', () => {
  for (const [from, to] of [
    ['compact', 'line'],
    ['line', 'scattered'],
    ['scattered', 'compact'],
  ]) {
    const { w, s, spots, went, frame } = drawn(from),
      start = spots();
    assert.equal(w.change(s, to), null);
    let most = 0,
      half = [];
    for (let i = 0; i < 59; i++) {
      most = Math.max(most, frame());
      if (i === 29) half = went(start);
    }
    assert.equal(s.form, from, 'the rules are not done yet');
    const whole = went(start),
      there = spots();
    for (let i = 0; i < 40; i++) most = Math.max(most, frame());
    assert.equal(s.form, to);
    assert.ok(most < 0.12, `${from} to ${to}: nobody jumps, ${most}`);
    whole.forEach((d, i) => near(half[i], d / 2, 0.12, `${from} to ${to}: halfway at half time`));
    assert.ok(Math.max(...went(there)) < 0.1, `${from} to ${to}: in place at the end`);
  }
});
test('a squad that turns goes straight to its new places, and only as far as it must', () => {
  for (const [form, dir, far] of [
    ['compact', 1, 0.8],
    ['compact', 3, 0.3],
    ['line', 1, 2.6],
    ['scattered', 3, 0.05],
  ]) {
    const { w, s, spots, went, frame } = drawn(form),
      start = spots();
    w.go(s, s.cell, dir);
    let most = 0;
    for (let i = 0; i < 160; i++) most = Math.max(most, frame());
    assert.equal(s.dir, dir);
    for (const { f } of spots())
      near(Math.cos(f.dir - s.face), 1, 0.01, `${form}: they all look there`);
    assert.ok(most < 0.12, `${form} to ${dir}: nobody jumps, ${most}`);
    assert.ok(Math.max(...went(start)) < far, `${form} to ${dir}: ${Math.max(...went(start))}`);
  }
});
test('what is laid on the snow leans the way the ground does', () => {
  const field = new Field(),
    laid = [];
  field.s = { gfx: { put: (...a) => laid.push(a) } };
  let steep = 0;
  for (let c = 0; c < MIDDLE.length; c++) {
    const [x, z] = MIDDLE[c],
      d = 0.4,
      slope = [
        (height(x + d, z) - height(x - d, z)) / (2 * d),
        (height(x, z + d) - height(x, z - d)) / (2 * d),
      ];
    if (Math.hypot(...slope) < 0.1) continue;
    steep++;
    for (const turn of [0, 1, 4]) {
      field.lay('edge', x, z, turn, 1, d, [1, 1, 1], 1);
      const [qx, qy, qz, qw] = laid.at(-1).slice(5, 9),
        // The way up, turned by it.
        up = [2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx)];
      near(-up[0] / up[1], slope[0], 0.01, 'to the side');
      near(-up[2] / up[1], slope[1], 0.01, 'to the front');
    }
  }
  assert.ok(steep > 5, 'there are slopes on the map');
});
