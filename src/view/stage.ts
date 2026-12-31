// Turns the state of the battle into things standing on a table. Nothing here changes who wins.
import { GROUND, HALF_H, HALF_W, MIDDLE, R, forward, height, rightOf, rng } from '../sim/map.ts';
import { MOTION } from '../gfx/figures.ts';
import { LAMPS } from '../gfx/scenery.ts';
import { rgb, type Vec3 } from '../gfx/kit.ts';
import type { Mood, Renderer, Scene } from '../gfx/renderer.ts';
import type { Form, Happening, Side, Squad, UnitKey, Volley } from '../sim/types.ts';
import { charging } from '../sim/fight.ts';
import { rise } from '../sim/volley.ts';
import type { Plan, World } from '../sim/world.ts';
import { Field } from './field.ts';
import { Troops, lying, type Fig } from './troops.ts';

const TAU = Math.PI * 2,
  X = Math.random,
  clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const TINT = [rgb('#d83a2a'), rgb('#7558ea')],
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
/** What the player is about to do: where a squad would go, or whom it would attack. */
export interface Aim {
  id: number;
  plan: Plan | null;
  target: number;
  /** The formation it would have, if that is what is being chosen. */
  form?: Form;
  /** It is about the way it looks. */
  front?: boolean;
}

export class Stage {
  gfx: Renderer;
  world!: World;
  time: number;
  parts: Puff[];
  fallen: Fallen[];
  lights: Flash[];
  props: Prop[];
  shake: number;
  /** The squad the player has chosen, by id: one or none. */
  select: Set<number>;
  hover: number;
  aim: Aim | null;
  trailTick: number;
  night: number;
  you: Side;
  flakes: number[][];
  start: number;
  done: number;
  winner?: Side;
  go: number;
  snowfall: number;
  /** Nobody is playing: no marks on the snow, and both sides are in sight. */
  quiet: boolean;
  troops: Troops;
  /** The marks on the snow. */
  field: Field;
  /** Somebody has been knocked over, for the ears. */
  felled?: (side: Side, x: number, z: number) => void;
  /** How far between two steps of the battle the picture is. */
  alpha: number;

  constructor(gfx: Renderer) {
    this.gfx = gfx;
    this.time = 0;
    this.parts = [];
    this.fallen = [];
    this.lights = [];
    this.props = [];
    this.shake = 0;
    this.select = new Set();
    this.hover = 0;
    this.aim = null;
    this.trailTick = 0;
    this.night = 0;
    this.you = 0;
    this.start = 0;
    this.done = 0;
    this.go = 0;
    this.snowfall = 0;
    this.quiet = false;
    this.troops = new Troops();
    this.field = new Field();
    this.alpha = 1;
    this.flakes = [...Array(620)].map(() => [
      (X() - 0.5) * 2.4 * HALF_W,
      X() * 14,
      (X() - 0.5) * 2.4 * HALF_H,
      0.5 + X() * 0.8,
      X() * 6,
    ]);
    this.dress();
  }

