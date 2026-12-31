// The whole board, small, in the top left corner, with the player's own side at the bottom. It shows the ground, the squads, and
// what is on the screen now. Held, it takes the view along with the finger, and time slows as with a squad in hand. A tap goes there.
import { GROUND, HALF_H, HALF_W, MIDDLE, R, W, height, type Ground } from '../sim/map.ts';
import { SIDES } from '../sim/units.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Point } from '../sim/types.ts';

const COLOR: Record<Ground, string> = {
  snow: '#dde4ee',
  woods: '#a9c2b6',
  hill: '#ebdcb8',
  cliff: '#9095b0',
};
/** How far away the frame of what is on the screen ends, if the view goes on to the horizon. */
const HORIZON = 34;

export class MiniMap {
  g: Game;
  el = $<HTMLCanvasElement>('#map');
  /** The same again beside the finger, which hides half of the map while it moves on it. */
  echo = $<HTMLCanvasElement>('#echo');
  /** The finger on it. */
  hold: number | null = null;
  /** It is a finger, and not a mouse, which hides nothing. */
  touch = false;
  /** The ground, which stays the same, and what it was drawn for. */
  land = document.createElement('canvas');
  drawn = '';

  constructor(game: Game) {
    this.g = game;
    this.el.addEventListener('pointerdown', (e) => {
      if (this.hold !== null || !game.playing || e.button) return;
      e.preventDefault();
      game.wake();
      this.el.setPointerCapture?.(e.pointerId);
      this.hold = e.pointerId;
      this.touch = e.pointerType !== 'mouse';
      this.el.classList.add('held');
      this.go(e);
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId === this.hold) this.go(e);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.hold) this.close();
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** A finger is on it: time may slow. */
  get held() {
    return this.hold !== null;
  }
  close() {
    this.hold = null;
    this.el.classList.remove('held');
    this.echo.hidden = true;
  }
  /** 1, or -1 if the player sits on the other side of the table and sees everything the other way round. */
  get way() {
    return this.g.you ? -1 : 1;
  }
  /** The view goes to where the finger is, or to the nearest place on the board. */
  go(e: PointerEvent) {
    const r = this.el.getBoundingClientRect(),
      part = (v: number, from: number, size: number) =>
        Math.min(1, Math.max(-1, ((v - from) / size) * 2 - 1)) * this.way;
    this.g.cam.go({
      x: part(e.clientX, r.left, r.width) * HALF_W,
      z: part(e.clientY, r.top, r.height) * HALF_H,
    });
  }
  /** Every frame. */
  draw() {
    const { el, g, way } = this;
    if (this.held && !g.playing) this.close();
    const k = Math.min(3, devicePixelRatio || 1),
      w = Math.round(el.clientWidth * k),
      h = Math.round(el.clientHeight * k);
    if (!w || !h) return;
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    const c = el.getContext('2d')!,
      at = (x: number, z: number): Point => [
        (((x * way) / HALF_W + 1) / 2) * w,
        (((z * way) / HALF_H + 1) / 2) * h,
      ];
    this.ground(w, h, at);
    c.drawImage(this.land, 0, 0);
    // What is on the screen.
    c.beginPath();
    for (const p of this.frame()) c.lineTo(...at(...p));
    c.closePath();
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.fill();
    c.lineJoin = 'round';
    for (const [width, color] of [
      [3, 'rgba(43,17,16,.55)'],
      [1.4, '#fff'],
    ] as const) {
      c.lineWidth = width * k;
      c.strokeStyle = color;
      c.stroke();
    }
    // Where it goes, with lines to all four edges.
    if (this.held) {
      const [x, z] = at(g.cam.want.x, g.cam.want.z);
      c.fillStyle = 'rgba(200,40,25,.85)';
      c.fillRect(0, z - k, w, 2 * k);
      c.fillRect(x - k, 0, 2 * k, h);
    }
    // The chosen one last, on top of the others.
    const { sel } = g.controls,
      size = (el.clientWidth / 34) * k,
      list = [...g.stage.troops.by.values()].sort((a, b) => +sel.has(a.s.id) - +sel.has(b.s.id));
    for (const { s, x, z } of list) {
      const on = sel.has(s.id);
      c.beginPath();
      c.arc(...at(x, z), on ? size * 1.35 : size, 0, 7);
      // One that runs shows white, as its flag does.
      c.fillStyle = s.mode === 'rout' ? '#fbf6ea' : SIDES[s.side].color;
      c.fill();
      c.lineWidth = (on ? 1.8 : 1) * k;
      c.strokeStyle = on ? '#ffc94d' : s.mode === 'rout' ? SIDES[s.side].color : '#2b1110';
      c.stroke();
    }
    if (!this.held || !this.touch) return;
    const { echo } = this;
    if (echo.width !== w || echo.height !== h) [echo.width, echo.height] = [w, h];
    echo.getContext('2d')!.drawImage(el, 0, 0);
    echo.hidden = false;
  }
  ground(w: number, h: number, at: (x: number, z: number) => Point) {
    const what = [w, h, this.way].join();
    if (what === this.drawn) return;
    this.drawn = what;
    [this.land.width, this.land.height] = [w, h];
    const c = this.land.getContext('2d')!,
      // A little more than a hex, so that no gaps show between them.
      dx = (W / HALF_W / 2) * w * 1.08,
      dz = ((R * 1.5) / HALF_H / 2) * h * 1.12;
    c.fillStyle = COLOR.snow;
    c.fillRect(0, 0, w, h);
    MIDDLE.forEach(([x, z], cell) => {
      if (GROUND[cell] === 'snow') return;
      const [px, pz] = at(x, z);
      c.fillStyle = COLOR[GROUND[cell]];
      c.fillRect(px - dx / 2, pz - dz / 2, dx, dz);
    });
  }
  /** The corners of what is on the screen, on the snow. */
  frame(): Point[] {
    const { cam } = this.g,
      [w, h] = [innerWidth, innerHeight],
      { x, z } = cam.now,
      corner = (px: number, down: boolean): Point => {
        for (let i = 0; i < 24; i++) {
          const p = cam.ground(px, down ? h : (h * i) / 24, w, h, height);
          if (p && (down || Math.hypot(p[0] - x, p[1] - z) < Math.max(HORIZON, cam.now.dist * 1.3)))
            return p;
        }
        return [x, z];
      };
    return [corner(0, false), corner(w, false), corner(w, true), corner(0, true)];
  }
}
