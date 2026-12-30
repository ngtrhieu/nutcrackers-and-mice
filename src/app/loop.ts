// The battle ticks twenty times a second, the picture as often as the screen allows.
import { advance } from '../sim/battle.ts';
import { DT } from '../sim/world.ts';
import { height } from '../sim/map.ts';
import type { Game } from './game.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Loop {
  g: Game;
  /** Time that has passed but hasn't been played yet. */
  acc: number;
  /** How sharp the picture is. It drops when the screen can't keep up. */
  scale: number;
  slowness: number;
  /** How far away the camera was when the picture last got coarser. */
  heavy: number;
  /** How far the dark at the edges has closed in, 0 to 1. It says that time runs slowly. */
  trance: number;
  since?: number;

  constructor(game: Game) {
    this.g = game;
    this.acc = 0;
    this.scale = 1;
    this.slowness = 16;
    this.heavy = 1;
    this.trance = 0;
  }
  run() {
    let last = performance.now();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      this.frame(Math.min(0.1, dt), dt);
    };
    requestAnimationFrame(loop);
  }
  /** Makes the canvas as big as the screen needs. That wipes it, so it is only done right before something is drawn: wiped after
   * that, the screen would show one black frame. */
  size() {
    const k = Math.min(devicePixelRatio || 1, 2) * this.scale,
      w = Math.max(320, Math.round(innerWidth * k)),
      h = Math.max(240, Math.round(innerHeight * k));
    if (this.g.canvas.width !== w || this.g.canvas.height !== h) {
      this.g.canvas.width = w;
      this.g.canvas.height = h;
    }
  }
  tick() {
    const g = this.g,
      w = g.world;
    advance(g);
    for (const e of w.events) {
      g.stage.on(e);
      g.hearing.hear(e);
      if (g.state === 'play') g.hud.on(e);
    }
    w.events.length = 0;
    if (w.over && g.state === 'play' && !w.told) {
      w.told = true;
      g.finish();
    }
  }
  frame(dt: number, real: number) {
    const g = this.g;
    if (g.state === 'load') return;
    const w = g.world,
      run = !g.paused && !(g.open && g.open !== 'over'),
      rate = run ? g.rate * (g.state === 'play' ? g.tempo.update(dt) : 1) : 0;
    if (rate && w.started) {
      this.acc += dt * rate;
      let n = 0;
      while (this.acc >= DT && n++ < 14) {
        this.acc -= DT;
        this.tick();
      }
      if (n >= 14) this.acc = 0;
    }
    const alpha = clamp(this.acc / DT, 0, 1);
    g.hearing.update(dt);
    if (g.state === 'title') {
      const hot = w.squads.filter((s) => s.mode === 'fight' || s.mode === 'shoot'),
        l = hot.length ? hot : w.squads;
      if (l.length)
        g.cam.go({
          x: l.reduce((n, s) => n + s.x, 0) / l.length - (innerWidth > 900 ? 2.5 : 0),
          z: l.reduce((n, s) => n + s.z, 0) / l.length,
          dist: 17 + 3 * Math.sin(g.stage.time * 0.09),
          yaw: -0.4 + g.stage.time * 0.022,
        });
      g.cam.speed = 0.5;
      if ((w.over && g.stage.time - g.stage.done > 9) || w.time > 600) g.demo();
    } else g.controls.update(dt);
    // The view glides to the lines at first. After that it follows the player's hand at once.
    if (g.state === 'play' && g.cam.speed < 9 && g.stage.time - g.stage.start > 1.2)
      g.cam.speed = Math.min(9, g.cam.speed + dt * 9);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches,
      slow = run && g.state === 'play' && w.started && !w.over && g.tempo.slow;
    if (still) g.stage.shake = 0;
    // An overview is for looking at the edges too, so they darken less.
    this.trance += ((slow ? (g.holding() ? 1 : 0.5) : 0) - this.trance) * (1 - Math.exp(-dt * 9));
    if (this.trance < 0.004) this.trance = 0;
    g.cam.lean = still ? 0 : this.trance * 0.05 * (1 - g.cam.overview); // short, or the hexes would slide away under the finger
    g.stage.update(dt, rate);
    const view = g.cam.update(dt, innerWidth / innerHeight, g.stage.shake, height),
      near = clamp((26 - g.cam.now.dist) / 20, 0, 1),
      sharp = clamp((36 - g.cam.now.dist) / 8, 0, 1); // from far away everything is sharp, and that is cheaper
    this.size();
    g.gfx.aim(view, g.state === 'title' ? 0 : g.cam.overview);
    const scene = g.stage.fill(alpha);
    g.gfx.draw(
      {
        ...scene,
        lensing: g.state === 'title' ? 0.8 : 0.22 * sharp + near * 0.45,
        trance: this.trance,
        glint: still ? 0 : 1,
      },
      view,
    );
    if (g.state === 'play') g.hud.frame(dt);
    this.slowness += (real * 1000 - this.slowness) * 0.03;
    this.since = (this.since ?? 0) + dt;
    if (this.since > 3 && !document.hidden) {
      const dist = g.cam.now.dist;
      if (this.slowness > 27 && this.scale > 0.5) {
        this.scale = Math.max(0.5, this.scale * 0.84);
        this.since = 0;
        this.heavy = dist;
      } else if (
        this.slowness < 20 &&
        (this.scale < 1 || !g.gfx.dofOn) &&
        Math.abs(Math.log(dist / this.heavy)) > 0.35
      ) {
        // It was too much from another distance. From here there may be room for a sharper picture again.
        if (g.gfx.dofOn) this.scale = Math.min(1, this.scale / 0.84);
        g.gfx.dofOn = true;
        this.since = 1.5;
      } else if (this.scale <= 0.6 && this.slowness > 30 && g.gfx.dofOn) {
        g.gfx.dofOn = false;
        this.heavy = dist;
        this.since = 0;
      }
    }
  }
}
