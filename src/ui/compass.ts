// The needle at the top left, in the frame of the small map. It always points away from the player's side of the table. Held, it is a joystick for the camera:
// sideways turns the view, up and down tilts it, and the further from where the finger came down, the faster. A tap puts the view
// back.
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';

/** How far the stick goes, and how far a finger may stray in a tap, in pixels. */
const FAR = 38,
  STILL = 7,
  /** At full tilt, in radians a second. */
  TURNS = 2.1,
  TILTS = 0.9;

/** How far the stick is pushed, -1 to 1 to the right and down, when the finger is this far from where it came down. `room` is how
 * far it can go to the left, right, up and down before the screen ends. Where that is less than usual, less is needed for full
 * speed: no direction may be slower than the opposite one. */
export function stick(x: number, y: number, room: number[]): [number, number] {
  if (Math.hypot(x, y) <= STILL) return [0, 0];
  const reach = room.map((r) => Math.min(FAR, Math.max(STILL * 2, r - 4))),
    a = x / reach[x < 0 ? 0 : 1],
    b = y / reach[y < 0 ? 2 : 3],
    d = Math.hypot(a, b),
    still = STILL / FAR,
    // Gentle near the middle, for small corrections.
    k = Math.min(1, Math.max(0, d - still) / (1 - still)) ** 1.5 / d,
    // Nobody pushes quite straight: nearly up is up, and doesn't turn the view.
    only = (p: number, q: number) => (Math.abs(p) < Math.abs(q) * 0.35 ? 0 : p * k);
  return [only(a, b), only(b, a)];
}

export class Compass {
  g: Game;
  el = $('#north');
  /** The finger on it: where it came down, and how far the stick is pushed, -1 to 1 to the right and down. */
  hold: { id: number; from: [x: number, y: number]; push: [x: number, y: number] } | null = null;

  constructor(game: Game) {
    this.g = game;
    this.el.addEventListener('pointerdown', (e) => {
      if (this.hold || !game.playing) return;
      e.preventDefault();
      game.wake();
      this.el.setPointerCapture?.(e.pointerId);
      this.hold = { id: e.pointerId, from: [e.clientX, e.clientY], push: [0, 0] };
      this.moved = false;
      this.el.classList.add('held');
    });
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.hold?.id) return;
      this.move(e);
      if (!this.moved) game.home(false);
      this.close();
    });
    addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.hold?.id) this.close();
    });
    // With a keyboard it is a button.
    this.el.addEventListener('click', (e) => {
      if (!e.detail) game.home(false);
    });
  }
  moved = false;
  move(e: PointerEvent) {
    const H = this.hold;
    if (e.pointerId !== H?.id) return;
    const x = e.clientX - H.from[0],
      y = e.clientY - H.from[1],
      d = Math.hypot(x, y),
      [fx, fy] = H.from;
    if (d > STILL) this.moved = true;
    H.push = stick(x, y, [fx, innerWidth - fx, fy, innerHeight - fy]);
    const show = Math.min(1, FAR / (d || 1));
    this.el.style.setProperty('--x', `${(x * show).toFixed(1)}px`);
    this.el.style.setProperty('--y', `${(y * show).toFixed(1)}px`);
  }
  close() {
    this.hold = null;
    this.el.classList.remove('held');
    this.el.style.setProperty('--x', '0px');
    this.el.style.setProperty('--y', '0px');
  }
  /** Every frame. */
  update(dt: number) {
    const { cam } = this.g,
      H = this.hold;
    if (H && !this.g.playing) this.close();
    else if (H) {
      const [x, y] = H.push;
      if (x) cam.rotate(-x * TURNS * dt);
      if (y) cam.lower(-y * TILTS * dt);
    }
    this.el.style.setProperty('--turn', `${(cam.turn(cam.now) - cam.side).toFixed(3)}rad`);
  }
}
