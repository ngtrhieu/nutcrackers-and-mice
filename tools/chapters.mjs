// Can the story be won? The machine plays the toys, as each of the three opponents would. usage: node tools/chapters.mjs [tries] [people]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { World } from '../src/sim/world.ts';
import { Commander, LEVELS } from '../src/sim/commander.ts';
import { CHAPTERS } from '../src/sim/chapters.ts';
import { rng } from '../src/sim/board.ts';
// A person has one pair of hands: one thing every few seconds, and one squad at a time.
export class Person {
  constructor(world, { every = 8, repeat = false, lazy = false } = {}) {
    this.w = world;
    this.lazy = lazy; // never trains anybody
    this.every = every;
    this.repeat = repeat;
    this.next = 3;
    this.turn = 0;
  }
  update() {
    const { w } = this;
    if (w.time < this.next || w.over) return;
    this.next = w.time + this.every;
    const side = 0,
      can = (t) => !w.cannot(side, t);
    if (this.lazy) {
      /* nothing to buy */
    } else if (this.repeat) {
      if (!this.set) {
        this.set = true;
        for (const t of ['guard', 'shot'])
          if (!w.sides[0].allow || w.sides[0].allow.includes(t)) w.repeat(side, t, true);
        return;
      }
    } else if (this.turn++ % 2) {
      const t = ['guard', 'shot', 'guard', 'pike'][(this.turn >> 1) % 4];
      if (can(t)) w.train(side, t);
      return;
    }
    const all = w.mine(side).filter((s) => s.mode !== 'rout');
    if (!all.length) return;
    const x = all.reduce((n, s) => n + s.x, 0) / all.length,
      z = all.reduce((n, s) => n + s.z, 0) / all.length,
      near = (l) =>
        [...l].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0],
      G = w.goal,
      busy = (s) => s.mode === 'fight' || s.mode === 'shoot',
      // The next squad that isn't on its way there yet, nearest first. Whoever fights is left alone.
      send = (o, at) => {
        const there = (s) => {
          const q = s.next.at(-1) ?? s.order;
          if (o.kind === 'attack')
            return q?.kind === 'attack' && (o.castle ? !!q.castle : q.target === o.target);
          const [px, pz] = q?.kind === 'go' ? [q.x, q.z] : q ? [1e9, 1e9] : [s.x, s.z];
          return Math.hypot(px - o.x, pz - o.z) < 6;
        };
        const s = all
          .filter((s) => !busy(s) && !there(s))
          .sort(
            (a, b) =>
              Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z) ||
              a.id - b.id,
          )[0];
        if (s) w.order(side, [s.id], o);
      };
    if (G.kind === 'survive') {
      const c = w.castles[0];
      send({ kind: 'go', x: c.x + 3, z: c.z - 1.5 }, c);
      return;
    }
    const v = near(
        w.villages.filter((q) => q.owner !== side && (!G.which || G.which.includes(q.id))),
      ),
      king = w.foes(side).find((s) => s.type === 'hero');
    if (v && w.held(side) < (G.kind === 'hold' ? G.n + 1 : 3))
      send({ kind: 'go', x: v.x, z: v.z + 1.4 }, v);
    else if (G.kind === 'slay' && king) send({ kind: 'attack', target: king.id }, king);
    else if (G.kind !== 'hold') send({ kind: 'attack', castle: true }, w.castles[1]);
    else {
      const t = near(
        w.villages.filter(
          (q) => q.owner === side && w.foes(side).some((s) => Math.hypot(s.x - q.x, s.z - q.z) < 6),
        ),
      );
      if (t) send({ kind: 'go', x: t.x, z: t.z + 1.4 }, t);
    }
  }
}
export function play(i, level, n = 0) {
  const C = CHAPTERS[i],
    w = new World(structuredClone(C.setup)),
    foe = C.passive
      ? null
      : new Commander(w, 1, C.level, {
          charge: C.charge,
          patience: C.patience,
          kingAt: C.kingAt,
          spells: false,
        }),
    me =
      typeof level === 'number'
        ? new Commander(w, 0, level, { spells: false })
        : new Person(w, level);
  // As the game leads the player's squads.
  w.hexes[0] = true;
  w.spells = false;
  for (const s of w.mine(0)) w.stand(s);
  if (foe) foe.rand = rng(n * 97 + 5);
  me.rand = rng(n * 31 + 7);
  while (!w.over && w.time < 900) {
    foe?.update();
    me.update();
    w.step();
    w.events.length = 0;
  }
  return {
    won: w.over?.winner === 0,
    time: Math.round(w.time),
    why: w.over?.why,
    lost: w.sides[0].lost,
    felled: w.sides[0].kills,
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url) || !isMainThread) {
  if (isMainThread) {
    const tries = Number(process.argv[2]) || 6;
    await Promise.all(
      CHAPTERS.map(
        (C, i) =>
          new Promise((ok) =>
            new Worker(fileURLToPath(import.meta.url), {
              workerData: { i, tries, people: process.argv[3] === 'people' },
            })
              .on('message', (m) => console.log(m))
              .on('exit', ok),
          ),
      ),
    );
  } else {
    const { i, tries, people } = workerData,
      out = [
        ...(people ? [] : LEVELS.map((L, k) => [L.key, k])),
        ['person', { every: 8 }],
        ['person+repeat', { every: 8, repeat: true }],
        ['slow+repeat', { every: 14, repeat: true }],
        ['never trains', { every: 8, lazy: true }],
      ].map(([key, k]) => {
        const r = Array.from({ length: tries }, (_, n) => play(i, k, n)),
          t = r.map((q) => q.time).sort((a, b) => a - b);
        return `${key} ${r.filter((q) => q.won).length}/${tries} ${t[0]}-${t.at(-1)}s`;
      });
    parentPort.postMessage(`${i + 1} ${CHAPTERS[i].name}: ${out.join(' | ')}`);
  }
}
