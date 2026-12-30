// The figures. The rules only know squads: how many figures stand for one, where each of them is and what it does with its arms
// is decided here, and changes nothing.
import { MIDDLE, W, forward, rightOf, turnTo } from '../sim/map.ts';
import type { Point, Squad } from '../sim/types.ts';
import type { World } from '../sim/world.ts';

/** One figure. */
export interface Fig {
  x: number;
  z: number;
  dir: number;
  /** How fast it goes. */
  going: number;
  phase: number;
  /** How far its weapon is up. */
  ready: number;
  flash: number;
  wheel: number;
  /** Something of its own, 0 to 1. */
  seed: number;
  /** When it last swung or shot, by the clock of the battle. */
  act: number;
  born: number;
}
export interface Troop {
  id: number;
  s: Squad;
  figs: Fig[];
  /** Where its flag flies. */
  x: number;
  z: number;
  dir: number;
}
const X = Math.random,
  lerp = (a: number, b: number, t: number) => a + (b - a) * t,
  /** Seconds between two blows of a figure. */
  BEAT = 1.1;

/** Files across, and the room for each figure, in a compact squad and in a line. */
const RANKS: Record<string, { cols: number; gap: number; wide: number; far: number }> = {
  guard: { cols: 4, gap: 0.39, wide: 6, far: 0.53 },
  pike: { cols: 4, gap: 0.39, wide: 6, far: 0.53 },
  shot: { cols: 4, gap: 0.39, wide: 5, far: 0.62 },
  rider: { cols: 3, gap: 0.5, wide: 6, far: 0.55 },
  gun: { cols: 2, gap: 0.74, wide: 2, far: 1.6 },
  hero: { cols: 1, gap: 1, wide: 1, far: 1 },
};

export class Troops {
  by: Map<number, Troop>;

  constructor() {
    this.by = new Map();
  }
  /** How many figures stand for it now. */
  count(s: Squad) {
    return Math.max(1, Math.ceil((s.u.figures * s.health) / s.u.health - 1e-6));
  }
  /** Where figure `i` of `n` belongs, from the middle of the squad. The front rank is filled first. */
  slot(s: Squad, i: number, n: number, dir: number): Point {
    const R = RANKS[s.type];
    if (s.form === 'scattered' && s.mode !== 'rout') {
      const c = s.cells[i % s.cells.length],
        k = Math.floor(i / s.cells.length),
        a = (i % 3) * 0.7 + k * 1.75,
        r = (n / s.cells.length > 1 ? 0.5 : 0) * (0.8 + ((i * 7) % 5) * 0.08),
        [mx, mz] = MIDDLE[c],
        [ox, oz] = MIDDLE[s.cell];
      return [mx - ox - s.off[0] + Math.sin(a) * r, mz - oz - s.off[1] + Math.cos(a) * r];
    }
    const line = s.form === 'line' && s.cells.length > 1,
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
        t = { id: s.id, s, figs: [], x, z, dir: s.face };
        this.by.set(s.id, t);
      }
      // Before the battle squads are picked up and set down: no walking.
      const carried = !w.started;
      t.x = x;
      t.z = z;
      t.dir += turnTo(t.dir, s.face) * (carried ? 1 : 1 - Math.exp(-go * 9));
      while (t.figs.length > n) {
        // Whoever falls stood near the enemy.
        const f = foe
          ? t.figs.reduce((a, b) =>
              (a.x - foe.x) ** 2 + (a.z - foe.z) ** 2 < (b.x - foe.x) ** 2 + (b.z - foe.z) ** 2
                ? a
                : b,
            )
          : t.figs[Math.floor(X() * t.figs.length)];
        fall(s, f, foe ? Math.atan2(x - foe.x, z - foe.z) : X() * 7);
        t.figs.splice(t.figs.indexOf(f), 1);
      }
      while (t.figs.length < n) {
        const [a, b] = this.slot(s, t.figs.length, n, t.dir);
        t.figs.push({
          x: x + a,
          z: z + b,
          dir: t.dir,
          going: 0,
          phase: X() * 6,
          ready: 0,
          flash: 0,
          wheel: 0,
          seed: X(),
          act: -9,
          born: time - (go ? 0 : 1),
        });
      }
      // Ranks that fight close up, so that the front ones meet.
      let px = 0,
        pz = 0;
      if (foe && s.mode === 'fight') {
        const d = Math.hypot(foe.x - x, foe.z - z) || 1,
          k = Math.min(0.24, d / 6);
        px = ((foe.x - x) / d) * k;
        pz = ((foe.z - z) / d) * k;
      }
      const pace = s.u.speed * W,
        walks = s.into !== null || s.path.length > 0;
      t.figs.forEach((f, i) => {
        const [a, b] = this.slot(s, i, n, t.dir),
          dx = x + a + px - f.x,
          dz = z + b + pz - f.z,
          d = Math.hypot(dx, dz),
          step = carried ? d : Math.min(d, (pace * 1.5 + 0.35 + d * 2.2) * go, d * 0.9);
        if (d > 1e-4) {
          f.x += (dx / d) * step;
          f.z += (dz / d) * step;
        }
        const v = go && !carried ? step / go : 0;
        if (go) f.going += (v - f.going) * (1 - Math.exp(-go * 12));
        const own = s.form === 'scattered' && foe ? Math.atan2(foe.x - f.x, foe.z - f.z) : t.dir,
          to = f.going > pace * 0.45 && d > 0.05 && walks ? Math.atan2(dx, dz) : own,
          turn = turnTo(f.dir, turnTo(own, to) > 2.4 || turnTo(own, to) < -2.4 ? own : to);
        f.dir += turn * (carried ? 1 : 1 - Math.exp(-go * 10));
        if (go && foe && s.mode === 'fight') {
          const near = i < RANKS[s.type].cols * 2 || s.form === 'scattered';
          if (near && w.time - f.act > BEAT * (0.75 + f.seed * 0.5) && X() < go * 4) f.act = w.time;
        }
      });
    }
  }
  /** Everybody of this squad shoots, not quite at once. */
  shoot(id: number, now: number) {
    for (const f of this.by.get(id)?.figs ?? []) f.act = now + f.seed * 0.35;
  }
  flash(id: number) {
    const l = this.by.get(id)?.figs;
    if (l?.length) l[Math.floor(X() * l.length)].flash = 0.7;
  }
}
