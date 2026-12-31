// The figures. The rules only know squads: how many figures stand for one, where each of them is and what it does with its arms
// is decided here, and changes nothing.
import { DOWN } from '../sim/fight.ts';
import { arriving, pace as speed, place, swing, turning } from '../sim/march.ts';
import { MIDDLE, W, angleOf, forward, rightOf, toward, turnTo } from '../sim/map.ts';
import type { Cell, Form, Point, Squad, Volley } from '../sim/types.ts';
import { targets } from '../sim/volley.ts';
import { heads } from '../sim/ranks.ts';
import { DT, type World } from '../sim/world.ts';
import { out, round, squeeze } from './rocks.ts';
import { GAITS, steer, type Walker } from './steer.ts';

/** One figure. */
export interface Fig extends Walker {
  phase: number;
  /** How far its weapon is up. */
  ready: number;
  flash: number;
  wheel: number;
  /** Something of its own, 0 to 1. */
  seed: number;
  /** When it last swung or shot, by the clock of the battle. */
  act: number;
  /** When a charge knocked it down, by the same clock, when it is on its feet again, and in which direction it fell. */
  down: number;
  up: number;
  fell: number;
  born: number;
  /** Where it was when the squad last began to change or to turn, from the middle of the squad's own hex. */
  from: Point;
  /** Where its place is now, and how that moves. */
  at: Point;
  vel: Point;
}
export interface Troop {
  id: number;
  s: Squad;
  figs: Fig[];
  /** Where its flag flies. */
  x: number;
  z: number;
  dir: number;
  /** How far from its middle the outermost figure is. */
  wide: number;
  /** How strong the wind of its charge is drawn. */
  wind: number;
  /** While it stands: the formation, the way it looks and the hexes that its figures have their places for, or are going to. */
  plan: string;
  /** When they set off for those places, and when they have to be there, by the clock of the battle. */
  t0: number;
  t1: number;
  /** How far they have got, 0 to 1, and whether they were on their way already when they set off for them. */
  k: number;
  flows: boolean;
  /** The same for the hexes under them, and from which to which. */
  gone: number;
  old: Cell[];
  cells: Cell[];
}
const X = Math.random,
  lerp = (a: number, b: number, t: number) => a + (b - a) * t,
  clamp = (v: number) => Math.min(1, Math.max(0, v)),
  /** Seconds to fall in with the others on the march. */
  FALLS_IN = 1.5;

/** Files across, and the room for each figure, in a compact squad and in a line. */
const RANKS: Record<string, { cols: number; gap: number; wide: number; far: number }> = {
  guard: { cols: 4, gap: 0.39, wide: 6, far: 0.53 },
  pike: { cols: 4, gap: 0.39, wide: 6, far: 0.53 },
  shot: { cols: 4, gap: 0.39, wide: 5, far: 0.62 },
  rider: { cols: 3, gap: 0.5, wide: 6, far: 0.55 },
  gun: { cols: 2, gap: 0.74, wide: 2, far: 1.6 },
  hero: { cols: 1, gap: 1, wide: 1, far: 1 },
};

/** How far over a figure is that was knocked down this long ago, from 0, standing, to 1, flat on the snow. It lies there for a
 * moment and gets up again. */
export function lying(f: Fig, now: number) {
  const t = now - f.down,
    left = f.up - now;
  if (t <= 0 || left <= 0) return 0;
  if (t < 0.26) return (t / 0.26) ** 2;
  if (left > 0.4) return 1 - (t < 0.46 ? Math.sin(((t - 0.26) / 0.2) * Math.PI) * 0.14 : 0);
  const k = left / 0.4;
  return k * k * (3 - 2 * k);
}

/** How far it still is from its place. */
const late = (f: Fig) => Math.hypot(f.at[0] - f.x, f.at[1] - f.z);

export class Troops {
  by: Map<number, Troop>;

