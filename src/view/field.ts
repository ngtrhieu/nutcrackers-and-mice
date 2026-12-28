// The marks on the snow that the prototype adds (issue 19): the small hexes, the paths and where they end, the way each
// squad faces, and a ring under the ones that are selected. Like the rest of the view, it never changes the battle.
import { forward } from '../sim/arrange.ts';
import { EDGE, FACES, HEX, hexes, turnTo } from '../sim/hexes.ts';
import type { Switches } from '../app/prototype.ts';
import type { Vec3 } from '../gfx/kit.ts';
import type { Renderer } from '../gfx/renderer.ts';
import type { Board } from '../sim/board.ts';
import type { Point, Side, Squad } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Plan } from '../ui/plan.ts';

/** The six sides of a place, lit for a moment so that one can be chosen. */
export interface Wheel {
  x: number;
  z: number;
  r: number;
  /** The side that is chosen now. */
  face: number;
  /** The side under the pointer. */
  over: number | null;
  /** When it goes out, on the clock of the view, and how long it is lit. */
  until: number;
  lit: number;
}
/** What it needs to know, each frame. */
export interface Sight {
  gfx: Renderer;
  world: World;
  you: Side;
  tries: Switches;
  select: Set<number>;
  plan: Plan | null;
  wheel: Wheel | null;
  /** Where the player is pointing. */
  focus: Point | null;
  time: number;
  /** How far between the last step of the battle and the next, 0 to 1. */
  alpha: number;
}
interface Seen {
  x: number;
  z: number;
  dir: number;
}
/** An edge of the grid, or a third of one, where it leans on a hill. */
interface Stroke {
  mesh: 'edge' | 'bit';
  x: number;
  y: number;
  z: number;
  turn: [number, number, number, number];
}

const GOLD: Vec3 = [1, 0.72, 0.25],
  PALE: Vec3 = [1, 0.93, 0.75],
  RED: Vec3 = [1, 0.26, 0.16],
  BLUE: Vec3 = [0.5, 0.78, 1],
  DARK: Vec3 = [0.05, 0.02, 0.06],
  MICE: Vec3 = [0.62, 0.42, 1],
  TOYS: Vec3 = [1, 0.36, 0.26],
  LIFT = 0.05,
  clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Rounds the corners off a path. The ends stay where they are. */
export function soften(pts: Point[]): Point[] {
  for (let n = 0; n < 3 && pts.length > 2; n++) {
    const out: Point[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]],
        // On a long stretch, only the last bit before the corner bends.
        k = Math.min(0.25, 0.7 / (n + 1) / (far(a, b) || 1)),
        mix = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (i) out.push(mix(k));
      if (i < pts.length - 2) out.push(mix(1 - k));
    }
    out.push(pts.at(-1)!);
    pts = out;
  }
  return pts;
}

export class Field {
  seen: Map<number, Seen>;
  /** Paths that the battle doesn't have to hand, because the squad is busy on the way. */
  found: Map<number, { to: string; t: number; pts: Point[] }>;
  grid: { board: Board; strokes: Stroke[] } | null;
  /** How far the grid has faded in. */
  shown: number;
  last: number;
  s!: Sight;

  constructor() {
    this.seen = new Map();
    this.found = new Map();
    this.grid = null;
    this.shown = 0;
    this.last = 0;
  }
  open() {
    this.seen.clear();
    this.found.clear();
    this.grid = null;
    this.shown = 0;
  }

  draw(s: Sight) {
    this.s = s;
    const dt = clamp(s.time - this.last, 0, 0.1),
      { tries: T, world: w } = s,
      mine = w.mine(s.you),
      chosen = mine.filter((q) => s.select.has(q.id));
    this.last = s.time;
    for (const q of w.squads) this.see(q, dt);
    for (const id of this.seen.keys()) if (!w.byId.has(id)) this.seen.delete(id);
    for (const id of this.found.keys()) if (!w.byId.has(id)) this.found.delete(id);

    const grid = T.hexes && (chosen.length || s.plan) ? 1 : 0;
    this.shown += (grid - this.shown) * (1 - Math.exp(-dt * (grid ? 9 : 4)));
    if (this.shown > 0.02) this.hexes(this.shown);
    if (T.paths) for (const q of mine) this.path(q, s.select.has(q.id));
    if (T.facing) for (const q of w.squads) this.arc(q, s.select.has(q.id));
    if (T.cards) for (const q of chosen) this.ring(q);
    if (s.plan && (T.paths || T.hexes || T.facing)) this.plan(s.plan);
    if (s.wheel) this.wheel(s.wheel);
  }

