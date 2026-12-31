// Everything printed over the battle: the flags above the squads, the buttons and the news.
import { AGAIN } from '../sim/fight.ts';
import { forward, height, rightOf } from '../sim/map.ts';
import { shaken } from '../sim/morale.ts';
import { SIDES, UNITS } from '../sim/units.ts';
import { ICON, svg, type IconKey } from './icons.ts';
import { $ } from './page.ts';
import { Compass } from './compass.ts';
import { MiniMap } from './minimap.ts';
import { Zoomer } from './zoomer.ts';
import { Pad } from './pad.ts';
import { SquadCards } from './squadcards.ts';
import type { ScreenPoint } from './camera.ts';
import type { Game } from '../app/game.ts';
import type { Happening, Point, Squad } from '../sim/types.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  PATHS = Object.fromEntries(Object.entries(ICON).map(([k, d]) => [k, new Path2D(d)]));
type Tone = '' | 'good' | 'bad';
const RIM = { plain: '#fff3dd', on: '#ffd77a', go: '#ffc94d', attack: '#ff5136', no: '#8d817a' };

export class Hud {
  g: Game;
  marks: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Where the last alert was. */
  last: Point | null;
  slow: number;
  tipEl: HTMLElement;
  tipKey?: string;
  alertOff?: ReturnType<typeof setTimeout>;
  squads: SquadCards;
  /** Where each flag is on the screen, by squad. The ones that can't be seen are not in it. */
  badges: Map<number, ScreenPoint>;
  /** Half the width of a flag. */
  flagSize: number;
  pad: Pad;
  compass: Compass;
  map: MiniMap;
  zoomer: Zoomer;