  /** Puts trees and rocks where the map says. */
  dress() {
    const r = rng(77);
    MIDDLE.forEach(([x, z], c) => {
      const put = (mesh: string, a: number, d: number, s: number) => {
        const [px, pz] = [x + Math.sin(a) * d, z + Math.cos(a) * d];
        this.props.push({
          mesh,
          x: px,
          z: pz,
          y: height(px, pz),
          s,
          turn: r() * TAU,
          when: 0.1 + Math.hypot(x, z) * 0.028 + r() * 0.2,
          tree: mesh.startsWith('tree'),
        });
      };
      const kind = GROUND[c];
      if (kind === 'cliff') put(`crag${Math.floor(r() * 3)}`, 0, 0, 0.92 + r() * 0.25);
      else if (kind === 'woods') {
        // Along the rim of the hex, so that whoever stands in it can be seen.
        const from = r() * TAU;
        for (let i = 0; i < 3; i++)
          put(`tree${Math.floor(r() * 4)}`, from + i * 2.1 + r() * 0.5, R * 0.86, 0.5 + r() * 0.22);
      } else if (kind === 'snow' && r() < 0.05) {
        const k = r();
        put(
          k < 0.5 ? 'rocks' : k < 0.8 ? `tree${Math.floor(r() * 3)}` : 'snowman',
          r() * TAU,
          R * 0.9,
          k < 0.8 ? 0.42 : 0.62,
        );
      }
    });
    // A lit tree at each end of the cliffs.
    for (const [x, z] of [
      [-HALF_W - 0.4, 0],
      [HALF_W + 0.4, 0],
    ])
      this.props.push({ mesh: 'tree4', x, y: 0, z, s: 0.9, turn: 0, when: 0.8, tree: true });
  }
  open(world: World) {
    this.world = world;
    this.parts = [];
    this.fallen = [];
    this.lights = [];
    this.select.clear();
    this.aim = null;
    this.gfx.clearTrail();
    this.troops.by.clear();
    this.field.open();
    this.start = this.time;
    this.done = 0;
  }
  /** Before the start nobody sees the other side's line. */
  seen(s: Squad) {
    return this.quiet || this.world.started || s.side === this.you;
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
  /** A figure is knocked over. `away` is the direction it falls in. */
  fall(s: Squad, f: Fig, away: number, force = 0.5) {
    const key = s.type + s.side,
      dx = Math.sin(away),
      dz = Math.cos(away),
      y = height(f.x, f.z);
    this.felled?.(s.side, f.x, f.z);
    if (this.fallen.length > 170) this.fallen.shift();
    this.fallen.push({
      key,
      side: s.side,
      x: f.x,
      y,
      z: f.z,
      vx: dx * (0.7 + force * 1.7) + (X() - 0.5) * 0.6,
      vy: 1.3 + force * 1.7 * (0.7 + X() * 0.5),
      vz: dz * (0.7 + force * 1.7) + (X() - 0.5) * 0.6,
      yaw: f.dir,
      ax: dz,
      az: -dx,
      a: 0,
      w: force > 1 ? 7 + X() * 7 : 4 + X() * 2,
      down: false,
      life: 7 + X() * 3,
      big: MOTION[key].wheel ? 1 : 0,
    });
    this.spray(f.x, y + 0.15, f.z, 7, { speed: 1 });
  }
  on(e: Happening) {
    const y = e.x === undefined ? 0 : height(e.x, e.z!);
    if (e.k === 'hurt') {
      this.troops.flash(e.id);
      const at = this.troops.by.get(e.id),
        f = at?.figs[Math.floor(X() * at.figs.length)];
      if (f)
        this.spray(
          f.x,
          y + 0.35,
          f.z,
          3,
          e.shot
            ? { speed: 0.8, size: 0.05 }
            : { col: [3, 2.1, 0.8], glow: 1, a: 0, size: 0.045, life: 0.3, speed: 1.8, g: -2 },
        );
    } else if (e.k === 'strike') this.troops.strike(e.id, this.world.time);
    else if (e.k === 'volley') this.shoot(e.id, e.type, e.side, e.volley);
    else if (e.k === 'land') {
      if (e.type === 'gun') {
        this.spray(e.x, y + 0.1, e.z, 34, { speed: 3, up: 3.2, size: 0.1, life: 1.1 });
        this.smoke(e.x, y + 0.2, e.z, 9, null, 1.3);
        this.light(e.x, e.z, 3.6, 1.6, 0.28);
        this.shake = Math.max(this.shake, 0.16);
        this.print(e.x, e.z, 1.5, 0.5, 0.75, 0.1);
      } else
        for (let i = 0; i < 5; i++)
          this.spray(e.x + (X() - 0.5) * 1.2, y + 0.05, e.z + (X() - 0.5) * 1.2, 2, {
            speed: 0.5,
            size: 0.05,
          });
    } else if (e.k === 'impact') {
      const k = Math.max(e.landed, 0.6 * e.strength),
        [s, t] = [e.id, e.target].map((id) => this.world.byId.get(id));
      // Whoever got the worst of it is thrown over: those who were charged, or those who ran into pikes.
      if (s && t) {
        const to = Math.atan2(t.x - s.x, t.z - s.z);
        if (e.landed) this.troops.knock(t.id, to, e.landed, this.world.time);
        else this.troops.knock(s.id, to + Math.PI, e.strength, this.world.time);
      }
      this.spray(e.x, y + 0.1, e.z, 8 + k * 26, { speed: 1.5 + k * 1.5, up: 1.6 + k, r: 0.5 });
      this.shake = Math.max(this.shake, 0.12 * k);
    } else if (e.k === 'break' || e.k === 'leave')
      this.spray(e.x, y + 0.1, e.z, 12, { speed: 1.2, r: 0.6 });
    else if (e.k === 'calm')
      for (let i = 0; i < 14; i++)
        this.puff(e.x + (X() - 0.5) * 1.2, y + 0.3 + X() * 0.4, e.z + (X() - 0.5) * 1.2, {
          vy: 0.9 + X() * 0.6,
          life: 1.1,
          size: 0.08,
          col: [3.4, 2.3, 0.7],
          glow: 1,
          a: 0,
        });
    else if (e.k === 'dead') {
      const t = this.troops.by.get(e.id);
      for (const f of t?.figs ?? []) this.fall(t!.s, f, X() * TAU);
    } else if (e.k === 'over') {
      this.done = this.time;
      this.winner = e.winner;
    }
  }
  /** Muzzles and smoke. What flies is drawn from the volley itself. */
  shoot(id: number, type: UnitKey, side: Side, v: Volley) {
    this.troops.shoot(id, this.world.time);
    const t = this.troops.by.get(id);
    if (!t) return;
    const a = Math.atan2(MIDDLE[v.to][0] - MIDDLE[v.from][0], MIDDLE[v.to][1] - MIDDLE[v.from][1]),
      [fx, fz] = forward(a);
    for (const f of t.figs) {
      const y = height(f.x, f.z);
      if (type === 'gun' && side === 0) {
        this.smoke(f.x + fx * 0.55, y + 0.4, f.z + fz * 0.55, 9, a, 1.1);
        this.light(f.x + fx * 0.8, f.z + fz * 0.8, 4.5, 2, 0.3);
        this.spray(f.x + fx * 0.6, y + 0.42, f.z + fz * 0.6, 8, {
          col: [5, 2.4, 0.6],
          glow: 1,
          a: 0,
          size: 0.09,
          life: 0.25,
          speed: 2.5,
        });
      } else if (type === 'gun') this.spray(f.x, y + 0.5, f.z, 5, { size: 0.05 });
      else if (side === 0) {
        this.smoke(f.x + fx * 0.3, y + 0.5, f.z + fz * 0.3, 1, a, 0.5);
        this.puff(f.x + fx * 0.3, y + 0.5, f.z + fz * 0.3, {
          col: [6, 3.4, 1.2],
          glow: 1,
          a: 0,
          size: 0.16,
          life: 0.09,
        });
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
    const ground = (x: number, z: number) =>
      Math.abs(x) > HALF_W || Math.abs(z) > HALF_H ? -0.3 : height(x, z);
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
    this.night += (clamp(this.world.time / 700) * 0.8 - this.night) * (1 - Math.exp(-dt * 0.7));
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
      { go } = this,
      now = w.time - (1 - alpha) * 0.05,
      over = this.done && this.time - this.done;
    this.troops.update(
      w,
      w.started ? alpha : 1,
      go,
      this.time,
      (s) => this.seen(s),
      (s, f, away) => this.fall(s, f, away),
    );
    for (const { s, figs } of this.troops.by.values()) {
      const key = s.type + s.side,
        M = MOTION[key],
        tint = TINT[s.side],
        glow = this.select.has(s.id) ? 1 : this.hover === s.id ? 0.45 : 0,
        fight = s.mode === 'fight' || s.mode === 'shoot',
        brace = s.type === 'pike' && s.still > 0 && w.time - s.still > 2;
      figs.forEach((f, i) => {
        const { x, z, going } = f,
          y0 = height(x, z),
          start = pop(
            Math.min((this.time - this.start - i * 0.02) * 2, (this.time - f.born) * 2.5),
          );
        if (start <= 0) return;
        const pace = clamp(going / 0.8),
          was = Math.sin(f.phase);
        f.phase += (going * go * Math.PI) / (M.rock ? 0.75 : 0.36);
        f.ready += ((fight || brace ? 1 : 0) - f.ready) * (1 - Math.exp(-go * 7));
        f.flash = Math.max(0, f.flash - go * 5);
        f.wheel += (going * go) / (M.wheel ?? 1);
        let y = y0,
          roll = 0,
          pitch = 0,
          fwd = 0,
          arm = lerp(M.carry, M.ready, f.ready),
          b = 0;
        if (M.wheel) {
          b = f.wheel;
          y += Math.abs(Math.sin(f.phase * 1.7)) * 0.012 * pace;
        } else if (M.rock) {
          pitch = Math.sin(f.phase) * M.rock * (0.25 + pace) * (going > 0.1 ? 1 : 0.3);
          y += Math.abs(Math.sin(f.phase)) * 0.1 * pace;
          if (going < 0.1) pitch = Math.sin(this.time * 1.6 + f.seed * 9) * 0.025;
        } else {
          y += Math.abs(Math.sin(f.phase)) * 0.085 * pace;
          roll = Math.sin(f.phase) * 0.11 * pace;
          pitch = 0.07 * pace;
          if (going < 0.1) roll = Math.sin(this.time * 1.3 + f.seed * 20) * 0.018;
        }
        if (go && going > 0.35 && Math.sign(Math.sin(f.phase)) !== Math.sign(was)) {
          const [rx, rz] = rightOf(f.dir),
            q = (was > 0 ? 1 : -1) * 0.05;
          if (M.wheel) {
            this.print(x + rx * 0.2, z + rz * 0.2, 0.13, 0.6);
            this.print(x - rx * 0.2, z - rz * 0.2, 0.13, 0.6);
          } else this.print(x + rx * q, z + rz * q, M.rock ? 0.36 : 0.25, 0.42);
          if (M.rock && going > 1.5 && X() < 0.4)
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
          roll += Math.sin(this.time * 24 + f.seed * 9) * 0.06;
          pitch += 0.14;
        }
        if (over && s.side === this.winner) {
          const j = this.time * 6 + f.seed * 6;
          y += Math.abs(Math.sin(j)) * 0.3;
          roll = Math.sin(j) * 0.12;
          arm = M.carry + Math.sin(j * 1.3) * 0.3;
        }
        const lie = lying(f, now),
          [ox, oz] = forward(f.fell);
        if (lie) {
          // A cannon only rocks. Everybody else goes flat on the snow, a little further back.
          arm = lerp(arm, M.carry, lie);
          fwd *= 1 - lie;
          pitch *= 1 - lie;
          y += (M.wheel ? 0.1 : 0.13) * lie;
          if (now - f.down < 0.26) y += Math.sin(((now - f.down) / 0.26) * Math.PI) * 0.22;
          if (go && now - f.down < 0.3 && X() < 0.35)
            this.spray(x + ox * 0.3, y0 + 0.06, z + oz * 0.3, 2, { speed: 0.9, up: 1, size: 0.06 });
        }
        const [fx, fz] = forward(f.dir),
          tip = about(oz, 0, -ox, lie * (M.wheel ? 0.4 : 1.5)),
          q = mul(
            tip,
            mul(about(0, 1, 0, f.dir), mul(about(1, 0, 0, pitch), about(0, 0, 1, roll))),
          );
        G.put(
          key,
          x + fx * fwd + ox * lie * 0.22,
          y + (1 - Math.min(1, start)) * 1.5,
          z + fz * fwd + oz * lie * 0.22,
          start,
          q[0],
          q[1],
          q[2],
          q[3],
          arm,
          b,
          glow,
          f.flash,
          ...tint,
          1,
        );
      });
    }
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

  scenery() {
    const G = this.gfx,
      T = this.time - this.start,
      t = this.time;
    G.stand('table', 0, 0, 0);
    G.stand('clutter', 0, 0, 0);
    G.stand('ground', 0, 0, 0);
    const glow = (x: number, z: number, r: number, k: number) =>
      G.add(G.lamps, x, 0, z, r * 2, WARM[0] * k, WARM[1] * k, WARM[2] * k, 1);
    for (const [x, z, k] of LAMPS)
      glow(x, z, 17, (k / 3) * (0.62 + 0.05 * Math.sin(t * 9 + x) * Math.sin(t * 6.1 + z)));
    for (const p of this.props) {
      const k = pop(T - p.when);
      if (k <= 0) continue;
      if (p.mesh === 'tree4') glow(p.x, p.z, 7, 0.5 * k);
      if (p.tree) {
        const a = Math.sin(t * 0.9 + p.x) * 0.012,
          q = mul(about(0, 0, 1, a), about(0, 1, 0, p.turn));
        G.put(p.mesh, p.x, p.y, p.z, p.s * k, q[0], q[1], q[2], q[3], 0, 0, 1);
      } else G.stand(p.mesh, p.x, p.y, p.z, p.turn, p.s * k);
    }
    // Whose end of the table is whose.
    for (const side of [0, 1])
      for (const s of [-1, 1]) {
        const [x, z] = [s * (HALF_W + 0.35), (side ? -1 : 1) * (HALF_H - 1.2)];
        G.stand('pole', x, 0, z, 0, 1.2);
        G.stand('flag', x + 0.02, 1.62, z, Math.sin(t * 0.5) * 0.3, 1.3, 1, TINT[side]);
        glow(x, z, 5, 0.3);
      }
  }

  /** A few streaks of wind behind a squad that charges. They get longer as the charge gets stronger. More than a few are only a mess. */
  wind(alpha: number) {
    const G = this.gfx,
      now = this.world.time - (1 - alpha) * 0.05;
    for (const t of this.troops.by.values()) {
      t.wind += (charging(this.world, t.s) - t.wind) * (1 - Math.exp(-this.go * 6));
      if (t.wind < 0.12) continue;
      const { s } = t,
        way = s.x === s.px && s.z === s.pz ? t.dir : Math.atan2(s.x - s.px, s.z - s.pz),
        [fx, fz] = forward(way),
        [rx, rz] = rightOf(way),
        n = 5,
        wide = t.wide + 0.25,
        // Thicker from far away, like the arcs.
        thick = Math.min(2, Math.max(1, (G.eye?.dist ?? 0) / 18));
      for (let i = 0; i < n; i++) {
        const seed = ((i * 61 + s.id * 17) % 97) / 97,
          // Each of them passes from the front to the back, and starts again on another line.
          turn = now * (1.1 + seed * 0.4) + seed * 7,
          k = turn - Math.floor(turn),
          // One to each strip of its width, so that they never come in a bunch.
          lane = ((i + ((Math.floor(turn) * 37 + i * 53) % 101) / 101) / n) * 2 - 1,
          a = lane * wide,
          b = lerp(0, -wide - 1.3, k),
          x = t.x + rx * a + fx * b,
          z = t.z + rz * a + fz * b;
        G.put(
          'streak',
          x,
          height(x, z) + 0.15 + seed * 0.6,
          z,
          (0.7 + 0.8 * t.wind) * thick,
          0,
          Math.sin(way / 2),
          0,
          Math.cos(way / 2),
          0,
          0,
          0.6,
          0,
          1,
          1,
          1,
          Math.sin(k * Math.PI) * t.wind * 0.7,
        );
      }
    }
  }

  /** Every volley is one thing to the rules. Here it is as many corks or matches as there are figures on the hex. */
  flying(alpha: number) {
    const w = this.world,
      G = this.gfx,
      now = w.time - (1 - alpha) * 0.05;
    for (const v of w.volleys) {
      const gun = v.type === 'gun',
        [x0, z0] = MIDDLE[v.from],
        [x1, z1] = MIDDLE[v.to],
        d = Math.hypot(x1 - x0, z1 - z0),
        n = gun ? 2 : 8,
        late = gun ? 0 : 0.14,
        arc = rise(gun, d, 0.5);
      for (let i = 0; i < n; i++) {
        const seed = ((v.id * 37 + i * 61) % 97) / 97,
          seed2 = ((v.id * 53 + i * 29) % 89) / 89,
          t = (now - v.t0) / (v.t1 - v.t0) + (seed - 1) * late;
        if (t <= 0 || t >= 1) continue;
        const a0 = seed * TAU,
          a1 = seed2 * TAU,
          sx = x0 + Math.sin(a0) * 0.55,
          sz = z0 + Math.cos(a0) * 0.55,
          ex = x1 + Math.sin(a1) * (gun ? 0.3 : 0.7) * seed,
          ez = z1 + Math.cos(a1) * (gun ? 0.3 : 0.7) * seed,
          y0 = height(sx, sz) + 0.45,
          y1 = height(ex, ez) + 0.1,
          x = lerp(sx, ex, t),
          z = lerp(sz, ez, t),
          y = lerp(y0, y1, t) + arc * 4 * t * (1 - t),
          vy = (y1 - y0) / d + (arc * 4 * (1 - 2 * t)) / d;
        if (gun) {
          G.put(v.side ? 'chunk' : 'ball', x, y, z, 1.3, ...about(0.6, 0.8, 0, now * 9 + i));
          if (this.go && X() < 0.5)
            this.puff(x, y, z, {
              life: 0.5,
              size: 0.09,
              grow: 0.2,
              a: 0.25,
              col: [0.85, 0.87, 0.92],
            });
          continue;
        }
        const q = mul(about(0, 1, 0, Math.atan2(ex - sx, ez - sz)), about(1, 0, 0, -Math.atan(vy)));
        if (v.side) {
          G.put('match', x, y, z, 1.4, ...q);
          G.add(G.points, x, y, z, 0.2, 1.6, 0.62, 0.14, 0);
        } else {
          G.put('cork', x, y, z, 1.4, ...q);
          G.add(G.points, x, y, z, 0.12, 1.2, 0.8, 0.35, 0);
        }
      }
    }
  }

  fill(alpha: number): Scene {
    const G = this.gfx;
    this.alpha = alpha;
    G.reset();
    this.scenery();
    this.figures(alpha);
    this.flying(alpha);
    this.wind(alpha);
    if (!this.quiet) this.field.draw(this);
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
      snowfall: this.snowfall,
    };
  }
}
