// The rules of a battle, twenty steps a second. Everything counts by squad and by hex: figures only exist in the picture.
// No drawing, no clock, no Math.random: the same start and the same orders give the same battle.
// Moving is in march.ts, close fights in fight.ts, shooting in volley.ts and morale in morale.ts.
import { fights, joined, leave, locked, trade, type Blow } from './fight.ts';
import { CHANGE, FORM, shape } from './forms.ts';
import {
  COUNT,
  GROUND,
  MIDDLE,
  NEAR,
  COLS,
  FRONT,
  ROWS,
  angleOf,
  cellOf,
  far,
  isHome,
  rng,
  toward,
  within,
} from './map.ts';
import { about, follow, looking, march, reach, retreats, route, settle, turn } from './march.ts';
import { BREAKS, EFFECT, PEACE, RUNS, WORN, affect, feel, shaken } from './morale.ts';
import { fallIn, full, lose, muster } from './ranks.ts';
import { ARMY, UNITS } from './units.ts';
import { land, volleys } from './volley.ts';
import type {
  BattleEvent,
  Cell,
  Facing,
  Form,
  Happening,
  Over,
  Rand,
  Side,
  Squad,
  UnitKey,
  Volley,
} from './types.ts';

export const DT = 0.05;
/** An army is beaten once this share of its squads is dead, gone or running. */
const BEATEN = 2 / 3;
/** Seconds without a blow before a squad recovers, and how much of its health comes back a second. */
const REST = 8,
  MEND = 0.01;

export interface Piece {
  side: Side;
  type: UnitKey;
  cell: Cell;
  form?: Form;
  dir?: Facing;
}
/** What an order would do. */
export interface Plan {
  cell: Cell;
  cells: Cell[];
  dir: Facing;
  path: Cell[];
}

/** Where an army stands before anybody has moved it: the front rank first, shooters and guns behind. */
export function lineUp(side: Side): Piece[] {
  const front = ARMY.filter((t) => !UNITS[side][t].shoots),
    rear = ARMY.filter((t) => UNITS[side][t].shoots),
    row = (list: UnitKey[], r: number, gap: number) =>
      list.map((type, i): Piece => ({
        side,
        type,
        // From its own left to its own right.
        cell: cellOf(
          side ? ROWS - 1 - r : r,
          (COLS - 1) / 2 + Math.round((i - (list.length - 1) / 2) * gap) * (side ? -1 : 1),
        ),
      }));
  return [...row(front, FRONT, 2), ...row(rear, FRONT + 2, 3)];
}

export class World {
  time = 0;
  /** Before the start, squads are placed, and nothing else happens. */
  started = false;
  squads: Squad[] = [];
  byId = new Map<number, Squad>();
  /** Who stands on each hex, or is stepping into it. */
  on: Squad[][] = Array.from({ length: COUNT }, () => []);
  volleys: Volley[] = [];
  events: BattleEvent[] = [];
  over: Over | null = null;
  /** The end has been shown to the player. */
  told = false;
  /** How many squads each side came with. */
  size = [0, 0];
  rand: Rand;
  ids = 0;
  tick = 0;
  /** The damage of this step. It is dealt at the end, so that nobody strikes first. */
  blows = new Map<Squad, { all: number; at: Map<Cell, number> }>();
  /** Who strikes in this step, at whom, and with what share of the squad at each of them. */
  strikers: { s: Squad; blows: Blow[] }[] = [];