  constructor(game: Game) {
    this.g = game;
    this.marks = $<HTMLCanvasElement>('#marks');
    this.ctx = this.marks.getContext('2d')!;
    this.last = null;
    this.slow = 0;
    this.badges = new Map();
    this.flagSize = 11;
    this.tipEl = $('#tip');
    this.squads = new SquadCards(game);
    this.pad = new Pad(game);
    this.compass = new Compass(game);
    this.map = new MiniMap(game);
    this.zoomer = new Zoomer(game);
    for (const el of document.querySelectorAll<HTMLElement>('[data-icon]'))
      el.insertAdjacentHTML('afterbegin', svg(el.dataset.icon as IconKey));
    const on = (q: string | HTMLElement, fn: () => void) =>
      (typeof q === 'string' ? $(q) : q).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        fn();
      });
    on('#b-pause', () => game.pause());
    on('#b-speed', () => game.pace(0));
    on('#b-sound', () => game.mute());
    on('#b-menu', () => game.menus.menu());
    on('#b-start', () => game.begin());
    on('#alert', () => this.visit());
  }

  // ---------- a new battle ----------
  open() {
    this.last = null;
    this.badges.clear();
    $('#alert').hidden = true;
    document.body.dataset.side = this.g.you ? 'mice' : 'toys';
    this.squads.open();
    this.pad.close();
    this.refresh();
  }
  /** A label at the pointer of a mouse. */
  tip(at: number[] | null, title = '', text = '') {
    const t = this.tipEl;
    if (!at) {
      t.hidden = true;
      return;
    }
    if (this.tipKey !== title + text) {
      this.tipKey = title + text;
      const b = document.createElement('b'),
        s = document.createElement('span');
      b.textContent = title;
      s.textContent = text;
      t.replaceChildren(b, s);
    }
    t.hidden = false;
    const w = t.offsetWidth,
      h = t.offsetHeight;
    t.style.transform = `translate(${at[0] + 20 + w > innerWidth ? at[0] - w - 14 : at[0] + 20}px, ${at[1] + 22 + h > innerHeight ? at[1] - h - 12 : at[1] + 22}px)`;
  }
  note(text: string) {
    const n = $('#note');
    n.textContent = text;
    n.classList.remove('go');
    void n.offsetWidth;
    n.classList.add('go');
  }

  // ---------- news ----------
  alert(text: string, x: number, z: number, kind: Tone = '') {
    const a = $('#alert');
    this.last = [x, z];
    a.textContent = text;
    a.className = kind;
    a.hidden = false;
    a.classList.remove('go');
    void a.offsetWidth;
    a.classList.add('go');
    clearTimeout(this.alertOff);
    this.alertOff = setTimeout(() => {
      a.hidden = true;
    }, 4200);
  }
  visit() {
    if (this.last)
      this.g.cam.go({ x: this.last[0], z: this.last[1], dist: Math.min(this.g.cam.want.dist, 20) });
  }
  on(e: Happening) {
    if (e.k !== 'break' && e.k !== 'dead' && e.k !== 'calm') return;
    const mine = e.side === this.g.you,
      whose = mine ? 'Our' : 'Their',
      say = (text: string, good: boolean) =>
        this.alert(text, e.x, e.z, good === mine ? 'good' : 'bad');
    if (e.k === 'calm') {
      const s = this.g.world.byId.get(e.id);
      if (mine && s) say(`Our ${s.u.plural} have calmed down`, true);
      return;
    }
    const { name, plural } = UNITS[e.side][e.type];
    if (e.type === 'hero') say(`${name} ${e.k === 'dead' ? 'has fallen' : 'is running'}`, false);
    else if (e.k === 'dead') say(`${whose} ${plural} are gone`, false);
    else say(`${whose} ${plural} are running${mine && e.lost ? ' for good' : ''}`, false);
  }

  // ---------- ten times a second ----------
  refresh() {
    this.squads.draw();
    this.drawForms();
  }
  /** What the chosen squad can do. */
  drawForms() {
    this.pad.draw();
  }

  // ---------- every frame ----------
  frame(dt: number) {
    this.slow += dt;
    if (this.slow > 0.1) {
      this.slow = 0;
      this.refresh();
    }
    const m = this.marks,
      c = this.ctx,
      k = Math.min(2, devicePixelRatio || 1),
      W = innerWidth,
      H = innerHeight,
      { g } = this,
      { controls } = g;
    if (m.width !== Math.round(W * k) || m.height !== Math.round(H * k)) {
      m.width = Math.round(W * k);
      m.height = Math.round(H * k);
    }
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);
    this.compass.update(dt);
    this.zoomer.update(dt);
    this.map.draw();
    // Smaller from far away, or they would cover each other.
    this.flagSize = clamp(300 / g.cam.now.dist, 7.5, 11.5) * (H < 500 ? 0.92 : 1);
    this.badges.clear();
    const list: [Squad, ScreenPoint][] = [];
    for (const { s, x, z } of g.stage.troops.by.values()) {
      const tall = s.type === 'rider' || s.type === 'hero' ? 1.45 : 1.1,
        p = g.cam.screen(x, height(x, z) + tall, z, W, H);
      if (p && p[0] > -30 && p[1] > -30 && p[0] < W + 30 && p[1] < H + 30) list.push([s, p]);
    }
    list.sort((a, b) => b[1][2] - a[1][2]);
    for (const [s, [x, y, d]] of list) {
      const r = this.flagSize,
        at: ScreenPoint = [x, y - r * 1.5, d];
      this.badges.set(s.id, at);
      const on = controls.sel.has(s.id);
      this.flag(c, s, at[0], at[1], on ? r * 1.2 : r, on ? RIM.on : RIM.plain);
    }
    const turning = this.pad.turning();
    if (turning) this.arrow(c, turning.x, turning.z, turning.dir, turning.sure);
    // The finger covers what is under it, so what it holds flies above it.
    const held = controls.carried;
    if (held) {
      const up = controls.touch ? 74 : 40,
        r = 17,
        top = 64, // below the buttons
        [fx, fy] = held.at,
        y = Math.max(top, fy - up),
        // Near the top there is no room above it, so it moves aside, towards the middle.
        aside = Math.max(0, up - (fy - y)) * (fx > W / 2 ? -1 : 1),
        x = clamp(fx + aside, r + 6, W - r - 6);
      this.flag(c, held.s, x, y, r, RIM[held.does], held.does);
    }
  }
  /** A big arrow over the snow, from a squad the way it is to look. */
  arrow(c: CanvasRenderingContext2D, x: number, z: number, dir: number, sure: boolean) {
    const [fx, fz] = forward(dir),
      [rx, rz] = rightOf(dir),
      y = height(x, z) + 0.15,
      pts = ARROW_SHAPE.map(([side, on]) =>
        this.g.cam.screen(
          x + rx * side + fx * on,
          y,
          z + rz * side + fz * on,
          innerWidth,
          innerHeight,
        ),
      );
    if (pts.some((p) => !p)) return;
    c.beginPath();
    for (const p of pts) c.lineTo(p![0], p![1]);
    c.closePath();
    c.lineJoin = 'round';
    c.lineWidth = 5;
    c.strokeStyle = 'rgba(43,17,16,.85)';
    c.stroke();
    c.fillStyle = sure ? '#ffc94d' : '#fff3dd';
    c.fill();
  }
  icon(
    c: CanvasRenderingContext2D,
    name: IconKey,
    x: number,
    y: number,
    size: number,
    col: string,
  ) {
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(size / 24, size / 24);
    c.fillStyle = col;
    c.fill(PATHS[name], 'evenodd');
    c.restore();
  }
  /** `r` is half its width. A squad that is losing heart lets its flag hang; one that runs shows a white one. */
  flag(
    c: CanvasRenderingContext2D,
    s: Squad,
    x: number,
    y: number,
    r: number,
    rim: string,
    does: '' | 'go' | 'attack' | 'no' = '',
  ) {
    const run = s.mode === 'rout',
      low = !run && shaken(s),
      left = s.health / s.u.health,
      t = performance.now() / 1000;
    c.save();
    c.translate(x, y);
    if (run) c.globalAlpha = s.lost ? 0.6 : 0.75 + 0.25 * Math.sin(t * 11);
    // The staff, down to the figures.
    c.fillStyle = 'rgba(43,17,16,.75)';
    if (!does) c.fillRect(-r - 1, -r, 2, r * 2.6);
    if (low) {
      c.translate(-r, -r);
      c.rotate(0.42 + 0.05 * Math.sin(t * 3 + s.id));
      c.scale(0.92, 0.92);
      c.translate(r, r);
    }
    c.beginPath();
    c.moveTo(-r, -r);
    c.lineTo(r, -r);
    c.lineTo(r, r * 0.5);
    c.lineTo(0, r * 1.25);
    c.lineTo(-r, r * 0.5);
    c.closePath();
    c.fillStyle = run
      ? '#fbf6ea'
      : does === 'attack'
        ? '#e8321d'
        : does === 'no'
          ? '#6a5f5b'
          : low
            ? LOW[s.side]
            : SIDES[s.side].color;
    c.fill();
    // After a charge its colour comes back from the bottom up. When it is all there, the squad can charge again.
    const wait = (s.ready - this.g.world.time) / AGAIN;
    if (wait > 0 && !run && !does && s.side === this.g.you) {
      c.save();
      c.clip();
      c.fillStyle = 'rgba(30,14,14,.5)';
      c.fillRect(-r, -r, r * 2, r * 2.25 * wait);
      c.restore();
    }
    c.lineWidth = r * (rim === RIM.plain ? 0.14 : 0.22);
    c.strokeStyle = rim;
    c.stroke();
    this.icon(c, run ? 'flag' : s.type, 0, -r * 0.05, r * 1.45, run ? '#8a6a5a' : '#fff3dd');
    c.restore();
    if (run || does || left > 0.995) return;
    // How many still stand, and in grey what can't come back.
    const w = r * 2.1,
      by = y - r - 5.5;
    c.fillStyle = 'rgba(30,14,14,.8)';
    c.fillRect(x - w / 2 - 1, by - 1, w + 2, 5);
    c.fillStyle = 'rgba(255,243,221,.3)';
    c.fillRect(x - w / 2, by, w * s.cap, 3);
    c.fillStyle = left > 0.5 ? '#9fd18b' : left > 0.3 ? '#efc35a' : '#ef6a4a';
    c.fillRect(x - w / 2, by, w * left, 3);
  }

  /** The buttons for the clock and the sound. */
  drawBar() {
    const swap = (q: string, k: IconKey) => {
      const b = $(q);
      if (b.dataset.now === k) return;
      b.dataset.now = k;
      b.innerHTML = svg(k);
    };
    swap('#b-pause', this.g.paused ? 'play' : 'pause');
    swap('#b-sound', this.g.audio.muted ? 'quiet' : 'sound');
    $('#b-speed').textContent = `×${this.g.rate === 0.5 ? '½' : this.g.rate}`;
  }
}
/** To the side and ahead, on the snow. */
const ARROW_SHAPE = [
  [-0.26, 1.1],
  [-0.26, 2.3],
  [-0.75, 2.3],
  [0, 3.4],
  [0.75, 2.3],
  [0.26, 2.3],
  [0.26, 1.1],
];
/** The colour of a flag nobody holds up any more. */
const LOW = ['#8e4a40', '#6a6189'];
