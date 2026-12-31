// The camera on its invisible stalk. Far away it looks down on the board from the player's own side. Come close, and it stoops to
// the figures' height and swings round to the right, to where the four and the five are on a clock. Once the player has turned it,
// it looks the way it was turned, near and far, until it is told to go back.
import { FOV, lens, rayOf, project, type Lens } from '../gfx/renderer.ts';
import type { Point } from '../sim/types.ts';
import { HALF_W, HALF_H, smooth, turnTo } from '../sim/map.ts';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  lerp = (a: number, b: number, t: number) => a + (b - a) * t,
  NEAREST = 6,
  /** How flat and how steep it can look, in radians: almost level, and almost straight down. */
  LOW = 0.2,
  HIGH = 1.45,
  /** How much of the width of the board can be seen at most. */
  WIDEST = 2 / 3,
  /** How far it swings round when it is near: an eighth of a turn. */
  SWING = Math.PI / 4;
/** Where something is on the screen, and how far away it is. */
export type ScreenPoint = [x: number, y: number, depth: number];
/** `yaw` is whose side of the table it is on, and the swing comes on top of it. With `own` at 1 the player has turned the view:
 * then there is no swing, and `yaw` is all there is. */
export type View = {
  x: number;
  z: number;
  yaw: number;
  own: number;
  tilt: number;
  dist: number;
};
type Ground = (x: number, z: number) => number;

export class Camera {
  now: View;
  want: View;
  /** The player's side of the table, as `yaw`. */
  side = 0;
  aspect: number;
  jolt: number;
  /** A small push in while time runs slowly, as a share of the distance. */
  lean: number;
  speed: number;
  y?: number;
  /** Zoomed out for an overview. */
  high: boolean;
  lens!: Lens;

  constructor() {
    this.now = { x: 0, z: 0, yaw: 0, own: 0, tilt: 0, dist: 40 };
    this.want = { ...this.now };
    this.aspect = 1.6;
    this.jolt = 0;
    this.lean = 0;
    this.speed = 9;
    this.high = false;
  }
  readonly nearest = NEAREST;
  /** As far away as it goes. */
  get furthest() {
    const tan = Math.tan((FOV * Math.PI) / 360);
    return clamp((WIDEST * HALF_W) / (tan * Math.max(1, this.aspect)), 40, 90);
  }
  /** 1 when so much of the board is in sight that nobody looks at the figures any more. In between, their detail fades. */
  get overview() {
    return smooth(0.6, 0.8, this.now.dist / this.furthest);
  }
  /** Where the player usually looks from. */
  get usual() {
    return this.furthest * 0.57;
  }
  pitch(c: View) {
    return clamp(this.usually(c) + c.tilt, LOW, HIGH);
  }
  /** How steeply it looks down from there if nobody tilts it. */
  usually(c: View) {
    return lerp(0.4, 1.2, smooth(5, this.furthest, c.dist));
  }
  /** Which way it looks. */
  turn(c: View) {
    return c.yaw + SWING * (1 - c.own) * (1 - smooth(14, this.furthest, c.dist));
  }
  /** How much further the snow goes up the screen than across it, for a finger that moves as far. */
  get steep() {
    return 1 / Math.max(0.5, Math.sin(this.pitch(this.now)));
  }
  sight(c: View, y = 0.3) {
    const narrow = this.aspect < 1 ? lerp(1.35, 1, this.aspect) : 1;
    return lens({
      x: c.x,
      y,
      z: c.z,
      yaw: this.turn(c),
      pitch: this.pitch(c),
      dist: c.dist * narrow * (1 - this.lean),
      aspect: this.aspect,
    });
  }
  /** A new `yaw` is a new side of the table, and takes the view out of the player's hand. */
  go(o: Partial<Omit<View, 'own'>>, snap = false) {
    Object.assign(this.want, o);
    if (o.yaw !== undefined) {
      this.side = o.yaw;
      this.want.own = 0;
    }
    this.limit();
    if (snap) Object.assign(this.now, this.want);
  }
  limit() {
    const w = this.want;
    w.dist = clamp(w.dist, NEAREST, this.furthest);
    w.x = clamp(w.x, -HALF_W, HALF_W);
    w.z = clamp(w.z, -HALF_H, HALF_H + 4);
    w.tilt = clamp(w.tilt, LOW - HIGH, HIGH - LOW);
  }
  slide(dx: number, dz: number) {
    const w = this.want,
      yaw = this.turn(this.now),
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    w.x += dx * c + dz * s;
    w.z += dz * c - dx * s;
    this.limit();
  } // right and towards you, as seen
  /** Closer or further. The snow at `at` stays where it is on the screen, though the view swings round. */
  zoom(k: number, at?: Point | null) {
    const w = this.want,
      y = this.y ?? 0.3,
      spot = at && project(this.sight(w, y), at[0], y, at[1]);
    w.dist = clamp(w.dist * k, NEAREST, this.furthest);
    if (at && spot) this.hold([at[0], y, at[1]], spot[0], spot[1]);
    this.limit();
  }
  /** Moves the view so that this place is seen there on the screen, from -1 to 1 across and up. */
  hold(at: [x: number, y: number, z: number], across: number, up: number) {
    const c = this.sight(this.want, this.y),
      d = rayOf(c, across, up),
      t = (at[1] - c.pos[1]) / d[1];
    if (d[1] < -0.05) {
      this.want.x += at[0] - c.pos[0] - d[0] * t;
      this.want.z += at[2] - c.pos[2] - d[2] * t;
    }
    this.limit();
  }
  /** The player turns the view. What is on the table goes round clockwise on the screen. */
  rotate(by: number) {
    const { now, want } = this;
    if (!want.own) {
      // From here on it no longer swings by itself.
      now.yaw = want.yaw = this.turn(now);
      now.own = want.own = 1;
    }
    want.yaw += by;
  }
  /** The player tilts the view: down to the figures, or up until it looks straight down on them. */
  lower(by: number) {
    const w = this.want;
    w.tilt = clamp(this.pitch(w) - by, LOW, HIGH) - this.usually(w);
  }
  /** Back to the player's side of the table, the shorter way round, and to the usual slant. */
  back() {
    const { now, want } = this;
    want.tilt = 0;
    if (!want.own) return;
    want.yaw = this.side;
    want.own = 0;
    const end = this.turn(want);
    now.yaw = end + turnTo(end, now.yaw);
  }
  update(dt: number, aspect: number, shake = 0, height: Ground | null = null) {
    this.aspect = aspect;
    const k = 1 - Math.exp(-dt * this.speed),
      n = this.now,
      w = this.want;
    for (const i of ['x', 'z', 'yaw', 'own', 'tilt', 'dist'] as const) n[i] += (w[i] - n[i]) * k;
    // It takes a little more to begin than to end, so that it doesn't flicker in between.
    this.high = n.dist / this.furthest > (this.high ? 0.78 : 0.85);
    const y = 0.3 + (height ? height(n.x, n.z) : 0) * smooth(16, 5, n.dist),
      t = performance.now() / 1000,
      j = shake * 0.012 * n.dist;
    this.y = this.y === undefined ? y : this.y + (y - this.y) * k;
    const seen = {
      ...n,
      x: n.x + Math.sin(t * 61) * j,
      z: n.z + Math.cos(t * 67) * j,
    };
    this.lens = this.sight(seen, this.y + Math.sin(t * 73) * j);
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
