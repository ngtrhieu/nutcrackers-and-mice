import test from 'node:test';
import assert from 'node:assert/strict';
import { readSave, writeSave } from '../src/app/save.ts';
import { boardNumber, fromLink, toLink } from '../src/app/share.ts';

const NEW = { chapter: 0, music: 0.7, sound: 0.8, foe: 0, side: 0 };
// Stands in for the browser's storage. Without `kept`, it is a browser that has never seen the game.
const browser = (kept) => {
  const store = new Map(kept === undefined ? [] : [['nutcrackers.save', kept]]);
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  return store;
};

test('a save from the past still loads', () => {
  // Written down as the game has always kept it. If this fails, mend the game, not this line.
  browser('{"chapter":4,"music":0.25,"sound":0,"foe":2,"side":1}');
  assert.deepEqual(readSave(), { chapter: 4, music: 0.25, sound: 0, foe: 2, side: 1 });
});
test('a save goes back where it came from, in the same shape', () => {
  const store = browser();
  writeSave({ ...NEW, chapter: 3 });
  assert.deepEqual(
    [...store],
    [['nutcrackers.save', '{"chapter":3,"music":0.7,"sound":0.8,"foe":0,"side":0}']],
  );
});
test('no save, half a save, a broken one or no storage: the rest is as for a new player', () => {
  browser();
  assert.deepEqual(readSave(), NEW);
  browser('{"chapter":2}');
  assert.deepEqual(readSave(), { ...NEW, chapter: 2 });
  browser('{"chap');
  assert.deepEqual(readSave(), NEW);
  delete globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('blocked');
    },
  });
  assert.deepEqual(readSave(), NEW);
  writeSave(NEW);
  delete globalThis.localStorage;
});
test('a link says which battle, and is read back the same', () => {
  const usual = { seed: 5, foe: 1, side: 1 };
  assert.equal(toLink({ seed: 27, foe: 1, side: 0 }), '?board=27&foe=1&side=0');
  assert.deepEqual(fromLink('?board=27&foe=1&side=0', usual), { seed: 27, foe: 1, side: 0 });
  assert.deepEqual(fromLink('?board=27', usual), { seed: 27, foe: 1, side: 1 });
  assert.deepEqual(fromLink('?board=x&foe=9&side=x', usual), { seed: 1, foe: 2, side: 0 });
  assert.equal(fromLink('', usual), null);
  assert.equal(fromLink('?foe=2', usual), null);
});
test('a board number is made of whatever was typed', () => {
  assert.deepEqual(
    ['20261227', ' 12', '0', '-4', 'abc', '999999999'].map(boardNumber),
    [20261227, 12, 1, 1, 1, 99999999],
  );
});
