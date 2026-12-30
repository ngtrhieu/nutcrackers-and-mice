// The camera on its invisible stalk. Far away it looks down on a board; come close and it stoops to the figures' height.
import { lens, rayOf, project, type Lens } from '../gfx/renderer.ts';
import type { Point } from '../sim/types.ts';
import { HALF_W, HALF_H, smooth } from '../sim/map.ts';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  lerp = (a: number, b: number, t: number) => a + (b - a) * t,
  NEAREST = 6,
  FURTHEST = 95;
/** Where something is on the screen, and how far away it is. */
export type ScreenPoint = [x: number, y: number, depth: number];
type View = { x: number; z: number; yaw: number; tilt: number; dist: number };
type Ground = (x: number, z: number) => number;

export class Camera {
  now: View;
  want: View;
  aspect: number;
  jolt: number;
  /** A small push in while time runs slowly, as a share of the distance. */
  lean: number;
  speed: number;
  y?: number;
  lens!: Lens;

  constructor() {
    this.now = { x: 0, z: 0, yaw: 0, tilt: 0, dist: 40 };
    this.want = { ...this.now };
    this.aspect = 1.6;
    this.jolt = 0;
    this.lean = 0;
    this.speed = 9;
  }
  pitch(c: View) {
    return clamp(lerp(0.4, 1.04, smooth(5, 32, c.dist)) + c.tilt, 0.16, 1.45);
  }
  go(o: Partial<View>, snap = false) {
    Object.assign(this.want, o);
    if (snap) Object.assign(this.now, this.want);
    this.limit();
  }
  limit() {
    const w = this.want;
    w.dist = clamp(w.dist, NEAREST, FURTHEST);
    w.x = clamp(w.x, -HALF_W, HALF_W);
    w.z = clamp(w.z, -HALF_H, HALF_H + 4);
    w.tilt = clamp(w.tilt, -0.5, 0.45);
  }
  slide(dx: number, dz: number) {
    const w = this.want,
      c = Math.cos(w.yaw),
      s = Math.sin(w.yaw);
    w.x += dx * c + dz * s;
    w.z += dz * c - dx * s;
    this.limit();
  } // right and towards you, as seen
  zoom(k: number, at?: Point | null) {
    const w = this.want,
      before = w.dist;
    w.dist = clamp(w.dist * k, NEAREST, FURTHEST);
    if (at) {
      const f = 1 - w.dist / before;
      w.x += (at[0] - w.x) * f;
      w.z += (at[1] - w.z) * f;
    }
    this.limit();
  }
  update(dt: number, aspect: number, shake = 0, height: Ground | null = null) {
    this.aspect = aspect;
    const k = 1 - Math.exp(-dt * this.speed),
      n = this.now,
      w = this.want;
    for (const i of ['x', 'z', 'yaw', 'tilt', 'dist'] as const) n[i] += (w[i] - n[i]) * k;
    const y = 0.3 + (height ? height(n.x, n.z) : 0) * smooth(16, 5, n.dist),
      t = performance.now() / 1000,
      j = shake * 0.012 * n.dist;
    this.y = this.y === undefined ? y : this.y + (y - this.y) * k;
    const narrow = aspect < 1 ? lerp(1.35, 1, aspect) : 1;
    this.lens = lens({
      x: n.x + Math.sin(t * 61) * j,
      y: this.y + Math.sin(t * 73) * j,
      z: n.z + Math.cos(t * 67) * j,
      yaw: n.yaw,
      pitch: this.pitch(n),
      dist: n.dist * narrow * (1 - this.lean),
      aspect,
    });
    return this.lens;
  }
  ground(px: number, py: number, w: number, h: number, height: Ground): Point | null {
    // the point on the board under this pixel
    const c = this.lens,
      d = rayOf(c, (px / w) * 2 - 1, 1 - (py / h) * 2);
    if (d[1] >= -0.01) return null;
    let y = 0,
      x!: number,
      z!: number;
    for (let i = 0; i < 4; i++) {
      const t = (y - c.pos[1]) / d[1];
      x = c.pos[0] + d[0] * t;
      z = c.pos[2] + d[2] * t;
      y = height(x, z);
    }
    return [x, z];
  }
  screen(x: number, y: number, z: number, w: number, h: number): ScreenPoint | null {
    const p = project(this.lens, x, y, z);
    return p[2] <= 0 ? null : [(p[0] * 0.5 + 0.5) * w, (0.5 - p[1] * 0.5) * h, p[2]];
  }
}