  constructor() {
    this.by = new Map();
  }
  /** How many figures stand for it now. */
  count(s: Squad) {
    return heads(s);
  }
  /** Where figure `i` of `n` belongs, from the middle of the squad, or of its first hex if it is scattered. The front rank is
   * filled first. */
  slot(
    s: Squad,
    form: Form,
    cells: Cell[],
    i: number,
    n: number,
    dir: number,
    walks = false,
  ): Point {
    const R = RANKS[s.type];
    // On the march a scattered squad keeps one loose shape too, or everybody would dart from hex to hex: a clump ahead and two
    // behind it, as far apart as the hexes are.
    if (form === 'scattered' && walks) {
      const k = Math.floor(i / 3),
        [fx, fz] = forward(dir + ((i % 3) * Math.PI * 2) / 3),
        [ax, az] = forward(dir + (i % 3) * 0.7 + k * 1.75),
        far = W / Math.sqrt(3),
        r = (n > 3 ? 0.5 : 0) * (0.8 + ((i * 7) % 5) * 0.08);
      return [fx * far + ax * r, fz * far + az * r];
    }
    if (form === 'scattered' && s.mode !== 'rout') {
      const c = cells[i % cells.length],
        k = Math.floor(i / cells.length),
        a = (i % 3) * 0.7 + k * 1.75,
        r = (n / cells.length > 1 ? 0.5 : 0) * (0.8 + ((i * 7) % 5) * 0.08),
        [mx, mz] = MIDDLE[c],
        [ox, oz] = MIDDLE[cells[0]];
      return [mx - ox + Math.sin(a) * r, mz - oz + Math.cos(a) * r];
    }
    const line = form === 'line' && cells.length > 1,
      cols = Math.min(n, line ? R.wide : R.cols),
      gap = line ? R.far : R.gap,
      deep = s.type === 'rider' ? 0.72 : 0.42,
      rows = Math.ceil(n / cols),
      row = Math.floor(i / cols),
      here = row === rows - 1 ? n - row * cols : cols,
      a = ((i % cols) - (here - 1) / 2) * gap,
      b = ((rows - 1) / 2 - row) * deep,
      loose = s.mode === 'rout' ? 1.35 : 1,
      [fx, fz] = forward(dir),
      [rx, rz] = rightOf(dir);
    return [(rx * a + fx * b) * loose, (rz * a + fz * b) * loose];
  }
  /** Gives each figure one of the new places, near to where it is, so that they don't walk through each other. They all set off
   * together, and arrive together `secs` later. */
  arrange(t: Troop, places: Point[], base: Point, now: number, secs: number) {
    const { figs } = t,
      d2 = (f: Fig, p: Point) => (f.x - p[0]) ** 2 + (f.z - p[1]) ** 2;
    for (let again = true, n = 0; again && n < 20; n++) {
      again = false;
      for (let i = 0; i < figs.length; i++)
        for (let j = i + 1; j < figs.length; j++) {
          const [a, b] = [figs[i], figs[j]],
            [p, q] = [places[i], places[j]];
          if (d2(a, q) + d2(b, p) > d2(a, p) + d2(b, q) - 1e-6) continue;
          [figs[i], figs[j]] = [b, a];
          again = true;
        }
    }
    for (const f of figs) {
      f.from = [f.x - base[0], f.z - base[1]];
      f.at = [f.x, f.z];
    }
    t.t0 = now;
    t.t1 = now + secs;
  }
  update(
    w: World,
    alpha: number,
    go: number,
    time: number,
    seen: (s: Squad) => boolean,
    fall: (s: Squad, f: Fig, away: number) => void,
  ) {
    for (const id of this.by.keys()) if (!w.byId.has(id)) this.by.delete(id);
    for (const s of w.squads) {
      if (!seen(s)) {
        this.by.delete(s.id);
        continue;
      }
      const x = lerp(s.px, s.x, alpha),
        z = lerp(s.pz, s.z, alpha),
        foe = s.foe ? w.byId.get(s.foe) : undefined,
        n = this.count(s);
      let t = this.by.get(s.id);
      if (!t) {
        t = {
          id: s.id,
          s,
          figs: [],
          x,
          z,
          dir: s.face,
          wide: 1,
          wind: 0,
          plan: '',
          t0: 0,
          t1: 0,
          k: 1,
          flows: false,
          gone: 1,
          old: s.cells,
          cells: s.cells,
        };
        this.by.set(s.id, t);
      }
      // Before the battle squads are picked up and set down: no walking.
      const carried = !w.started;
      t.x = x;
      t.z = z;
      // Round a corner the shape turns as a whole: the outer ones hurry, the inner ones wait. It turns no faster than that, or the
      // inner ones would have to go backwards and the outer ones fly.
      // On the march it looks just where it goes, not in one of the six directions of the rules.
      const marches =
          s.into !== null && s.mode !== 'rout' && !s.backs && !s.leaving && !arriving(s),
        ahead = marches ? Math.atan2(s.x - s.px, s.z - s.pz) : s.face,
        by =
          turnTo(t.dir, Math.abs(turnTo(s.face, ahead)) < 0.7 ? ahead : s.face) *
          (carried ? 1 : 1 - Math.exp(-go * 9)),
        top = s.u.speed * W,
        v = Math.hypot(s.x - s.px, s.z - s.pz) / DT,
        most =
          s.into === null || s.mode === 'rout'
            ? Infinity
            : (Math.max(top * 0.3, Math.min(v, top * 2 - v)) / t.wide) * 0.7 * go;
      t.dir += Math.max(-most, Math.min(most, by));
      while (t.figs.length > n) {
        // Whoever falls stood on the hex that was hit, near the enemy.
        const [sx, sz] = MIDDLE[s.sore],
          there = t.figs.filter((f) => Math.hypot(f.x - sx, f.z - sz) < W * 0.6),
          some = there.length ? there : t.figs,
          f = foe
            ? some.reduce((a, b) =>
                (a.x - foe.x) ** 2 + (a.z - foe.z) ** 2 < (b.x - foe.x) ** 2 + (b.z - foe.z) ** 2
                  ? a
                  : b,
              )
            : some[Math.floor(X() * some.length)];
        fall(s, f, foe ? Math.atan2(x - foe.x, z - foe.z) : X() * 7);
        t.figs.splice(t.figs.indexOf(f), 1);
      }
      // A squad that stands has its places where it will stand once it has changed and turned. So has one that is nearly where it was
      // sent. One on its way has them around it.
      const changing = s.forming > w.time,
        stands =
          s.mode !== 'rout' && (changing || (s.into === null && (!s.path.length || turning(s)))),
        form = changing ? s.next : s.form,
        done = form === s.form && (form !== 'line' || s.want === s.dir),
        end = arriving(s),
        cells = end ? s.goal : !stands || done ? s.cells : w.takes(s, form, s.want),
        want = end?.dir ?? s.want,
        look = stands || end ? angleOf(want) : t.dir,
        base: Point = end
          ? MIDDLE[end.cell]
          : stands && !carried
            ? place(s, s.cell)
            : [x - s.off[0], z - s.off[1]],
        [ox, oz] = stands || end ? w.offset(s, cells) : s.off,
        walking = !stands && !end && s.mode !== 'rout',
        [cx, cz] = form === 'scattered' && !walking ? base : [base[0] + ox, base[1] + oz];
      while (t.figs.length < n) {
        const [a, b] = this.slot(s, form, cells, t.figs.length, n, look, walking);
        t.figs.push({
          x: cx + a,
          z: cz + b,
          dir: t.dir,
          going: 0,
          phase: X() * 6,
          ready: 0,
          flash: 0,
          wheel: 0,
          seed: X(),
          act: -9,
          down: -9,
          up: -9,
          fell: 0,
          born: time - (go ? 0 : 1),
          from: [0, 0],
          at: [cx + a, cz + b],
          vel: [0, 0],
          v: 0,
          spin: 0,
          walks: false,
        });
      }
      t.wide = 0.3;
      const places = t.figs.map((_, i): Point => {
        const [a, b] = this.slot(s, form, cells, i, n, look, walking);
        t.wide = Math.max(t.wide, Math.hypot(a, b));
        return [cx + a, cz + b];
      });
      if (walking || s.mode === 'rout')
        squeeze(places, [x, z], RANKS[s.type].gap * 0.8).forEach((p, i) => (places[i] = p));
      const turns = form === 'scattered' ? 0 : Math.abs(turnTo(s.face, angleOf(want))) / swing(s),
        secs = walking
          ? FALLS_IN
          : Math.max(changing ? s.forming - w.time : 0, end ? end.left / speed(w, s) : 0, turns),
        // Setting off, or squeezed through a gap, they fall in with the others while they walk.
        plan = walking
          ? `${form} walks ${form === 'line' && cells.length > 1}`
          : stands || end
            ? [form, form === 'scattered' ? '' : want, ...cells].join()
            : '';
      if (plan !== t.plan) {
        t.plan = plan;
        // The rules take the hexes of a new formation at once.
        t.old = changing ? t.cells : s.cells;
        t.cells = cells;
        t.k = 0;
        t.flows = !!end || walking;
        if (plan) this.arrange(t, places, base, w.time, secs);
      } else if (end) {
        // Woods and slopes may hold them up.
        t.t1 = w.time + secs;
        t.old = s.cells;
      }
      const gone = clamp((w.time - t.t0) / (t.t1 - t.t0 || 1)),
        // All of them together, slowly off and slowly to a halt. If they are walking already, they just walk on.
        k = !plan || w.time >= t.t1 ? 1 : t.flows ? gone : gone * gone * (3 - 2 * gone);
      t.k = Math.max(t.k, k);
      // On its way the squad has the hexes that the rules say, until it is there.
      t.gone = end || walking ? 1 : t.k;
      // Ranks that fight close up, so that the front ones meet.
      let px = 0,
        pz = 0;
      if (foe && s.mode === 'fight') {
        const d = Math.hypot(foe.x - x, foe.z - z) || 1,
          k = Math.min(0.24, d / 6);
        px = ((foe.x - x) / d) * k;
        pz = ((foe.z - z) / d) * k;
      }
      // Each figure walks to its place by itself, as well as its legs, hooves or wheels let it.
      const pace = s.u.speed * W,
        prey = s.u.shoots && s.into === null ? targets(w, s)[0] : undefined;
      t.figs.forEach((f, i) => {
        // Into a new formation everybody goes straight to their place, and is there when they are there.
        const k = changing && !carried ? 1 : t.k,
          at = out([
            lerp(base[0] + f.from[0], places[i][0], k) + px,
            lerp(base[1] + f.from[1], places[i][1], k) + pz,
          ]),
          // Whoever shoots looks at whom they shoot at.
          mark = prey ?? (form === 'scattered' ? foe : undefined),
          own = mark ? Math.atan2(mark.x - f.x, mark.z - f.z) : t.dir;
        if (carried) {
          [f.x, f.z] = f.at = at;
          f.vel = [0, 0];
          f.dir = own;
          f.v = f.spin = f.going = 0;
          f.walks = false;
          return;
        }
        if (!go) return;
        const e = 1 - Math.exp(-go * 20),
          v: Point = [(at[0] - f.at[0]) / go, (at[1] - f.at[1]) / go],
          // It may have been given another place just now: that isn't a speed.
          jump = Math.min(1, (pace * 2) / (Math.hypot(...v) || 1));
        f.vel = [lerp(f.vel[0], v[0] * jump, e), lerp(f.vel[1], v[1] * jump, e)];
        f.at = at;
        // Whoever lies on the snow stays there, even if the others run. They get up first.
        if (lying(f, w.time) > 0.3) f.v = f.spin = f.going = 0;
        else {
          const to = round([f.x, f.z], at);
          steer(
            f,
            to,
            to === at ? f.vel : [0, 0],
            own,
            pace,
            GAITS[s.type],
            go,
            s.backs && s.into !== null ? 'backs' : walking && to === at ? 'waits' : '',
          );
        }
      });
    }
  }
  /** The front ranks of this squad strike, not quite at once. */
  strike(id: number, now: number) {
    const t = this.by.get(id);
    if (!t) return;
    // Not whoever is still on the way.
    const up = new Set(t.figs.filter((f) => late(f) < 0.3)),
      near = t.s.form === 'scattered' ? Infinity : RANKS[t.s.type].cols * 2;
    t.figs.forEach((f, i) => {
      if (i < near && up.has(f)) f.act = now + f.seed * 0.45;
    });
  }
  /** A charge throws these over, away from where it came from, the nearest first. The harder it hits, the more of them. */
  knock(id: number, away: number, hard: number, now: number) {
    const t = this.by.get(id);
    if (!t) return;
    const [dx, dz] = forward(away),
      n = Math.ceil(t.figs.length * clamp(hard)),
      row = [...t.figs].sort((a, b) => a.x * dx + a.z * dz - b.x * dx - b.z * dz);
    row.slice(0, n).forEach((f, i) => {
      f.down = now + (i / t.figs.length) * 0.25;
      // The last of them is up when the rules let the squad strike again.
      f.up = now + DOWN - f.seed * 0.35;
      f.fell = away + (f.seed - 0.5) * 0.9;
    });
  }
  /** So many of those whose place is on this hex shoot that way, not quite at once: whoever is nearest to being ready. */
  shoot(id: number, v: Volley, now: number) {
    const t = this.by.get(id);
    if (!t) return [];
    const way = toward(v.from, v.to),
      on = (f: Fig) =>
        t.s.cells.reduce((a, b) =>
          Math.hypot(f.at[0] - MIDDLE[a][0], f.at[1] - MIDDLE[a][1]) <=
          Math.hypot(f.at[0] - MIDDLE[b][0], f.at[1] - MIDDLE[b][1])
            ? a
            : b,
        ),
      unready = (f: Fig) => late(f) + Math.abs(turnTo(f.dir, way)) + (on(f) === v.from ? 0 : 9),
      figs = [...t.figs].sort((a, b) => unready(a) - unready(b)).slice(0, v.men);
    for (const f of figs) f.act = now + f.seed * 0.35;
    return figs;
  }
  flash(id: number) {
    const l = this.by.get(id)?.figs;
    if (l?.length) l[Math.floor(X() * l.length)].flash = 0.7;
  }
}
