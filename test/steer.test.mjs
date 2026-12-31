import test from 'node:test';
import assert from 'node:assert/strict';
import { turnTo } from '../src/sim/map.ts';
import { GAITS, steer } from '../src/view/steer.ts';

const walker = () => ({ x: 0, z: 0, dir: 0, v: 0, spin: 0, walks: false, going: 0 });
/** Follows a place that starts next to it and goes off at this angle, for so long. Gives every step. */
function follow(type, angle, secs, f = walker(), pace = 1) {
  const vel = [Math.sin(angle) * pace, Math.cos(angle) * pace],
    [x, z] = [f.x, f.z],
    steps = [];
  for (let t = 0.05; t < secs; t += 0.05) {
    const old = { ...f };
    steer(f, [x + vel[0] * t, z + vel[1] * t], vel, angle, pace, GAITS[type], 0.05);
    steps.push({ t, old, x: f.x - old.x, z: f.z - old.z, v: f.going, dir: f.dir });
  }
  return steps;
}
const until = (steps, ok) => steps.find(ok)?.t ?? Infinity;

test('feet are off at once, horses need a moment, cannons longer', () => {
  const [foot, horse, gun] = ['guard', 'rider', 'gun'].map((k) =>
    until(follow(k, 0, 8), (s) => s.v > 0.9),
  );
  assert.ok(foot < 0.4, `${foot}`);
  assert.ok(horse > foot * 1.5 && horse < 1.5, `${horse}`);
  assert.ok(gun > horse && gun < 2.5, `${gun}`);
});
test('whoever walks only goes where it looks', () => {
  for (const type of Object.keys(GAITS))
    for (const angle of [0.5, 1.5, -2.5, 3])
      for (const s of follow(type, angle, 8)) {
        if (!s.old.walks || s.v < 0.1) continue;
        const off = Math.abs(turnTo(s.dir, Math.atan2(s.x, s.z)));
        assert.ok(off < 0.35, `${type}: ${off}`);
      }
});
test('the faster, the harder to turn: feet turn as they run, horses in a wide bend, cannons stop first', () => {
  const bend = (type) => {
    const f = walker();
    follow(type, 0, 5, f);
    const steps = follow(type, Math.PI / 2, 8, f),
      turned = until(steps, (s) => Math.abs(turnTo(s.dir, Math.PI / 2)) < 0.2);
    // How far it still went straight on, and how slow it got.
    return {
      turned,
      on: Math.max(...steps.map((s) => s.old.z)) - steps[0].old.z,
      least: Math.min(...steps.filter((s) => s.t < turned).map((s) => s.v)),
    };
  };
  const [foot, horse, gun] = ['guard', 'rider', 'gun'].map(bend);
  assert.ok(foot.turned < 0.5 && foot.on < 0.3, JSON.stringify(foot));
  assert.ok(horse.turned > foot.turned * 1.5 && horse.on > foot.on, JSON.stringify(horse));
  assert.ok(horse.least > 0.08, 'a horse keeps walking');
  assert.ok(gun.turned > horse.turned && gun.least < 0.03, JSON.stringify(gun));
});
test('everybody catches up with their place, stops there and looks where they should', () => {
  for (const type of Object.keys(GAITS))
    for (const angle of [0, 1.2, 3]) {
      const f = walker(),
        to = [Math.sin(angle) * 4, Math.cos(angle) * 4];
      let most = 0;
      for (let t = 0; t < 14; t += 0.05) {
        steer(f, to, [0, 0], 2, 1, GAITS[type], 0.05);
        most = Math.max(most, Math.hypot(f.x, f.z));
      }
      assert.ok(Math.hypot(f.x - to[0], f.z - to[1]) < 0.05, `${type}: ${f.x} ${f.z}`);
      assert.ok(Math.abs(turnTo(f.dir, 2)) < 0.05, `${type} looks ${f.dir}`);
      assert.ok(most < 4.5, `${type}: not far past it, ${most}`);
      assert.ok(f.going < 0.01, `${type} stands still`);
    }
});
test('it walks the same on a slow phone', () => {
  for (const type of Object.keys(GAITS)) {
    const [a, b] = [1 / 60, 1 / 10].map((dt) => {
      const f = walker();
      for (let i = 0; i < 3 / dt - 1e-6; i++)
        steer(f, [2, i * dt + dt], [0, 1], 0, 1, GAITS[type], dt);
      return f;
    });
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.2, `${type}: ${a.x},${a.z} ${b.x},${b.z}`);
  }
});
