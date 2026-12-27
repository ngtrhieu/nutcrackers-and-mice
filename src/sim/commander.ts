// The opponent across the table. It sees what you see and gives the same orders you can give; no cheating beyond the
// pocket money its level allows. It looks at the board every second or so, writes a list of jobs, and hands them out.
import { POWERS, RULES, BUILDS } from './units.ts';
import { rng } from './board.ts';
import type { PowerKey, Rand, Side, Site, Spot, Squad, UnitKey } from './types.ts';
import type { World } from './world.ts';

export interface Level {
  key: 'sister' | 'uncle' | 'grandmother';
  name: string;
  text: string;
  think: number;
  income: number;
  nerve: number;
  magic: number;
  craft: number;
  patience: number;
}
interface Task extends Spot {
  key: string;
  need: number;
  rank: number;
  must?: boolean;
  all?: boolean;
}
type Goto = Spot & { key: string };

export const LEVELS: Level[] = [
  {
    key: 'sister',
    name: 'Little Sister',
    text: 'Six years old. Likes the horses.',
    think: 3.2,
    income: 0.7,
    nerve: 1.7,
    magic: 0.15,
    craft: 0,
    patience: 150,
  },
  {
    key: 'uncle',
    name: 'Uncle Drosselmeyer',
    text: 'Built the pieces. Plays fair.',
    think: 1.7,
    income: 0.95,
    nerve: 1.25,
    magic: 0.55,
    craft: 1,
    patience: 60,
  },
  {
    key: 'grandmother',
    name: 'Grandmother',
    text: 'Has not lost since 1892.',
    think: 0.8,
    income: 1.2,
    nerve: 1.08,
    magic: 1,
    craft: 2,
    patience: 0,
  },
];

const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const strength = (s: Squad) =>
  s.u.cost *
  Math.max(0.25, s.type === 'hero' ? s.figs[0].hp / s.u.hp : s.figs.length / s.u.n) *
  (0.65 + (0.35 * Math.max(0, s.morale)) / 100) *
  (1 + s.rank * 0.1) *
  (s.mode === 'rout' ? 0.2 : 1);

export class Commander {
  w: World;
  side: Side;
  L: Level;
  spells: boolean;
  kingAt: number;
  next: number;
  rand: Rand;
  jobs: Map<number, { key: string }>;
  pushing: boolean;
  always: boolean;
  likes: Partial<Record<UnitKey, number>> | null;
  want: UnitKey | null;
  ratio?: number;
  /** The king has been told to stay at home. */
  home?: boolean;
  staged?: boolean;
  stageBy?: number;

  constructor(
    world: World,
    side: Side,
    level: number | Level = 1,
    {
      charge = false,
      likes = null,
      patience = null,
      kingAt = 0,
      spells = true,
    }: {
      charge?: boolean;
      likes?: Partial<Record<UnitKey, number>> | null;
      patience?: number | null;
      kingAt?: number;
      spells?: boolean;
    } = {},
  ) {
    this.spells = spells;
    this.kingAt = kingAt; // until then he stays at home
    this.w = world;
    this.side = side;
    this.L = typeof level === 'number' ? LEVELS[level] : level;
    if (patience !== null) this.L = { ...this.L, patience };
    this.next = 0.6;
    this.rand = rng(world.seed * 31 + side + 5);
    this.jobs = new Map();
    this.pushing = charge;
    this.always = charge;
    this.likes = likes;
    this.want = null;
  }

  update() {
    if (this.w.time < this.next || this.w.over) return;
    this.next = this.w.time + this.L.think * (0.8 + this.rand() * 0.4);
    this.think();
  }

