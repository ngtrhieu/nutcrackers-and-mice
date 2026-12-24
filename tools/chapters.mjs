// Can the story be won? The machine plays the toys, as each of the three opponents would. usage: node tools/chapters.mjs [tries]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { World } from '../src/sim/world.js';
import { Commander, LEVELS } from '../src/sim/commander.js';
import { CHAPTERS } from '../src/sim/chapters.js';
import { rng } from '../src/sim/board.js';
export function play(i, level, n = 0) {
  const C = CHAPTERS[i], w = new World(structuredClone(C.setup)), foe = C.passive ? null : new Commander(w, 1, C.level, { charge: C.charge }), me = new Commander(w, 0, level); if (foe) foe.rand = rng(n * 97 + 5); me.rand = rng(n * 31 + 7);
  while (!w.over && w.time < 900) { foe?.update(); me.update(); w.step(); w.events.length = 0; } return { won: w.over?.winner === 0, time: Math.round(w.time), why: w.over?.why, lost: w.sides[0].lost, felled: w.sides[0].kills };
}
if (process.argv[1] === fileURLToPath(import.meta.url) || !isMainThread) {
  if (isMainThread) { const tries = Number(process.argv[2]) || 6; await Promise.all(CHAPTERS.map((C, i) => new Promise((ok) => new Worker(fileURLToPath(import.meta.url), { workerData: { i, tries } }).on('message', (m) => console.log(m)).on('exit', ok)))); }
  else { const { i, tries } = workerData, out = LEVELS.map((L, k) => { const r = Array.from({ length: tries }, (_, n) => play(i, k, n)), t = r.map((q) => q.time).sort((a, b) => a - b); return `${L.key} ${r.filter((q) => q.won).length}/${tries} ${t[0]}-${t.at(-1)}s`; }); parentPort.postMessage(`${i + 1} ${CHAPTERS[i].name}: ${out.join(' | ')}`); }
}
