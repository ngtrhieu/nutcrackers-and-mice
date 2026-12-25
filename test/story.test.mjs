import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS } from '../src/sim/chapters.js';
import { play } from '../tools/chapters.mjs';
import { march, trepak, plum, read } from '../src/audio/scores.js';

for (const [i, C] of CHAPTERS.entries()) test(`chapter ${i + 1} can be won, and does not win itself`, () => { const r = [0, 1, 2, 3].map((n) => play(i, n % 2 ? 2 : 1, n)); assert.ok(r.filter((q) => q.won).length >= 2, `${C.name}: ${JSON.stringify(r)}`); assert.ok(r.every((q) => q.time > 25)); });
for (const i of [0, 1, 2, 3, 4]) test(`chapter ${i + 1} does not need fast hands: one order every eight seconds will do`, () => { const r = [0, 1, 2, 3].map((n) => play(i, { every: 8, repeat: true }, n)), n = r.filter((q) => q.won).length; assert.ok(n >= [4, 4, 4, 3, 2][i], `${n} of 4: ${JSON.stringify(r)}`); });
test('every bar of music is two beats long', () => { for (const s of [march, trepak, plum]) { assert.equal(s.tune.length, s.bass.length); assert.equal(s.tune.length % 4, 0); [...s.tune, ...s.bass].forEach(read); } });