  // ---------- laying things on the snow ----------
  height(x: number, z: number) {
    const b = this.s.world.board;
    return b.tileAt(x, z) ? b.height(x, z) : 0;
  }
  /** Something flat and about `size` across, leaning with the ground. */
  lay(
    mesh: string,
    x: number,
    z: number,
    turn: number,
    scale: number,
    size: number,
    col: Vec3,
    a: number,
    up = 0,
    glow = 0.35,
  ) {
    const h = (dx: number, dz: number) => this.height(x + dx * size, z + dz * size),
      sx = (h(1, 0) - h(-1, 0)) / (2 * size),
      sz = (h(0, 1) - h(0, -1)) / (2 * size);
    let y = h(0, 0);
    const base = y;
    for (const [i, j] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [0.7, 0.7],
      [-0.7, 0.7],
      [0.7, -0.7],
      [-0.7, -0.7],
    ])
      y = Math.max(y, base + h(i, j) - base - (sx * i + sz * j) * size);
    const l = Math.hypot(sx, sz),
      lean = Math.atan(l) / 2,
      k = l ? Math.sin(lean) / l : 0,
      // The way up leans against the slope; its axis lies in the ground, across it.
      [tx, tz, tw] = [sz * k, -sx * k, Math.cos(lean)],
      [cy, sy] = [Math.cos(turn / 2), Math.sin(turn / 2)];
    this.s.gfx.put(
      mesh,
      x,
      y + LIFT + up,
      z,
      scale,
      tx * cy - tz * sy,
      tw * sy,
      tx * sy + tz * cy,
      tw * cy,
      0,
      0,
      glow,
      0,
      ...col,
      a,
    );
  }
  /** Marks along a line, moving slowly the way it goes. */
  trail(pts: Point[], mesh: 'dash' | 'chevron', col: Vec3, a: number, stop = 0.5) {
    const G = this.s.gfx,
      gap = mesh === 'dash' ? 0.42 : 0.55,
      size = mesh === 'dash' ? 1 : 0.34,
      long = pts.slice(1).reduce((n, p, i) => n + far(pts[i], p), 0);
    let next = 0.75 + ((this.s.time * 0.55) % 1) * gap,
      gone = 0;
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]],
        d = far(p, q);
      if (!d) continue;
      const [ux, uz] = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
      for (; next <= gone + d; next += gap) {
        if (next > long - stop) return;
        const t = next - gone,
          x = p[0] + ux * t,
          z = p[1] + uz * t,
          h0 = this.height(x - ux * 0.14, z - uz * 0.14),
          h1 = this.height(x + ux * 0.14, z + uz * 0.14),
          // They fade in at the squad and out where it ends, so that nothing pops.
          k = a * clamp((next - 0.7) * 2.5) * clamp((long - stop - next) * 2.5);
        const [yaw, dip] = [Math.atan2(ux, uz) / 2, -Math.atan2(h1 - h0, 0.28) / 2];
        G.put(
          mesh,
          x,
          (h0 + h1) / 2 + LIFT + 0.02,
          z,
          size,
          Math.cos(yaw) * Math.sin(dip),
          Math.sin(yaw) * Math.cos(dip),
          -Math.sin(yaw) * Math.sin(dip),
          Math.cos(yaw) * Math.cos(dip),
          0,
          0,
          0.5,
          0,
          ...col,
          k,
        );
      }
      gone += d;
    }
  }

  // ---------- squads ----------
  see(q: Squad, dt: number) {
    // The battle moves in steps, and in slow motion they are far apart. Follow the figures, which are drawn in between.
    const { alpha } = this.s,
      n = q.figs.length || 1,
      x = q.figs.reduce((a, f) => a + f.px + (f.x - f.px) * alpha, 0) / n,
      z = q.figs.reduce((a, f) => a + f.pz + (f.z - f.pz) * alpha, 0) / n,
      o = this.seen.get(q.id);
    if (!o) this.seen.set(q.id, { x, z, dir: q.dir });
    else {
      const k = 1 - Math.exp(-dt * 12);
      o.x += (x - o.x) * k;
      o.z += (z - o.z) * k;
      o.dir += turnTo(o.dir, q.dir) * k;
    }
  }
  size(q: Squad) {
    return q.type === 'hero' ? 1 : q.type === 'gun' ? 1.35 : 1.5;
  }
  ring(q: Squad) {
    const o = this.seen.get(q.id)!,
      r = this.size(q) * (this.s.tries.facing ? 0.84 : 0.92),
      a = 0.85 + 0.15 * Math.sin(this.s.time * 4);
    this.lay('ring', o.x, o.z, 0, r * 1.09, r, DARK, 0.5);
    this.lay('ring', o.x, o.z, 0, r, r, GOLD, a, 0.01, 0.3);
  }
  arc(q: Squad, on: boolean) {
    if (q.mode === 'rout') return;
    const o = this.seen.get(q.id)!,
      r = this.size(q);
    if (!on) {
      this.lay('front', o.x, o.z, o.dir, r, r, q.side ? MICE : TOYS, 0.42);
      return;
    }
    this.lay('front', o.x, o.z, o.dir, r, r, PALE, 0.8, 0.01, 0.05);
    this.lay('flank', o.x, o.z, o.dir + Math.PI / 2, r, r, BLUE, 0.6, 0, 0);
    this.lay('flank', o.x, o.z, o.dir - Math.PI / 2, r, r, BLUE, 0.6, 0, 0);
    this.lay('front', o.x, o.z, o.dir + Math.PI, r, r, RED, 0.7, 0, 0.1);
  }

  // ---------- paths ----------
  path(q: Squad, on: boolean) {
    const w = this.s.world,
      o = q.order;
    if (!o) return;
    const here = this.seen.get(q.id)!,
      from: Point = [here.x, here.z],
      [mesh, k]: ['chevron' | 'dash', number] = on ? ['chevron', 0.95] : ['dash', 0.5];
    if (o.kind === 'attack') {
      const foe = o.castle ? w.castles[1 - q.side] : w.byId.get(o.target!);
      if (!foe) return;
      const at = foe.castle ? foe : (this.seen.get(foe.id) ?? foe),
        r = foe.castle ? 2.3 : 1.4;
      if (far(from, [at.x, at.z]) > r + 0.9) {
        const way = q.path?.length ? q.path.slice(0, -1) : [];
        this.trail(soften([from, ...way, [at.x, at.z]]), mesh, RED, k, r);
      }
      this.lay('ring', at.x, at.z, 0, r, r, RED, on ? 0.9 : 0.4);
      return;
    }
    let pts: Point[] =
      q.path && (q.mode === 'march' || q.mode === 'idle') ? q.path : this.find(q, o.x, o.z);
    let end = o;
    pts = [from, ...pts];
    for (const n of q.next)
      if (n.kind === 'go') {
        pts.push([n.x, n.z]);
        end = n;
      }
    this.trail(soften(pts), mesh, GOLD, k, 0.85);
    this.end(end.x, end.z, end.face ?? here.dir, on ? GOLD : PALE, on ? 0.8 : 0.3);
  }
  find(q: Squad, x: number, z: number) {
    const to = `${x} ${z}`,
      was = this.found.get(q.id);
    if (was && was.to === to && this.s.time - was.t < 1) return was.pts;
    const pts = this.s.world.board.path(q.x, q.z, x, z) ?? [];
    this.found.set(q.id, { to, t: this.s.time, pts });
    return pts;
  }
  /** Where a squad will stand, and which way it will face. */
  end(x: number, z: number, face: number, col: Vec3, a: number) {
    this.lay('hex', x, z, FACES[0], 1, EDGE * 0.8, col, a);
    const [fx, fz] = forward(face);
    this.lay('arrow', x + fx * 0.42, z + fz * 0.42, face, 0.62, 0.3, col, a, 0.03, 0.8);
  }
  plan(p: Plan) {
    const w = this.s.world,
      beat = 0.8 + 0.2 * Math.sin(this.s.time * 6),
      col = p.attack ? RED : GOLD;
    for (const [id, way] of p.ways) {
      const o = this.seen.get(id);
      if (!o || !w.byId.has(id)) continue;
      const pts: Point[] = [[o.x, o.z], ...way.slice(1)];
      this.trail(soften(pts), 'chevron', col, 0.9, p.target?.r ?? 0.85);
    }
    if (p.target) this.lay('ring', p.target.x, p.target.z, 0, p.target.r, p.target.r, RED, beat);
    for (const q of p.places) {
      this.lay('hex', q.x, q.z, FACES[0], 1.06, EDGE * 0.8, DARK, 0.35);
      this.end(q.x, q.z, q.face, GOLD, beat);
    }
  }

  // ---------- the grid ----------
  hexes(k: number) {
    const { world: w, gfx: G, focus, plan } = this.s;
    if (this.grid?.board !== w.board) this.grid = { board: w.board, strokes: this.rule(w.board) };
    const lit: Point[] = plan?.places.map((p) => [p.x, p.z]) ?? [];
    if (focus) lit.push(focus);
    for (const s of this.grid.strokes) {
      let near = 0;
      for (const p of lit) near = Math.max(near, 1 - far(p, [s.x, s.z]) / 6);
      G.put(s.mesh, s.x, s.y, s.z, 1, ...s.turn, 0, 0, 0.2, 0, ...PALE, k * (0.17 + 0.33 * near));
    }
  }
  rule(b: Board): Stroke[] {
    // Every edge once, and in three pieces where the ground isn't flat.
    const out: Stroke[] = [],
      all = hexes(b),
      had = new Set<string>(),
      h = (x: number, z: number) => (b.tileAt(x, z) ? b.height(x, z) : 0);
    for (const t of all.values())
      for (const a of FACES) {
        const [fx, fz] = forward(a),
          x = t.x + (fx * HEX) / 2,
          z = t.z + (fz * HEX) / 2,
          key = `${Math.round(x * 20)} ${Math.round(z * 20)}`;
        if (had.has(key)) continue;
        had.add(key);
        const [ux, uz] = [fz, -fx],
          yaw = Math.atan2(ux, uz) / 2,
          half = EDGE / 2,
          flat = [-1, 0, 1].every((i) => Math.abs(h(x + ux * half * i, z + uz * half * i)) < 0.06);
        for (const i of flat ? [0] : [-1, 0, 1]) {
          const long = flat ? EDGE : EDGE / 3,
            px = x + ux * long * i,
            pz = z + uz * long * i,
            h0 = h(px - (ux * long) / 2, pz - (uz * long) / 2),
            h1 = h(px + (ux * long) / 2, pz + (uz * long) / 2),
            dip = flat ? 0 : -Math.atan2(h1 - h0, long) / 2;
          out.push({
            mesh: flat ? 'edge' : 'bit',
            x: px,
            y: (h0 + h1) / 2 + LIFT,
            z: pz,
            turn: [
              Math.cos(yaw) * Math.sin(dip),
              Math.sin(yaw) * Math.cos(dip),
              -Math.sin(yaw) * Math.sin(dip),
              Math.cos(yaw) * Math.cos(dip),
            ],
          });
        }
      }
    return out;
  }

  // ---------- choosing a side ----------
  wheel(o: Wheel) {
    const left = o.until - this.s.time;
    if (left <= 0) return;
    const age = o.lit - left,
      k = clamp(left * 3) * clamp(age * 8);
    this.lay('hex', o.x, o.z, FACES[0], 1.12, 0.9, PALE, k * 0.5);
    for (const a of FACES) {
      const on = o.over === null ? Math.abs(turnTo(a, o.face)) < 0.1 : a === o.over,
        [fx, fz] = forward(a),
        r = o.r * (1 + 0.05 * Math.sin(this.s.time * 7 - age));
      // A dark edge first, so that it reads on snow as well as on ice.
      this.lay(
        'arrow',
        o.x + fx * r,
        o.z + fz * r,
        a,
        o.r * (on ? 0.92 : 0.78),
        0.4,
        DARK,
        k * 0.75,
        0.03,
        0,
      );
      this.lay(
        'arrow',
        o.x + fx * r,
        o.z + fz * r,
        a,
        o.r * (on ? 0.72 : 0.55),
        0.4,
        on ? GOLD : PALE,
        k * (on ? 1 : 0.7),
        0.06,
        on ? 1.2 : 0.5,
      );
    }
  }
}
