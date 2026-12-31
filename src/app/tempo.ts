// How fast the clock runs while the player holds a squad, or looks at the whole board.
// It only decides how much time passes between two steps of the battle, never what happens in one.
/** As much of the game as this needs, so that a test can stand in for it. */
export interface Table {
  /** A finger or a button is down on one of your squads, on its card, on one of its buttons or on the small map. */
  holding: () => boolean;
  /** The player has zoomed out for an overview. */
  surveying: () => boolean;
}
/** What is left of the speed then. */
export const PACE = 0.1;
const TAP = 0.15; // a touch shorter than this is a tap, and doesn't slow time

export class Tempo {
  g: Table;
  /** What to multiply the speed of the game by. */
  factor: number;
  /** Time runs slowly now. */
  slow: boolean;
  /** For how long a squad has been held, in real seconds. */
  held: number;

  constructor(g: Table) {
    this.g = g;
    this.factor = 1;
    this.slow = false;
    this.held = 0;
  }
  /** A new battle. */
  reset() {
    this.factor = 1;
    this.slow = false;
    this.held = 0;
  }
  /** Once a frame. `dt` is in real seconds. Gives what to multiply the speed by. */
  update(dt: number) {
    this.held = this.g.holding() ? this.held + dt : 0;
    this.slow = this.held > TAP || this.g.surveying();
    const goal = this.slow ? PACE : 1;
    // It eases in and out, quickly, so that it feels like a hand on the clock and not like a stutter.
    this.factor += (goal - this.factor) * (1 - Math.exp(-dt * 14));
    if (Math.abs(goal - this.factor) < 0.01) this.factor = goal;
    return this.factor;
  }
}
