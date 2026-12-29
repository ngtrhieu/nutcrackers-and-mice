// Turns the state of the battle into things standing on a table. Nothing here changes who wins.
import { rng, hexNorm, R as TILE, TW } from '../sim/board.ts';
import { POWERS } from '../sim/units.ts';
import { slot, forward, rightOf } from '../sim/arrange.ts';
import { MOTION } from '../gfx/figures.ts';
import { LAMPS } from '../gfx/scenery.ts';
import { rgb, type Vec3 } from '../gfx/kit.ts';
import type { Mood, Renderer, Scene } from '../gfx/renderer.ts';
import type { Fig, Happening, Place, Point, PowerKey, Side, Tile, Unit } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Plan } from '../ui/plan.ts';
import { turnTo } from '../sim/hexes.ts';
import { Field } from './field.ts';

const TAU = Math.PI * 2,
  X = Math.random,
  clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const TINT = [rgb('#d83a2a'), rgb('#7558ea')],
  NONE: Vec3 = [0.55, 0.55, 0.6],
  GOLD: Vec3 = [1, 0.72, 0.25],
  WARM: Vec3 = [1, 0.6, 0.26];
type Quat = [number, number, number, number];
const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const about = (x: number, y: number, z: number, a: number): Quat => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const pop = (t: number) => (t <= 0 ? 0 : t > 1.2 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(12 * t));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function mood(n: number): Mood {
  // from candle-lit evening to moonlit midnight
  const m = (a: Vec3, b: Vec3) => a.map((v, i) => lerp(v, b[i], n)) as Vec3;
  return {
    night: 0.8 + 0.2 * n,
    sun: m([-0.62, 0.8, 0.42], [-0.35, 0.85, -0.45]),
    sunCol: m([0.44, 0.35, 0.37], [0.21, 0.31, 0.6]),
    ambS: m([0.058, 0.11, 0.315], [0.052, 0.092, 0.285]),
    ambG: m([0.1, 0.07, 0.09], [0.08, 0.07, 0.11]),
    room: m([0.045, 0.026, 0.02], [0.018, 0.014, 0.022]),
  };
}

/** Something small in the air. `glow` ones light up instead of being lit. */
interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  drag: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  col: Vec3;
  a: number;
  glow: number;
}
/** A figure falling over, and then lying there for a while. */
interface Fallen {
  key: string;
  side: Side;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  ax: number;
  az: number;
  a: number;
  w: number;
  down: boolean;
  /** The turn it comes to rest at. */
  to?: number;
  life: number;
  big: number;
}
interface Flash {
  x: number;
  z: number;
  r: number;
  k: number;
  life: number;
  max: number;
  col: Vec3;
}
interface Ping {
  x: number;
  z: number;
  t: number;
  kind: 'go' | 'attack' | 'no';
}
interface Prop {
  mesh: string;
  x: number;
  y: number;
  z: number;
  s: number;
  turn: number;
  when: number;
  tree: boolean;
}
interface Spell {
  key: PowerKey;
  side: Side;
  x: number;
  z: number;
  born: number;
  at: number;
  id: number;
  did?: boolean;
}
interface Shard {
  key: 'shard';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  born: number;
  at?: undefined;
  spin: Vec3;
  w: number;
  s: number;
  turn?: number;
}
/** Where a squad would stand if the player let go now. */
type Ghost = Place & { u: Unit; col?: Vec3 };
type Circle = { x: number; z: number; r: number; col: Vec3 };

/** The switches that put marks on the snow. */

export class Stage {
  gfx: Renderer;
  world!: World;
  time: number;
  parts: Puff[];
  fallen: Fallen[];
  lights: Flash[];
  acts: (Spell | Shard)[];
  pings: Ping[];
  props!: Prop[];
  shake: number;
  /** The squads the player has chosen, by id. */
  select: Set<number>;
  hover: number;
  ghosts: Ghost[];
  /** Where a spell would land. */
  aim: Circle | null;
  ring?: Circle | null;
  /** A line on the snow: from, to, and a colour if it isn't gold. */
  drag?: [number, number, number, number, Vec3?] | null;
  trailTick: number;
  towns: Float32Array;
  townBy: Float32Array;
  night: number;
  you: Side;
  flakes: number[][];
  start!: number;
  done!: number;
  dealt!: number;
  winner?: Side;
  go!: number;
  snowfall?: number;
  quiet?: boolean;
  byFig?: Map<number, Fig>;
  pop?: { id: number; t: number };
  landed?: (tile: Tile) => void;
  /** The marks on the snow. */
  field: Field;
  plan: Plan | null;
  /** How far between two steps of the battle the picture is. */
  alpha: number;
  words?: (o: { x: number; y: number; z: number; text: string; col: string }) => void;

  constructor(gfx: Renderer) {
    this.gfx = gfx;
    this.time = 0;
    this.parts = [];
    this.fallen = [];
    this.lights = [];
    this.acts = [];
    this.pings = [];
    this.shake = 0;
    this.select = new Set();
    this.hover = 0;
    this.ghosts = [];
    this.aim = null;
    this.trailTick = 0;
    this.towns = new Float32Array(28).fill(-999);
    this.townBy = new Float32Array(21);
    this.night = 0;
    this.you = 0;
    this.field = new Field();
    this.plan = null;
    this.alpha = 1;
    this.flakes = [...Array(520)].map(() => [
      X() * 58 - 29,
      X() * 14,
      X() * 44 - 22,
      0.5 + X() * 0.8,
      X() * 6,
    ]);
  }

