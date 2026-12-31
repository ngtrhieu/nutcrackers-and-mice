// The marks on the snow: the hexes squads stand on, where they may be placed before the battle, the paths and where they end.
// Like the rest of the view, it never changes the battle.
import type { Vec3 } from '../gfx/kit.ts';
import type { Renderer } from '../gfx/renderer.ts';
import {
  COUNT,
  GROUND,
  MIDDLE,
  NEAR,
  R,
  W,
  angleOf,
  colOf,
  rowOf,
  forward,
  height,
  isHome,
} from '../sim/map.ts';
import { beside } from '../sim/forms.ts';
import { lay, reach } from '../sim/march.ts';
import { blind, cover, rise, targets } from '../sim/volley.ts';
import type { Cell, Point, Side, Squad } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Aim } from './stage.ts';
import type { Troops } from './troops.ts';

/** What it needs to know, each frame. */
export interface Sight {
  gfx: Renderer;
  world: World;
  you: Side;
  select: Set<number>;
  aim: Aim | null;
  time: number;
  troops: Troops;
  seen: (s: Squad) => boolean;
}

export const GOLD: Vec3 = [1, 0.72, 0.25],
  RED: Vec3 = [1, 0.26, 0.16],
  /** The way to an attack. */
  WAR: Vec3 = [0.95, 0.04, 0.06],
  RANGE: Vec3 = [1, 0.85, 0.6],
  /** The signs for no shooting. */
  NO: Vec3 = [0.8, 0.03, 0.03],
  /** Too near to shoot at. */
  DARK: Vec3 = [0.1, 0.05, 0.14],
  /** The edge of the zone where squads are placed. */
  RIM: Vec3 = [1, 0.95, 0.8],
  /** What lies in front of a squad. */
  AHEAD: Vec3 = [1, 0.3, 0.02];
const TEAM: Vec3[] = [
    [0.95, 0.2, 0.12],
    [0.36, 0.24, 0.95],
  ],
  /** The same for the arcs of their shots, deeper, as they are seen against the snow. */
  FLIES: Vec3[] = [
    [0.85, 0.05, 0.03],
    [0.2, 0.08, 0.8],
  ],
  LIFT = 0.035,
  // The mesh has a side straight ahead; the hexes of the map have a corner there.
  FLAT = Math.PI / 2,
  clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What to draw of a way: where it bends, and its end. In between it is straight. */
const corners = (path: Cell[], bends: Cell[]) =>
    path.filter((c, i) => i === path.length - 1 || bends.includes(c)).map((c) => MIDDLE[c]),
  seen = (q: Squad, path: Cell[]) => corners(path, lay(q, path).bends);
