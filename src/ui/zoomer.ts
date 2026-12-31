// The two buttons beside the compass: closer and further. A tap is a step, and held they go on.
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';

/** How much closer a tap goes, seconds until a held button goes on, and how fast then. */
const STEP = 0.8,
  WAIT = 0.25,
  RATE = 1.4;

export class Zoomer {
  g: Game;
  buttons = [
    { el: $('#closer'), way: 1 },
    { el: $('#further'), way: -1 },
  ];
  hold: { id: number; way: number; el: HTMLElement; secs: number } | null = null;

  constructor(game: Game) {
    this.g = game;
    for (const { el, way } of this.buttons) {
      el.addEventListener('pointerdown', (e) => {
        if (this.hold || !game.playing || e.button) return;
        e.preventDefault();
        game.wake();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('held');
        this.hold = { id: e.pointerId, way, el, secs: 0 };
        game.cam.zoom(STEP ** way);
      });
      // With a keyboard it is a button.
      el.addEventListener('click', (e) => {
        if (!e.detail && game.playing) game.cam.zoom(STEP ** way);
      });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.hold?.id) this.close();
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }
  close() {
    this.hold?.el.classList.remove('held');
    this.hold = null;
  }
  /** Every frame. */
  update(dt: number) {
    const H = this.hold,
      { cam } = this.g;
    if (H && !this.g.playing) this.close();
    else if (H) {
      H.secs += dt;
      if (H.secs > WAIT) cam.zoom(Math.exp(-H.way * RATE * dt));
    }
    // Pale when it goes no further that way.
    const { dist } = cam.want;
    this.buttons[0].el.classList.toggle('end', dist <= cam.nearest + 0.01);
    this.buttons[1].el.classList.toggle('end', dist >= cam.furthest - 0.01);
  }
}