  open(world: World, { deal = true } = {}) {
    // lay out a new board
    this.world = world;
    this.parts = [];
    this.fallen = [];
    this.lights = [];
    this.acts = [];
    this.pings = [];
    this.select.clear();
    this.ghosts = [];
    this.aim = null;
    this.gfx.clearTrail();
    this.field.open();
    this.plan = null;
    this.start = deal ? this.time : this.time - 99;
    this.done = 0;
    const b = world.board,
      r = rng(world.seed + 4),
      order = [...b.tiles].sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
    order.forEach((t, i) => {
      t.when = 0.1 + i * 0.045;
    });
    this.props = [];
    for (const t of b.tiles) {
      const put = (mesh: string, x: number, z: number, s: number, turn: number, late = 0) =>
        this.props.push({
          mesh,
          x: t.x + x,
          z: t.z + z,
          y: b.height(t.x + x, t.z + z),
          s,
          turn,
          when: t.when! + 0.75 + late,
          tree: mesh.startsWith('tree'),
        });
      if (t.kind === 'forest') {
        const at: Point[] = [];
        for (let k = 0; k < 90 && at.length < 9; k++) {
          const x = (r() - 0.5) * TW,
            z = (r() - 0.5) * TILE * 2;
          if (hexNorm(x, z) > 0.86 || at.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.02))
            continue;
          at.push([x, z]);
          put(`tree${Math.floor(r() * 4)}`, x, z, 0.85 + r() * 0.35, r() * TAU, at.length * 0.05);
        }
      }
      if (t.kind === 'peak') put(`peak${Math.floor(r() * 3)}`, 0, 0, 0.98, r() * TAU);
      if (t.kind === 'field') {
        const a = r() * TAU,
          d = TILE * 0.62,
          x = Math.sin(a) * d,
          z = Math.cos(a) * d,
          k = r();
        if (k < 0.3) put('rocks', x, z, 0.8 + r() * 0.5, r() * 6);
        else if (k < 0.5) put(`tree${Math.floor(r() * 2)}`, x, z, 0.8, r() * 6);
        else if (k < 0.6) put('snowman', x, z, 0.85, a + Math.PI);
        else if (k < 0.7) put('parcel', x, z, 1, r() * 6);
        else if (k < 0.78) put('signpost', x, z, 0.85, r() * 6);
      }
      if (t.kind === 'hill' && r() < 0.6) {
        const a = r() * TAU;
        put(`tree${Math.floor(r() * 3)}`, Math.sin(a) * 2, Math.cos(a) * 2, 0.75, r() * 6);
      }
      if (t.kind === 'pond')
        for (let i = 0; i < 2; i++) {
          const a = r() * TAU;
          put('rocks', Math.sin(a) * 2.15, Math.cos(a) * 2.15, 0.55, r() * 6);
        }
      if (t.kind === 'village')
        for (let i = 0; i < 2; i++) {
          const a = 2.2 + i * 1.7 + r();
          put(
            i ? 'signpost' : `tree${r() < 0.5 ? 0 : 4}`,
            Math.sin(a) * 1.95,
            Math.cos(a) * 1.95,
            0.72,
            a,
          );
        }
    }
    this.dealt = order.at(-1)!.when! + 1.5;
  }
  get dealing() {
    return this.time - this.start < this.dealt;
  }
  hurry() {
    this.start = Math.min(this.start, this.time - this.dealt);
  }

  // ---------- little things in the air ----------
  puff(x: number, y: number, z: number, o: Partial<Puff> = {}) {
    if (this.parts.length > 2600) return;
    this.parts.push({
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      g: 0,
      drag: 0.8,
      life: 1,
      size: 0.2,
      grow: 0,
      col: [1, 1, 1],
      a: 0.5,
      glow: 0,
      ...o,
      max: o.life ?? 1,
    });
  }
  spray(
    x: number,
    y: number,
    z: number,
    n: number,
    {
      speed = 1.6,
      up = 1.4,
      col = [0.95, 0.97, 1],
      size = 0.07,
      life = 0.8,
      g = -5,
      a = 0.8,
      glow = 0,
      grow = 0,
      r = 0.1,
    }: Partial<Pick<Puff, 'col' | 'size' | 'life' | 'g' | 'a' | 'glow' | 'grow'>> & {
      speed?: number;
      up?: number;
      r?: number;
    } = {},
  ) {
    for (let i = 0; i < n; i++) {
      const t = X() * TAU,
        s = speed * (0.3 + X() * 0.7);
      this.puff(x + Math.cos(t) * r, y, z + Math.sin(t) * r, {
        vx: Math.cos(t) * s,
        vy: up * (0.3 + X()),
        vz: Math.sin(t) * s,
        g,
        life: life * (0.6 + X() * 0.6),
        size: size * (0.6 + X() * 0.8),
        col,
        a,
        glow,
        grow,
      });
    }
  }
  smoke(x: number, y: number, z: number, n: number, dir: number | null = null, s = 1) {
    for (let i = 0; i < n; i++) {
      const v = 0.5 + X() * 1.6;
      this.puff(x, y, z, {
        vx: (dir === null ? (X() - 0.5) * 1.4 : Math.sin(dir) * v) * s + (X() - 0.5) * 0.3,
        vy: 0.2 + X() * 0.5,
        vz: (dir === null ? (X() - 0.5) * 1.4 : Math.cos(dir) * v) * s + (X() - 0.5) * 0.3,
        g: 0.12,
        drag: 2.2,
        life: 1.3 + X() * 1.1,
        size: 0.16 * s,
        grow: 0.45 * s,
        col: [0.82, 0.84, 0.9],
        a: 0.34,
      });
    }
  }
  light(x: number, z: number, r: number, k: number, life: number, col = WARM) {
    this.lights.push({ x, z, r, k, life, max: life, col });
  }
  ping(x: number, z: number, kind: Ping['kind']) {
    this.pings.push({ x, z, t: 0, kind });
  }
  say(x: number, y: number, z: number, text: string, col: string) {
    this.words?.({ x, y, z, text, col });
  }

  on(e: Happening) {
    const h = (x: number, z: number) => this.world.board.height(x, z);
    if (e.k === 'die') {
      const blast = e.force > 1,
        key = e.type + e.side;
      if (this.fallen.length > 170) this.fallen.shift();
      const big = MOTION[key].wheel ? 1 : 0;
      this.fallen.push({
        key,
        side: e.side,
        x: e.x,
        y: h(e.x, e.z),
        z: e.z,
        vx: e.dx * (0.7 + e.force * 1.7) + (X() - 0.5) * 0.6,
        vy: 1.3 + e.force * 1.7 * (0.7 + X() * 0.5),
        vz: e.dz * (0.7 + e.force * 1.7) + (X() - 0.5) * 0.6,
        yaw: e.dir,
        ax: e.dz,
        az: -e.dx,
        a: 0,
        w: blast ? 7 + X() * 7 : 4 + X() * 2,
        down: false,
        life: 7 + X() * 3,
        big,
      });
      this.spray(e.x, h(e.x, e.z) + 0.15, e.z, 7, { speed: 1 });
    } else if (e.k === 'hit') {
      const f = this.byFig?.get(e.id);
      if (f?.v) f.v.flash = 0.7;
      if (X() < 0.6)
        this.spray(
          e.x,
          h(e.x, e.z) + 0.35,
          e.z,
          3,
          e.shot
            ? { speed: 0.8, size: 0.05 }
            : { col: [3, 2.1, 0.8], glow: 1, a: 0, size: 0.045, life: 0.3, speed: 1.8, g: -2 },
        );
    } else if (e.k === 'miss')
      this.spray(e.x, h(e.x, e.z) + 0.05, e.z, 4, { speed: 0.5, size: 0.05 });
    else if (e.k === 'shoot') {
      const y = h(e.x, e.z),
        [fx, fz] = forward(e.dir);
      if (e.type === 'gun') {
        if (e.side === 0) {
          this.smoke(e.x + fx * 0.55, y + 0.4, e.z + fz * 0.55, 13, e.dir, 1.3);
          this.light(e.x + fx * 0.8, e.z + fz * 0.8, 4.5, 2.2, 0.3);
          this.spray(e.x + fx * 0.6, y + 0.42, e.z + fz * 0.6, 12, {
            col: [5, 2.4, 0.6],
            glow: 1,
            a: 0,
            size: 0.09,
            life: 0.25,
            speed: 2.5,
          });
        } else this.spray(e.x, y + 0.5, e.z, 5, { size: 0.05 });
      } else if (e.type === 'shot' && e.side === 0) {
        this.smoke(e.x + fx * 0.3, y + 0.42, e.z + fz * 0.3, 3, e.dir, 0.55);
        this.light(e.x + fx * 0.4, e.z + fz * 0.4, 1.6, 0.6, 0.12);
        this.puff(e.x + fx * 0.36, y + 0.43, e.z + fz * 0.36, {
          col: [6, 3.4, 1.2],
          glow: 1,
          a: 0,
          size: 0.2,
          life: 0.09,
        });
      } else if (e.type === 'wall')
        this.puff(e.x, e.y, e.z, { col: [4, 2.4, 1], glow: 1, a: 0, size: 0.3, life: 0.1 });
    } else if (e.k === 'boom') {
      const y = e.wall ? 0.8 : h(e.x, e.z);
      this.spray(e.x, y + 0.1, e.z, 34, { speed: 3, up: 3.2, size: 0.1, life: 1.1 });
      this.spray(e.x, y + 0.2, e.z, 12, {
        speed: 2.6,
        up: 2.4,
        col: e.side ? [2.6, 1.7, 0.4] : [2.2, 0.5, 1.8],
        glow: 0.6,
        a: 0.3,
        size: 0.09,
      });
      this.smoke(e.x, y + 0.2, e.z, 9, null, 1.3);
      this.light(e.x, e.z, 3.6, 1.6, 0.28);
      this.shake = Math.max(this.shake, 0.22);
      if (!e.wall) this.print(e.x, e.z, 1.5, 0.5, 0.75, 0.1);
    } else if (e.k === 'charge') {
      this.spray(e.x, h(e.x, e.z) + 0.1, e.z, 9, { speed: 2, up: 1.8 });
      this.shake = Math.max(this.shake, 0.05);
    } else if (e.k === 'taken' || e.k === 'built') {
      const c = TINT[e.side];
      for (let i = 0; i < 46; i++) {
        const a = X() * TAU,
          s = 1 + X() * 1.8;
        this.puff(e.x, 1.1, e.z, {
          vx: Math.cos(a) * s,
          vy: 2.4 + X() * 2.4,
          vz: Math.sin(a) * s,
          g: -4,
          drag: 1,
          life: 1.2 + X() * 0.7,
          size: 0.075,
          col: i % 3 ? [3.4, 2.3, 0.8] : (c.map((v) => v * 4) as Vec3),
          glow: 1,
          a: 0,
        });
      }
      this.light(e.x, e.z, 5, 1.6, 0.9);
      this.pop = { id: e.id, t: this.time };
    } else if (e.k === 'trained') {
      this.spray(e.x, 0.3, e.z, 16, { col: [3, 2.1, 0.8], glow: 1, a: 0, size: 0.06, speed: 1.4 });
    } else if (e.k === 'rank' || e.k === 'rally') {
      for (let i = 0; i < 12; i++)
        this.puff(e.x + (X() - 0.5) * 1.2, 0.3 + X() * 0.4, e.z + (X() - 0.5) * 1, {
          vy: 0.9 + X() * 0.6,
          life: 1.1,
          size: 0.08,
          col: [3.4, 2.3, 0.7],
          glow: 1,
          a: 0,
        });
    } else if (e.k === 'mend')
      for (let i = 0; i < 4; i++)
        this.puff(e.x + (X() - 0.5), 0.3, e.z + (X() - 0.5), {
          vy: 0.8,
          life: 0.9,
          size: 0.06,
          col: [0.8, 2.6, 1.1],
          glow: 1,
          a: 0,
        });
    else if (e.k === 'crumble') {
      this.spray(e.x + (X() - 0.5) * 1.6, 1 + X(), e.z + (X() - 0.5) * 1.6, 9, {
        speed: 1.6,
        size: 0.1,
        col: e.side ? [0.95, 0.72, 0.25] : [0.9, 0.8, 0.66],
      });
      this.smoke(e.x + (X() - 0.5) * 1.8, 0.9, e.z + (X() - 0.5) * 1.8, 2, null, 1.2);
    } else if (e.k === 'cast') {
      this.acts.push({ ...e, born: this.world.time, id: X(), side: e.side });
    } else if (e.k === 'crash') {
      this.shake = 0.8;
      this.spray(e.x, 0.2, e.z, 90, { speed: 5, up: 3.6, size: 0.13, life: 1.4 });
      this.smoke(e.x, 0.2, e.z, 16, null, 2.2);
      this.print(e.x, e.z, 4.6, 0.85, 0.16, 0.1);
      if (e.side === 1)
        for (let i = 0; i < 46; i++) {
          const a = X() * TAU,
            s = 1 + X() * 4.5;
          this.acts.push({
            key: 'shard',
            x: e.x,
            z: e.z,
            born: this.world.time,
            y: 0.7 + X(),
            vx: Math.cos(a) * s,
            vz: Math.sin(a) * s,
            vy: 2 + X() * 4,
            spin: [X(), X(), X()],
            w: 5 + X() * 9,
            s: 0.7 + X() * 1.8,
          });
        }
      this.light(e.x, e.z, 5, 1.2, 0.3, [0.7, 0.8, 1]);
    } else if (e.k === 'over') {
      this.done = this.time;
      this.winner = e.winner;
      const c = this.world.castles[1 - e.winner];
      if (e.why === 'castle') {
        this.shake = 1;
        for (let i = 0; i < 5; i++)
          this.spray(c.x + (X() - 0.5) * 2, 1 + X() * 1.5, c.z + (X() - 0.5) * 2, 40, {
            speed: 3.5,
            up: 4,
            size: 0.13,
            life: 1.7,
            col: c.side ? [0.95, 0.72, 0.25] : [0.9, 0.8, 0.66],
          });
        this.smoke(c.x, 0.8, c.z, 40, null, 2.6);
      }
      for (const s of this.world.mine(1 - e.winner))
        for (const f of s.figs) {
          const a = X() * TAU;
          setTimeout(
            () =>
              this.on({
                k: 'die',
                type: s.type,
                side: s.side,
                x: f.x,
                z: f.z,
                dir: f.dir,
                dx: Math.cos(a),
                dz: Math.sin(a),
                force: 0.4,
              }),
            0,
          );
        }
    }
  }
  print(x: number, z: number, size: number, deep: number, scorch = 0, hard = 0.6) {
    this.gfx.add(this.gfx.prints, x, 0, z, size, deep, scorch, 0, hard);
  }

  // ---------- every frame ----------
  update(dt: number, rate: number) {
    // dt: real seconds; rate: how fast the battle is running (0 when paused)
    this.time += dt;
    const go = dt * rate;
    this.go = go;
    this.shake *= Math.exp(-dt * 5);
    this.parts = this.parts.filter((p) => {
      p.life -= go;
      if (p.life <= 0) return false;
      const k = Math.exp(-p.drag * go);
      p.vx *= k;
      p.vz *= k;
      p.vy = p.vy * k + p.g * go;
      p.x += p.vx * go;
      p.y = Math.max(0.02, p.y + p.vy * go);
      p.z += p.vz * go;
      p.size += p.grow * go;
      return true;
    });
    this.lights = this.lights.filter((l) => (l.life -= go) > 0);
    this.pings = this.pings.filter((p) => (p.t += dt) < 0.8);
    const ground = (x: number, z: number) =>
      this.world.board.tileAt(x, z) ? this.world.board.height(x, z) : -0.3;
    this.fallen = this.fallen.filter((c) => {
      c.life -= go;
      if (c.life <= 0) return false;
      const y = ground(c.x, c.z);
      if (!c.down) {
        c.vy -= 11 * go;
        c.x += c.vx * go;
        c.z += c.vz * go;
        c.y += c.vy * go;
        c.a += c.w * go;
        if (c.y <= y) {
          c.y = y;
          if (c.vy < -2.4) {
            c.vy *= -0.32;
            c.vx *= 0.5;
            c.vz *= 0.5;
          } else {
            c.down = true;
            c.to = Math.max(
              Math.PI / 2,
              Math.round((c.a - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2,
            );
            this.print(c.x + c.az * -0.2, c.z + c.ax * 0.2, 0.55, 0.55);
          }
        }
      } else {
        c.a += (c.to! - c.a) * (1 - Math.exp(-go * 13));
        c.vx *= Math.exp(-go * 7);
        c.vz *= Math.exp(-go * 7);
        c.x += c.vx * go;
        c.z += c.vz * go;
        c.y = y;
      }
      return true;
    });
    this.night += (clamp(this.world.time / 540) * 0.85 - this.night) * (1 - Math.exp(-dt * 0.7));
    this.trailTick += go;
    this.snowfall = 0;
    if (this.trailTick > 1.6) {
      this.trailTick = 0;
      this.snowfall = 1;
    }
  }

  figures(alpha: number) {
    const w = this.world,
      G = this.gfx,
      go = this.go,
      now = w.time - (1 - alpha) * 0.05,
      over = this.done && this.time - this.done,
      dealt = this.time - this.start - this.dealt + 0.9;
    this.byFig = new Map();
    for (const s of w.squads) {
      if (over && s.side !== this.winner) continue;
      const key = s.type + s.side,
        M = MOTION[key],
        tint = TINT[s.side],
        sel = this.select.has(s.id),
        glow = sel ? 1 : this.hover === s.id ? 0.45 : 0,
        fight = s.mode === 'fight' || s.mode === 'shoot',
        rush = s.rush > w.time;
      s.figs.forEach((f, i) => {
        this.byFig!.set(f.id, f);
        const v = (f.v ??= {
          phase: X() * 6,
          ready: 0,
          flash: 0,
          wheel: 0,
          seed: X(),
          born: this.time,
        });
        const x = lerp(f.px, f.x, alpha),
          z = lerp(f.pz, f.z, alpha),
          going = f.going,
          y0 = w.board.height(x, z);
        const start =
          dealt < 3 ? pop(dealt - i * 0.02 - (s.id % 7) * 0.04) : pop((this.time - v.born) * 2.5);
        if (start <= 0) return;
        const pace = clamp(going / 1.1),
          was = Math.sin(v.phase);
        v.phase += (going * go * Math.PI) / (M.rock ? 0.75 : 0.36);
        v.ready += ((fight ? 1 : 0) - v.ready) * (1 - Math.exp(-go * 7));
        v.flash = Math.max(0, v.flash - go * 5);
        v.wheel += (going * go) / (M.wheel ?? 1);
        let y = y0,
          roll = 0,
          pitch = 0,
          fwd = 0,
          arm = lerp(M.carry, M.ready, v.ready),
          b = 0;
        if (M.wheel) {
          b = v.wheel;
          y += Math.abs(Math.sin(v.phase * 1.7)) * 0.012 * pace;
        } else if (M.rock) {
          pitch = Math.sin(v.phase) * M.rock * (0.25 + pace) * (going > 0.1 ? 1 : 0.3);
          y += Math.abs(Math.sin(v.phase)) * 0.1 * pace;
          if (going < 0.1) pitch = Math.sin(this.time * 1.6 + v.seed * 9) * 0.025;
        } else {
          y += Math.abs(Math.sin(v.phase)) * 0.085 * pace;
          roll = Math.sin(v.phase) * 0.11 * pace;
          pitch = 0.07 * pace;
          if (going < 0.1) roll = Math.sin(this.time * 1.3 + v.seed * 20) * 0.018;
        }
        if (go && going > 0.35 && Math.sign(Math.sin(v.phase)) !== Math.sign(was)) {
          const [rx, rz] = rightOf(f.dir),
            q = (was > 0 ? 1 : -1) * 0.05;
          if (M.wheel) {
            this.print(x + rx * 0.2, z + rz * 0.2, 0.13, 0.6);
            this.print(x - rx * 0.2, z - rz * 0.2, 0.13, 0.6);
          } else this.print(x + rx * q, z + rz * q, M.rock ? 0.36 : 0.25, 0.42);
          if (M.rock && going > 2 && X() < 0.5)
            this.spray(x, y0 + 0.06, z, 2, { speed: 0.8, up: 0.8, size: 0.05 });
        }
        const t = now - f.act;
        if (t >= 0 && t < 0.6) {
          const back = clamp(t / 0.1) * (1 - clamp((t - 0.1) / 0.07)),
            hit = clamp((t - 0.1) / 0.07) * (1 - clamp((t - 0.22) / 0.34));
          arm += M.swing * (hit - back * 0.3);
          fwd += (M.thrust ?? 0.16) * hit * (M.recoil ? 0 : 1) - (M.recoil ?? 0) * hit;
          pitch += (M.recoil ? -0.1 : 0.16) * hit;
        }
        if (s.mode === 'rout') {
          roll += Math.sin(this.time * 24 + v.seed * 9) * 0.06;
          pitch += 0.14;
        }
        if (over) {
          const j = this.time * 6 + v.seed * 6;
          y += Math.abs(Math.sin(j)) * 0.3;
          roll = Math.sin(j) * 0.12;
          arm = M.carry + Math.sin(j * 1.3) * 0.3;
        }
        // Time can run slowly, so what jumps from step to step has to be smoothed.
        v.dir ??= f.dir;
        v.dir += turnTo(v.dir, f.dir) * (1 - Math.exp(-go * 24));
        const { dir } = v;
        const [fx, fz] = forward(dir);
        const q = mul(about(0, 1, 0, dir), mul(about(1, 0, 0, pitch), about(0, 0, 1, roll)));
        if (rush && go && X() < 0.05)
          this.puff(x, y + 0.3, z, {
            vy: 0.7,
            life: 0.7,
            size: 0.06,
            col: [3.6, 1.6, 2.4],
            glow: 1,
            a: 0,
          });
        G.put(
          key,
          x + fx * fwd,
          y + (1 - Math.min(1, start)) * 1.5,
          z + fz * fwd,
          start,
          q[0],
          q[1],
          q[2],
          q[3],
          arm,
          b,
          glow + (rush ? 0.5 : 0),
          v.flash,
          ...tint,
          1,
        );
      });
    }
    if (!this.quiet && !over) this.waiting();
    for (const c of this.fallen) {
      const lie = Math.abs(Math.sin(c.a)),
        sink = clamp(1.6 - c.life) * 0.35,
        q = mul(about(c.ax, 0, c.az, c.a), about(0, 1, 0, c.yaw));
      G.put(
        c.key,
        c.x,
        c.y +
          lie * (c.big ? 0.35 : 0.13) +
          (Math.cos(c.a) < -0.1 ? -Math.cos(c.a) * 0.5 : 0) -
          sink,
        c.z,
        1,
        q[0],
        q[1],
        q[2],
        q[3],
        0,
        0,
        0,
        0,
        ...(TINT[c.side].map((v) => v * 0.8) as Vec3),
        1,
      );
    }
  }

  /** One toy for each squad in a queue, on little stands in front of its place. The first grows as it gets done. */
  waiting() {
    const { world: w, gfx: G, you } = this,
      q = about(0, 1, 0, 0.35);
    for (const site of w.sites(you))
      site.queue.forEach((job, i) => {
        const key = job.type + you,
          k = i ? 0 : 1 - job.left / job.time,
          // beside the castle, as the map lies over what is in front of it when a battle begins
          x = site.castle ? site.x + 2.75 : site.x - 1.15 + i * 1.02,
          z = site.castle ? site.z + 1.7 - i * 1.02 : site.z + 1.75,
          y = w.board.height(x, z);
        G.stand(
          'disc',
          x,
          y + 0.04,
          z,
          0,
          i ? 0.42 : 0.55,
          0.2,
          i ? [0.2, 0.06, 0.05] : GOLD,
          i ? 0.8 : 0.9,
        );
        G.put(
          key,
          x,
          y + 0.05,
          z,
          (i ? 1.15 : 1.15 + k * 0.75) * (job.type === 'rider' || job.type === 'gun' ? 0.7 : 1),
          q[0],
          q[1],
          q[2],
          q[3],
          MOTION[key].carry ?? 0,
          0,
          i ? 0 : 0.15 + 0.15 * Math.sin(this.time * 4),
          0,
          ...TINT[you],
          1,
        );
      });
  }
  scenery() {
    const w = this.world,
      G = this.gfx,
      T = this.time - this.start,
      t = this.time;
    G.stand('table', 0, 0, 0);
    G.stand('clutter', 0, 0, 0);
    const glow = (x: number, z: number, r: number, k: number, col = WARM) =>
      G.add(G.lamps, x, 0, z, r * 2, col[0] * k, col[1] * k, col[2] * k, 1);
    for (const [x, z, k] of LAMPS)
      glow(x, z, 15, (k / 3) * (0.62 + 0.05 * Math.sin(t * 9 + x) * Math.sin(t * 6.1 + z)));
    for (const tile of w.board.tiles) {
      const p = clamp((T - tile.when!) / 0.6),
        turn = (tile.turn * TAU) / 6;
      if (p <= 0) continue;
      if (p < 1) {
        const e = 1 - (1 - p) ** 2,
          x = lerp(-15, tile.x, e),
          z = lerp(21, tile.z, e),
          y = Math.sin(p * Math.PI) * 5.5 + (1 - p) * 0.4,
          q = mul(
            about(tile.z > 0 ? 1 : 0.8, 0, 0.3, (1 - p) * Math.PI * 1.6),
            about(0, 1, 0, turn),
          );
        const l = Math.hypot(...q);
        G.put(`tile-${tile.kind}`, x, y, z, 1, q[0] / l, q[1] / l, q[2] / l, q[3] / l, 0, 0, 1);
      } else {
        const d = T - tile.when! - 0.6,
          bump = d < 0.35 ? Math.sin((d / 0.35) * Math.PI) * 0.07 * (1 - d / 0.35) : 0;
        if (!tile.set) {
          tile.set = true;
          this.landed?.(tile);
          if (T < this.dealt)
            this.spray(tile.x, 0.05, tile.z, 6, { speed: 3, up: 0.6, r: 2, size: 0.09 });
        }
        G.stand(`tile-${tile.kind}`, tile.x, bump, tile.z, turn);
      }
    }
    for (const p of this.props) {
      const k = pop(T - p.when);
      if (k > 0) {
        if (p.tree) {
          const a = Math.sin(t * 0.9 + p.x) * 0.012,
            q = mul(about(0, 0, 1, a), about(0, 1, 0, p.turn));
          G.put(p.mesh, p.x, p.y, p.z, p.s * k, q[0], q[1], q[2], q[3], 0, 0, 1);
        } else G.stand(p.mesh, p.x, p.y, p.z, p.turn, p.s * k);
      }
    }
    for (const c of w.castles) {
      const k = pop(T - this.dealt + 1.5);
      if (k <= 0) continue;
      const dead = c.hp <= 0 ? clamp((t - this.done) / 1.6) : 0,
        hit = clamp(1 - (w.time - c.hurt) * 6) * 0.02,
        face = Math.atan2(-c.x, -c.z * 0.55),
        q = mul(about(1, 0, 0.4, dead * 0.25), about(0, 1, 0, face));
      G.put(
        `castle${c.side}`,
        c.x + Math.sin(t * 60) * hit,
        -dead * 2.1,
        c.z,
        k,
        q[0],
        q[1],
        q[2],
        q[3],
        0,
        0,
        1 - dead,
        0,
        ...TINT[c.side],
        1,
      );
      glow(c.x, c.z, 6.5, (0.75 + 0.05 * Math.sin(t * 5 + c.x)) * k * (1 - dead));
      const low = 1 - c.hp / c.max;
      if (low > 0.35 && !dead && X() < low * 0.35)
        this.smoke(c.x + (X() - 0.5) * 1.8, 1.4 + X(), c.z + (X() - 0.5) * 1.8, 1, null, 0.8 + low);
      if (low > 0.6 && !dead && X() < 0.3)
        this.puff(c.x + (X() - 0.5) * 1.9, 0.8 + X() * 1.2, c.z + (X() - 0.5) * 1.9, {
          vy: 1.1,
          life: 0.6,
          size: 0.22,
          col: [3.6, 1.3, 0.3],
          glow: 1,
          a: 0,
        });
    }
    w.villages.forEach((v, i) => {
      const k = pop(T - this.dealt + 1.2 - i * 0.06);
      const own = v.owner >= 0,
        tint = v.by >= 0 ? TINT[v.by] : NONE,
        lit = own ? 1 : 0.12 + v.hold * 0.4;
      this.towns.set([v.x, v.z, own ? 1 : 0, v.hold], i * 4);
      this.townBy.set(tint, i * 3);
      if (k <= 0) return;
      const face = Math.atan2(-v.x * 0.3, 4),
        J = this.pop?.id === v.id ? this.time - this.pop.t : 9,
        jump = J < 0.6 ? 1 + Math.sin((J / 0.6) * Math.PI) * 0.14 : 1;
      G.stand(
        v.grade === 2 ? 'market' : 'house',
        v.x,
        0,
        v.z,
        face,
        k * jump * (v.grade === 2 ? 1 : 1.12),
        lit,
        tint,
      );
      G.stand('pole', v.x + 0.8, 0, v.z + 0.55, 0, k);
      if (v.hold > 0.02)
        G.stand(
          'flag',
          v.x + 0.82,
          0.2 + v.hold * 1.18,
          v.z + 0.55,
          Math.sin(t * 0.5) * 0.3,
          k,
          1,
          tint,
        );
      if (v.build) G.stand(v.build, v.x, 0, v.z, face, k, 1, tint);
      else if (v.making) {
        const u = 1 - v.left / 12;
        G.stand(v.making, v.x, -1.2 * (1 - clamp(u)), v.z, face, k, 0, tint);
        if (X() < 0.12)
          this.spray(
            v.x + { bakery: -0.95, tower: 0.95, workshop: 0 }[v.making],
            0.2,
            v.z - 0.4,
            3,
            { size: 0.06, speed: 0.9, col: [0.8, 0.65, 0.5] },
          );
      }
      glow(
        v.x,
        v.z,
        own ? 5.2 : 3,
        (own ? 0.85 : 0.14 + v.hold * 0.3) * k * (0.96 + 0.04 * Math.sin(t * 4 + i)),
        own
          ? [lerp(WARM[0], tint[0], 0.2), lerp(WARM[1], tint[1], 0.2), lerp(WARM[2], tint[2], 0.2)]
          : WARM,
      );
      if (own && this.go && X() < 0.09)
        this.smoke(v.grade === 2 ? v.x + 0.6 : v.x + 0.25, 1.35, v.z - 0.1, 1, null, 0.3);
      if (v.build === 'bakery' && this.go && X() < 0.16)
        this.smoke(v.x - 1, 0.85, v.z - 0.4, 1, null, 0.4);
    });
  }

  flying(alpha: number) {
    const w = this.world,
      G = this.gfx,
      now = w.time - (1 - alpha) * 0.05;
    for (const s of w.shots) {
      const t = clamp((now - s.t0) / (s.t1 - s.t0)),
        d = Math.hypot(s.x1 - s.x0, s.z1 - s.z0),
        arc = (s.kind === 'gun' ? 0.24 : s.side ? 0.13 : 0.05) * d,
        x = lerp(s.x0, s.x1, t),
        z = lerp(s.z0, s.z1, t),
        y = lerp(s.y0, s.y1, t) + arc * 4 * t * (1 - t),
        vy = (s.y1 - s.y0) / d + (arc * 4 * (1 - 2 * t)) / d;
      if (s.kind === 'gun') {
        const q = about(0.6, 0.8, 0, now * 9);
        G.put(s.side ? 'chunk' : 'ball', x, y, z, 1.3, ...q);
        if (this.go && X() < 0.7)
          this.puff(x, y, z, {
            life: 0.5,
            size: 0.09,
            grow: 0.2,
            a: 0.25,
            col: [0.85, 0.87, 0.92],
          });
      } else {
        const q = mul(
          about(0, 1, 0, Math.atan2(s.x1 - s.x0, s.z1 - s.z0)),
          about(1, 0, 0, -Math.atan(vy)),
        );
        if (s.side) {
          G.put('match', x, y, z, 1.25, ...q);
          G.add(G.lamps, x, 0, z, 1.8, 0.42, 0.2, 0.06, 1);
          G.add(G.points, x, y, z, 0.2, 1.6, 0.62, 0.14, 0);
          if (this.go && X() < 0.25)
            this.puff(x, y, z, {
              life: 0.4,
              size: 0.04,
              grow: 0.12,
              a: 0.2,
              col: [0.6, 0.6, 0.65],
            });
        } else {
          G.put('cork', x, y, z, 1, ...q);
          G.add(G.points, x, y, z, 0.1, 1.2, 0.8, 0.35, 0);
        }
      }
    }
    this.acts = this.acts.filter((e) => {
      const t = w.time - e.born,
        at = (e.at ?? 0) - e.born;
      if (e.key === 'shard') {
        if (t > 5) return false;
        const go = this.go;
        e.vy -= 10 * go;
        e.y += e.vy * go;
        if (e.y < 0.04) {
          e.y = 0.04;
          e.vy *= -0.3;
          e.vx *= 0.6;
          e.vz *= 0.6;
          e.w *= 0.4;
        }
        e.x += e.vx * go;
        e.z += e.vz * go;
        e.turn = (e.turn ?? 0) + e.w * go;
        const l = Math.hypot(...e.spin) || 1;
        G.put(
          'shard',
          e.x,
          e.y - clamp(t - 4) * 0.1,
          e.z,
          e.s,
          ...about(e.spin[0] / l, e.spin[1] / l, e.spin[2] / l, e.turn),
          0,
          0,
          1,
        );
        return true;
      }
      const P = POWERS.find((p) => p.key === e.key)!,
        c = TINT[e.side];
      if (e.key === 'rush') {
        if (t > 1.1) return false;
        const k = ease(t / 0.7);
        G.stand(
          'halo',
          e.x,
          w.board.height(e.x, e.z) + 0.06,
          e.z,
          0,
          P.radius * k,
          1,
          [1, 0.45, 0.65],
          1 - t / 1.1,
        );
        for (let i = 0; i < 5 && this.go; i++) {
          const a = X() * TAU,
            r = X() * P.radius;
          this.puff(e.x + Math.cos(a) * r, 0.2, e.z + Math.sin(a) * r, {
            vy: 1.4 + X(),
            life: 0.9,
            size: 0.09,
            col: X() < 0.5 ? [4, 1.4, 2.2] : [4, 3, 1.2],
            glow: 1,
            a: 0,
          });
        }
        this.light(e.x, e.z, P.radius, 0.12, 0.1, [1, 0.5, 0.6]);
        return true;
      }
      if (e.key === 'frost') {
        if (t > 10.4) return false;
        const k = clamp(t * 2) * clamp((10.4 - t) * 2);
        G.stand(
          'halo',
          e.x,
          w.board.height(e.x, e.z) + 0.06,
          e.z,
          t * 0.4,
          P.radius,
          0.4,
          [0.6, 0.85, 1],
          0.55 * k,
        );
        for (let i = 0; i < 7 && this.go; i++) {
          const a = X() * TAU,
            r = Math.sqrt(X()) * P.radius;
          this.puff(e.x + Math.cos(a) * r, 0.1 + X() * 2, e.z + Math.sin(a) * r, {
            vx: -Math.sin(a) * 4,
            vz: Math.cos(a) * 4,
            vy: -0.4,
            drag: 0.4,
            life: 0.7,
            size: X() < 0.2 ? 0.8 : 0.075,
            col: [0.9, 0.95, 1.05],
            a: 0.75,
          });
          if (i < 2) this.parts.at(-1)!.a = 0.14;
        }
        return true;
      }
      if (e.key === 'gift' && e.side === 0) {
        if (t > at + 3) return false;
        const u = t - at,
          x = e.x + u * 9,
          y = 5.4 + Math.sin(t * 2) * 0.2 + Math.max(0, u) * 1.1;
        G.put(
          'sleigh',
          x,
          y,
          e.z - u * 1.2,
          1.25,
          ...mul(about(0, 1, 0, Math.PI / 2 + 0.13), about(1, 0, 0, u > 0 ? -0.12 : 0)),
          0,
          0,
          1,
        );
        for (let i = 0; i < 3 && this.go; i++)
          this.puff(x - 1 + (X() - 0.5) * 0.5, y + X() * 0.5, e.z - u * 1.2 + (X() - 0.5) * 0.6, {
            vy: -0.3,
            g: -0.6,
            life: 1.3,
            size: 0.09,
            col: [4, 2.8, 1],
            glow: 1,
            a: 0,
          });
        const f = clamp((t - at + 0.85) / 0.85);
        if (f > 0 && f < 1)
          for (let i = 0; i < 3; i++)
            G.put(
              'parcel',
              e.x + (i - 1) * 0.7,
              5.2 * (1 - f * f) + i * 0.2,
              e.z + (i % 2) * 0.5,
              1.2,
              ...about(0.3, 0.9, 0.3, t * 5 + i),
            );
        if (t < at)
          G.stand('halo', e.x, w.board.height(e.x, e.z) + 0.06, e.z, t, P.radius, 0.5, c, 0.8);
        if (!e.did && t >= at) {
          e.did = true;
          this.spray(e.x, 0.3, e.z, 50, { speed: 2.6, up: 2.6, size: 0.1 });
        }
        return true;
      }
      if (e.key === 'gift') {
        if (t > at + 4) return false;
        const k = clamp((t - at + 0.9) * 2.2) * clamp((at + 4 - t) * 1.6);
        if (k > 0) G.stand('hole', e.x, w.board.height(e.x, e.z), e.z, 1, k * 1.05);
        if (t > at - 1 && t < at + 0.4 && this.go)
          this.spray(e.x, 0.1, e.z, 4, {
            speed: 1.6,
            up: 3,
            size: 0.09,
            col: [0.55, 0.38, 0.24],
            r: 0.6,
          });
        if (t < at)
          G.stand('halo', e.x, w.board.height(e.x, e.z) + 0.06, e.z, t, P.radius, 0.5, c, 0.8);
        return true;
      }
      if (e.key === 'drop') {
        if (t > at + 4) return false;
        const f = clamp(t / at),
          y = 17 * (1 - f * f),
          pulse = 0.55 + 0.45 * Math.sin(t * 16),
          ok = t < at;
        if (ok) {
          G.stand(
            'halo',
            e.x,
            w.board.height(e.x, e.z) + 0.06,
            e.z,
            0,
            P.radius,
            0.8,
            [1, 0.25, 0.15],
            pulse,
          );
          G.stand(
            'disc',
            e.x,
            w.board.height(e.x, e.z) + 0.05,
            e.z,
            0,
            P.radius * (0.3 + f * 0.6),
            0,
            [0.03, 0.02, 0.05],
            0.5 * f,
          );
        }
        if (e.side === 0) {
          const sink = clamp(t - at - 2.6) * 1.2;
          G.put(
            'slipper',
            e.x,
            y - sink,
            e.z - 0.2,
            1.75,
            ...mul(about(0, 1, 0, 0.5), about(1, 0, 0, ok ? (1 - f) * 7 : 0)),
            0,
            0,
            1,
          );
        } else if (ok) G.put('bauble', e.x, y, e.z, 1.15, ...about(0.3, 0.9, 0.1, t * 3), 0, 0, 1);
        return true;
      }
      return false;
    });
  }

  overlay() {
    // what only the player sees
    const w = this.world,
      G = this.gfx,
      H = (x: number, z: number) => w.board.height(x, z),
      top = (x: number, z: number, r: number) =>
        Math.max(H(x, z), H(x + r, z), H(x - r, z), H(x, z + r), H(x, z - r)),
      dot = (x: number, z: number, r: number, col: Vec3, a: number, g = 0.35) =>
        G.stand('disc', x, top(x, z, r) + 0.05, z, 0, r, g, col, a);
    for (const g of this.ghosts) {
      const u = g.u,
        [fx, fz] = forward(g.face),
        [rx, rz] = rightOf(g.face),
        col = g.col ?? [1, 0.6, 0.12];
      for (let i = 0; i < g.n; i++) {
        const [a, b] = slot(i, g.n, g.cols, u.gap);
        dot(g.x + rx * a + fx * b, g.z + rz * a + fz * b, u.big ? 0.3 : 0.17, col, 0.75);
      }
      if (this.plan) continue; // the plan has its own arrow
      const deep = (Math.ceil(g.n / g.cols) * u.gap) / 2 + 0.35;
      G.stand(
        'arrow',
        g.x + fx * deep,
        top(g.x + fx * deep, g.z + fz * deep, 0.4) + 0.06,
        g.z + fz * deep,
        g.face,
        0.5,
        0.8,
        col,
        0.9,
      );
    }
    const line = (pts: Point[], col: Vec3, a: number) => {
      let left = 0.35;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i],
          [x1, z1] = pts[i + 1],
          d = Math.hypot(x1 - x0, z1 - z0);
        let k = left;
        for (; k < d; k += 0.42) dot(lerp(x0, x1, k / d), lerp(z0, z1, k / d), 0.065, col, a);
        left = k - d;
      }
    };
    this.field.draw(this);
    for (const id of this.select) {
      const s = w.byId.get(id);
      if (!s || s.side !== this.you) continue;
      // The field draws the way of the others.
      if (s.mode === 'rout' && s.path?.length) line([[s.x, s.z], ...s.path], GOLD, 0.7);
      if (s.u.ranged)
        G.stand('halo', s.x, H(s.x, s.z) + 0.05, s.z, 0, w.reach(s), 0, [1, 0.85, 0.6], 0.16);
    }
    if (this.drag && !this.plan)
      line(
        [
          [this.drag[0], this.drag[1]],
          [this.drag[2], this.drag[3]],
        ],
        this.drag[4] ?? GOLD,
        0.95,
      );
    if (this.aim) {
      const a = this.aim,
        p = 0.7 + 0.3 * Math.sin(this.time * 7);
      G.stand('halo', a.x, H(a.x, a.z) + 0.06, a.z, this.time * 0.4, a.r, 0.8, a.col, p);
      G.stand('disc', a.x, H(a.x, a.z) + 0.05, a.z, 0, a.r, 0, a.col, 0.13);
    }
    if (this.ring)
      G.stand(
        'halo',
        this.ring.x,
        0.05,
        this.ring.z,
        this.time * 0.3,
        this.ring.r,
        0.5,
        this.ring.col,
        0.6 + 0.2 * Math.sin(this.time * 5),
      );
    for (const p of this.pings) {
      const k = p.t / 0.8,
        col = p.kind === 'attack' ? [1, 0.25, 0.15] : p.kind === 'no' ? [0.6, 0.6, 0.65] : GOLD;
      G.stand('halo', p.x, H(p.x, p.z) + 0.06, p.z, 0, 0.3 + (1 - k) * 0.9, 1, col, 1 - k);
    }
    for (const v of w.villages)
      if (v.rally && v.owner === this.you) dot(...v.rally, 0.2, TINT[this.you], 0.9);
    const c = w.castles[this.you];
    if (c.rally) {
      G.stand('pole', c.rally[0], 0, c.rally[1], 0, 0.5);
      G.stand('flag', c.rally[0], 0.62, c.rally[1], 0.3, 0.55, 1, TINT[this.you]);
    }
  }

  fill(alpha: number): Scene {
    const G = this.gfx;
    this.alpha = alpha;
    G.reset();
    this.scenery();
    this.figures(alpha);
    this.flying(alpha);
    if (!this.quiet) this.overlay();
    for (const l of this.lights)
      G.add(
        G.lamps,
        l.x,
        0,
        l.z,
        l.r * 2,
        l.col[0] * l.k * (l.life / l.max),
        l.col[1] * l.k * (l.life / l.max),
        l.col[2] * l.k * (l.life / l.max),
        1,
      );
    const L = mood(this.night),
      white = [0, 1, 2].map((i) => L.ambS[i] * 0.8 + L.sunCol[i] * 0.36);
    for (const p of this.parts) {
      const k = clamp((p.life / p.max) * 1.5) * (p.glow ? 1 : clamp((p.max - p.life) * 9));
      if (p.glow)
        G.add(G.points, p.x, p.y, p.z, p.size, p.col[0] * k, p.col[1] * k, p.col[2] * k, p.a * k);
      else {
        const a = p.a * k;
        G.add(
          G.points,
          p.x,
          p.y,
          p.z,
          p.size,
          p.col[0] * white[0] * a,
          p.col[1] * white[1] * a,
          p.col[2] * white[2] * a,
          a,
        );
      }
    }
    for (const f of this.flakes) {
      const y = 13 - ((this.time * f[3] + f[1]) % 13),
        x = f[0] + Math.sin(this.time * 0.6 + f[4]) * 0.5,
        z = f[2] + Math.cos(this.time * 0.5 + f[4]) * 0.5,
        a = clamp(y * 2) * clamp((13 - y) * 0.6) * 0.8;
      G.add(G.points, x, y, z, 0.055, white[0] * a, white[1] * a, white[2] * a, a);
    }
    return {
      light: L,
      time: this.time,
      towns: this.towns,
      townBy: this.townBy,
      play: this.dealing ? 0 : 1,
      snowfall: this.snowfall ?? 0,
    };
  }
}
