// How one figure walks. It has a speed and a direction, and can only go where it looks: to get anywhere else it has to turn first, and
// the faster it goes, the harder that is. How hard depends on what it is: feet, hooves or wheels.
import { forward, turnTo } from '../sim/map.ts';
import type { Point, UnitKey } from '../sim/types.ts';
import { CLEAR, out, rocks } from './rocks.ts';

/** What moves. */
export interface Walker {
  x: number;
  z: number;
  dir: number;
  /** How fast it goes the way it looks, and how fast it turns. */
  v: number;
  spin: number;
  /** It is on its way. If not, it stands, and only shuffles a little to its place. */
  walks: boolean;
  /** How fast it really moved, whichever way. */
  going: number;
}
export interface Gait {
  /** Seconds to its full speed, and from that to a halt. */
  gains: number;
  stops: number;
  /** Radians a second it can turn while it stands, and at full speed. */
  turns: number;
  steers: number;
  /** Seconds until it turns that fast. */
  heavy: number;
  /** Up to how far off its way it still goes at full speed, and from where on it has to stop and turn. */
  off: [number, number];
  /** What it keeps of its speed even then: a horse walks a small circle. */
  creeps: number;
  /** How much faster than its squad it can go, to catch up or round the outside of a bend. */
  runs: number;
  /** How eagerly it makes up for being late. */
  keen: number;
  /** So near to its place it doesn't turn to go there, but shuffles, at this part of its speed. */
  near: number;
  shuffles: number;
}
const FEET: Gait = {
    gains: 0.15,
    stops: 0.12,
    turns: 10,
    steers: 9,
    heavy: 0.06,
    off: [0.6, 1.7],
    creeps: 0.1,
    runs: 2.3,
    keen: 5,
    near: 0.3,
    shuffles: 0.35,
  },
  HOOVES: Gait = {
    gains: 0.9,
    stops: 0.5,
    turns: 4,
    steers: 1.5,
    heavy: 0.2,
    off: [0.3, 1.3],
    creeps: 0.12,
    runs: 1.6,
    keen: 1.6,
    near: 0.3,
    shuffles: 0.25,
  },
  WHEELS: Gait = {
    gains: 1.2,
    stops: 0.4,
    turns: 1.2,
    steers: 0.12,
    heavy: 0.4,
    off: [0.05, 0.22],
    creeps: 0,
    runs: 1.4,
    keen: 1,
    near: 0.45,
    shuffles: 0.3,
  };
export const GAITS: Record<UnitKey, Gait> = {
  guard: FEET,
  pike: FEET,
  shot: FEET,
  hero: FEET,
  rider: HOOVES,
  gun: WHEELS,
};
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  /** Seconds at a time, so that it walks the same on a slow phone. */
  STEP = 1 / 30,
  /** So far from the rocks it begins to turn along them. */
  SHY = 0.5;

/** The way it wants to go, bent along the rocks beside it. */
function beside(f: Walker, vx: number, vz: number): Point {
  const want = Math.hypot(vx, vz);
  for (const [x, z] of rocks(f.x, f.z)) {
    const [nx, nz] = [f.x - x, f.z - z],
      d = Math.hypot(nx, nz) || 1,
      into = (vx * nx + vz * nz) / d,
      k = clamp(1 - (d - CLEAR) / SHY);
    if (into >= 0 || !k) continue;
    vx -= (nx / d) * into * k;
    vz -= (nz / d) * into * k;
  }
  // It doesn't get slower by that, or it would be left behind.
  const k = Math.min(1.5, want / (Math.hypot(vx, vz) || 1));
  return [vx * k, vz * k];
}

/** Turns towards this direction, for `dt` seconds. The turn itself has to get going and to end, too. */
function swing(f: Walker, to: number, most: number, G: Gait, dt: number) {
  const d = turnTo(f.dir, to),
    pull = most / G.heavy,
    want = Math.sign(d) * Math.min(most, Math.sqrt(2 * pull * Math.abs(d)) * 0.9);
  f.spin += clamp(want - f.spin, -pull * dt, pull * dt);
  // It doesn't swing past it.
  if (Math.abs(d) <= Math.abs(f.spin * dt) && f.spin * d >= 0) {
    f.dir += d;
    f.spin = 0;
  } else f.dir += f.spin * dt;
}
/** Takes it towards its place `to`, which itself moves at `vel`, for `secs` seconds. `own` is where it looks when it is there, `pace` how
 * fast its squad goes. With `backs` it keeps looking there and walks backwards. With `waits`, on the march, it lets its place catch up
 * when it is a little ahead, and doesn't turn round for it. */
export function steer(
  f: Walker,
  to: Point,
  vel: Point,
  own: number,
  pace: number,
  G: Gait,
  secs: number,
  how: '' | 'backs' | 'waits' = '',
) {
  if (secs <= 0) return;
  const backs = how === 'backs',
    [ox, oz] = forward(own),
    n = Math.ceil(secs / STEP - 1e-6),
    dt = secs / n,
    [x0, z0] = [f.x, f.z],
    drift = Math.hypot(...vel);
  for (let i = 1; i <= n; i++) {
    const late = (n - i) * dt,
      ex = to[0] - vel[0] * late - f.x,
      ez = to[1] - vel[1] * late - f.z,
      d = Math.hypot(ex, ez);
    f.walks =
      !backs &&
      (f.walks ? d > G.near * 0.35 || drift > pace * 0.15 : d > G.near || drift > pace * 0.3);
    // Along with its place, and a little faster if it is late.
    const [vx, vz] = beside(f, vel[0] + ex * G.keen, vel[1] + ez * G.keen);
    // It can only wait for a place that comes its way.
    const comes = how === 'waits' && vel[0] * ox + vel[1] * oz > 0;
    if (!f.walks || (comes && d < G.near * 2 && vx * ox + vz * oz < 0)) {
      f.v = Math.max(0, f.v - (pace / G.stops) * dt);
      const most = pace * G.shuffles + (backs ? drift : 0) + Math.max(0, d - G.near) * 2,
        step = Math.min(
          most * dt,
          d * (1 - Math.exp(-dt * (f.walks ? 4 : 8))) + (backs ? drift * dt : 0),
          d,
        );
      if (d > 1e-4) {
        f.x += (ex / d) * step;
        f.z += (ez / d) * step;
      }
      [f.x, f.z] = out([f.x, f.z]);
      swing(f, own, G.turns, G, dt);
      continue;
    }
    // Far behind, it runs.
    const top = pace * (G.runs + Math.max(0, d - 2)),
      want = Math.min(top, Math.hypot(vx, vz)),
      way = want > 1e-3 ? Math.atan2(vx, vz) : f.dir,
      fast = clamp(f.v / pace);
    swing(f, way, G.turns + (G.steers - G.turns) * fast, G, dt);
    const off = Math.abs(turnTo(f.dir, way)),
      goal = want * Math.max(G.creeps, 1 - clamp((off - G.off[0]) / (G.off[1] - G.off[0])));
    f.v += clamp(goal - f.v, (-pace / G.stops) * dt, (pace / G.gains) * (top / pace) * dt);
    const [fx, fz] = forward(f.dir);
    f.x += fx * f.v * dt;
    f.z += fz * f.v * dt;
    [f.x, f.z] = out([f.x, f.z]);
  }
  f.going = Math.hypot(f.x - x0, f.z - z0) / secs;
}
