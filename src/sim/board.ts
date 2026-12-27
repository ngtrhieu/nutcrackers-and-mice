// The board: fifty-nine hexagonal tiles dealt fresh for every game. Whatever is dealt to one side is dealt to the
// other, turned half way round, so the board is always fair. Also here: heights, ground speed, and finding the way.

import type { Kind, Point, Rand, Tile } from './types.ts';

export const R = 2.7; // tile radius, corner to centre
export const TW = Math.sqrt(3) * R,
  TH = 1.5 * R;
export const ROWS = 7,
  CELL = 0.45;
export const HALF_W = 4.5 * TW + 0.2,
  HALF_H = 3 * TH + R + 0.2;

export function rng(seed: number): Rand {
  // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const cols = (row: number) => (row % 2 ? 9 : 8);
const at = (row: number, col: number): Point => [(col - (cols(row) - 1) / 2) * TW, (row - 3) * TH];

// 0 in the middle of a tile, 1 at its edge
export function hexNorm(dx: number, dz: number) {
  const x = Math.abs(dx),
    z = Math.abs(dz);
  return Math.max(x, x * 0.5 + z * 0.8660254) / (TW / 2);
}

export const KINDS: Kind[] = ['field', 'forest', 'hill', 'pond', 'peak', 'village', 'castle'];
export const TERRAIN: Record<Kind, { cost: number; speed: number; name: string; note?: string }> = {
  field: { cost: 1, speed: 1, name: 'Open snow' },
  forest: { cost: 1.35, speed: 0.8, name: 'Forest', note: 'Hard to hit with shots. Slows riders.' },
  hill: {
    cost: 1.2,
    speed: 0.88,
    name: 'Hill',
    note: 'Shoot further and hit harder from the top.',
  },
  pond: { cost: 0.95, speed: 1.2, name: 'Ice', note: 'Quick to cross, nowhere to hide.' },
  peak: { cost: 1, speed: 1, name: 'Mountain', note: 'No way through.' },
  village: { cost: 1, speed: 1, name: 'Village' },
  castle: { cost: 1, speed: 1, name: 'Castle' },
};

type Cell = [row: number, col: number];
// Each layout names one half; the other half is its mirror. [row, col]
const LAYOUTS: { castle: Cell; homes: Cell[]; shared: Cell[] }[] = [
  {
    castle: [5, 1],
    homes: [[3, 1]],
    shared: [
      [5, 4],
      [1, 1],
    ],
  },
  {
    castle: [5, 1],
    homes: [[4, 2]],
    shared: [
      [5, 5],
      [1, 1],
    ],
  },
  {
    castle: [4, 1],
    homes: [[5, 3]],
    shared: [
      [2, 1],
      [6, 5],
    ],
  },
  {
    castle: [5, 1],
    homes: [[3, 1]],
    shared: [
      [6, 4],
      [1, 2],
    ],
  },
];

export class Board {
  seed: number;
  tiles!: Tile[];
  index!: Map<number, Tile>;
  castles!: Tile[];
  villages!: Tile[];
  /** The tile on the other side of the board that was dealt the same. */
  twin!: (t: Tile) => Tile;
  gw!: number;
  gh!: number;
  cost!: Float32Array;
  g!: Float32Array;
  from!: Int32Array;

  constructor(seed = 1, { layout = null }: { layout?: number | null } = {}) {
    this.seed = seed;
    for (let attempt = 0; ; attempt++) {
      this.deal(rng(seed * 7919 + attempt * 104729 + 13), layout);
      this.grid();
      if (this.sound()) break;
      if (attempt > 60) {
        this.tiles.forEach((t) => {
          if (t.kind === 'peak') t.kind = 'field';
        });
        this.grid();
        break;
      }
    }
  }

  deal(rand: Rand, layout: number | null) {
    const L = LAYOUTS[layout ?? Math.floor(rand() * LAYOUTS.length)];
    this.tiles = [];
    this.index = new Map();
    for (let row = 0; row < ROWS; row++)
      for (let col = 0; col < cols(row); col++) {
        const [x, z] = at(row, col),
          t: Tile = {
            row,
            col,
            x,
            z,
            kind: 'field',
            turn: Math.floor(rand() * 6),
            id: this.tiles.length,
          };
        this.index.set(row * 16 + col, t);
        this.tiles.push(t);
      }
    const get = (r: number, c: number) => this.index.get(r * 16 + c)!,
      twin = (t: Tile) => get(6 - t.row, cols(t.row) - 1 - t.col);
    this.twin = twin;
    const home = get(...L.castle),
      far = twin(home);
    home.kind = far.kind = 'castle';
    this.castles = [home, far];
    const towns: Tile[] = [];
    const town = (t: Tile, grade: number) => {
      t.kind = 'village';
      t.grade = grade;
      towns.push(t);
    };
    for (const p of L.homes) {
      const t = get(...p);
      town(t, 1);
      town(twin(t), 1);
    }
    for (const p of L.shared) {
      const t = get(...p);
      town(t, 1);
      town(twin(t), 1);
    }
    town(get(3, 4), 2);
    this.villages = towns;
    const near = (t: Tile, u: Tile) => Math.hypot(t.x - u.x, t.z - u.z) < TW * 1.1;
    // A shuffled bag, so that every board has some of everything.
    const open = this.tiles.filter((t) => t.kind === 'field' && t.id < twin(t).id);
    const bag: Kind[] = [
      'forest',
      'forest',
      'forest',
      'forest',
      'forest',
      'forest',
      'hill',
      'hill',
      'hill',
      'hill',
      'pond',
      'pond',
      'peak',
      'peak',
      'peak',
    ];
    while (bag.length < open.length) bag.push('field');
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    open.forEach((t, i) => {
      let kind = bag[i];
      if ((near(t, home) || near(t, far)) && (kind === 'peak' || kind === 'pond')) kind = 'field';
      t.kind = kind;
      const o = twin(t);
      o.kind = kind;
      o.turn = (t.turn + 3) % 6;
    });
  }

  tileAt(x: number, z: number): Tile | null {
    const r0 = Math.round(z / TH + 3);
    let best: Tile | null = null,
      bd = 1e9;
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      if (r < 0 || r >= ROWS) continue;
      const c = Math.round(x / TW + (cols(r) - 1) / 2);
      for (let k = c - 1; k <= c + 1; k++) {
        const t = this.index.get(r * 16 + k);
        if (!t || k < 0) continue;
        const d = (t.x - x) ** 2 + (t.z - z) ** 2;
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
    }
    return best && hexNorm(x - best.x, z - best.z) <= 1.02 ? best : null;
  }
  height(x: number, z: number) {
    const t = this.tileAt(x, z);
    if (!t) return 0;
    if (t.kind === 'hill') return 1.05 * smooth(1, 0.22, hexNorm(x - t.x, z - t.z));
    if (t.kind === 'pond') return -0.05 * smooth(0.95, 0.8, hexNorm(x - t.x, z - t.z));
    return 0;
  }
  solid(x: number, z: number, pad = 0) {
    const t = this.tileAt(x, z);
    if (!t) return true;
    const dx = x - t.x,
      dz = z - t.z;
    if (t.kind === 'peak') return hexNorm(dx, dz) < 0.86 + pad * 0.3;
    if (t.kind === 'castle') return Math.hypot(dx, dz) < 1.5 + pad;
    if (t.kind === 'village') return Math.hypot(dx, dz) < 0.72 + pad;
    return false;
  }

  // ---------- finding the way ----------
  grid() {
    this.gw = Math.ceil((HALF_W * 2) / CELL);
    this.gh = Math.ceil((HALF_H * 2) / CELL);
    this.cost = new Float32Array(this.gw * this.gh);
    for (let j = 0; j < this.gh; j++)
      for (let i = 0; i < this.gw; i++) {
        const [x, z] = this.centre(i, j);
        let c = 0;
        if (!this.solid(x, z, 0.35)) {
          c = TERRAIN[this.tileAt(x, z)!.kind].cost;
          for (const [a, b] of [
            [0.5, 0],
            [-0.5, 0],
            [0, 0.5],
            [0, -0.5],
          ])
            if (!this.tileAt(x + a, z + b)) c = 0; // keep off the edge
        }
        this.cost[j * this.gw + i] = c;
      }
  }
  centre(i: number, j: number): Point {
    return [(i + 0.5) * CELL - HALF_W, (j + 0.5) * CELL - HALF_H];
  }
  cell(x: number, z: number): [i: number, j: number] {
    return [
      Math.min(this.gw - 1, Math.max(0, Math.floor((x + HALF_W) / CELL))),
      Math.min(this.gh - 1, Math.max(0, Math.floor((z + HALF_H) / CELL))),
    ];
  }
  open(x: number, z: number) {
    const [i, j] = this.cell(x, z);
    return this.cost[j * this.gw + i] > 0;
  }
  // The nearest place a squad can stand.
  settle(x: number, z: number): Point {
    if (this.open(x, z)) return [x, z];
    const [ci, cj] = this.cell(x, z);
    for (let r = 1; r < 60; r++) {
      let best: Point | null = null,
        bd = 1e9;
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (
            Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r ||
            i < 0 ||
            j < 0 ||
            i >= this.gw ||
            j >= this.gh ||
            !(this.cost[j * this.gw + i] > 0)
          )
            continue;
          const [px, pz] = this.centre(i, j),
            d = (px - x) ** 2 + (pz - z) ** 2;
          if (d < bd) {
            bd = d;
            best = [px, pz];
          }
        }
      if (best) return best;
    }
    return [x, z];
  }
  clear(ax: number, az: number, bx: number, bz: number) {
    // may one walk straight there, without paying more for it?
    const d = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(d / (CELL * 0.5));
    let most = 0;
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0,
        [i, j] = this.cell(ax + (bx - ax) * t, az + (bz - az) * t),
        c = this.cost[j * this.gw + i];
      if (!(c > 0)) return 0;
      most = Math.max(most, c);
    }
    return most;
  }
  path(ax: number, az: number, bx: number, bz: number): Point[] | null {
    [ax, az] = this.settle(ax, az);
    [bx, bz] = this.settle(bx, bz);
    const straight = this.clear(ax, az, bx, bz);
    if (straight && straight <= 1.05) return [[bx, bz]];
    const { gw, gh, cost } = this,
      N = gw * gh,
      [si, sj] = this.cell(ax, az),
      [ti, tj] = this.cell(bx, bz),
      S = sj * gw + si,
      T = tj * gw + ti;
    this.g ??= new Float32Array(N);
    this.from ??= new Int32Array(N);
    this.g.fill(1e9);
    const { g, from } = this;
    const heap: [cost: number, cell: number][] = [],
      push = (f: number, n: number) => {
        let i = heap.length;
        heap.push([f, n]);
        while (i) {
          const p = (i - 1) >> 1;
          if (heap[p][0] <= heap[i][0]) break;
          [heap[p], heap[i]] = [heap[i], heap[p]];
          i = p;
        }
      };
    const pop = () => {
      const top = heap[0],
        last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[c], heap[i]] = [heap[i], heap[c]];
          i = c;
        }
      }
      return top;
    };
    const guess = (n: number) => {
      const dx = Math.abs((n % gw) - ti),
        dz = Math.abs(((n / gw) | 0) - tj);
      return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 0.95;
    };
    g[S] = 0;
    from[S] = -1;
    push(guess(S), S);
    let found = false;
    while (heap.length) {
      const [f, n] = pop();
      if (n === T) {
        found = true;
        break;
      }
      if (f > g[n] + guess(n) + 1e-3) continue;
      const i = n % gw,
        j = (n / gw) | 0;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const x = i + di,
            y = j + dj;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const m = y * gw + x,
            c = cost[m];
          if (!(c > 0)) continue;
          if (di && dj && !(cost[j * gw + x] > 0 && cost[y * gw + i] > 0)) continue;
          const ng = g[n] + c * (di && dj ? 1.414 : 1);
          if (ng < g[m] - 1e-4) {
            g[m] = ng;
            from[m] = n;
            push(ng + guess(m), m);
          }
        }
    }
    if (!found) return null;
    const cells: Point[] = [];
    for (let n = T; n !== -1; n = from[n]) cells.push(this.centre(n % gw, (n / gw) | 0));
    cells.reverse();
    cells[0] = [ax, az];
    cells[cells.length - 1] = [bx, bz];
    // Pull the string tight, but never through costlier ground than the path itself took.
    const out: Point[] = [];
    let k = 0;
    while (k < cells.length - 1) {
      let far = k + 1,
        worst = 0;
      for (let m = k + 1; m < cells.length; m++) {
        const [i, j] = this.cell(...cells[m]);
        worst = Math.max(worst, cost[j * gw + i]);
        const c = this.clear(...cells[k], ...cells[m]);
        if (c && c <= worst + 0.01) far = m;
        else if (m > k + 30) break;
      }
      out.push(cells[far]);
      k = far;
    }
    return out;
  }
  sound() {
    // can everybody get everywhere, without going too far round?
    const [a, b] = this.castles,
      p = this.path(a.x + 2.2, a.z, b.x - 2.2, b.z);
    if (!p) return false;
    return (
      this.villages.every((v) => this.path(a.x + 2.2, a.z, v.x + 1.6, v.z)) &&
      this.path(a.x + 2.2, a.z, a.x - 1.9, a.z) !== null
    );
  }
}
