// The machine's player. It is simple on purpose: three groups walk to the three places worth holding, and stay there. Squads fight
// by themselves whoever comes next to them. Riders look for shooters to ride down, and whoever is shot at goes for the shooter.
import { ROWS, cellOf, far } from './map.ts';
import { shaken } from './morale.ts';
import type { Cell, Rand, Side, Squad, UnitKey } from './types.ts';
import type { World } from './world.ts';

/** Where each group goes, as the toys see it: rows up from the middle of the map, and columns from the left. */
const GROUPS: { name: string; takes: UnitKey[]; at: [row: number, col: number][] }[] = [
  {
    name: 'hill',
    takes: ['guard', 'hero', 'pike', 'shot', 'gun', 'gun'],
    at: [
      [1, 23],
      [2, 24],
      [1, 25],
      [3, 23],
      [8, 22],
      [8, 26],
    ],
  },
  {
    name: 'woods',
    takes: ['pike', 'shot', 'rider'],
    at: [
      [2, 6],
      [4, 6],
      [5, 9],
    ],
  },
  {
    name: 'open',
    takes: ['guard', 'shot', 'rider'],
    at: [
      [2, 41],
      [4, 42],
      [4, 39],
    ],
  },
];
const THINK = 0.7, // seconds between two looks at the map
  SIGHT = 9, // hexes a rider looks for prey
  ANGRY = 8; // and that anybody goes to get at a shooter

export class Machine {
  w: World;
  side: Side;
  rand: Rand;
  next = 0;
  /** After this many seconds it stops waiting and comes. Infinity: never. */
  patience: number;
  posts = new Map<number, Cell>();

  constructor(world: World, side: Side, { patience = Infinity }: { patience?: number } = {}) {
    this.w = world;
    this.side = side;
    this.rand = world.rand;
    this.patience = patience;
  }
  /** Who goes where. */
  start() {
    // Which of the two sides gets the swords and which the pikes is different every time.
    const mine = this.w.mine(this.side),
      other = this.rand() < 0.5,
      swap = (t: UnitKey): UnitKey =>
        other && t === 'pike' ? 'guard' : other && t === 'guard' ? 'pike' : t,
      middle = (ROWS - 1) / 2;
    for (const { takes, at } of GROUPS)
      takes.forEach((type, i) => {
        const [up, col] = at[i],
          cell = cellOf(this.side ? middle - up : middle + up, col),
          left = mine.filter((s) => s.type === swap(type) && !this.posts.has(s.id));
        // The one that is nearest, so that they don't all walk across each other.
        const s = left.sort((a, b) => far(a.cell, cell) - far(b.cell, cell))[0];
        if (!s) return;
        this.posts.set(s.id, cell);
        this.w.go(s, cell, this.side ? 0 : 3);
      });
  }
  update() {
    const { w } = this;
    if (!w.started || w.over || w.time < this.next) return;
    if (!this.next) this.start();
    this.next = w.time + THINK * (0.8 + this.rand() * 0.4);
    for (const s of w.mine(this.side)) if (s.mode !== 'rout' && !s.foe) this.lead(s);
  }
  lead(s: Squad) {
    const { w } = this,
      post = this.posts.get(s.id);
    if (s.order?.kind === 'attack') return;
    if (s.type === 'rider' && !shaken(s)) {
      const prey = this.prey(s);
      if (prey) return void w.attack(s, prey.id);
    }
    if (s.order) return;
    if (!s.u.shoots && s.shotBy) {
      const q = w.byId.get(s.shotBy);
      s.shotBy = 0;
      if (q && q.mode !== 'rout' && w.time - s.hurt < 6 && w.apart(s, q) <= ANGRY)
        return void w.attack(s, q.id);
    }
    if (w.time > this.patience && s.type !== 'gun') {
      const q = w.threat(s, 99);
      if (q) return void w.attack(s, q.id);
    }
    if (post !== undefined && far(s.cell, post) > 3 && !shaken(s)) w.go(s, post);
  }
  /** Shooters that can be got at, or somebody who is busy with a friend. */
  prey(s: Squad) {
    const { w } = this;
    let best: Squad | null = null,
      worth = 0;
    for (const q of w.foes(this.side)) {
      if (q.mode === 'rout' || q.type === 'pike') continue;
      const d = w.apart(s, q);
      if (d > SIGHT) continue;
      const v = (q.u.shoots ? 10 : q.foe && q.foe !== s.id ? 7 : 0) - d * 0.5;
      if (v > worth) {
        worth = v;
        best = q;
      }
    }
    return best;
  }
}
