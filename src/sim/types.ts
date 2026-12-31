// The shapes of the things in a battle. Types only: nothing here is left once the game is built.
import type { Cause } from './morale.ts';

export type Point = [x: number, z: number];
export type Spot = { x: number; z: number };
export type Rand = () => number;
/** 0 is the toys, 1 is the mice. */
export type Side = number;
export type UnitKey = 'guard' | 'pike' | 'shot' | 'rider' | 'gun' | 'hero';
export type Form = 'compact' | 'line' | 'scattered';
/** A hex of the map, by number. */
export type Cell = number;
/** One of the six corners of a hex that a squad can face. */
export type Facing = number;
/** From where a squad is attacked. Scattered squads have no sides. */
export type Angle = 'front' | 'flank' | 'rear' | 'any';

// ---------- what is in the box ----------
/** The rules only know squads. Of all this, only `figures` is about what is drawn. */
export interface Unit {
  key: UnitKey;
  name: string;
  plural: string;
  text: string;
  /** How many figures stand for a squad in full health. */
  figures: number;
  health: number;
  /** Damage a second in a close fight. */
  strike: number;
  /** Seconds from one of its blows to the next. A blow is worth all of them: `strike` counts for one second. */
  every: number;
  /** Hexes a second. */
  speed: number;
  /** How it gets going and turns. */
  moves: Moves;
  /** The most morale it can have. */
  nerve: number;
  /** How much harder it strikes after a full run. */
  charge: number;
  /** Damage at the moment of impact, after a full run. */
  impact: number;
  /** Seconds to get out of a fight. Null: it can't. */
  leave: number | null;
  shoots?: Shooting;
}
export interface Moves {
  /** Seconds until it goes at its full speed. */
  gains: number;
  /** How much longer than infantry it takes to turn on the spot. */
  turns: number;
  /** How sharp a bend it takes without stopping, in radians. For any other it stops and turns first. */
  bends: number;
  /** Seconds to take aim after it has turned. */
  aims: number;
  /** It can walk backwards, and sideways over the last steps. */
  steps: boolean;
  /** Seconds until its figures have changed places in the squad. A cannon has to turn, roll and turn back. */
  sorts: number;
}
export interface Shooting {
  /** In hexes. */
  range: number;
  /** Nearer than this it can't shoot. */
  least: number;
  /** Seconds between two volleys. */
  every: number;
  /** Hexes a second. */
  flies: number;
  damage: number;
  /** Hits the hexes around the one aimed at too, half as hard. */
  wide?: boolean;
}

// ---------- on the map ----------
export type Order =
  | { kind: 'go'; cell: Cell; dir: Facing | null }
  /** Given by the machine or the player: `target` is a squad. `hunts` if it was running already when it was given. */
  | { kind: 'attack'; target: number; hunts: boolean };
export type Mode = 'idle' | 'march' | 'fight' | 'shoot' | 'leave' | 'form' | 'rout';

/** One figure of a squad. */
export interface Man {
  /** The hex where its place is, and the one it comes from until it steps `over`. */
  cell: Cell;
  from: Cell;
  over: number;
  /** When it is in its place. */
  at: number;
  /** When it can shoot again. */
  loaded: number;
}
/** Those of a squad who are on one hex, as shares of the whole squad: all of them, and those in their places. */
export interface Post {
  n: number;
  set: number;
}
export interface Squad extends Spot {
  id: number;
  side: Side;
  type: UnitKey;
  u: Unit;
  health: number;
  /** How far it can recover, as a share of its health: 1, .8, .5 or .3. */
  cap: number;
  morale: number;
  /** What works on its morale now: how much, and until when. */
  causes: Map<Cause, { by: number; until: number }>;
  /** How often it has broken. */
  broken: number;

  form: Form;
  /** The hex it steps from. The others of its formation lie around it. */
  cell: Cell;
  /** All the hexes it stands on. */
  cells: Cell[];
  men: Man[];
  /** Who is where, counted. While it regroups, some are still on hexes that it has given up. */
  posts: Map<Cell, Post>;
  /** All the hexes where somebody of it is, or that it is stepping into. */
  held: Cell[];
  /** It has just been told to change formation: nobody is in their place any more. */
  loose: boolean;
  /** The damage that each hex took, less those who fell there. */
  hurts: Map<Cell, number>;
  /** The hex where the last of them fell. */
  sore: Cell;
  dir: Facing;
  /** The way it really faces, while it turns. */
  face: number;
  want: Facing;

