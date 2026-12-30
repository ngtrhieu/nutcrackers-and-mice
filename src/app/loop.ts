// The battle ticks twenty times a second, the picture as often as the screen allows.
import { advance } from '../sim/battle.ts';
import { DT } from '../sim/world.ts';
import { TINT } from '../view/stage.ts';
import type { Game } from './game.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Loop {
  g: Game;
  /** Time that has passed but hasn't been played yet. */
  acc: number;
  /** How sharp the picture is. It drops when the screen can't keep up. */
  scale: number;
  slowness: number;
  /** How far the dark at the edges has closed in, 0 to 1. It says that time runs slowly. */
  trance: number;
  since?: number;

  constructor(game: Game) {
    this.g = game;
    this.acc = 0;
    this.scale = 1;
    this.slowness = 16;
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
      if (g.state === 'play') {
        g.hud.on(e);
        if (e.k === 'taken' && e.side === g.you) g.orders.did('taken');
      }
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
      run = !g.paused && !(g.open && g.open !== 'over') && !(g.state === 'play' && g.stage.dealing),
      rate = run ? g.rate * (g.state === 'play' ? g.tempo.update(dt) : 1) : 0;
    if (g.open === 'brief') {
      g.stage.start = g.stage.time;
    }
    if (rate) {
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
          dist: 15 + 3 * Math.sin(g.stage.time * 0.09),
          yaw: -0.4 + g.stage.time * 0.022,
        });
      g.cam.speed = 0.5;
      if ((w.over && g.stage.time - g.stage.done > 9) || w.time > 420) g.demo();
    } else g.controls.update(dt);
    if (g.stage.start > g.stage.time - 2 && g.state === 'play' && g.open !== 'brief')
      g.cam.speed = 1.5;
    else if (g.state === 'play' && !w.over && !g.stage.dealing) g.cam.speed = 9;
    g.stage.ring = g.controls.home
      ? { x: g.controls.home.x, z: g.controls.home.z, r: 2.4, col: TINT[g.you] }
      : g.state === 'play' && g.hud.sites.out
        ? {
            x: g.hud.site().x,
            z: g.hud.site().z,
            r: g.hud.site().castle ? 2.4 : 1.9,
            col: TINT[g.you],
          }
        : null;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches,
      slow = run && g.state === 'play' && !w.over && g.tempo.slow;
    if (still) g.stage.shake = 0;
    this.trance += ((slow ? 1 : 0) - this.trance) * (1 - Math.exp(-dt * 9));
    if (this.trance < 0.004) this.trance = 0;
    g.cam.lean = still ? 0 : this.trance * 0.05; // short, or the hexes would slide away under the finger
    g.stage.update(dt, rate);
    const view = g.cam.update(dt, innerWidth / innerHeight, g.stage.shake, (x, z) =>
        w.board.tileAt(x, z) ? w.board.height(x, z) : 0,
      ),
      scene = g.stage.fill(alpha),
      near = clamp((26 - g.cam.now.dist) / 20, 0, 1);
    g.gfx.draw(
      {
        ...scene,
        lensing: g.state === 'title' ? 0.8 : 0.22 + near * 0.45,
        trance: this.trance,
        glint: still ? 0 : 1,
      },
      view,
    );
    if (g.state === 'play') {
      g.hud.frame(dt);
      g.coach.update(dt);
    }
    this.slowness += (real * 1000 - this.slowness) * 0.03;
    this.since = (this.since ?? 0) + dt;
    if (this.since > 3 && !document.hidden) {
      if (this.slowness > 27 && this.scale > 0.5) {
        this.scale = Math.max(0.5, this.scale * 0.84);
        this.since = 0;
        this.size();
      } else if (this.scale <= 0.6 && this.slowness > 30 && g.gfx.dofOn) {
        g.gfx.dofOn = false;
        this.since = 0;
      }
    }
  }
}
