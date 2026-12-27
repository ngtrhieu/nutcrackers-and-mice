// A few handwritten words, and an arrow drawn from them to the thing they are about.
// Lessons belong to a level (lessons.js). Nothing about them is remembered: play the level again and here they are again.
// Each one ends when it has been done rather than when it has been read.
import type { Game } from '../app/game.ts';
import type { TableItem } from '../sim/types.ts';

/** What an order comes to. */
export type Verb = 'march' | 'attack' | 'take' | 'regroup';
/** What a lesson can wait for the player to do. */
export type Deed = Verb | 'line' | 'pause' | 'train' | 'repeat' | 'build' | 'cast' | 'taken';
/** How often each has been done since the step began. */
export type Sum = Partial<Record<Deed, number>>;
/** A place on the screen, or the four sides of a box. */
export interface Mark extends Array<number> {
  /** It is out of sight, or close to it; this is the nearest point that isn't. */
  off?: boolean;
  edge?: boolean;
  /** Where it is on the board. */
  world?: [x: number, z: number];
}
type MarkOrNot = Mark | null | undefined;
export interface Step {
  say: string | (() => string);
  move?: 'tap' | 'box' | 'carry';
  at: MarkOrNot | (() => MarkOrNot);
  from?: MarkOrNot | (() => MarkOrNot);
  done?: (sum: Sum) => unknown;
  skip?: boolean;
  last?: number;
  reveal?: TableItem[];
}
type Pt = [x: number, y: number];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  pt = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`,
  of = <T>(v: T | (() => T)): T => (v instanceof Function ? v() : v);
function arrow(a: Pt, c: Pt, b: Pt, s = 1) {
  // from a, bending towards c, to a head at b
  const t = Math.atan2(b[1] - c[1], b[0] - c[0]),
    barb = (o: number) => pt(b[0] - Math.cos(t + o) * 15 * s, b[1] - Math.sin(t + o) * 15 * s);
  return `M${pt(...a)}Q${pt(...c)} ${pt(...b)}M${barb(0.55)}L${pt(...b)}L${barb(-0.6)}`;
}
function carry(a: number[], b: number[]) {
  // pick it up here, put it down there
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = Math.hypot(dx, dy) || 1,
    k = Math.min(30, l * 0.25) / l;
  return arrow(
    [a[0] + dx * k, a[1] + dy * k],
    [(a[0] + b[0]) / 2 - Math.abs(dy) * 0.12, (a[1] + b[1]) / 2 - Math.abs(dx) * 0.22],
    [b[0] - dx * k * 0.4, b[1] - dy * k * 0.4],
    1.2,
  );
}
function frame([x0, y0, x1, y1]: number[]) {
  // a box pulled open from one corner to the other
  return `M${pt(x0, y0)}L${pt(x1 + 3, y0 + 4)}L${pt(x1, y1 - 24)}M${pt(x0, y0)}L${pt(x0 - 3, y1 + 2)}L${pt(x1 - 26, y1)}${arrow([x0 + 16, y0 + 14], [(x0 + x1) / 2 + 12, (y0 + y1) / 2 - 12], [x1, y1])}`;
}

export class Coach {
  g: Game;
  box: HTMLElement;
  text: HTMLElement;
  count: HTMLElement;
  ink: SVGSVGElement;
  paths: SVGPathElement[];
  spots: HTMLElement[];
  calm: boolean;
  steps: Step[] | null;
  i!: number;
  t: number;
  sum!: Sum;
  since!: number;
  asked!: number;
  /** When to go on to the next step, once this one is done. */
  passed!: number;
  key!: string | null;
  away?: boolean;
  size!: [width: number, height: number];

  constructor(game: Game) {
    this.g = game;
    this.box = document.querySelector<HTMLElement>('#coach')!;
    const q = <T extends Element = HTMLElement>(s: string) => [...this.box.querySelectorAll<T>(s)];
    this.text = q('p')[0];
    this.count = q('small')[0];
    this.ink = q<SVGSVGElement>('svg')[0];
    this.paths = q<SVGPathElement>('path');
    this.spots = q('.spot');
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.steps = null;
    this.t = 0;
    this.box.querySelector('button')!.addEventListener('click', () => this.stop());
  }
  get step() {
    return this.steps?.[this.i] ?? null;
  }
  // Each step: { say, move, at, from, done }. All may be functions, so that a step can follow what the player does.
  // `at` is what it is about; `reveal` puts something new on the table; `last` is for news, which goes by itself; `skip` means not to ask for what is done already.
  start(steps: Step[]) {
    this.steps = steps;
    this.i = -1;
    this.next();
  }
  next() {
    do {
      this.i++;
      if (this.step?.reveal) this.g.reveal(this.step.reveal);
      this.sum = {};
    } while (this.step?.skip && this.step.done!(this.sum));
    this.since = this.asked = this.t;
    this.passed = 0;
    this.key = null;
    this.box.classList.remove('well');
    if (!this.step) this.stop();
  }
  stop() {
    if (!this.steps) return;
    this.clear();
    this.g.reveal();
  }
  clear() {
    this.steps = null;
    this.box.hidden = true;
  }
  did(what: Deed) {
    if (this.steps) this.sum[what] = (this.sum[what] ?? 0) + 1;
  }
  update(dt: number) {
    if (!this.steps) return;
    if (!this.g.playing) {
      this.box.hidden = true;
      return;
    }
    this.t += dt;
    const s = this.step!,
      age = this.t - this.since;
    if (this.passed) {
      if (this.t > this.passed) this.next();
      return;
    }
    if (s.last && age > s.last) {
      this.next();
      return;
    }
    if (s.done?.(this.sum)) {
      if (this.box.hidden) {
        this.next();
        return;
      }
      this.passed = this.t + 0.7;
      this.box.classList.add('well');
      return;
    }
    const p = of(s.at),
      from = of(s.from),
      t = of(s.say);
    if (!p) {
      this.box.hidden = true;
      this.key = null;
      return;
    }
    this.box.hidden = false;
    if (this.t - this.asked < 2.5) this.away ||= p.off;
    else this.away = false;
    if (this.away && p.edge && p.world && !this.g.controls.press) {
      const c = this.g.cam.want,
        k = Math.min(1, dt * 1.8);
      this.g.cam.go({ x: c.x + (p.world[0] - c.x) * k, z: c.z + (p.world[1] - c.z) * k });
    } // glide there once, then the view is the player's again
    const move = s.move ?? 'tap',
      tap = move === 'tap',
      W = innerWidth,
      H = innerHeight,
      n = this.steps.filter((x) => !x.last),
      mid =
        move === 'box'
          ? [(p[0] + p[2]) / 2, p[1]]
          : from
            ? [(p[0] + from[0]) / 2, Math.min(p[1], from[1]) - Math.abs(p[0] - from[0]) * 0.11]
            : p;
    this.box.classList.toggle('tap', tap);
    this.count.textContent = s.last ? '' : `${n.indexOf(s) + 1} of ${n.length}`;
    const rings = move === 'box' ? [] : [p, from];
    this.spots.forEach((e, i) => {
      const q = rings[i];
      e.hidden = !q || !!q.off;
      if (q) e.style.translate = `${q[0].toFixed(1)}px ${q[1].toFixed(1)}px`;
    });
    const key = `${t}|${move}`;
    if (key !== this.key) {
      this.key = key;
      this.asked = this.t;
      this.away = false;
      this.text.textContent = t;
      this.size = [this.text.offsetWidth, this.text.offsetHeight];
      for (const e of [this.text, ...this.paths]) {
        e.style.animation = 'none';
        void e.getBoundingClientRect();
        e.style.animation = '';
      }
    }
    const [w, h] = this.size,
      side = p[0] > W / 2 ? -1 : 1,
      top = W < 760 ? 132 : 104;
    let x = tap ? p[0] + side * Math.min(90, W * 0.16) : mid[0],
      y = mid[1] - (tap ? 80 : 30) - h / 2;
    x = clamp(x, w / 2 + 14, W - w / 2 - 14);
    if (y - h / 2 < top) y = tap ? Math.max(top, p[1] + 74) + h / 2 : top + h / 2;
    y = Math.min(y, H - h / 2 - 12);
    this.text.style.translate = `${(x - w / 2).toFixed(1)}px ${(y - h / 2).toFixed(1)}px`;
    let d;
    if (move === 'box') d = frame(p);
    else if (from) d = carry(from, p);
    else {
      // it draws back and jabs at the thing
      const f = Math.hypot(p[0] - x, p[1] - y) || 1,
        back = this.calm ? 0 : (0.5 + 0.5 * Math.cos(age / 0.175)) * 11,
        down = p[1] > y ? 1 : -1,
        go = [((p[0] - x) / f) * -back, ((p[1] - y) / f) * -back],
        a: Pt = [x + clamp(p[0] - x, -w * 0.3, w * 0.3), y + down * (h / 2 + 5)],
        bow = Math.abs(p[0] - a[0]) < 24 ? side * Math.abs(p[1] - a[1]) * 0.3 : 0,
        c: Pt = [a[0] + bow, a[1] + (p[1] - a[1]) * (bow ? 0.5 : 0.75)],
        l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
      d = arrow(
        ...([a, c, [p[0] - ((p[0] - c[0]) / l) * 9, p[1] - ((p[1] - c[1]) / l) * 9]].map((q) => [
          q[0] + go[0],
          q[1] + go[1],
        ]) as [Pt, Pt, Pt]),
      );
    }
    for (const q of this.paths) q.setAttribute('d', d);
  }
}
