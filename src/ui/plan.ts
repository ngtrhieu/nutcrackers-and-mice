// What an order would do if the player let go now: where each squad would stand, which way it would face, and how it
// would get there. The battle does the same sums when the order is given, so what you see is what you get.
import type { Place, Point, Side, Squad } from '../sim/types.ts';
import type { World } from '../sim/world.ts';

export interface Plan {
  attack: boolean;
  places: Place[];
  /** From where each squad is now, by id. */
  ways: Map<number, Point[]>;
  /** What would be attacked. */
  target?: { x: number; z: number; r: number };
}
export interface Goal {
  x: number;
  z: number;
  attack: boolean;
  target?: number;
  castle?: boolean;
}

export class Planner {
  key: string;
  at: number;
  plan: Plan | null;

  constructor() {
    this.key = '';
    this.at = 0;
    this.plan = null;
  }
  /** Finding the way takes a moment, and the pointer moves all the time, so the last answer does for a little while. */
  make(w: World, side: Side, team: Squad[], g: Goal): Plan | null {
    const now = performance.now(),
      key = [
        team.map((s) => s.id),
        g.target ?? g.castle ?? '',
        g.attack || `${Math.round(g.x * 5)} ${Math.round(g.z * 5)}`,
      ].join('|'),
      age = now - this.at;
    if (this.plan && (key === this.key ? age < 220 : age < 45)) return this.plan;
    this.key = key;
    this.at = now;
    const go = team.filter((s) => s.mode !== 'rout');
    if (!go.length) return (this.plan = null);
    const places = g.attack ? [] : w.places(side, go, g.x, g.z),
      foe = g.target === undefined ? null : w.byId.get(g.target);
    if (foe) [g.x, g.z] = [foe.x, foe.z];
    const plan: Plan = { attack: g.attack, places, ways: new Map() };
    if (g.attack) plan.target = { x: g.x, z: g.z, r: g.castle ? 2.3 : 1.4 };
    for (const s of go) {
      const p = places.find((q) => q.id === s.id),
        [x, z] = p ? [p.x, p.z] : [g.x, g.z];
      if (g.attack || p)
        plan.ways.set(s.id, [[s.x, s.z], ...(w.board.path(s.x, s.z, x, z) ?? [[x, z] as Point])]);
    }
    return (this.plan = plan);
  }
}