  think() {
    const { w, side } = this,
      mine = w.mine(side),
      them = w.foes(side),
      sum = (l: Squad[]) => l.reduce((n, s) => n + strength(s), 0);
    const threat = (p: Spot, r: number) => sum(them.filter((s) => dist(s, p) < r)),
      home = w.castles[side],
      goal = w.castles[1 - side];
    const ratio = sum(mine) / Math.max(60, sum(them));
    this.ratio = ratio;
    this.shop(mine, them, ratio);
    if (this.L.craft && this.spells) this.magic(mine, them);

    const free: Squad[] = [];
    for (const s of mine) {
      if (s.mode === 'rout') {
        this.jobs.delete(s.id);
        continue;
      }
      if (s.type === 'hero' && this.kingAt) {
        if (w.time < this.kingAt) {
          if (!this.home) {
            this.home = true;
            w.order(side, [s.id], { kind: 'halt', hold: true });
          }
          continue;
        }
        this.kingAt = 0;
        w.emit('king', { side, x: s.x, z: s.z });
      }
      const left = s.type === 'hero' ? s.figs[0].hp / s.u.hp : s.figs.length / s.u.n,
        j = this.jobs.get(s.id);
      if (
        !this.always &&
        this.L.craft &&
        (left < 0.38 || (j?.key === 'mend' && left < 0.85 && w.sides[side].sugar > 15))
      ) {
        const r = w.refuge(s);
        if (j?.key !== 'mend' || (!w.safe(s) && s.mode === 'idle')) {
          this.jobs.set(s.id, { key: 'mend' });
          w.order(side, [s.id], {
            kind: 'go',
            x: r.x + Math.sign(home.x - r.x || 1) * 1.8,
            z: r.z + 1.2,
            run: true,
          });
        }
        continue;
      }
      free.push(s);
    }

    const tasks: Task[] = [],
      fear = threat(home, 9);
    if (fear > 20)
      tasks.push({ key: 'home', x: home.x, z: home.z, need: fear * 1.25, rank: 9, must: true });
    for (const v of w.villages) {
      const t = threat(v, 5.5);
      if (v.owner === side) {
        if (t > 20)
          tasks.push({
            key: `keep${v.id}`,
            x: v.x,
            z: v.z,
            need: t * 1.15,
            rank: 6 + v.grade * 0.5,
          });
        else if (v.hold < 0.98)
          tasks.push({ key: `keep${v.id}`, x: v.x, z: v.z, need: 40, rank: 5 });
      } else
        tasks.push({
          key: `take${v.id}`,
          x: v.x,
          z: v.z,
          need: Math.max(50, t * this.L.nerve),
          rank: 5 + v.grade * 0.7 - (dist(v, home) - (v.owner === 1 - side ? 2 : 0)) * 0.09,
        });
    }
    const ready = free.length >= (this.L.craft ? 4 : 3) && w.time > this.L.patience;
    if (
      !this.pushing &&
      ready &&
      (ratio > this.L.nerve + (w.time < 240 ? 0.7 : 0.25) ||
        (mine.length >= RULES.cap - 1 && ratio > 0.8) ||
        w.sides[side].sugar > 700)
    ) {
      this.pushing = true;
      this.staged = false;
    }
    if (this.pushing && !this.always && (ratio < 0.7 || free.length < 3)) this.pushing = false;
    if (this.pushing)
      tasks.push({
        key: 'push',
        x: goal.x,
        z: goal.z,
        need: 1e9,
        rank: this.always ? 8 : 4.6,
        all: true,
      });
    tasks.sort((a, b) => b.rank - a.rank);

    for (const t of tasks) {
      if (!free.length) break;
      free.sort(
        (a, b) =>
          dist(a, t) -
          dist(b, t) -
          (this.jobs.get(a.id)?.key === t.key ? 4 : 0) +
          (this.jobs.get(b.id)?.key === t.key ? 4 : 0),
      );
      const team: Squad[] = [];
      let have = 0;
      for (const s of free) {
        if (have >= t.need) break;
        if (s.type === 'gun' && !t.all && !t.must && t.need > 60 === false) continue;
        team.push(s);
        have += strength(s);
      }
      if (!t.must && !t.all && have < t.need * 0.9) continue;
      team.forEach((s) => free.splice(free.indexOf(s), 1));
      this.send(team, t);
    }
    if (free.length) {
      // nothing to do: wait at the village nearest the enemy
      const posts = w.villages
          .filter((v) => v.owner === side)
          .sort((a, b) => dist(a, goal) - dist(b, goal)),
        p = (posts[Math.min(posts.length - 1, this.L.craft ? 0 : 1)] ?? home) as Site,
        k = Math.hypot(goal.x - p.x, goal.z - p.z) || 1,
        d = p === home ? 3.8 : 2.2;
      this.send(free, {
        key: `wait${p.id ?? 'home'}`,
        x: p.x + ((goal.x - p.x) / k) * d,
        z: p.z + ((goal.z - p.z) / k) * d,
      });
    }
    if (this.L.craft) this.finesse(mine, them);
  }

