// How fast the clock runs while the player holds a squad, and when it stops by itself (options 1 to 3 of the prototype).
// It only decides how much time passes between two steps of the battle, never what happens in one.
import { SIDES, UNITS } from '../sim/units.ts';
import type { Happening, Side, Spot } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Switches } from './prototype.ts';

/** As much of the game as this needs, so that a test can stand in for it. */
export interface Table {
  tries: Switches;
  world: World;
  you: Side;
  /** The squads that are selected and will listen to an order. */
  ready: () => number[];
  /** A finger or a button is down on one of your squads, or on its card. */
  holding: () => boolean;
}
export type Calm = '' | 'slow' | 'stop' | 'moment';
/** Something big happened, and the clock waits. */
export interface Moment extends Spot {
  text: string;
}
const APART = 15, // seconds between two big moments
  TAP = 0.15; // a touch shorter than this is a tap, and doesn't slow time

export class Tempo {
  g: Table;
  /** What to multiply the speed of the game by. */
  factor: number;
  /** Why the clock isn't running as usual. */
  calm: Calm;
  moment: Moment | null;
  /** For how long a squad has been held, in real seconds. */
  held: number;
  now: number;
  /** When the last moment was over: in real seconds, and on the clock of the battle. */
  last: [real: number, battle: number] | null;
  /** Riders whose charge has been told. */
  told: Set<number>;
  /** The selection that has just had its orders: it no longer counts as choosing. */
  sent: string | null;

  constructor(g: Table) {
    this.g = g;
    this.now = 0;
    this.factor = 1;
    this.calm = '';
    this.moment = null;
    this.held = 0;
    this.last = null;
    this.told = new Set();
    this.sent = null;
  }
  /** A new battle. */
  reset() {
    this.factor = 1;
    this.calm = '';
    this.moment = null;
    this.held = 0;
    this.last = null;
    this.told.clear();
    this.sent = null;
  }
  /** The squads that are selected have an order now. */
  ordered() {
    this.sent = this.g.ready().join();
  }
  choosing() {
    const who = this.g.ready().join();
    if (who !== this.sent) this.sent = null;
    return who !== '' && this.sent === null;
  }
  /** Once a frame. `dt` is in real seconds. Gives what to multiply the speed by. */
  update(dt: number) {
    const T = this.g.tries;
    this.now += dt;
    if (!T.moments) this.moment = null;
    this.calm = this.moment ? 'moment' : '';
    let goal = 1;
    if (T.slow) {
      this.held = this.g.holding() ? this.held + dt : 0;
      if (this.held > TAP) {
        goal = T.pace / 100;
        this.calm ||= 'slow';
      }
    } else if (T.stop && this.choosing()) this.calm ||= 'stop';
    // It eases in and out, quickly, so that it feels like a hand on the clock and not like a stutter.
    if (!T.slow) this.factor = 1;
    else {
      this.factor += (goal - this.factor) * (1 - Math.exp(-dt * 14));
      if (Math.abs(goal - this.factor) < 0.01) this.factor = goal;
    }
    return this.calm === 'moment' || this.calm === 'stop' ? 0 : this.factor;
  }

  // ---------- big moments ----------
  stop(text: string, at: Spot) {
    const w = this.g.world;
    if (this.moment || w.over) return;
    if (this.last && (this.now - this.last[0] < APART || w.time - this.last[1] < APART)) return;
    this.moment = { text, x: at.x, z: at.z };
  }
  carryOn() {
    if (!this.moment) return;
    this.moment = null;
    this.last = [this.now, this.g.world.time];
  }
  /** Everything that happens in the battle comes past here. */
  see(e: Happening) {
    const { you, tries } = this.g;
    if (!tries.moments) return;
    if (e.k === 'wave' && e.side !== you)
      this.stop(e.left ? 'A new wave is coming' : 'The last wave is coming', e);
    else if (e.k === 'siege' && e.side === you)
      this.stop(`Your ${SIDES[you].castle} is under siege`, e);
  }
  /** After every step: is a charge about to land? The battle only tells when it has, and then it is late to look. */
  watch() {
    const { world: w, you, tries } = this.g;
    if (!tries.moments) return;
    for (const s of w.squads) {
      if (s.side === you || !s.u.charge) continue;
      const foe = s.foe;
      if (!foe || foe.castle || foe.side !== you || s.mode === 'rout') {
        this.told.delete(s.id);
        continue;
      }
      const running = s.figs.filter((f) => (f.run ?? 0) > 0.5).length * 2 > s.figs.length;
      if (!running || s.far! > 5.5 || this.told.has(s.id)) continue;
      this.told.add(s.id);
      this.stop(`${s.u.name} are charging your ${UNITS[you][foe.type].name}`, foe);
    }
  }
}