  order: Order | null;
  /** The hexes it will stand on when it gets where it is going. Friends keep out of them. */
  goal: Cell[];
  /** The hexes ahead, the ones among them where it bends, and where in a hex it walks: on the straight line, not from middle to
   * middle. In a hex that isn't listed it is the middle. */
  path: Cell[];
  bends: Cell[];
  line: Map<Cell, Point>;
  /** The hex it is stepping into, and how far it is. */
  into: Cell | null;
  step: number;
  /** The hexes it walked through last, for a smooth line. */
  trail: Cell[];
  /** From its first hex to the middle of all of them, eased. */
  off: Point;
  /** Where it stood one step of the battle ago. */
  px: number;
  pz: number;
  mode: Mode;
  /** The squad it strikes now, and since when. */
  foe: number;
  met: number;
  /** Who struck it last, and when. */
  by: Map<number, number>;
  /** Until when it is busy getting out of a fight, and from whom it has got away already. */
  leaving: number;
  slipped: Set<number>;
  /** Until when it is changing formation, and into what. */
  forming: number;
  next: Form;

  /** How much of its speed it has by now, 0 to 1. */
  gait: number;
  /** It goes back a step or two and keeps its face to the enemy. */
  backs: boolean;
  /** When it can strike again. */
  strikes: number;
  /** Until when a charge has knocked it down, and how much of it: 0 to 1. */
  down: number;
  floored: number;
  /** How many hexes it has run. */
  run: number;
  /** For how many seconds it has been charging, 0 if it isn't, and when it can charge again. */
  rush: number;
  ready: number;
  /** How strong its charge was, 0 to 1, and when it hit. */
  charge: number;
  chargeAt: number;
  /** Since when it has stood still. */
  still: number;
  /** Riders only: charge, pull back and charge again. */
  cycle: boolean;
  phase: 'in' | 'out';

  /** It got a new order in the middle of a step, has stopped there, and is turning to where it goes now. */
  about: boolean;
  /** When it last turned. */
  turned: number;
  /** When some of it last shot. */
  shotAt: number;
  /** When it was last struck or shot. */
  hurt: number;
  /** Its health in the last seconds, one number a second. */
  lately: number[];
  /** When it ran away. */
  routed: number;
  /** It can't be called back any more. */
  lost: boolean;
  /** When to look for a way again, and when these shooters may step back again. */
  look: number;
  stepped: number;
  /** Who shot at it, for those who can't hit back. */
  shotBy: number;
}

export interface Volley {
  id: number;
  side: Side;
  squad: number;
  type: UnitKey;
  from: Cell;
  to: Cell;
  target: number;
  t0: number;
  t1: number;
  damage: number;
  /** How many shoot. */
  men: number;
}

export interface Over {
  winner: Side;
  /** Dead and gone, or the last ones lost heart. */
  why: 'destroyed' | 'broken';
}

// ---------- what happened ----------
type At = { side: Side; x: number; z: number };
interface EventMap {
  volley: At & { id: number; type: UnitKey; volley: Volley };
  land: At & { type: UnitKey };
  hurt: At & { id: number; shot: boolean };
  strike: At & { id: number };
  /** A charge at `target`. `strength` is how long the run was, `landed` what the other squad let through: nothing, and those who
   * charged are thrown back themselves. Both 0 to 1. */
  impact: At & { id: number; target: number; strength: number; landed: number };
  leave: At & { id: number };
  break: At & { id: number; type: UnitKey; lost: boolean };
  calm: At & { id: number };
  dead: At & { id: number; type: UnitKey };
  /** Over the edge of the map. */
  fled: At & { id: number; type: UnitKey };
  over: Over;
}
export type EventKey = keyof EventMap;
/** Something the view, the music and the news may want to know about. */
export type Happening = {
  [K in EventKey]: { k: K; side?: Side; x?: number; z?: number } & EventMap[K];
}[EventKey];
export type BattleEvent = Happening & { t: number };
