// What the battle sounds like from where the player is looking, and how the music follows the fighting.
import type { Game } from '../app/game.ts';
import type { Happening } from '../sim/types.ts';
import type { SoundName } from './audio.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Hearing {
  g: Game;
  /** How much fighting there has been just now. */
  heat: number;

  constructor(game: Game) {
    this.g = game;
    this.heat = 0;
  }
  sound(name: SoundName, x: number, z: number, k = 1) {
    const c = this.g.cam.now,
      d = Math.hypot(x - c.x, z - c.z),
      near = clamp(1.25 - d / (8 + c.dist * 0.9), 0, 1) * clamp(1.25 - c.dist / 75, 0.35, 1) * k,
      r = (x - c.x) * Math.cos(c.yaw) - (z - c.z) * Math.sin(c.yaw);
    this.g.audio.sound(
      name,
      this.g.state === 'title' ? near * 0.25 : near,
      clamp(r / (c.dist * 0.6), -0.9, 0.9),
    );
  }
  hear(e: Happening) {
    const S = (n: SoundName, k?: number) => this.sound(n, e.x!, e.z!, k),
      A = (n: SoundName) => this.g.state === 'play' && this.g.audio.sound(n),
      mine = e.side === this.g.you;
    if (e.k === 'hit') {
      S('hit');
      this.heat += 0.012;
    } else if (e.k === 'die') {
      S('die');
      if (e.side === 1 && Math.random() < 0.5) S('squeak');
      this.heat += 0.05;
    } else if (e.k === 'shoot') {
      S(e.type === 'gun' ? (e.side ? 'twang' : 'cannon') : e.side ? 'match' : 'shoot');
      this.heat += 0.012;
    } else if (e.k === 'boom') {
      S('boom');
      this.heat += 0.1;
    } else if (e.k === 'crumble') S('boom', 0.5);
    else if (e.k === 'taken') A(mine ? 'taken' : 'lost');
    else if (e.k === 'lost' && mine) A('lost');
    else if (e.k === 'trained' && mine) A('ready');
    else if (e.k === 'built' && mine) A('built');
    else if (e.k === 'siege' && mine) A('alarm');
    else if (e.k === 'wave' || e.k === 'king') A('alarm');
    else if (e.k === 'rout') S('rout');
    else if (e.k === 'rank' && mine) A('rank');
    else if (e.k === 'crash') {
      S('crash');
      if (e.side) S('glass');
    } else if (e.k === 'cast') {
      S(
        (
          { rush: 'rush', frost: 'frost', gift: e.side ? 'dig' : 'bells', drop: 'whistle' } as const
        )[e.key],
      );
    }
  }
  update(dt: number) {
    this.heat *= Math.exp(-dt / 5);
    if (this.g.state === 'play') {
      const h = clamp(this.heat / 1.7, 0, 1);
      this.g.audio.heat += (h - this.g.audio.heat) * (1 - Math.exp(-dt * 0.8));
      if (!this.g.world.over && !this.g.open)
        this.g.audio.play(
          this.g.audio.heat > 0.72
            ? 'trepak'
            : this.g.audio.heat < 0.3 || this.g.audio.wish === 'plum'
              ? 'march'
              : (this.g.audio.wish ?? 'march'),
        );
    }
  }
}
