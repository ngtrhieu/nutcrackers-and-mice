import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS } from '../src/sim/chapters.js';
import { play } from '../tools/chapters.mjs';
import { march, trepak, plum, read } from '../src/audio/scores.js';

for (const [i, C] of CHAPTERS.entries()) test(`chapter ${i + 1} can be won, and does not win itself`, () => { const r = [0, 1, 2, 3].map((n) => play(i, n % 2 ? 2 : 1, n)); assert.ok(r.filter((q) => q.won).length >= 2, `${C.name}: ${JSON.stringify(r)}`); assert.ok(r.every((q) => q.time > 25)); });
test('every bar of music is two beats long', () => { for (const s of [march, trepak, plum]) { assert.equal(s.tune.length, s.bass.length); assert.equal(s.tune.length % 4, 0); [...s.tune, ...s.bass].forEach(read); } });
