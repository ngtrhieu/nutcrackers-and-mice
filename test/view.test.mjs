// What can be said about the picture without a browser: where the camera is, how fast the clock runs, how much there is to draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera } from '../src/ui/camera.ts';
import { PACE, Tempo } from '../src/app/tempo.ts';
import { Builder } from '../src/gfx/kit.ts';
import { FIGURES } from '../src/gfx/figures.ts';
import { project } from '../src/gfx/renderer.ts';
import { GROUND, HALF_W, MIDDLE, W, height, rng, turnTo } from '../src/sim/map.ts';
import { arriving } from '../src/sim/march.ts';
import { Troops, lying } from '../src/view/troops.ts';
import { stick } from '../src/ui/compass.ts';
import { Field } from '../src/view/field.ts';
import { at, load, world } from './help.mjs';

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
  return { w: Object.assign(w, { troops }), s, spots, went, frame };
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
test('round a corner a squad keeps its shape: nobody crowds at the apex, the inside waits and the outside hurries', () => {
  const wall = [];
  for (let row = -3; row <= 20; row++) wall.push(at(row, 18));
  for (const c of wall) GROUND[c] = 'cliff';
  try {
    for (const form of ['compact', 'line', 'scattered']) {
      const { w, s, frame } = drawn(form, 3),
        figs = [...w.troops.by.get(s.id).figs],
        pace = s.u.speed * W,
        spread = () => figs.map((a) => figs.map((b) => Math.hypot(a.x - b.x, a.z - b.z)));
      // Up along the wall, round its end and down again on the other side.
      w.go(s, at(5, 21), 3);
      let shape = null,
        slow = 9,
        fast = 0,
        turned = 0;
      for (let i = 0; i < 1400 && !(shape && arriving(s)); i++) {
        const old = figs.map((f) => [f.x, f.z]),
          dir = w.troops.by.get(s.id).dir;
        frame();
        // They have fallen in after two seconds.
        if (s.trail.length < 2 || i < 80) continue;
        const now = spread();
        shape ??= now;
        turned += Math.abs(turnTo(dir, w.troops.by.get(s.id).dir));
        // A scattered squad is wider than the room beside the wall: it closes up a little there, but nobody crowds.
        const most = form === 'scattered' ? 1.2 : 0.2;
        now.forEach((l, a) =>
          l.forEach((d, b) => {
            assert.ok(Math.abs(d - shape[a][b]) < most, `${form}: ${d}, not ${shape[a][b]}`);
            assert.ok(a === b || d > 0.2, `${form}: ${d} apart`);
          }),
        );
        for (const f of figs)
          for (const c of wall)
            assert.ok(
              Math.hypot(f.x - MIDDLE[c][0], f.z - MIDDLE[c][1]) > 0.98,
              `${form}: in the wall`,
            );
        const d = Math.hypot(s.x - s.px, s.z - s.pz) || 1;
        figs.forEach((f, k) => {
          const on =
            ((f.x - old[k][0]) * (s.x - s.px) + (f.z - old[k][1]) * (s.z - s.pz)) / d / 0.05 / pace;
          slow = Math.min(slow, on);
          fast = Math.max(fast, on);
        });
      }
      assert.ok(turned > 2, `${form}: it did go round, ${turned}`);
      assert.ok(
        slow < 0.5 && slow > -0.3,
        `${form}: the inside waits, and doesn’t go back: ${slow}`,
      );
      assert.ok(fast > 1.4 && fast < 2.6, `${form}: the outside hurries, and doesn’t fly: ${fast}`);
    }
  } finally {
    for (const c of wall) GROUND[c] = 'snow';
  }
});
test('through a gap a line closes up while it walks, and opens again behind it', () => {
  const wall = [];
  for (let col = 5; col <= 24; col++) if (col !== 15) wall.push(at(-2, col), at(-3, col));
  for (const c of wall) GROUND[c] = 'cliff';
  try {
    const { w, s, frame } = drawn('line', 3),
      most = s.u.speed * W * 3.2 * 0.05;
    w.go(s, at(-9, 15), 3);
    let least = 9;
    for (let i = 0; i < 700; i++) {
      const d = frame();
      least = Math.min(least, s.cells.length);
      assert.ok(d < most, `a figure went ${d} in one step`);
    }
    assert.equal(least, 1);
    assert.equal(s.cells.length, 2);
    assert.equal(s.cell, at(-9, 15));
  } finally {
    for (const c of wall) GROUND[c] = 'snow';
  }
});
test('while a squad changes formation its figures all set off at once, each straight to its place, and are there when it is done', () => {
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
    const early = [];
    for (let i = 0; i < 59; i++) {
      most = Math.max(most, frame());
      if (i === 9) early.push(...went(start));
      if (i === 29) half = went(start);
    }
    assert.equal(s.form, from, 'the rules are not done yet');
    const whole = went(start),
      there = spots();
    for (let i = 0; i < 40; i++) most = Math.max(most, frame());
    assert.equal(s.form, to);
    assert.ok(most < 0.12, `${from} to ${to}: nobody jumps, ${most}`);
    whole.forEach((d, i) => {
      if (d > 0.3) assert.ok(early[i] > 0.02, `${from} to ${to}: nobody waits, ${early[i]}`);
      near(half[i], d, 0.2, `${from} to ${to}: nearly there at half time`);
    });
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
test('a charge that lands knocks figures over, and they get up again', () => {
  const { w, s, frame } = drawn('compact', 3),
    figs = w.troops.by.get(s.id).figs,
    down = () => figs.filter((f) => lying(f, w.time) > 0.5).length;
  frame();
  assert.equal(down(), 0);
  w.troops.knock(s.id, 0, 0.5, w.time);
  let most = 0,
    last = 0;
  for (let i = 0; i < 60; i++) {
    frame();
    most = Math.max(most, down());
    if (down()) last = i;
  }
  assert.equal(most, figs.length / 2, 'half as hard, half of them');
  assert.ok(last > 20 && last < 50, `${last}`);
  assert.equal(down(), 0);
  // Those who lie there don't slide along with a squad that sets off. They catch up later.
  w.go(s, at(-4, 15), 3);
  for (let i = 0; i < 20; i++) frame();
  w.troops.knock(s.id, 0, 1, w.time);
  for (let i = 0; i < 12; i++) frame();
  const lay = figs.map((f) => [f, f.x, f.z]);
  for (let i = 0; i < 12; i++) frame();
  for (const [f, x, z] of lay) assert.ok(Math.hypot(f.x - x, f.z - z) < 1e-6);
  for (let i = 0; i < 120; i++) frame();
  for (const f of figs) assert.ok(Math.hypot(f.x - s.x, f.z - s.z) < W, 'and are back with it');
});
test('the compass is as fast to every side, even right at the edge of the screen', () => {
  const free = [400, 400, 200, 200];
  // As far as a finger can go to the left when it came down 25 pixels from the edge.
  const near = [25, 700, 200, 200];
  assert.deepEqual(stick(-38, 0, free), [-1, 0]);
  assert.deepEqual(stick(38, 0, free), [1, 0]);
  assert.deepEqual(stick(0, -38, free), [0, -1]);
  assert.deepEqual(stick(-21, 0, near), [-1, 0]);
  assert.deepEqual(stick(38, 0, near), [1, 0]);
  assert.deepEqual(stick(5, 3, near), [0, 0], 'a tap is no push');
  const [x, y] = stick(20, 4, free);
  assert.ok(x > 0 && x < 1 && y === 0, 'nearly to the side is to the side');
});

test('when a cannon fires, its barrels point at whom it shoots at', () => {
  // Too near, so that it has to turn round and back; to the side; and behind it.
  for (const [row, col, dir] of [
    [-3, 0, 3],
    [-2, 1, 3],
    [0, 9, 3],
    [8, 0, 3],
    [-8, -5, 1],
  ]) {
    const w = world([0, 'gun', at(0, 0), { dir }], [1, 'shot', at(row, col), { dir: 0 }]),
      [gun, foe] = w.squads,
      troops = new Troops();
    load(foe, Infinity);
    load(gun, 0);
    w.attack(gun, foe.id);
    let shots = 0;
    for (let i = 0; i < 1200 && shots < 2; i++) {
      w.step();
      // The picture is a step behind.
      for (const e of w.events)
        if (e.k === 'volley' && e.id === gun.id) {
          shots++;
          for (const f of troops.by.get(gun.id).figs) {
            const off = Math.abs(turnTo(f.dir, Math.atan2(foe.x - f.x, foe.z - f.z)));
            assert.ok(off < 0.3, `${[row, col]}, shot ${shots}: ${off}`);
          }
        }
      w.events.length = 0;
      troops.update(
        w,
        1,
        0.05,
        w.time,
        () => true,
        () => {},
      );
    }
    assert.equal(shots, 2);
  }
});

test('told to go back while it walks, a squad turns round at once, wherever it is, and nobody jumps', () => {
  for (const [type, form, most] of [
    ['guard', 'compact', 1.2],
    ['guard', 'line', 1.5],
    ['guard', 'scattered', 1.5],
    ['rider', 'compact', 1.2],
    ['rider', 'line', 1.5],
    ['gun', 'compact', 2],
    ['gun', 'line', 3],
  ])
    for (let n = 0; n < 24; n++) {
      const w = world([0, type, at(5, 0), { dir: 0, form }], [1, 'guard', at(-24, 20)]),
        s = w.squads[0],
        troops = new Troops(),
        what = `${type} ${form} ${n}`,
        frame = () => {
          const old = troops.by.get(s.id)?.figs.map((f) => [f, f.x, f.z]) ?? [];
          w.step();
          w.events.length = 0;
          troops.update(
            w,
            1,
            0.05,
            w.time,
            () => true,
            () => {},
          );
          return Math.max(0, ...old.map(([f, x, z]) => Math.hypot(f.x - x, f.z - z)));
        };
      w.go(s, at(-18, 0), 0);
      for (let i = 0; i < 80 / s.u.speed + n * 2; i++) frame();
      const from = s.z,
        before = w.time;
      w.go(s, at(5, 0), 3);
      while (s.z < from + 0.1 && w.time < before + 9) {
        assert.ok(frame() < s.u.speed * W * 3 * 0.05, `${what}: nobody jumps`);
        assert.ok(from - s.z < W * 0.2, `${what}: it goes on by ${from - s.z}`);
      }
      assert.ok(w.time - before < most, `${what}: it takes ${w.time - before} s`);
    }
});
test('with a mountain in the way too: sent to its other side, riders don’t go on the old way first', () => {
  const rock = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [-1, 0],
    [-1, 1],
  ].map(([r, c]) => at(r, c));
  for (const c of rock) GROUND[c] = 'cliff';
  try {
    let rounds = 0;
    for (let n = 0; n < 30; n++) {
      // Round the far side, on the way to the left, when they are sent to the near side.
      const w = world([0, 'rider', at(-1, 3), { dir: 0 }], [1, 'guard', at(-24, 20)]),
        s = w.squads[0];
      w.go(s, at(-1, -3), 4);
      for (let i = 0; i < 10 + n * 2; i++) w.step();
      w.go(s, at(3, 0), 3);
      if (!s.about) continue;
      rounds++;
      const [x, z] = [s.x, s.z];
      let secs = 0;
      while (Math.hypot(s.x - x, s.z - z) < 0.3 && secs < 5) {
        w.step();
        secs += 0.05;
      }
      assert.ok(secs < 1.5, `${n}: ${secs}`);
    }
    assert.ok(rounds > 5, `${rounds}`);
  } finally {
    for (const c of rock) GROUND[c] = 'snow';
  }
});

test('sent back while it walks, no figure of a squad walks backwards, scattered ones neither', () => {
  for (const [type, form] of [
    ['guard', 'compact'],
    ['guard', 'line'],
    ['guard', 'scattered'],
    ['rider', 'compact'],
  ]) {
    let steps = 0,
      back = 0;
    for (let n = 0; n < 6; n++) {
      const w = world([0, type, at(5, 0), { dir: 0, form }], [1, 'guard', at(-24, 20)]),
        s = w.squads[0],
        troops = new Troops(),
        frame = () => {
          const old = troops.by.get(s.id)?.figs.map((f) => [f, f.x, f.z]) ?? [];
          w.step();
          w.events.length = 0;
          troops.update(
            w,
            1,
            0.05,
            w.time,
            () => true,
            () => {},
          );
          return old.map(([f, x, z]) => [f, f.x - x, f.z - z]);
        };
      w.go(s, at(-14, 0), 0);
      for (let i = 0; i < 80 / s.u.speed + n * 8; i++) frame();
      w.go(s, at(17, 0), 3);
      for (let i = 0; i < 160; i++)
        for (const [f, dx, dz] of frame())
          if (Math.hypot(dx, dz) > 0.03 * s.u.speed) {
            steps++;
            if (Math.abs(turnTo(f.dir, Math.atan2(dx, dz))) > 1.6) back++;
          }
    }
    assert.ok(back < steps * 0.02, `${type} ${form}: ${back} of ${steps}`);
  }
});
test('no figure walks through a mountain, whatever the squad is told, and nobody gets stuck behind one', () => {
  // A single rock, two in a row, and a ridge.
  const cliffs = [
    [0, 0],
    [0, 5],
    [1, 5],
    [-5, 1],
    [-5, 2],
    [-5, 3],
    [-6, 2],
    [-6, 3],
  ].map(([r, c]) => at(r, c));
  for (const c of cliffs) GROUND[c] = 'cliff';
  const gap = (x, z) =>
    Math.min(...cliffs.map((c) => Math.hypot(x - MIDDLE[c][0], z - MIDDLE[c][1])));
  try {
    for (const [type, form] of [
      ['guard', 'compact'],
      ['guard', 'line'],
      ['guard', 'scattered'],
      ['rider', 'compact'],
      ['rider', 'line'],
      ['gun', 'compact'],
    ]) {
      const r = rng(5),
        spot = () => {
          for (;;) {
            const c = at(Math.floor(r() * 13) - 9, Math.floor(r() * 12) - 3);
            if (GROUND[c] !== 'cliff') return c;
          }
        },
        w = world([0, type, spot(), { form }], [1, 'guard', at(-24, 20)]),
        s = w.squads[0],
        troops = new Troops(),
        what = `${type} ${form}`;
      let next = 0,
        behind = 0;
      while (w.time < 100) {
        // New orders on the way too. At the end it has the time to arrive.
        if (w.time >= next && w.time < 70) {
          w.go(s, spot(), Math.floor(r() * 6));
          next = w.time + 1 + (r() * 8) / s.u.speed;
        }
        w.step();
        w.events.length = 0;
        troops.update(
          w,
          1,
          0.05,
          w.time,
          () => true,
          () => {},
        );
        assert.ok(gap(s.x, s.z) > 1.25, `${what}: its middle is ${gap(s.x, s.z)} from a rock`);
        const { figs } = troops.by.get(s.id);
        for (const f of figs)
          assert.ok(gap(f.x, f.z) > 0.98, `${what}: a figure is ${gap(f.x, f.z)} from a rock`);
        const late = figs.some((f) => Math.hypot(f.x - f.at[0], f.z - f.at[1]) > 1.5);
        behind = late ? behind + 0.05 : 0;
        assert.ok(behind < 6, `${what}: somebody stays behind`);
      }
      for (const f of troops.by.get(s.id).figs)
        assert.ok(Math.hypot(f.x - f.at[0], f.z - f.at[1]) < 0.3, `${what}: all are there`);
    }
  } finally {
    for (const c of cliffs) GROUND[c] = 'snow';
  }
});