/** Rounds the corners off a path. The ends stay where they are. */
export function soften(pts: Point[]): Point[] {
  for (let n = 0; n < 3 && pts.length > 2; n++) {
    const out: Point[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]],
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
  /** How strong each hex is marked under a squad, so that marks fade over and don't jump. */
  glow: Map<string, number>;
  /** Around what the chosen squad can shoot at, the sides of hexes, each as its hex times seven and its direction. With 6 for the
   * direction, a hex that is too near. With how strong they are to be; `rim` is how strong they are drawn by now. */
  edge: Map<number, number>;
  rim: Map<number, number>;
  /** Which squad and which hexes that is for. */
  shooter: string;
  /** The arcs from those who shoot to those they shoot at, by the numbers of both, and how strong they are drawn by now. */
  arcs: Map<string, number>;
  /** How strong the zone is drawn, where squads are placed before the start. It fades when the battle begins. */
  home: number;
  last: number;
  s!: Sight;

  constructor() {
    this.glow = new Map();
    this.edge = new Map();
    this.rim = new Map();
    this.shooter = '';
    this.home = 0;
    this.arcs = new Map();
    this.last = 0;
  }
  open() {
    this.glow.clear();
    this.edge.clear();
    this.rim.clear();
    this.arcs.clear();
    this.home = 0;
    this.shooter = '';
  }

  draw(s: Sight) {
    this.s = s;
    const dt = clamp(s.time - this.last, 0, 0.1),
      { world: w } = s,
      ease = 1 - Math.exp(-dt * 11);
    this.last = s.time;
    this.home = w.started ? this.home * (1 - ease * 0.4) : 1;
    if (this.home > 0.01) this.zone(this.home);

    // Under each squad, in its colour. The one that is chosen glows.
    const now = new Map<string, number>();
    for (const q of w.squads) {
      if (!s.seen(q) || q.mode === 'rout') continue;
      const on = s.select.has(q.id);
      const who = on ? 2 : q.side,
        full = on ? 0.95 : 0.36,
        t = s.troops.by.get(q.id);
      // Changing formation or turning, the marks go over with the figures.
      if (t && t.gone < 1) {
        for (const c of t.old)
          now.set(`${c} ${who}`, full * (t.cells.includes(c) ? 1 : 1 - t.gone));
        for (const c of t.cells) if (!t.old.includes(c)) now.set(`${c} ${who}`, full * t.gone);
      } else for (const c of q.cells) now.set(`${c} ${who}`, full);
    }
    for (const k of new Set([...this.glow.keys(), ...now.keys()])) {
      const v = this.glow.get(k) ?? 0,
        n = v + ((now.get(k) ?? 0) - v) * (w.started ? ease : 1);
      if (n < 0.01) this.glow.delete(k);
      else {
        this.glow.set(k, n);
        const [c, who] = k.split(' ').map(Number);
        this.hex(c, who === 2 ? GOLD : TEAM[who], n, who === 2 ? 0.95 : 0.9);
      }
    }
    for (const q of w.squads) {
      const t = s.troops.by.get(q.id);
      if (!t || q.mode === 'rout') continue;
      const on = s.select.has(q.id);
      if (!on && w.started) continue;
      // Scattered lies on three hexes. Out in front of them, or it couldn't be told from their marks.
      const [fx, fz] = forward(t.dir),
        out = q.form === 'scattered' ? 1.5 : 0;
      this.arrow(t.x + fx * out, t.z + fz * out, t.dir, on ? GOLD : TEAM[q.side], on ? 0.95 : 0.5);
    }
    for (const q of w.mine(s.you)) this.path(q, s.select.has(q.id));
    this.range(ease);
    this.shots(ease);
    if (s.aim) this.plan(s.aim);
  }

  // ---------- where they may be placed ----------
  /** Before the start: the zone is filled in the colour of the army with a bright edge around it, and all else lies in the shade. */
  zone(k: number) {
    const { you, gfx: G } = this.s;
    for (let c = 0; c < COUNT; c++) {
      const [x, z] = MIDDLE[c],
        mine = isHome(c, you);
      if (G.deep(x, height(x, z), z) === null) continue; // out of sight
      if (GROUND[c] !== 'cliff')
        this.lay(
          'floor',
          x,
          z,
          FLAT,
          1,
          R * 0.8,
          mine ? TEAM[you] : DARK,
          k * (mine ? 0.13 : 0.12),
          0,
          0.1,
        );
      if (!mine) continue;
      this.hex(c, TEAM[you], k * 0.3, 0.97);
      for (const [i, n] of NEAR[c].entries()) {
        if (isHome(n, you)) continue;
        const a = ((i + 0.5) * Math.PI) / 3,
          [fx, fz] = forward(a);
        this.lay('edge', x + (fx * W) / 2, z + (fz * W) / 2, a, 1, R * 0.5, RIM, k, 0.02);
      }
    }
  }

  // ---------- how far it shoots ----------
  /** A bright edge around everything the chosen squad can reach, on all sides: from where it stands, or from where the player is
   * about to send it. What is too near for a cannon is dark, with signs that say no shooting. It has no edge: that would be taken
   * for the end of its range. */
  range(ease: number) {
    const { world: w, aim, troops } = this.s,
      q = w.byId.get([...this.s.select][0] ?? 0),
      t = q && troops.by.get(q.id),
      plan = aim?.id === q?.id ? aim?.plan : null,
      from =
        !q?.u.shoots || !t || q.mode === 'rout'
          ? []
          : (plan?.cells ?? (t.gone < 1 ? t.cells : q.cells)),
      key = `${q?.id} ${from} ${w.started}`;
    if (key !== this.shooter) {
      this.shooter = key;
      this.edge.clear();
      if (from.length) {
        const near = blind(q!, from),
          inside = new Set([...cover(q!, from), ...near]);
        for (const c of inside)
          NEAR[c].forEach((n, k) => {
            if (!inside.has(n)) this.edge.set(c * 7 + k, 0.9);
          });
        // Before the start the signs would say that no squad can be placed there.
        if (w.started) for (const c of near) if (!from.includes(c)) this.edge.set(c * 7 + 6, 1);
      }
    }
    // From hex to hex it fades over, like the marks under the squads.
    for (const e of this.edge.keys()) if (!this.rim.has(e)) this.rim.set(e, 0);
    for (const [e, v] of this.rim) {
      const n = v + ((this.edge.get(e) ?? 0) - v) * ease;
      if (n < 0.01 && !this.edge.has(e)) {
        this.rim.delete(e);
        continue;
      }
      this.rim.set(e, n);
      const [x, z] = MIDDLE[Math.floor(e / 7)],
        k = e % 7;
      if (k === 6) {
        this.lay('floor', x, z, FLAT, 1, R * 0.8, DARK, n * 0.32, 0, 0);
        // A sign on every third hex, none of them side by side.
        const c = Math.floor(e / 7),
          row = rowOf(c);
        if ((colOf(c) + 2 * row - Math.floor(row / 2)) % 3 === 0)
          this.lay('ban', x, z, 0, 1, R * 0.5, NO, n, 0.03, 0.5);
        continue;
      }
      const a = ((k + 0.5) * Math.PI) / 3,
        [fx, fz] = forward(a);
      this.lay('edge', x + (fx * W) / 2, z + (fz * W) / 2, a, 1, R * 0.5, RANGE, n, 0.02);
    }
  }

  // ---------- who shoots at whom ----------
  /** An arc from every squad that shoots to whoever it shoots at, in the colour of its flag. Those from and to the chosen squad are
   * strong, the others faint. */
  shots(ease: number) {
    const { world: w, select, you, aim } = this.s,
      now = new Map<string, number>();
    if (w.started && !w.over)
      for (const q of w.squads) {
        // What the player is about to order is drawn by `plan`.
        if (aim?.id === q.id && aim.target) continue;
        for (const t of targets(w, q)) {
          const on = select.has(q.id) || select.has(t.id);
          now.set(`${q.id} ${t.id}`, on ? 1 : q.side === you ? 0.5 : 0.42);
        }
      }
    for (const k of new Set([...this.arcs.keys(), ...now.keys()])) {
      const v = this.arcs.get(k) ?? 0,
        n = v + ((now.get(k) ?? 0) - v) * ease * 0.6,
        [q, t] = k.split(' ').map((id) => w.byId.get(+id));
      if (!q || !t || (n < 0.01 && !now.has(k))) {
        this.arcs.delete(k);
        continue;
      }
      this.arcs.set(k, n);
      this.arc(this.from(q), this.from(t), q, n);
    }
  }
  /** The way a shot of this squad flies, high over everybody. Light runs along it, from the one who shoots to the one who is shot. */
  arc(a: Point, b: Point, q: Squad, k: number) {
    const { gfx: G, time } = this.s,
      d = far(a, b);
    if (d < 0.5) return;
    const gun = q.type === 'gun',
      col = FLIES[q.side],
      y0 = height(...a) + 0.5,
      y1 = height(...b) + 0.55,
      at = (t: number): Vec3 => [
        a[0] + (b[0] - a[0]) * t,
        y0 + (y1 - y0) * t + rise(gun, d, t),
        a[1] + (b[1] - a[1]) * t,
      ],
      // Thicker from far away, or it would be too thin to see.
      thick = clamp((G.eye?.dist ?? 0) / 26, 1, 2.2),
      yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) / 2,
      put = (mesh: string, t: number, s: number, glow: number, alpha: number) => {
        const [x, y, z] = at(t),
          [, up] = at(t + 0.01),
          [, down] = at(t - 0.01),
          dip = -Math.atan2(up - down, d * 0.02) / 2;
        G.put(
          mesh,
          x,
          y,
          z,
          s,
          Math.cos(yaw) * Math.sin(dip),
          Math.sin(yaw) * Math.cos(dip),
          -Math.sin(yaw) * Math.sin(dip),
          Math.cos(yaw) * Math.cos(dip),
          0,
          0,
          glow,
          0,
          ...col,
          alpha,
        );
      };
    // The curve is longer than the way over the snow, most of all where it is steep. Pieces of the same length, end to end.
    const n = Math.max(6, Math.ceil(d / 0.05)),
      gap = 0.4 * thick;
    let gone = 0,
      next = 0.3,
      old = at(0);
    // Stops short of whoever is shot at, with a point there.
    const last = 1 - Math.min(0.3, 0.45 / d);
    for (let i = 1; i <= n; i++) {
      const t = (i / n) * last,
        p = at(t);
      gone += Math.hypot(p[0] - old[0], p[1] - old[1], p[2] - old[2]);
      old = p;
      if (gone < next) continue;
      next += gap;
      const run = (((gone - time * 7) % 9) + 9) % 9,
        light = Math.exp(-((run - 4.5) ** 2) / 0.9);
      put('arc', t, thick, 0.1 + light * 0.75, k * clamp(gone * 0.8, 0.2));
    }
    put('point', last, thick * 1.35, 0.15, k);
  }

  // ---------- laying things on the snow ----------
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
    const h = (dx: number, dz: number) => height(x + dx * size, z + dz * size),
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
      y = Math.max(y, h(i, j) - (sx * i + sz * j) * size);
    y = Math.max(y, base);
    const l = Math.hypot(sx, sz),
      lean = Math.atan(l) / 2,
      k = l ? Math.sin(lean) / l : 0,
      // The way up leans against the slope; its axis lies in the ground, across it.
      [tx, tz, tw] = [-sz * k, sx * k, Math.cos(lean)],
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
  hex(c: Cell, col: Vec3, a: number, scale: number, up = 0) {
    this.lay('hex', ...MIDDLE[c], FLAT, scale, R * 0.8, col, a, up);
  }
  /** In front of a squad, the way it faces. */
  arrow(x: number, z: number, dir: number, col: Vec3, a: number) {
    const [fx, fz] = forward(dir);
    this.lay('arrow', x + fx * 0.98, z + fz * 0.98, dir, 0.55, 0.25, col, a, 0.02, 0.8);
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
          h0 = height(x - ux * 0.14, z - uz * 0.14),
          h1 = height(x + ux * 0.14, z + uz * 0.14),
          // They fade in at the squad and out where it ends, so that nothing pops.
          k = a * clamp((next - 0.7) * 2.5) * clamp((long - stop - next) * 2.5);
        const [yaw, dip] = [Math.atan2(ux, uz) / 2, -Math.atan2(h1 - h0, 0.28) / 2];
        G.put(
          mesh,
          x,
          (h0 + h1) / 2 + LIFT + 0.03,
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

  // ---------- paths ----------
  from(q: Squad): Point {
    const t = this.s.troops.by.get(q.id);
    return t ? [t.x, t.z] : [q.x, q.z];
  }
  path(q: Squad, on: boolean) {
    if (!q.order || q.mode === 'rout') return;
    const [mesh, k]: ['chevron' | 'dash', number] = on ? ['chevron', 0.95] : ['dash', 0.5],
      from = this.from(q),
      steps = corners(q.path, q.bends);
    if (q.order.kind === 'attack') {
      const foe = this.s.world.byId.get(q.order.target);
      if (!foe) return;
      const at = this.from(foe);
      this.strike(q, steps, at, mesh, k);
      for (const c of foe.cells) this.hex(c, RED, on ? 0.95 : 0.5, 0.95, 0.01);
      return;
    }
    if (!steps.length) return;
    this.trail(soften([from, ...steps]), mesh, GOLD, k, 0.7);
    for (const c of q.goal) this.hex(c, GOLD, on ? 0.75 : 0.28, 0.85, 0.005);
  }
  /** The way to an attack is red. Shooters walk until they reach, and shoot from there: an arc shows whom. */
  strike(q: Squad, steps: Point[], at: Point, mesh: 'dash' | 'chevron', k: number, now = false) {
    const from = this.from(q);
    k = Math.max(k, 0.75);
    if (!q.u.shoots) {
      if (far(from, at) > 2.4)
        this.trail(soften([from, ...steps.slice(0, -1), at]), mesh, WAR, k, 1.2);
      return;
    }
    if (steps.length) this.trail(soften([from, ...steps]), mesh, WAR, k);
    // Those who are there already have theirs, see `shots`.
    if (steps.length || now) this.arc(steps.at(-1) ?? from, at, q, now ? 1 : k * 0.6);
  }
  /** What letting go would do. */
  plan({ id, plan, target, form, front }: Aim) {
    const w = this.s.world,
      q = w.byId.get(id),
      foe = w.byId.get(target),
      beat = 0.85 + 0.15 * Math.sin(this.s.time * 6);
    if (!q) return;
    if (foe) {
      const steps = w.started ? seen(q, reach(w, q, foe) ?? []) : [];
      this.strike(q, steps, this.from(foe), 'chevron', 0.95, true);
      for (const c of foe.cells) this.hex(c, RED, beat, 1, 0.02);
      return;
    }
    if (!plan) return;
    if (plan.path.length)
      this.trail(soften([this.from(q), ...seen(q, plan.path)]), 'chevron', GOLD, 0.95, 0.7);
    let x = 0,
      z = 0;
    for (const c of plan.cells) {
      this.hex(c, GOLD, beat, 1, 0.02);
      x += MIDDLE[c][0] / plan.cells.length;
      z += MIDDLE[c][1] / plan.cells.length;
    }
    if (!front) return this.arrow(x, z, angleOf(plan.dir), GOLD, 1);
    // What it will have in front of it. Scattered has no front, it only looks somewhere. The arrow is drawn over everything, by hud.ts.
    if ((form ?? q.form) === 'scattered') return;
    const ahead = new Set(plan.cells.flatMap((c) => [0, 5].map((k) => beside(c, plan.dir, k))));
    for (const c of ahead)
      if (c >= 0 && !plan.cells.includes(c))
        this.lay('ahead', ...MIDDLE[c], angleOf(plan.dir), 1, R * 0.8, AHEAD, 1, 0.02, 0.1);
  }
}
