import test from 'node:test';
import assert from 'node:assert/strict';
import { affect, feel } from '../src/sim/morale.ts';
import { isEdge } from '../src/sim/map.ts';
import { at, run, world } from './help.mjs';

const ALONE = [1, 'gun', at(-11, -13)];
const one = (type = 'guard', cell = at(0, 15)) => {
  const w = world([0, type, cell], [0, 'guard', at(11, -12)], [0, 'guard', at(11, -9)], ALONE);
  w.squads[3].loaded = Infinity;
  return [w, w.squads[0]];
};
const scare = (w, s) => affect(s, 'panic', [-200, 1], w.time);

test('a squad recovers up to its healing cap, which only ever falls', () => {
  const [w, s] = one();
  w.hit(s, s.u.health * 0.25);
  run(w, 7);
  assert.equal(s.cap, 0.8);
  assert.equal(s.health, s.u.health * 0.75, 'not yet');
  run(w, 60);
  assert.ok(Math.abs(s.health - s.u.health * 0.8) < 1e-6);
  w.hit(s, s.u.health * 0.35);
  run(w, 90);
  assert.equal(s.cap, 0.5);
  assert.ok(Math.abs(s.health - s.u.health * 0.5) < 1e-6);
  assert.ok(s.morale < s.u.nerve, 'and it never forgets');
});
test('morale is never above its maximum, and a cause counts once and ends', () => {
  const [w, s] = one();
  affect(s, 'cheer', [30, 5], 0);
  assert.equal(feel(s, 0), s.u.nerve);
  affect(s, 'cheer', [0, 0], 0);
  s.causes.clear();
  affect(s, 'panic', [-8, 5], 0);
  affect(s, 'panic', [-8, 5], 0);
  assert.equal(feel(s, 1), s.u.nerve - 8);
  assert.equal(feel(s, 6), s.u.nerve);
  assert.ok(w);
});
test('it breaks at zero, runs for ten seconds at least, and can be led again', () => {
  // From the middle, or it would be over the edge by then.
  const [w, s] = one('guard', at(0, -2));
  scare(w, s);
  run(w, 1);
  assert.equal(s.mode, 'rout');
  assert.match(w.go(s, at(0, 1)), /running/);
  run(w, 8);
  assert.equal(s.mode, 'rout');
  run(w, 3);
  assert.notEqual(s.mode, 'rout');
  assert.equal(w.go(s, at(0, -2)), null);
});
test('the second time it is gone for good, over an edge', () => {
  const [w, s] = one();
  s.broken = 1;
  scare(w, s);
  const e = run(w, 60);
  assert.ok(e.some((x) => x.k === 'break' && x.lost));
  const fled = e.find((x) => x.k === 'fled');
  assert.equal(fled.id, s.id);
  assert.ok(!w.squads.includes(s));
  assert.ok(w.on.every((l) => !l.includes(s)));
  assert.ok(isEdge(s.cell));
});
test('the fall of the general is felt by everybody; the hero near them gives heart', () => {
  const [w, s] = one('hero', at(8, -11));
  const friend = w.squads[1];
  affect(friend, 'panic', [-20, 99], 0);
  run(w, 1);
  assert.equal(friend.morale, friend.u.nerve - 10);
  w.hit(s, 999);
  run(w, 5);
  assert.equal(friend.morale, friend.u.nerve - 20 - 15 - 8);
});
test('an army is beaten when two thirds are dead, gone or running', () => {
  const [w, s] = one();
  w.hit(s, 999);
  run(w, 1);
  assert.equal(w.over, null);
  w.hit(w.squads[0], 999);
  run(w, 1);
  assert.deepEqual(w.over, { winner: 1, why: 'broken' });
});
