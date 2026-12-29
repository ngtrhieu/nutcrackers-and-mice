// The battle, with no pictures in it. Twenty steps a second, the same every time from the same seed and the same orders,
// so it runs as happily in a test as on a screen. The view reads the state and drains `events`.
import { Board, TERRAIN, rng } from './board.ts';
import { MICE, UNITS, BONUS, VS_WALL, POWERS, BUILDS, RULES } from './units.ts';
import { arrange, slot, forward, rightOf } from './arrange.ts';
import { hexAt, muster, sideOf } from './hexes.ts';
import type {
  BattleEvent,
  BuildKey,
  Castle,
  Command,
  Effect,
  EventData,
  EventKey,
  Fig,
  Foe,
  Goal,
  Order,
  Over,
  Piece,
  Place,
  Point,
  PowerKey,
  Setup,
  Shot,
  Side,
  SideState,
  Site,
  Squad,
  Unit,
  UnitKey,
  Village,
  Wave,
  Why,
} from './types.ts';

export const DT = 0.05;
const TAU = Math.PI * 2;
const turnTo = (a: number, b: number) => {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const HX = 26,
  HZ = 20; // half the spatial hash, in units
const BODY: Record<number, number> = { 0: 0.17, 1: 0.31, 1.4: 0.36, 1.5: 0.5 };
// Only with `facing`: how fast each kind turns on the spot, in radians a second, and how far it looks for enemies.
const TURN: Record<UnitKey, number> = {
  guard: 1.8,
  pike: 1.3,
  shot: 1.8,
  rider: 2.4,
  gun: 0.8,
  hero: 3.2,
};
const SIGHT = 9,
  FRONT = Math.PI / 3; // either side of straight ahead
type Gun = [from: Site, side: Side, range: number, dmg: number, cd: number, height: number];

export class World {
  king: number;
  seed: number;
  board: Board;
  rand: () => number;
  time: number;
  tick: number;
  nextId: number;
  events: BattleEvent[];
  over: Over | null;
  /** The player has been told that it is over. */
  told?: boolean;
  goal: Goal;
  waves: Wave[];
  squads: Squad[];
  byId: Map<number, Squad>;
  shots: Shot[];
  effects: Effect[];
  castles: Castle[];
  villages: Village[];
  sides: SideState[];
  cells: Fig[][];
  /** The prototype (issue 19). Whose squads stand on hexes, a few to a hex. Nobody's, unless the page asks for it. */
  hexes: boolean[];
  /** And whether squads that stand face one of six sides, and turn to it at their own speed. */
  facing: boolean;
  /** Magic works, for both sides. The prototype can do without. */
  spells: boolean;

  constructor({
    seed = 1,
    layout = null,
    income = [1, 1],
    sugar = [RULES.start, RULES.start],
    goal = { kind: 'castle' },
    squads = [
      ['guard', 'guard'],
      ['guard', 'guard'],
    ],
    allow = [null, null],
    waves = [],
    pieces = [],
    owned = [[], []],
    castleHp = [1, 1],
    candles = [20, 20],
    king = 1,
  }: Setup = {}) {
    this.hexes = [false, false];
    this.facing = false;
    this.spells = true;
    this.king = king; // how much more the Mouse King can take, for the last chapter
    this.seed = seed;
    this.board = new Board(seed, { layout });
    this.rand = rng(seed ^ 0x5eed);
    this.time = 0;
    this.tick = 0;
    this.nextId = 1;
    this.events = [];
    this.over = null;
    this.goal = { side: 0, ...goal };
    this.waves = waves.map((w) => ({ ...w }));
    this.squads = [];
    this.byId = new Map();
    this.shots = [];
    this.effects = [];
    this.castles = this.board.castles.map((t, side) => ({
      castle: true,
      side,
      x: t.x,
      z: t.z,
      r: 1.5,
      hp: RULES.castleHp * castleHp[side],
      max: RULES.castleHp * castleHp[side],
      cd: 0,
      queue: [],
      rally: null,
      hurt: -99,
    }));
    this.villages = this.board.villages.map((t, id) => ({
      village: true,
      id,
      x: t.x,
      z: t.z,
      grade: t.grade!,
      owner: -1,
      hold: 0,
      by: -1,
      build: null,
      making: null,
      left: 0,
      cd: 0,
      queue: [],
      rally: null,
      crowd: [0, 0],
    }));
    this.sides = [0, 1].map((i) => ({
      sugar: sugar[i],
      candles: candles[i],
      rate: income[i],
      income: 0,
      allow: allow[i],
      kills: 0,
      lost: 0,
      trained: 0,
      taken: 0,
      held: 0,
      spent: 0,
      repeat: [],
    }));
    owned.forEach((list, side) =>
      list.forEach((i) => {
        this.villages[i].owner = side;
        this.villages[i].hold = 1;
        this.villages[i].by = side;
      }),
    );
    this.cells = Array.from({ length: HX * 2 * HZ * 2 }, () => []);
    squads.forEach((list, side) => {
      const c = this.castles[side],
        a = Math.atan2(-c.x, -c.z),
        spots = arrange(
          this.board,
          list.map((type, i) => ({
            id: i,
            type,
            u: UNITS[side][type],
            x: c.x,
            z: c.z,
            dir: a,
            figs: { length: UNITS[side][type].n },
          })),
          c.x + Math.sin(a) * 3.6,
          c.z + Math.cos(a) * 3.6,
          { face: a },
        );
      for (const p of spots) this.spawn(side, list[p.id], p.x, p.z, a);
    });
    this.lay(pieces);
  }

  // Pieces set out by hand: [side, type, x, z, how many figures].
  lay(pieces: NonNullable<Setup['pieces']>) {
    for (const [side, type, x, z, n] of pieces) {
      const s = this.spawn(side, type, x, z, side ? -Math.PI / 2 : Math.PI / 2);
      if (n) {
        s.figs.length = n;
        this.place(s);
      }
    }
  }
  emit<K extends EventKey>(k: K, o: EventData<K>) {
    this.events.push({ k, t: this.time, ...o } as BattleEvent);
  }
  foes(side: Side) {
    return this.squads.filter((s) => s.side !== side);
  }
  mine(side: Side) {
    return this.squads.filter((s) => s.side === side);
  }
  army(side: Side) {
    return this.mine(side).length + this.sites(side).reduce((n, s) => n + s.queue.length, 0);
  }
  sites(side: Side): Site[] {
    return [
      this.castles[side],
      ...this.villages.filter((v) => v.owner === side && v.build === 'workshop'),
    ];
  }
  held(side: Side) {
    return this.villages.filter((v) => v.owner === side).length;
  }

  spawn(side: Side, type: UnitKey, x: number, z: number, dir: number) {
    let u: Unit = UNITS[side][type];
    if (this.king !== 1 && side === MICE && type === 'hero') u = { ...u, hp: u.hp * this.king };
    const s: Squad = {
      id: this.nextId++,
      side,
      type,
      u,
      x,
      z,
      dir,
      figs: [],
      cols: Math.min(u.cols, u.n),
      order: null,
      next: [],
      path: null,
      post: [x, z],
      mode: 'idle',
      foe: null,
      morale: 100,
      kills: 0,
      rank: 0,
      calm: -99,
      mendAt: 0,
      rush: 0,
      slow: 0,
      hold: false,
      moved: 0,
      born: this.time,
    };
    for (let i = 0; i < u.n; i++) s.figs.push(this.figure(s, i));
    this.place(s);
    this.squads.push(s);
    this.byId.set(s.id, s);
    return s;
  }
  figure(s: Squad, i: number): Fig {
    return {
      id: this.nextId++,
      squad: s,
      slot: i,
      x: s.x,
      z: s.z,
      px: s.x,
      pz: s.z,
      dir: s.dir,
      hp: s.u.hp,
      cd: this.rand() * 0.5,
      foe: null,
      act: -9,
      hitAt: 0,
      going: 0,
      r: BODY[s.u.big ?? 0],
      alive: true,
    };
  }
  place(s: Squad) {
    for (const f of s.figs) {
      [f.x, f.z] = this.slotOf(s, f.slot);
      f.px = f.x;
      f.pz = f.z;
      f.dir = s.dir;
    }
  }
  slotOf(s: Squad, i: number): Point {
    const [a, b] = slot(i, s.figs.length, s.cols, s.u.gap),
      [fx, fz] = forward(s.dir),
      [rx, rz] = rightOf(s.dir);
    return [s.x + rx * a + fx * b, s.z + rz * a + fz * b];
  }
  reslot(s: Squad) {
    // everybody to the nearest free place in the ranks
    const free = [...s.figs];
    s.cols = Math.max(1, Math.min(s.cols, s.figs.length));
    for (let i = 0; i < s.figs.length; i++) {
      const [x, z] = this.slotOf(s, i);
      let best = 0,
        bd = 1e9;
      free.forEach((f, k) => {
        const d = (f.x - x) ** 2 + (f.z - z) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      });
      free.splice(best, 1)[0].slot = i;
    }
  }

  // ---------- what a player, or the machine, may ask for ----------
  order(side: Side, ids: number[], cmd: Command) {
    const list = ids
      .map((i) => this.byId.get(i))
      .filter((s): s is Squad => !!s && s.side === side && s.mode !== 'rout');
    if (!list.length) return false;
    if (cmd.kind === 'halt') {
      for (const s of list) {
        s.order = null;
        s.next = [];
        s.path = null;
        s.post = [s.x, s.z];
        s.hold = !!cmd.hold;
        if (this.hexes[side]) this.stand(s);
      }
      return true;
    }
    const one = (s: Squad, o: Order) => {
      s.hold = false;
      if (cmd.queue && s.order) s.next.push(o);
      else {
        s.next = [];
        this.begin(s, o);
      }
    };
    if (cmd.kind === 'attack') {
      for (const s of list)
        one(s, { kind: 'attack', target: cmd.target, castle: cmd.castle, run: cmd.run });
      return true;
    }
    const from = cmd.queue
      ? list.map((s) => {
          const o = s.next.at(-1) ?? s.order;
          return o?.kind === 'go' ? { ...s, x: o.x, z: o.z, figs: s.figs } : s;
        })
      : list;
    const places = this.hexes[side]
      ? this.seat(side, from, cmd.x, cmd.z, cmd)
      : this.places(side, from, cmd.x, cmd.z, cmd);
    for (const p of places) {
      const o: Order = {
        kind: 'go',
        x: p.x,
        z: p.z,
        face: p.face,
        cols: p.cols,
        run: !!cmd.run,
      };
      if (this.facing && typeof cmd.face === 'number') o.set = true;
      one(this.byId.get(p.id)!, o);
    }
    return true;
  }
  /** Where these squads would stand if they were sent there. */
  places(
    side: Side,
    team: Piece[],
    x: number,
    z: number,
    o: { face?: number | null; width?: number } = {},
  ): Place[] {
    if (this.hexes[side])
      return muster(this.board, this.claimed(side, team), team, x, z, o).filter((p) =>
        team.some((q) => q.id === p.id),
      );
    const l = arrange(this.board, team, x, z, o);
    return this.facing ? l.map((p) => ({ ...p, face: sideOf(p.face) })) : l;
  }
  /** This side's other squads, by the hex they stand on or are on their way to, and where they are to stand in it. */
  claimed(side: Side, except: Piece[]) {
    const out = new Map<number, Piece[]>();
    for (const s of this.squads) {
      if (s.side !== side || s.mode === 'rout' || except.some((q) => q.id === s.id)) continue;
      const o = s.next.at(-1) ?? s.order;
      if (o?.kind === 'attack') continue;
      const [x, z] = o ? [o.x, o.z] : s.post,
        key = hexAt(this.board, x, z);
      out.set(key, [...(out.get(key) ?? []), { ...s, x, z, figs: s.figs }]);
    }
    return out;
  }
  /** A place on the hexes for each of these. Whoever is there already makes room. */
  seat(side: Side, team: Piece[], x: number, z: number, o: { face?: number | null } = {}) {
    const all = muster(this.board, this.claimed(side, team), team, x, z, o),
      came = all.filter((p) => team.some((q) => q.id === p.id));
    for (const p of all) if (!came.includes(p)) this.shift(this.byId.get(p.id)!, p);
    return came;
  }
  /** A step aside within a hex, still facing the same way. */
  shift(s: Squad, p: Place) {
    const o = s.next.at(-1) ?? s.order;
    if (o?.kind === 'go') {
      Object.assign(o, { x: p.x, z: p.z, cols: p.cols });
      if (o === s.order) {
        s.cols = p.cols;
        if (s.path) s.path = this.board.path(s.x, s.z, p.x, p.z) ?? [];
      }
    } else if (s.mode === 'idle' && Math.hypot(p.x - s.x, p.z - s.z) > 0.12)
      this.begin(s, { kind: 'go', x: p.x, z: p.z, face: s.dir, cols: p.cols, set: s.kept });
    else s.post = [p.x, p.z];
  }
  /** To a place in the nearest hex with room, and wait there. */
  stand(s: Squad) {
    const [p] = this.seat(s.side, [s], s.x, s.z);
    if (!p) return;
    s.post = [p.x, p.z];
    s.path = Math.hypot(p.x - s.x, p.z - s.z) > 0.12 ? this.board.path(s.x, s.z, p.x, p.z) : null;
  }
  begin(s: Squad, o: Order | null) {
    s.order = o;
    s.path = null;
    s.foe = null;
    if (s.kept) s.kept = false;
    if (!o) {
      s.post = [s.x, s.z];
      return;
    }
    if (o.kind === 'go') {
      s.path = this.board.path(s.x, s.z, o.x, o.z) ?? [];
      s.cols = o.cols ?? s.cols;
    }
  }
  train(side: Side, type: UnitKey, site: Site | null = null) {
    const S = this.sides[side],
      u = UNITS[side][type],
      why = this.cannot(side, type);
    if (why) return why;
    const sites = this.sites(side),
      at =
        site && sites.includes(site) && site.queue.length < RULES.queue
          ? site
          : sites.reduce((a, b) => (b.queue.length < a.queue.length ? b : a));
    if (at.queue.length >= RULES.queue) return 'The queue is full';
    S.sugar -= u.cost;
    S.spent += u.cost;
    at.queue.push({ type, left: u.time, time: u.time });
    this.emit('queue', { side, type });
    return null;
  }
  cannot(side: Side, type: UnitKey) {
    const S = this.sides[side],
      u = UNITS[side][type];
    if (S.allow && !S.allow.includes(type)) return 'Not in this chapter';
    if (u.needs && this.held(side) < u.needs) return `Hold ${u.needs} villages first`;
    if (
      u.one &&
      (this.mine(side).some((s) => s.type === type) ||
        this.sites(side).some((a) => a.queue.some((q) => q.type === type)))
    )
      return 'There is only one of him';
    if (this.army(side) >= RULES.cap) return `${RULES.cap} squads is the most you can lead`;
    if (S.sugar < u.cost) return 'Not enough sugar';
    return null;
  }
  repeat(side: Side, type: UnitKey, on: boolean) {
    // a standing order: whenever a workshop has nothing to do, make another of these
    const S = this.sides[side],
      l = S.repeat.filter((t) => t !== type);
    if (on && !UNITS[side][type].one && (!S.allow || S.allow.includes(type))) l.push(type);
    S.repeat = l;
    return l.includes(type);
  }
  restock(side: Side) {
    // they take turns, and wait for the sugar, so a dear one is never passed over for ever
    const S = this.sides[side];
    for (const site of this.sites(side))
      for (let k = S.repeat.length; k > 0 && !site.queue.length; k--) {
        const type = S.repeat[0],
          why = this.train(side, type, site);
        if (why === 'Not enough sugar') return;
        S.repeat.push(S.repeat.shift()!);
      }
  }
  cancel(side: Side, site: Site, i: number) {
    const q = site.queue[i];
    if (!q) return;
    site.queue.splice(i, 1);
    const u = UNITS[side][q.type];
    this.sides[side].sugar += u.cost;
    this.sides[side].spent -= u.cost;
  }
  build(side: Side, id: number, what: BuildKey) {
    const v = this.villages[id],
      B = BUILDS[what],
      S = this.sides[side];
    if (v.owner !== side) return 'Not yours';
    if (v.build === what || v.making) return 'Already building';
    if (S.sugar < B.cost) return 'Not enough sugar';
    S.sugar -= B.cost;
    S.spent += B.cost;
    v.making = what;
    v.left = B.time;
    this.emit('build', { side, x: v.x, z: v.z, what });
    return null;
  }
  cast(side: Side, key: PowerKey, x: number, z: number) {
    const P = POWERS.find((p) => p.key === key)!,
      S = this.sides[side];
    if (!this.spells) return 'No spells in this battle';
    if (S.candles < P.cost) return 'Not enough candles';
    if (!this.board.tileAt(x, z)) return 'Off the board';
    if (key === 'gift') [x, z] = this.board.settle(x, z);
    S.candles -= P.cost;
    const at = this.time + { rush: 0, frost: 0.4, gift: 2.4, drop: 1.7 }[key],
      end = at + { rush: 0.6, frost: 10, gift: 0.5, drop: 0.5 }[key];
    this.effects.push({
      id: this.nextId++,
      key,
      side,
      x,
      z,
      r: P.radius,
      born: this.time,
      at,
      end,
      done: false,
    });
    this.emit('cast', { side, key, x, z, at });
    return null;
  }

  // ---------- one step ----------
  step() {
    if (this.over) return;
    this.tick++;
    this.time += DT;
    this.money();
    this.towns();
    this.script();
    this.hash();
    for (const s of this.squads) {
      for (const f of s.figs) {
        f.px = f.x;
        f.pz = f.z;
      }
      if ((this.tick + s.id) % 4 === 0) this.think(s);
      this.march(s);
    }
    for (const s of this.squads) for (const f of s.figs) this.walk(s, f);
    this.jostle();
    for (const s of this.squads) for (const f of s.figs) if (f.alive) this.fight(s, f);
    this.walls();
    this.fly();
    this.magic();
    for (const s of this.squads)
      if (!s.figs.length) {
        this.byId.delete(s.id);
        this.emit('gone', { side: s.side, type: s.type, x: s.x, z: s.z, id: s.id });
      }
    this.squads = this.squads.filter((s) => s.figs.length);
    this.judge();
  }

  money() {
    for (const side of [0, 1]) {
      const S = this.sides[side];
      let v = RULES.income;
      for (const t of this.villages)
        if (t.owner === side)
          v +=
            (t.grade === 2 ? RULES.market : RULES.village) +
            (t.build === 'bakery' ? RULES.bakery : 0);
      S.income = v * S.rate;
      S.sugar += S.income * DT;
      S.candles = Math.min(RULES.candleMax, S.candles + RULES.candles * DT);
      S.held += this.held(side) * DT;
      this.restock(side);
      for (const site of this.sites(side)) {
        const q = site.queue[0];
        if (!q) continue;
        q.left -= DT;
        if (q.left > 0) continue;
        site.queue.shift();
        const out =
            site.rally ??
            (site.castle
              ? [site.x - Math.sign(site.x) * 3.4, site.z - Math.sign(site.z) * 1.6]
              : [site.x, site.z + (site.z > 0 ? -2.4 : 2.4)]),
          a = Math.atan2(out[0] - site.x, out[1] - site.z);
        const [x, z] = this.board.settle(
            site.x + Math.sin(a) * (site.castle ? 2.2 : 1.5),
            site.z + Math.cos(a) * (site.castle ? 2.2 : 1.5),
          ),
          s = this.spawn(side, q.type, x, z, a);
        S.trained++;
        this.emit('trained', { side, type: q.type, id: s.id, x, z });
        const n = this.mine(side).filter(
            (o) => o !== s && Math.hypot(o.x - out[0], o.z - out[1]) < 1.4,
          ).length,
          spread = n
            ? [Math.cos(n * 2.4) * 1.1 * Math.sqrt(n), Math.sin(n * 2.4) * 1.1 * Math.sqrt(n)]
            : [0, 0];
        this.order(side, [s.id], { kind: 'go', x: out[0] + spread[0], z: out[1] + spread[1] });
      }
    }
  }
  towns() {
    for (const v of this.villages) {
      if (v.making) {
        v.left -= DT;
        if (v.left <= 0) {
          v.build = v.making;
          v.making = null;
          this.emit('built', { side: v.owner, x: v.x, z: v.z, what: v.build, id: v.id });
        }
      }
      if (this.tick % 4 === v.id % 4) {
        v.crowd = [0, 0];
        for (const s of this.squads)
          if (s.mode !== 'rout' && Math.abs(s.x - v.x) < 6 && Math.abs(s.z - v.z) < 6)
            for (const f of s.figs)
              if (Math.hypot(f.x - v.x, f.z - v.z) < RULES.reach)
                v.crowd[s.side] += s.u.one ? 6 : s.type === 'gun' ? 2 : s.type === 'rider' ? 2 : 1;
      }
      const [a, b] = v.crowd,
        side = a > b * 3 ? 0 : b > a * 3 ? 1 : -1;
      if (side < 0) continue;
      const rate = (DT / RULES.capture) * Math.min(1.5, 0.35 + v.crowd[side] / 10);
      if (v.owner === side) {
        v.hold = Math.min(1, v.hold + rate);
        continue;
      }
      if (v.by !== side && v.hold > 0) {
        v.hold -= rate * 1.4;
        if (v.hold <= 0) {
          v.hold = 0;
          if (v.owner >= 0) {
            this.emit('lost', { side: v.owner, x: v.x, z: v.z, id: v.id });
            this.empty(v);
          }
        }
        continue;
      }
      v.by = side;
      v.hold += rate;
      if (v.hold >= 1) {
        v.hold = 1;
        v.owner = side;
        this.sides[side].taken++;
        this.emit('taken', { side, x: v.x, z: v.z, id: v.id, grade: v.grade });
      }
    }
  }
  empty(v: Village) {
    for (const q of v.queue) this.sides[v.owner].sugar += UNITS[v.owner][q.type].cost;
    v.owner = -1;
    v.build = v.making = null;
    v.queue = [];
    v.rally = null;
  }
  script() {
    while (this.waves.length && this.waves[0].at <= this.time) {
      const w = this.waves.shift()!,
        c = this.castles[w.side ?? 1];
      w.units.forEach((type, i) => {
        const a = Math.atan2(-c.x, -c.z) + (i - (w.units.length - 1) / 2) * 0.55,
          [x, z] = this.board.settle(c.x + Math.sin(a) * 3, c.z + Math.cos(a) * 3);
        const s = this.spawn(w.side ?? 1, type, x, z, a);
        if (w.raid) {
          s.raid = true;
          this.order(s.side, [s.id], { kind: 'attack', castle: true });
        }
      });
      this.emit('wave', { side: w.side ?? 1, x: c.x, z: c.z, left: this.waves.length });
    }
  }
  hash() {
    for (const c of this.cells) c.length = 0;
    for (const s of this.squads) for (const f of s.figs) this.cells[this.key(f.x, f.z)].push(f);
  }
  key(x: number, z: number) {
    return (
      Math.min(HZ * 2 - 1, Math.max(0, Math.floor(z + HZ))) * HX * 2 +
      Math.min(HX * 2 - 1, Math.max(0, Math.floor(x + HX)))
    );
  }
  around(x: number, z: number, r: number, fn: (f: Fig, d: number) => void) {
    const i0 = Math.max(0, Math.floor(x - r + HX)),
      i1 = Math.min(HX * 2 - 1, Math.floor(x + r + HX)),
      j0 = Math.max(0, Math.floor(z - r + HZ)),
      j1 = Math.min(HZ * 2 - 1, Math.floor(z + r + HZ));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (const f of this.cells[j * HX * 2 + i])
          if (f.alive) fn(f, Math.hypot(f.x - x, f.z - z));
  }
  nearest(x: number, z: number, r: number, side: Side) {
    let best: Fig | null = null as Fig | null,
      bd = r;
    this.around(x, z, r, (f, d) => {
      if (f.squad.side !== side && d < bd) {
        bd = d;
        best = f;
      }
    });
    return best;
  }

  // ---------- squads ----------
  reach(s: Squad) {
    return s.u.range + (s.u.ranged ? 1.6 * this.board.height(s.x, s.z) : 0);
  }
  gap(s: Squad, o: Foe) {
    // from the middle of s to the nearest figure of o
    if (o.castle) return Math.hypot(o.x - s.x, o.z - s.z) - o.r;
    let d = 1e9;
    for (const f of o.figs) d = Math.min(d, Math.hypot(f.x - s.x, f.z - s.z));
    return d;
  }
  think(s: Squad) {
    s.fear = false;
    s.aura = false;
    for (const o of this.squads)
      if (
        o.type === 'hero' &&
        o.side === s.side &&
        o !== s &&
        Math.hypot(o.x - s.x, o.z - s.z) < 4.5
      )
        s.aura = true;
    const quiet = this.time - s.calm > 4;
    if (quiet) s.morale = Math.min(100, s.morale + 2.4 * DT * 4);
    if (s.mode === 'rout') return this.flee(s, quiet);
    if (quiet) this.mend(s);
    const O = s.order,
      run = O?.run && O.kind === 'go',
      range = this.reach(s),
      touch = s.u.ranged ? 1.1 : 1.7;
    let foe: Foe | null = null,
      best = 1e9;
    if (!run)
      for (const o of this.squads) {
        if (o.side === s.side || Math.hypot(o.x - s.x, o.z - s.z) > range + 9) continue;
        const d = this.gap(s, o),
          chosen = O?.kind === 'attack' && O.target === o.id;
        const look = s.u.ranged ? range + 0.4 : s.hold ? 1.9 : O ? 3.1 : 4.6;
        if (d > look && !chosen) continue;
        if (
          !s.u.ranged &&
          !O &&
          !s.hold &&
          Math.hypot(o.x - s.post[0], o.z - s.post[1]) > 7.5 &&
          d > touch
        )
          continue;
        let score = d - (chosen ? 100 : 0) - (o === s.foe ? 0.8 : 0) + (o.mode === 'rout' ? 3 : 0);
        if (O?.kind === 'attack' && !chosen && d > touch) continue;
        if (s.type === 'gun' && d < s.u.least!) score += 50;
        if (s.type === 'shot') score -= (BONUS.shot[o.type] ?? 1) - 1;
        if (score < best) {
          best = score;
          foe = o;
        }
      }
    let helping = false;
    if (!foe && !O && !s.hold)
      for (const o of this.squads) {
        // nothing to do, and friends in trouble close by
        if (
          o.side !== s.side ||
          o === s ||
          o.mode !== 'fight' ||
          !(o.foe as Squad | null)?.figs?.length ||
          Math.hypot(o.x - s.post[0], o.z - s.post[1]) > 8
        )
          continue;
        foe = o.foe;
        helping = true;
        break;
      }
    const wall = this.castles[1 - s.side];
    if (
      !run &&
      !foe &&
      ((O?.kind === 'attack' && O.castle) || this.gap(s, wall) < (s.u.ranged ? range : 2.6))
    )
      foe = wall;
    if (O?.kind === 'attack' && !O.castle && !this.byId.has(O.target!)) {
      this.finish(s);
      return;
    }
    if (O?.kind === 'attack' && !O.castle && !foe) foe = this.byId.get(O.target!)!;
    if (this.facing && !run && this.busy(s) && !(O?.kind === 'attack' && O.target === foe?.id))
      foe = s.foe;
    s.foe = foe;
    s.far = foe ? this.gap(s, foe) : 1e9;
    if (!foe) {
      if (s.mode === 'fight' || s.mode === 'shoot') {
        s.mode = 'idle';
        this.reslot(s);
        if (O?.kind === 'go') s.path = this.board.path(s.x, s.z, O.x, O.z) ?? [];
        else if (!O && Math.hypot(s.x - s.post[0], s.z - s.post[1]) > 0.8)
          s.path = this.board.path(s.x, s.z, ...s.post);
      }
      if (this.facing) this.look(s);
      return;
    }
    if (s.u.ranged) {
      if (s.far <= range) {
        if (s.mode !== 'shoot') {
          s.mode = 'shoot';
        }
        s.path = null;
      } else if (O?.kind === 'attack' || helping) {
        s.mode = 'march';
        this.chase(s, foe);
      } else s.mode = O ? 'march' : 'idle';
    } else if (s.far > 4.8) {
      s.mode = 'march';
      this.chase(s, foe);
    } else {
      s.mode = 'fight';
      if (s.far > (foe.castle ? 0.9 : 1.2)) this.chase(s, foe);
      else s.path = null;
    }
  }
  /** Fighting somebody in front of it, a squad can't turn to face a second one. */
  busy(s: Squad) {
    const o = s.foe;
    return (
      s.mode === 'fight' &&
      !!o &&
      !o.castle &&
      this.byId.has(o.id) &&
      o.mode !== 'rout' &&
      this.gap(s, o) < 1.9 &&
      Math.abs(turnTo(s.dir, Math.atan2(o.x - s.x, o.z - s.z))) < FRONT
    );
  }
  /** With nothing to do, a squad turns to the side that faces the nearest enemy it can see. */
  look(s: Squad) {
    if (s.order || s.path?.length) return;
    s.dirWant ??= sideOf(s.dir);
    if (s.kept) return;
    let foe: Squad | null = null,
      best = SIGHT;
    for (const o of this.squads) {
      const d = Math.hypot(o.x - s.x, o.z - s.z);
      if (o.side !== s.side && d < best && this.sees(s, o)) {
        best = d;
        foe = o;
      }
    }
    if (!foe) return;
    const a = Math.atan2(foe.x - s.x, foe.z - s.z);
    if (Math.abs(turnTo(s.dirWant, a)) > 0.61) s.dirWant = sideOf(a); // a little past half a side, or it would dither
  }
  sees(s: Squad, o: Squad) {
    // only a mountain is in the way
    const n = Math.ceil(Math.hypot(o.x - s.x, o.z - s.z));
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (this.board.tileAt(s.x + (o.x - s.x) * k, s.z + (o.z - s.z) * k)?.kind === 'peak')
        return false;
    }
    return true;
  }
  chase(s: Squad, foe: Foe) {
    if (s.path?.length && this.time < (s.repath ?? 0)) return;
    s.repath = this.time + 0.8;
    if (foe.castle) {
      const a = Math.atan2(s.x - foe.x, s.z - foe.z),
        d = foe.r + 0.75 + (s.u.ranged ? s.u.range - 1.5 : 0);
      s.path = this.board.path(s.x, s.z, foe.x + Math.sin(a) * d, foe.z + Math.cos(a) * d);
    } else s.path = this.board.path(s.x, s.z, foe.x, foe.z);
  }
  finish(s: Squad) {
    const n = s.next.shift();
    if (n) this.begin(s, n);
    else {
      const was = s.order;
      s.order = null;
      s.post = [s.x, s.z];
      s.mode = 'idle';
      if (this.hexes[s.side] && was?.kind === 'attack') this.stand(s);
    }
  }
  refuge(s: Squad): Site {
    let best: Site = this.castles[s.side],
      bd = Math.hypot(best.x - s.x, best.z - s.z);
    for (const v of this.villages)
      if (v.owner === s.side) {
        const d = Math.hypot(v.x - s.x, v.z - s.z);
        if (d < bd * 0.8 && !this.nearest(v.x, v.z, 4, s.side)) {
          bd = d;
          best = v;
        }
      }
    return best;
  }
  rout(s: Squad) {
    s.mode = 'rout';
    s.order = null;
    s.next = [];
    s.foe = null;
    s.routed = this.time;
    const to = this.refuge(s),
      a = Math.atan2(s.x - to.x, s.z - to.z);
    s.path = this.board.path(s.x, s.z, to.x + Math.sin(a) * 2, to.z + Math.cos(a) * 2);
    this.emit('rout', { side: s.side, id: s.id, x: s.x, z: s.z, type: s.type });
    for (const o of this.squads)
      if (o.side === s.side && o !== s && Math.hypot(o.x - s.x, o.z - s.z) < 3.5)
        o.morale -= 8 / o.u.nerve;
  }
  flee(s: Squad, quiet: boolean) {
    if (!s.path?.length || (quiet && this.time - s.routed! > 6)) {
      s.mode = 'idle';
      s.morale = Math.max(s.morale, 45);
      s.path = null;
      s.post = [s.x, s.z];
      this.reslot(s);
      if (this.hexes[s.side]) this.stand(s);
      this.emit('rally', { side: s.side, id: s.id, x: s.x, z: s.z });
    }
  }
  safe(s: Squad) {
    const c = this.castles[s.side];
    return (
      Math.hypot(c.x - s.x, c.z - s.z) < 5 ||
      this.villages.some((v) => v.owner === s.side && Math.hypot(v.x - s.x, v.z - s.z) < 4.2)
    );
  }
  mend(s: Squad) {
    // near home, the fallen are stood up again
    s.mending = false;
    if (!this.safe(s)) return;
    const S = this.sides[s.side];
    for (const f of s.figs) f.hp = Math.min(s.u.hp, f.hp + s.u.hp * 0.05 * DT * 4);
    if (s.figs.length >= s.u.n) return;
    s.mending = true;
    if (this.time < s.mendAt) return;
    const price = (s.u.cost / s.u.n) * 0.4;
    if (S.sugar < price) return;
    S.sugar -= price;
    s.mendAt = this.time + RULES.mend * (12 / s.u.n);
    const f = this.figure(s, s.figs.length);
    [f.x, f.z] = [s.x, s.z];
    f.px = f.x;
    f.pz = f.z;
    s.figs.push(f);
    s.cols = Math.max(s.cols, Math.min(s.u.cols, s.figs.length));
    this.reslot(s);
    this.emit('mend', { side: s.side, x: s.x, z: s.z });
  }

  march(s: Squad) {
    const before = [s.x, s.z];
    let face: number | null | undefined = null;
    if (s.path?.length) {
      const [tx, tz] = s.path[0],
        dx = tx - s.x,
        dz = tz - s.z,
        d = Math.hypot(dx, dz),
        last = s.path.length === 1;
      let lag = 0;
      for (const f of s.figs) {
        const [x, z] = this.slotOf(s, f.slot);
        lag += Math.hypot(f.x - x, f.z - z);
      }
      lag /= s.figs.length;
      const rate =
        this.pace(s) * (s.mode === 'fight' ? 1 : Math.max(0.12, 1 - Math.max(0, lag - 0.35) * 1.1));
      if (d < Math.max(0.12, rate * DT)) {
        s.x = tx;
        s.z = tz;
        s.path.shift();
      } else {
        s.x += (dx / d) * rate * DT;
        s.z += (dz / d) * rate * DT;
        if (d > 0.4 || !last) face = Math.atan2(dx, dz);
      }
      if (!s.path.length && s.order?.kind === 'go' && s.mode !== 'fight') {
        s.dirWant = s.order.face;
        if (s.order.set) s.kept = !s.next.length;
        this.finish(s);
        if (!s.order) face = s.dirWant;
      }
    } else if (s.mode === 'fight' || s.mode === 'rout') {
      // the squad is wherever its figures are
      let x = 0,
        z = 0;
      for (const f of s.figs) {
        x += f.x;
        z += f.z;
      }
      x /= s.figs.length;
      z /= s.figs.length;
      s.x += (x - s.x) * 0.12;
      s.z += (z - s.z) * 0.12;
    }
    const busy = s.foe && (s.mode === 'fight' || s.mode === 'shoot');
    if (busy) face = Math.atan2(s.foe!.x - s.x, s.foe!.z - s.z);
    else if (!s.path?.length) face ??= s.dirWant;
    if (face !== null && face !== undefined) {
      const d = turnTo(s.dir, face);
      if (this.facing && (busy || !s.path?.length))
        s.dir += Math.sign(d) * Math.min(Math.abs(d), TURN[s.type] * DT);
      else if (Math.abs(d) > 1.9) {
        s.dir = face;
        this.reslot(s);
      } else s.dir += Math.sign(d) * Math.min(Math.abs(d), 2.8 * DT);
    }
    s.dirWant = s.path?.length || (this.facing && busy) ? undefined : s.dirWant;
    s.moved = s.moved * 0.95 + (Math.hypot(s.x - before[0], s.z - before[1]) / DT) * 0.05;
    if (!s.path?.length && s.mode === 'march') s.mode = 'idle';
    else if (s.path?.length && s.mode === 'idle') s.mode = 'march';
  }
  pace(s: Squad) {
    const t = this.board.tileAt(s.x, s.z),
      kind = t?.kind ?? 'field';
    let v = s.u.speed * TERRAIN[kind].speed;
    if (kind === 'forest' && (s.type === 'rider' || s.type === 'gun')) v *= 0.65;
    if (s.rush > this.time) v *= 1.5;
    if (s.slow > this.time) v *= 0.4;
    if (s.mode === 'rout') v *= 1.25;
    else if (s.order?.run) v *= 1.22;
    else if (s.mode === 'fight' && s.far! > 1.5) v *= 1.3;
    return v;
  }
  walk(s: Squad, f: Fig) {
    const top = this.pace(s) * 1.3 * DT;
    let tx: number | undefined,
      tz: number | undefined,
      stop = 0.02,
      face: number | null = null;
    if (s.mode === 'fight' || (s.mode === 'shoot' && s.far! < 1.3 && s.type !== 'gun')) {
      if (!f.foe?.alive || (this.tick + f.id) % 6 === 0)
        f.foe =
          s.foe?.castle && s.far! < 1.8
            ? this.nearest(f.x, f.z, 1.1, s.side)
            : this.nearest(f.x, f.z, s.hold ? 1.5 : 2.8, s.side);
      if (f.foe) {
        tx = f.foe.x;
        tz = f.foe.z;
        stop = Math.min(s.u.ranged ? 0.45 : s.u.range, 9) + f.r + f.foe.r - 0.3;
      } else if (s.foe?.castle && s.far! < 3) {
        tx = s.foe.x;
        tz = s.foe.z;
        stop = s.foe.r + 0.3;
      }
    } else f.foe = null;
    if (tx === undefined) [tx, tz] = this.slotOf(s, f.slot);
    else face = Math.atan2(tx - f.x, tz! - f.z);
    const dx = tx - f.x,
      dz = tz! - f.z,
      d = Math.hypot(dx, dz);
    let v = 0;
    if (d > stop) {
      v = Math.min(top, d - stop);
      f.x += (dx / d) * v;
      f.z += (dz / d) * v;
    }
    f.going = f.going * 0.85 + (v / DT) * 0.15;
    if (s.u.charge)
      f.run =
        f.going > s.u.speed * 0.75
          ? Math.min(1.5, (f.run ?? 0) + DT)
          : Math.max(0, (f.run ?? 0) - DT * 2);
    if (face === null) face = d > 0.25 && v > 0 ? Math.atan2(dx, dz) : s.dir;
    f.dir += turnTo(f.dir, face) * Math.min(1, 9 * DT);
  }
  jostle() {
    this.hash();
    for (const s of this.squads)
      for (const f of s.figs) {
        this.around(f.x, f.z, f.r + 0.5, (o, d) => {
          if (o.id <= f.id) return;
          const r = f.r + o.r;
          if (d >= r) return;
          const a = d > 1e-3 ? 0 : f.id,
            nx = d > 1e-3 ? (o.x - f.x) / d : Math.sin(a),
            nz = d > 1e-3 ? (o.z - f.z) / d : Math.cos(a),
            k = (r - d) * 0.45,
            w = f.r / r;
          f.x -= nx * k * 2 * (1 - w);
          f.z -= nz * k * 2 * (1 - w);
          o.x += nx * k * 2 * w;
          o.z += nz * k * 2 * w;
        });
      }
    for (const s of this.squads)
      for (const f of s.figs)
        if (this.board.solid(f.x, f.z, 0.12)) {
          const t = this.board.tileAt(f.x, f.z);
          if (!t) {
            f.x = f.px;
            f.z = f.pz;
            if (!this.board.tileAt(f.x, f.z)) [f.x, f.z] = this.board.settle(f.x, f.z);
            continue;
          }
          const dx = f.x - t.x,
            dz = f.z - t.z,
            d = Math.hypot(dx, dz) || 1,
            side = dx * Math.cos(s.dir) - dz * Math.sin(s.dir) > 0 ? 1 : -1;
          f.x += (dx / d) * 0.09 + (dz / d) * 0.03 * side;
          f.z += (dz / d) * 0.09 - (dx / d) * 0.03 * side;
        }
  }

  // ---------- blows ----------
  fight(s: Squad, f: Fig) {
    const quick = (s.rush > this.time ? 1.4 : 1) * (s.slow > this.time ? 0.65 : 1);
    f.cd -= DT * quick;
    if (f.hitAt && this.time >= f.hitAt) {
      f.hitAt = 0;
      this.land(s, f);
    }
    if (s.mode === 'rout' || f.cd > 0 || !s.foe) return;
    const u = s.u;
    if (f.foe?.alive && (!u.ranged || s.mode === 'shoot')) {
      const g = f.foe,
        d = Math.hypot(g.x - f.x, g.z - f.z) - f.r - g.r + 0.34;
      if (d > (u.ranged ? 0.5 : u.range) + 0.12) return;
      f.act = this.time;
      f.hitAt = this.time + 0.16;
      f.cd = (u.ranged ? 1.3 : u.cd) * (0.85 + this.rand() * 0.3);
      s.calm = this.time;
      return;
    }
    if (u.ranged && s.mode === 'shoot') return this.shoot(s, f);
    if (s.foe.castle && Math.hypot(s.foe.x - f.x, s.foe.z - f.z) < s.foe.r + u.range + 0.25) {
      f.act = this.time;
      f.cd = u.cd * (0.85 + this.rand() * 0.3);
      s.calm = this.time;
      this.batter(s.foe, u.dmg * VS_WALL[s.type] * (1 + s.rank * 0.1));
    }
  }
  shoot(s: Squad, f: Fig) {
    const u = s.u,
      foe = s.foe!;
    if (Math.abs(turnTo(f.dir, Math.atan2(foe.x - f.x, foe.z - f.z))) > 0.5) return;
    const g = foe.castle ? null : foe.figs[Math.floor(this.rand() * foe.figs.length)],
      tx = g ? g.x : foe.x,
      tz = g ? g.z : foe.z,
      d = Math.hypot(tx - f.x, tz - f.z);
    if (d < (u.least ?? 0)) return;
    f.act = this.time;
    f.cd = u.cd * (0.92 + this.rand() * 0.16);
    s.calm = this.time;
    const big = s.type === 'gun',
      time = d / (big ? 9 : 15) + (big ? 0.25 : 0.05),
      miss = big ? 0.35 : 0;
    const lead = g ? time * 0.6 : 0,
      vx = g ? (g.x - g.px) / DT : 0,
      vz = g ? (g.z - g.pz) / DT : 0;
    this.shots.push({
      kind: big ? 'gun' : 'shot',
      side: s.side,
      squad: s,
      x0: f.x,
      z0: f.z,
      y0: this.board.height(f.x, f.z) + (big ? 0.5 : 0.42),
      x1: tx + vx * lead + (this.rand() - 0.5) * miss * 2,
      z1: tz + vz * lead + (this.rand() - 0.5) * miss * 2,
      y1: foe.castle ? 1.1 : this.board.height(tx, tz) + 0.3,
      t0: this.time,
      t1: this.time + time,
      foe: g,
      wall: foe.castle ? foe : null,
      dmg: u.dmg,
      high: this.board.height(f.x, f.z),
    });
    this.emit('shoot', { side: s.side, type: s.type, x: f.x, z: f.z, dir: f.dir, d });
  }
  fly() {
    const keep: Shot[] = [];
    for (const b of this.shots) {
      if (this.time < b.t1) {
        keep.push(b);
        continue;
      }
      if (b.kind === 'gun') {
        this.emit('boom', { x: b.x1, z: b.z1, side: b.side, wall: !!b.wall });
        if (b.wall) this.batter(b.wall, b.dmg * VS_WALL.gun);
        else this.blast(b.x1, b.z1, b.squad!.u.splash!, b.dmg, b.squad, b.side, 1);
        continue;
      }
      if (b.wall) {
        this.batter(b.wall, b.dmg * (b.squad ? VS_WALL.shot : 0));
        continue;
      }
      let g = b.foe;
      if (!g?.alive || Math.hypot(g.x - b.x1, g.z - b.z1) > 0.75)
        g = this.nearest(b.x1, b.z1, 0.5, b.side);
      const cover = g && this.board.tileAt(g.x, g.z)?.kind === 'forest' ? 0.45 : 0.85;
      if (!g || this.rand() > cover) {
        this.emit('miss', { x: b.x1, z: b.z1, side: b.side });
        continue;
      }
      this.hurt(g, b.dmg, b.squad, b.side, b.x0, b.z0, { shot: true, high: b.high });
    }
    this.shots = keep;
  }
  land(s: Squad, f: Fig) {
    const g = f.foe;
    if (!g?.alive || Math.hypot(g.x - f.x, g.z - f.z) > s.u.range + f.r + g.r + 0.45) return;
    let m = 1,
      force = 0.5;
    const T = g.squad;
    if (s.u.charge && (f.run ?? 0) > 0.7) {
      f.run = 0;
      const braced =
        T.type === 'pike' && Math.abs(turnTo(g.dir, Math.atan2(f.x - g.x, f.z - g.z))) < 1.2;
      if (!braced) {
        m = s.u.charge;
        force = 1.6;
        T.morale -= 3 / T.u.nerve;
        this.emit('charge', { x: g.x, z: g.z, side: s.side });
      }
    }
    if (s.u.splash) {
      this.blast(g.x, g.z, s.u.splash, s.u.dmg, s, s.side, 0.9);
      return;
    }
    this.hurt(g, s.u.dmg * m * (s.u.ranged ? 0.4 : 1), s, s.side, f.x, f.z, {
      force,
      high: this.board.height(f.x, f.z),
    });
  }
  blast(
    x: number,
    z: number,
    r: number,
    dmg: number,
    squad: Squad | null,
    side: Side,
    force: number,
  ) {
    const hit: [Fig, number][] = [];
    this.around(x, z, r + 0.4, (g, d) => {
      if (g.squad.side !== side && d < r + g.r) hit.push([g, d]);
    });
    for (const [g, d] of hit)
      this.hurt(g, dmg * (1 - 0.55 * Math.min(1, d / r)), squad, side, x, z, {
        force: force * 1.8,
        blast: true,
      });
  }
  hurt(
    g: Fig,
    dmg: number,
    by: Squad | null,
    side: Side,
    x: number,
    z: number,
    {
      shot = false,
      blast = false,
      force = 0.4,
      high = null,
    }: { shot?: boolean; blast?: boolean; force?: number; high?: number | null } = {},
  ) {
    if (!g.alive) return;
    const T = g.squad,
      dx = g.x - x,
      dz = g.z - z,
      d = Math.hypot(dx, dz) || 1;
    let m = 0.66 + this.rand() * 0.24,
      behind = false;
    if (by) {
      m *=
        (BONUS[by.type]?.[T.type] ?? 1) *
        (1 + 0.1 * by.rank) *
        (by.aura ? 1.2 : 1) *
        (by.rush > this.time ? 1.15 : 1);
    }
    const h = this.board.height(g.x, g.z);
    if (high !== null && high - h > 0.35) m *= 1.2;
    if (shot && this.board.tileAt(g.x, g.z)?.kind === 'pond') m *= 1.2;
    if (!blast && (Math.sin(g.dir) * dx + Math.cos(g.dir) * dz) / d > 0.45) {
      behind = true;
      m *= 1.45;
    }
    if (T.mode === 'rout') m *= 1.25;
    g.hp -= dmg * m;
    T.calm = this.time;
    if (
      !by ||
      (T.mode === 'idle' &&
        !T.foe &&
        by.figs.length &&
        !T.order &&
        !T.u.ranged &&
        !T.hold &&
        Math.hypot(by.x - T.post[0], by.z - T.post[1]) < 7)
    )
      T.foe = by ?? T.foe;
    if (g.hp > 0) {
      this.emit('hit', { x: g.x, z: g.z, id: g.id, side: T.side, shot });
      return;
    }
    g.alive = false;
    T.figs.splice(T.figs.indexOf(g), 1);
    if (T.figs.length) {
      for (const f of T.figs) if (f.slot > g.slot) f.slot--;
      s_cols(T);
    }
    this.emit('die', {
      side: T.side,
      type: T.type,
      x: g.x,
      z: g.z,
      dir: g.dir,
      dx: dx / d,
      dz: dz / d,
      force,
      id: g.id,
    });
    this.sides[T.side].lost++;
    if (side >= 0) {
      this.sides[side].kills++;
      this.sides[side].candles = Math.min(
        RULES.candleMax,
        this.sides[side].candles + RULES.candleKill * Math.min(8, T.u.cost / T.u.n / 8),
      );
    }
    if (by && by.figs.length) {
      by.kills++;
      const want = by.kills >= 45 ? 3 : by.kills >= 22 ? 2 : by.kills >= 9 ? 1 : 0;
      if (want > by.rank) {
        by.rank = want;
        this.emit('rank', { side: by.side, id: by.id, x: by.x, z: by.z, rank: want });
      }
    }
    T.morale -= ((100 / T.u.n) * 0.92 * (behind ? 1.5 : 1) * (T.aura ? 0.6 : 1)) / T.u.nerve;
    if (T.type === 'hero') {
      this.emit('fallen', { side: T.side, x: g.x, z: g.z });
      for (const o of this.squads)
        if (o.side === T.side && Math.hypot(o.x - g.x, o.z - g.z) < 7) o.morale -= 25 / o.u.nerve;
    }
    if (T.morale <= 0 && T.mode !== 'rout' && T.figs.length && T.type !== 'hero') this.rout(T);
  }
  batter(c: Castle, dmg: number) {
    if (c.hp <= 0) return;
    c.hp -= dmg;
    if (this.time - c.hurt > 12) this.emit('siege', { side: c.side, x: c.x, z: c.z });
    c.hurt = this.time;
    if (dmg > 20) this.emit('crumble', { x: c.x, z: c.z, side: c.side });
  }
  walls() {
    const guns = this.castles.map((c): Gun => [
      c,
      c.side,
      RULES.castleRange,
      RULES.castleDmg,
      RULES.castleCd,
      3.1,
    ]);
    for (const v of this.villages)
      if (v.build === 'tower' && v.owner >= 0)
        guns.push([v, v.owner, RULES.towerRange, RULES.towerDmg, RULES.towerCd, 2.3]);
    for (const [c, side, range, dmg, cd, y] of guns) {
      c.cd -= DT;
      if (c.cd > 0) continue;
      const list: Fig[] = [];
      this.around(c.x, c.z, range, (f, d) => {
        if (f.squad.side !== side && d < range) list.push(f);
      });
      if (!list.length) {
        c.cd = 0.25;
        continue;
      }
      const g = list[Math.floor(this.rand() * list.length)],
        d = Math.hypot(g.x - c.x, g.z - c.z);
      c.cd = cd * (0.9 + this.rand() * 0.2);
      this.shots.push({
        kind: 'shot',
        side,
        squad: null,
        x0: c.x,
        z0: c.z,
        y0: y,
        x1: g.x,
        z1: g.z,
        y1: this.board.height(g.x, g.z) + 0.3,
        t0: this.time,
        t1: this.time + d / 13,
        foe: g,
        wall: null,
        dmg,
        high: 1.5,
      });
      this.emit('shoot', {
        side,
        type: 'wall',
        x: c.x,
        z: c.z,
        y,
        dir: Math.atan2(g.x - c.x, g.z - c.z),
        d,
      });
    }
  }
  magic() {
    for (const e of this.effects) {
      if (this.time < e.at) continue;
      if (e.key === 'frost') {
        if (this.tick % 4 === 0)
          for (const s of this.squads)
            if (s.side !== e.side && Math.hypot(s.x - e.x, s.z - e.z) < e.r + 0.4) {
              s.slow = this.time + 0.4;
              if (this.tick % 20 === 0) s.morale -= 1.5 / s.u.nerve;
            }
      }
      if (e.done) continue;
      e.done = true;
      if (e.key === 'rush')
        for (const s of this.squads)
          if (s.side === e.side && Math.hypot(s.x - e.x, s.z - e.z) < e.r + 0.5) {
            s.rush = this.time + 10;
            s.morale = Math.min(100, s.morale + 40);
            if (s.mode === 'rout') {
              s.mode = 'idle';
              s.path = null;
              s.post = [s.x, s.z];
              this.emit('rally', { side: s.side, id: s.id, x: s.x, z: s.z });
            }
          }
      if (e.key === 'gift') {
        const c = this.castles[1 - e.side],
          s = this.spawn(e.side, 'guard', e.x, e.z, Math.atan2(c.x - e.x, c.z - e.z));
        this.emit('gift', { side: e.side, x: e.x, z: e.z, id: s.id });
      }
      if (e.key === 'drop') {
        this.emit('crash', { side: e.side, x: e.x, z: e.z });
        this.hash();
        this.blast(e.x, e.z, e.r, 150, null, e.side, 2.2);
        const c = this.castles[1 - e.side];
        if (Math.hypot(c.x - e.x, c.z - e.z) < e.r + c.r) this.batter(c, 900);
      }
    }
    this.effects = this.effects.filter((e) => this.time < e.end);
  }

  // ---------- who has won ----------
  judge() {
    const G = this.goal,
      win = (winner: Side, why: Why) => {
        this.over = { winner, why };
        this.emit('over', { winner, why });
      };
    for (const c of this.castles) if (c.hp <= 0) return win(1 - c.side, 'castle');
    if (G.kind === 'survive' && this.time >= G.secs) return win(G.side, 'survive');
    if (G.kind === 'hold') {
      G.done =
        (G.which
          ? G.which.filter((i) => this.villages[i].owner === G.side).length
          : this.held(G.side)) >= G.n
          ? (G.done ?? 0) + DT
          : G.n && G.keep
            ? 0
            : (G.done ?? 0);
      if (G.done >= G.secs) return win(G.side, 'hold');
    }
    if (G.kind === 'slay') {
      const king = this.squads.some((s) => s.side !== G.side && s.type === 'hero');
      if (king) G.seen = true;
      else if (G.seen) return win(G.side, 'slay');
    }
    if (G.limit && this.time > G.limit) return win(1 - G.side, 'time');
    for (const side of [0, 1])
      if (
        G.kind !== 'survive' &&
        !(G.only && side !== G.side) && // `only`: the goal itself, not just an empty board
        !this.mine(side).length &&
        !this.sites(side).some((s) => s.queue.length) &&
        this.sides[side].sugar < 90 &&
        this.sides[side].income < 0.1 &&
        !this.waves.length
      )
        return win(1 - side, 'army');
  }
}
const s_cols = (s: Squad) => {
  s.cols = Math.max(1, Math.min(s.cols, s.figs.length));
};