  send(team: Squad[], t: Goto) {
    const { w, side } = this;
    if (t.key === 'push') {
      if (!this.staged && !this.always && this.L.craft) {
        // walk together, arrive together
        const cx = team.reduce((n, s) => n + s.x, 0) / team.length,
          cz = team.reduce((n, s) => n + s.z, 0) / team.length,
          near = team.filter((s) => Math.hypot(s.x - cx, s.z - cz) < 6.5).length;
        if (near >= team.length * 0.75 || w.time > (this.stageBy ?? 1e9)) {
          this.staged = true;
          this.stageBy = undefined;
        } else {
          this.stageBy ??= w.time + 25;
          const [x, z] = w.board.settle(cx, cz);
          return this.give(team, { key: 'stage', x, z });
        }
      }
      const news = team.filter((s) => this.jobs.get(s.id)?.key !== 'push' || s.mode === 'idle');
      if (!news.length) return;
      for (const s of news) this.jobs.set(s.id, { key: 'push' });
      w.order(
        side,
        news.map((s) => s.id),
        { kind: 'attack', castle: true },
      );
      return;
    }
    this.give(team, t);
  }
  give(team: Squad[], t: Goto) {
    const { w, side } = this,
      news = team.filter((s) => {
        const j = this.jobs.get(s.id);
        return (
          j?.key !== t.key ||
          (s.mode === 'idle' &&
            !s.order &&
            !s.foe &&
            dist(s, t) > 3.2 + Math.min(4, team.length) * 0.6)
        );
      });
    if (!news.length) return;
    for (const s of news) this.jobs.set(s.id, { key: t.key });
    const a = this.rand() * 6.28,
      r = t.key.startsWith('take') || t.key.startsWith('keep') ? 1.3 : 0;
    w.order(
      side,
      news.map((s) => s.id),
      { kind: 'go', x: t.x + Math.sin(a) * r, z: t.z + Math.cos(a) * r },
    );
  }

  finesse(mine: Squad[], them: Squad[]) {
    const { w, side } = this;
    for (const s of mine) {
      if (s.type === 'rider' && s.mode !== 'rout' && s.mode !== 'fight') {
        // riders look for somebody who cannot hit back
        const prey = them
          .filter(
            (o) =>
              o.u.ranged &&
              dist(o, s) < 10 &&
              !them.some((p) => p.type === 'pike' && dist(p, o) < 2.6),
          )
          .sort((a, b) => dist(a, s) - dist(b, s))[0];
        if (prey && this.jobs.get(s.id)?.key !== `hunt${prey.id}`) {
          this.jobs.set(s.id, { key: `hunt${prey.id}` });
          w.order(side, [s.id], { kind: 'attack', target: prey.id });
        }
      }
      if (this.L.craft > 1 && s.type === 'shot' && s.mode === 'shoot' && s.figs.length > 3) {
        // shooters step back from a charge
        const near = them.find((o) => !o.u.ranged && o.mode !== 'rout' && dist(o, s) < 2.9);
        if (
          near &&
          w.time > (s.stepped ?? 0) &&
          mine.some((o) => o !== s && !o.u.ranged && dist(o, s) < 4)
        ) {
          s.stepped = w.time + 7;
          const a = Math.atan2(s.x - near.x, s.z - near.z);
          w.order(side, [s.id], {
            kind: 'go',
            x: s.x + Math.sin(a) * 3.2,
            z: s.z + Math.cos(a) * 3.2,
            face: a + Math.PI,
            run: true,
          });
        }
      }
    }
  }

