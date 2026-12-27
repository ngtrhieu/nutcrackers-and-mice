// Let the machine play itself, to see whether the game is fair and how long it lasts. Games are shared out between a few threads.
// usage: node tools/duel.mjs [games] [levelToys] [levelMice]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { World } from '../src/sim/world.js';
import { Commander, LEVELS } from '../src/sim/commander.js';

function play(seed, a, b) {
  const w = new World({ seed, income: [LEVELS[a].income, LEVELS[b].income] }),
    A = new Commander(w, 0, a),
    B = new Commander(w, 1, b),
    n = { trained: [{}, {}], routed: [{}, {}], powers: {}, built: {} };
  const add = (o, k) => {
    o[k] = (o[k] ?? 0) + 1;
  };
  while (!w.over && w.time < 1500) {
    A.update();
    B.update();
    w.step();
    for (const e of w.events) {
      if (e.k === 'trained') add(n.trained[e.side], e.type);
      if (e.k === 'cast') add(n.powers, e.key);
      if (e.k === 'rout') add(n.routed[e.side], e.type);
      if (e.k === 'built') add(n.built, e.what);
    }
    w.events.length = 0;
  }
  return { winner: w.over?.winner ?? 2, minutes: w.time / 60, n };
}
const merge = (into, o) => {
  for (const k in o)
    typeof o[k] === 'object' ? merge((into[k] ??= {}), o[k]) : (into[k] = (into[k] ?? 0) + o[k]);
  return into;
};

if (!isMainThread) {
  for (const g of workerData.seeds) parentPort.postMessage(play(g, workerData.a, workerData.b));
} else {
  const [games, a, b] = [40, 1, 1].map((v, i) => Number(process.argv[i + 2] ?? v)),
    threads = Math.max(1, Math.min(6, availableParallelism() >> 1)),
    out = [];
  await Promise.all(
    Array.from(
      { length: threads },
      (_, t) =>
        new Promise((ok, no) => {
          const seeds = [];
          for (let g = t; g < games; g += threads) seeds.push(g + 1);
          new Worker(new URL(import.meta.url), { workerData: { seeds, a, b } })
            .on('message', (m) => out.push(m))
            .on('error', no)
            .on('exit', ok);
        }),
    ),
  );
  const m = out.map((o) => o.minutes).sort((x, y) => x - y),
    won = (k) => out.filter((o) => o.winner === k).length,
    all = out.reduce((s, o) => merge(s, o.n), {});
  console.log(
    `${LEVELS[a].name} (toys) ${won(0)} : ${won(1)} ${LEVELS[b].name} (mice), unfinished ${won(2)}. Minutes: ${m[0].toFixed(1)} to ${m.at(-1).toFixed(1)}, middle ${m[m.length >> 1].toFixed(1)}`,
  );
  for (const k in all) console.log(' ', k, JSON.stringify(all[k]));
}