  constructor({
    seed = 1,
    pieces = [...lineUp(0), ...lineUp(1)],
    started = true,
  }: { seed?: number; pieces?: Piece[]; started?: boolean } = {}) {
    this.rand = rng(seed);
    for (const p of pieces) this.add(p);
    this.started = started;
  }
  add({ side, type, cell, form = 'compact', dir = side ? 0 : 3 }: Piece): Squad {
    const u = UNITS[side][type],
      [x, z] = MIDDLE[cell];
    const s: Squad = {
      id: ++this.ids,
      side,
      type,
      u,
      health: u.health,
      cap: 1,
      morale: u.nerve,
      causes: new Map(),
      broken: 0,
      form,
      cell,
      cells: [],
      dir,
      face: angleOf(dir),
      want: dir,
      order: null,
      goal: [],
      path: [],
      bends: [],
      line: new Map(),
      into: null,
      step: 0,
      trail: [],
      off: [0, 0],
      x,
      z,
      px: x,
      pz: z,
      mode: 'idle',
      foe: 0,
      met: 0,
      by: new Map(),
      leaving: 0,
      slipped: new Set(),
      forming: 0,
      next: form,
      gait: 0,
      about: false,
      men: [],
      posts: new Map(),
      hurts: new Map(),
      held: [],
      loose: false,
      sore: cell,
      turned: -99,
      backs: false,
      strikes: 0,
      down: 0,
      floored: 0,
      run: 0,
      rush: 0,
      ready: 0,
      charge: 0,
      chargeAt: -99,
      still: -99,
      cycle: type === 'rider',
      phase: 'in',
      shotAt: -99,
      hurt: -99,
      lately: [],
      routed: 0,
      lost: false,
      look: 0,
      stepped: 0,
      shotBy: 0,
    };
    this.squads.push(s);
    this.byId.set(s.id, s);
    this.size[side]++;
    this.stand(
      s,
      shape(form, cell, dir, (c) => this.room(c, s)),
    );
    // Each squad begins somewhere in the middle of loading.
    const wait = this.rand() * (u.shoots?.every ?? 0);
    for (const m of s.men) m.loaded = wait;
    s.goal = s.cells;
    s.off = this.offset(s);
    [s.x, s.z] = [x + s.off[0], z + s.off[1]];
    [s.px, s.pz] = [s.x, s.z];
    return s;
  }
  say(e: Happening) {
    this.events.push({ ...e, t: this.time });
  }