  shop(mine: Squad[], them: Squad[], ratio: number) {
    const { w, side } = this,
      S = w.sides[side];
    if (S.rate <= 0) return;
    if (this.L.craft && mine.length >= 3)
      for (const v of w.villages) {
        if (v.owner !== side || v.build || v.making || them.some((s) => dist(s, v) < 9)) continue;
        const n = w.villages.filter(
            (o) => o.owner === side && (o.build === 'bakery' || o.making === 'bakery'),
          ).length,
          shop = w.villages.some(
            (o) => o.owner === side && (o.build === 'workshop' || o.making === 'workshop'),
          ),
          near = dist(v, w.castles[side]) < 13;
        const what = near || n < 1 ? 'bakery' : !shop && S.income > 9 ? 'workshop' : 'tower';
        if (S.sugar > BUILDS[what].cost + (ratio < 0.8 ? 120 : 30)) {
          w.build(side, v.id, what);
          break;
        }
      }
    if (
      !this.want ||
      (w.cannot(side, this.want) && w.cannot(side, this.want) !== 'Not enough sugar')
    )
      this.want = this.choose(mine, them);
    if (this.want && !w.train(side, this.want)) this.want = null;
  }
  choose(mine: Squad[], them: Squad[]): UnitKey | null {
    const { w, side } = this,
      part = (l: Squad[], k: UnitKey) =>
        l.filter((s) => s.type === k).reduce((n, s) => n + strength(s), 0) / 100,
      T = (k: UnitKey) => (this.L.craft ? part(them, k) : 0.6),
      M = (k: UnitKey) => part(mine, k);
    const wish: Record<UnitKey, number> = {
      guard: 1.6 + T('pike') * 0.8 + T('guard') * 0.3 - M('guard') * 0.35,
      pike: 0.6 + T('rider') * 1.3 - M('pike') * 0.4,
      shot: 1.1 + T('pike') * 0.5 + T('guard') * 0.4 - M('shot') * 0.4 - T('rider') * 0.2,
      rider: 0.6 + T('shot') * 0.8 + T('gun') * 0.9 - T('pike') * 0.6 - M('rider') * 0.4,
      gun: mine.length > 3 ? 1.9 - M('gun') * 0.45 : 0,
      hero: mine.length > 3 ? 2.2 : 0,
    };
    if (this.L.key === 'sister') wish.rider += 1.6;
    if (this.likes) for (const k in this.likes) wish[k as UnitKey] += this.likes[k as UnitKey]!;
    const list = (Object.entries(wish) as [UnitKey, number][]).map(([k, v]): [UnitKey, number] => {
        const why = w.cannot(side, k);
        return [k, why && why !== 'Not enough sugar' ? 0 : Math.max(0, v) ** 1.6];
      }),
      all = list.reduce((n, [, v]) => n + v, 0);
    if (!all) return null;
    let r = this.rand() * all;
    for (const [k, v] of list) {
      r -= v;
      if (r <= 0 && v) return k;
    }
    return null;
  }

  magic(mine: Squad[], them: Squad[]) {
    const { w, side } = this,
      S = w.sides[side];
    if (S.candles < 25 || this.rand() > this.L.magic * 0.5) return;
    const crowd = (l: Squad[], p: Spot, r: number) =>
        l.filter((s) => dist(s, p) < r).reduce((n, s) => n + strength(s), 0),
      cost = (k: PowerKey) => POWERS.find((p) => p.key === k)!.cost,
      busy = mine.filter((s) => s.mode === 'fight' || s.mode === 'shoot');
    if (S.candles >= cost('drop')) {
      const best = them
        .filter((s) => s.moved < 0.7)
        .map((s): [Squad, number] => [s, crowd(them, s, 2.3) - (w.time < 60 ? 100 : 0)])
        .sort((a, b) => b[1] - a[1])[0];
      if (best && best[1] > 170) return w.cast(side, 'drop', best[0].x, best[0].z);
    }
    if (S.candles >= 85 && mine.length < RULES.cap) {
      const at =
        mine.find((s) => s.type === 'shot' && s.mode === 'shoot') ??
        w.villages.find((v) => v.owner === side && them.some((s) => dist(s, v) < 6));
      if (at) return w.cast(side, 'gift', at.x, at.z);
    }
    if (busy.length >= 2) {
      const own = busy
        .map((s): [Squad, number] => [s, crowd(busy, s, 3.4)])
        .sort((a, b) => b[1] - a[1])[0];
      if (this.rand() < 0.6 && own[1] > 190 && own[0].rush < w.time)
        return w.cast(side, 'rush', own[0].x, own[0].z);
      const foe = them
        .map((s): [Squad, number] => [s, crowd(them, s, 3.4)])
        .sort((a, b) => b[1] - a[1])[0];
      if (S.candles >= 30 && foe && foe[1] > 150 && dist(foe[0], own[0]) < 6)
        return w.cast(side, 'frost', foe[0].x, foe[0].z);
    }
  }
}