  // ---------- who is where ----------
  mine(side: Side) {
    return this.squads.filter((s) => s.side === side);
  }
  foes(side: Side) {
    return this.squads.filter((s) => s.side !== side);
  }
  /** The squad stands on these hexes from now on. */
  stand(s: Squad, cells: Cell[]) {
    this.lift(s);
    s.cells = cells;
    if (!s.men.length) full(this, s, cells);
    // Whoever isn't on one of them yet keeps the hex under their feet.
    s.held = [...new Set([...cells, ...s.posts.keys(), ...(s.into === null ? [] : [s.into])])];
    for (const c of s.held) this.on[c].push(s);
  }
  lift(s: Squad) {
    for (const c of s.held) this.on[c].splice(this.on[c].indexOf(s), 1);
    s.held = [];
  }
  /** The enemy that keeps this side out of a hex. Those who run away keep nobody out. */
  enemy(c: Cell, side: Side) {
    return this.on[c].find((q) => q.side !== side && q.mode !== 'rout');
  }
  /** The squad can walk here. */
  free(c: Cell, side: Side) {
    return GROUND[c] !== 'cliff' && !this.enemy(c, side);
  }
  /** The squad can stay here: friends don't share a hex. */
  room(c: Cell, s: Squad) {
    if (!this.free(c, s.side)) return false;
    for (const q of this.squads)
      if (q !== s && q.side === s.side && q.mode !== 'rout' && q.goal.includes(c)) return false;
    return true;
  }
  /** The hex nearest to `cell` where the squad has room, and the hexes it would take. */
  spot(s: Squad, cell: Cell, dir: Facing, ok: (c: Cell) => boolean = () => true, form = s.form) {
    const room = (c: Cell) => ok(c) && this.room(c, s);
    let tight: Cell[] | null = null;
    for (const c of within(cell, 7, s.side)) {
      if (!room(c)) continue;
      const cells = shape(form, c, dir, room, s.cells);
      if (cells.length === FORM[form].hexes) return cells;
      tight ??= cells;
    }
    return tight ?? [s.cell];
  }
  /** The hexes it takes in this formation and looking this way, where it stands and as far as there is room. */
  takes(s: Squad, form: Form, dir = s.dir): Cell[] {
    const passing = s.path.length || s.into !== null;
    return shape(
      form,
      s.cell,
      dir,
      (c) => (passing ? this.free(c, s.side) : this.room(c, s)),
      // Where it was sent, it takes the hexes that were meant.
      s.cell === s.goal[0] ? s.goal : s.cells,
    );
  }
  /** From the middle of its own hex, which is the first, to the middle of all of them. */
  offset(s: Squad, cells = s.cells): [number, number] {
    const [x, z] = MIDDLE[cells[0] ?? s.cell],
      n = cells.length;
    return [
      cells.reduce((a, c) => a + MIDDLE[c][0], 0) / n - x,
      cells.reduce((a, c) => a + MIDDLE[c][1], 0) / n - z,
    ];
  }
  /** The nearest enemy that isn't running, at most this many hexes away. */
  threat(s: Squad, reach: number, ok: (q: Squad) => boolean = () => true) {
    let best: Squad | null = null,
      bd = reach + 0.5;
    for (const q of this.squads) {
      if (q.side === s.side || q.mode === 'rout' || !ok(q)) continue;
      const d = this.apart(s, q);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  }
  /** Hexes between two squads, from edge to edge. */
  apart(a: Squad, b: Squad) {
    let d = 99;
    for (const c of a.cells) for (const e of b.cells) d = Math.min(d, far(c, e));
    return d;
  }

  // ---------- what a player asks for ----------
  /** Where the squad would go, and how. Null if it can't. */
  plan(s: Squad, cell: Cell, dir: Facing | null = null): Plan | null {
    if (s.mode === 'rout' || cell < 0) return null;
    if (!this.started) {
      const cells = this.spot(s, cell, dir ?? s.dir, (c) => isHome(c, s.side));
      return { cell: cells[0], cells, dir: dir ?? s.dir, path: [] };
    }
    const threat = this.squads
      .filter((q) => q.side !== s.side && q.mode !== 'rout' && far(q.cell, cell) <= 5)
      .sort((a, b) => far(a.cell, cell) - far(b.cell, cell))[0];
    const to =
        dir ??
        (threat && threat.cell !== cell
          ? looking(s, toward(cell, threat.cell))
          : cell === s.cell
            ? s.dir
            : looking(s, toward(s.cell, cell))),
      cells = this.spot(s, cell, to),
      path = route(this, s, cells[0]);
    return { cell: cells[0], cells, dir: to, path };
  }
  /** Sends a squad to a hex. Gives the reason if it can't. */
  go(s: Squad, cell: Cell, dir: Facing | null = null): string | null {
    if (s.mode === 'rout') return 'They are running away';
    const p = this.plan(s, cell, dir);
    if (!p) return 'No way there';
    if (!this.started) {
      this.place(s, p.cells, p.dir);
      return null;
    }
    if (p.cell === s.cell && s.into === null) {
      if (!locked(this, s)) {
        s.order = null;
        s.path = [];
        if (dir !== null) s.want = dir;
        s.goal = s.cells;
      }
      return null;
    }
    if (locked(this, s)) {
      if (s.u.leave === null) return 'They can’t get their cannon out of a fight';
      if (!p.path.length || !this.free(p.path[0], s.side)) return 'They are surrounded';
      leave(this, s);
    }
    this.begin(s);
    s.order = { kind: 'go', cell: p.cell, dir: p.dir };
    s.goal = p.cells;
    follow(
      s,
      about(this, s, p.path, () => (p.cell === s.cell ? [] : route(this, s, p.cell))),
    );
    s.backs = retreats(this, s, p.cell);
    return null;
  }
  attack(s: Squad, target: number): string | null {
    const t = this.byId.get(target);
    if (s.mode === 'rout') return 'They are running away';
    if (!t || !this.started) return 'Nobody to attack there';
    if (s.order?.kind === 'attack' && s.order.target === target) return null;
    if (locked(this, s) && !joined(s, t)) {
      if (s.u.leave === null) return 'They can’t get their cannon out of a fight';
      if (!reach(this, s, t)?.length) return 'They are surrounded';
      leave(this, s);
    }
    this.begin(s);
    // Whoever is sent after somebody who runs goes on until it is dead or gone. Otherwise the job is done once the target breaks.
    s.order = { kind: 'attack', target, hunts: t.mode === 'rout' };
    // In the middle of a step it only finds its way once that is done, unless that is a sharp turn anyway.
    if (s.into !== null) {
      const way = about(this, s, reach(this, s, t) ?? [], () => reach(this, s, t));
      if (s.about) follow(s, way);
    }
    return null;
  }
  /** A new order: forget the old one. */
  begin(s: Squad) {
    s.order = null;
    s.path = [];
    s.goal = s.cells;
    s.phase = 'in';
    s.look = 0;
    s.backs = s.about = false;
  }
  change(s: Squad, form: Form): string | null {
    if (s.type === 'hero' || (s.type === 'gun' && form === 'scattered'))
      return 'They only have one way to stand';
    if (s.mode === 'rout') return 'They are running away';
    if ((s.forming > this.time ? s.next : s.form) === form) return null;
    if (locked(this, s)) return 'Not in the middle of a fight';
    const cells = shape(form, s.cell, s.want, (c) => this.room(c, s), s.cells);
    if (!this.started) {
      const here = this.spot(s, s.cell, s.dir, (c) => isHome(c, s.side), form);
      s.form = s.next = form;
      this.place(s, here, s.dir);
      return null;
    }
    if (!s.order && cells.length < FORM[form].hexes) return 'There is no room for that here';
    s.next = form;
    s.forming = this.time + CHANGE;
    s.loose = true;
    // Its figures are already on their way there: no friend may stop on those hexes.
    if (!s.order) s.goal = cells;
    affect(s, 'forming', EFFECT.forming, this.time);
    return null;
  }
  /** Before the battle. */
  place(s: Squad, cells: Cell[], dir: Facing) {
    s.cell = cells[0];
    s.dir = s.want = dir;
    s.face = angleOf(dir);
    full(this, s, cells);
    this.stand(s, cells);
    s.goal = s.cells;
    s.line.clear();
    s.off = this.offset(s);
    s.x = MIDDLE[s.cell][0] + s.off[0];
    s.z = MIDDLE[s.cell][1] + s.off[1];
  }

  // ---------- one step ----------
  step() {
    if (this.over || !this.started) return;
    this.time += DT;
    this.tick++;
    // Take turns at going first, or one side would win every race for a hex.
    const list = this.tick % 2 ? this.squads : [...this.squads].reverse();
    for (const s of [...list]) {
      [s.px, s.pz] = [s.x, s.z];
      if (this.byId.has(s.id)) march(this, s);
    }
    for (const s of this.squads) turn(this, s);
    for (const s of this.squads) fallIn(this, s);
    for (const s of this.squads) fights(this, s);
    trade(this);
    for (const s of this.squads) volleys(this, s);
    this.volleys = this.volleys.filter((v) => {
      if (v.t1 > this.time) return true;
      land(this, v);
      return false;
    });
    this.suffer();
    if (this.tick % 5 === 0) this.nerves();
    for (const s of this.squads) settle(this, s);
    this.judge();
  }
  /** Without a hex it hits all of them alike. */
  hit(s: Squad, damage: number, at?: Cell) {
    const b = this.blows.get(s) ?? { all: 0, at: new Map<Cell, number>() };
    b.all += damage;
    if (at !== undefined) b.at.set(at, (b.at.get(at) ?? 0) + damage);
    this.blows.set(s, b);
    s.hurt = this.time;
  }
  suffer() {
    for (const [s, d] of this.blows) {
      if (!this.byId.has(s.id)) continue;
      lose(s, d.at);
      s.health -= d.all;
      const left = s.health / s.u.health;
      // Below each step the most it can recover to is that step.
      s.cap = Math.min(s.cap, left < 0.3 ? 0.3 : left < 0.5 ? 0.5 : left < 0.8 ? 0.8 : 1);
      if (s.health > 0) continue;
      this.say({ k: 'dead', side: s.side, x: s.x, z: s.z, id: s.id, type: s.type });
      this.remove(s);
    }
    this.blows.clear();
    for (const s of this.squads) muster(this, s);
    for (const s of this.squads)
      if (this.time - s.hurt > REST && s.mode !== 'rout')
        s.health = Math.max(
          s.health,
          Math.min(s.u.health * s.cap, s.health + s.u.health * MEND * DT),
        );
  }
  remove(s: Squad) {
    this.lift(s);
    this.squads.splice(this.squads.indexOf(s), 1);
    this.byId.delete(s.id);
    if (s.type !== 'hero') return;
    for (const q of this.mine(s.side)) {
      affect(q, 'general', EFFECT.general, this.time);
      affect(q, 'leaderless', EFFECT.leaderless, this.time);
    }
  }

  // ---------- morale ----------
  nerves() {
    const now = this.time;
    for (const s of [...this.squads]) {
      if (this.tick % 20 === 0) {
        s.lately.push(s.health);
        if (s.lately.length > 10) s.lately.shift();
      }
      const lost = ((s.lately[0] ?? s.health) - s.health) / s.u.health;
      s.causes.delete('losses');
      if (lost > 0.1) affect(s, 'losses', [lost > 0.2 ? -20 : -10, 0.3], now);
      s.causes.set('worn', { by: WORN[s.cap], until: Infinity });
      const foe = this.byId.get(s.foe),
        many = [...s.by.values()].filter((t) => now - t < 0.3).length;
      if (
        (foe && foe.health / foe.u.health - s.health / s.u.health > 0.12) ||
        (many > 1 && many > s.cells.length)
      )
        affect(s, 'losing', EFFECT.losing, now);
      if (s.form !== 'scattered') {
        const at = (k: number) => {
          const c = s.cells.map((e) => NEAR[e][(k + s.dir) % 6]).find((e) => !s.cells.includes(e));
          return (
            c !== undefined &&
            c >= 0 &&
            this.on[c].some((q) => q !== s && q.side === s.side && q.mode !== 'rout')
          );
        };
        if (at(1) && at(4)) affect(s, 'company', EFFECT.company, now);
      }
      if (s.type === 'hero' && s.mode !== 'rout')
        for (const q of this.mine(s.side))
          if (q !== s && this.apart(s, q) <= 4) affect(q, 'hero', EFFECT.hero, now);
      feel(s, now);
      if (s.mode !== 'rout') {
        if (s.morale <= 0) this.scare(s);
      } else if (
        !s.lost &&
        s.morale > 0 &&
        now - s.routed >= RUNS &&
        // Not while somebody is after it, nor on top of an enemy.
        now - s.hurt >= PEACE &&
        !this.enemy(s.cell, s.side)
      )
        this.calm(s);
    }
  }
  /** It breaks and runs. */
  scare(s: Squad) {
    s.broken++;
    s.lost = s.broken >= BREAKS;
    s.routed = this.time;
    this.begin(s);
    this.lift(s);
    s.into = null;
    s.about = false;
    s.step = 0;
    s.trail = [];
    s.mode = 'rout';
    s.foe = 0;
    s.leaving = s.forming = 0;
    full(this, s, [s.cell]);
    this.stand(s, [s.cell]);
    this.say({
      k: 'break',
      side: s.side,
      x: s.x,
      z: s.z,
      id: s.id,
      type: s.type,
      lost: s.lost,
    });
    for (const q of this.squads)
      if (q !== s && q.mode !== 'rout' && this.apart(q, s) <= 3)
        if (q.side === s.side) affect(q, 'panic', EFFECT.panic, this.time);
        else affect(q, 'cheer', EFFECT.cheer, this.time);
  }
  calm(s: Squad) {
    s.mode = 'idle';
    s.causes.clear();
    affect(s, 'calm', EFFECT.calm, this.time);
    s.path = [];
    s.goal = [];
    s.run = 0;
    this.say({ k: 'calm', side: s.side, x: s.x, z: s.z, id: s.id });
    const cells = this.spot(s, s.cell, s.dir);
    s.goal = cells;
    if (cells[0] === s.cell) this.stand(s, cells);
    else s.order = { kind: 'go', cell: cells[0], dir: null };
  }
  shaken = shaken;

  // ---------- the end ----------
  /** How strong a side still is, 0 to 1: its health, and its nerve. */
  strength(side: Side) {
    let sum = 0;
    for (const s of this.squads)
      if (s.side === side && s.mode !== 'rout') sum += 0.3 + (0.7 * s.health) / s.u.health;
    return sum / (this.size[side] || 1);
  }
  judge() {
    const left = [0, 1].map((side) => this.mine(side).filter((s) => s.mode !== 'rout').length),
      done = left.map(
        (n, side) => this.size[side] - n >= Math.max(1, Math.floor(this.size[side] * BEATEN)),
      );
    if (!done[0] && !done[1]) return;
    if (!this.size[0] || !this.size[1]) return;
    const winner =
      done[0] && done[1] ? (this.strength(0) >= this.strength(1) ? 0 : 1) : done[0] ? 1 : 0;
    this.over = { winner, why: this.mine(1 - winner).length ? 'broken' : 'destroyed' };
    this.say({ k: 'over', ...this.over });
  }
}
