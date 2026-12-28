// The shapes of the things in a battle. Types only: nothing here is left once the game is built.

export type Point = [x: number, z: number];
export type Spot = { x: number; z: number };
export type Rand = () => number;
/** 0 is the toys, 1 is the mice. A village nobody holds has owner -1. */
export type Side = number;

export type UnitKey = 'guard' | 'pike' | 'shot' | 'rider' | 'gun' | 'hero';
export type PowerKey = 'rush' | 'frost' | 'gift' | 'drop';
export type BuildKey = 'bakery' | 'tower' | 'workshop';
export type Kind = 'field' | 'forest' | 'hill' | 'pond' | 'peak' | 'village' | 'castle';
/** One text for both sides, or one for each. */
export type Named = string | string[];

// ---------- what is in the box ----------
export interface Stats {
  n: number;
  cols: number;
  gap: number;
  hp: number;
  dmg: number;
  cd: number;
  range: number;
  /** Nearer than this it can't shoot. */
  least?: number;
  speed: number;
  cost: number;
  time: number;
  armor: number;
  nerve: number;
  ranged?: boolean;
  big?: number;
  charge?: number;
  splash?: number;
  /** Villages to hold before it can be trained. */
  needs?: number;
  /** There is only ever one of him. */
  one?: boolean;
}
export interface Unit extends Stats {
  key: UnitKey;
  name: string;
  plural: string;
  text: string;
}
export interface Power {
  key: PowerKey;
  name: Named;
  cost: number;
  radius: number;
  text: Named;
  mine?: boolean;
}
export interface Building {
  name: Named;
  cost: number;
  time: number;
  text: string;
}

// ---------- the board ----------
export interface Tile extends Spot {
  row: number;
  col: number;
  kind: Kind;
  turn: number;
  id: number;
  /** Villages only: 2 is the market. */
  grade?: number;
  /** Kept by the view: when it is dealt, and whether it has landed. */
  when?: number;
  set?: boolean;
}

// ---------- on the board ----------
export interface Fig extends Spot {
  id: number;
  squad: Squad;
  slot: number;
  /** Where it stood one step ago. */
  px: number;
  pz: number;
  dir: number;
  hp: number;
  cd: number;
  foe: Fig | null;
  act: number;
  hitAt: number;
  going: number;
  r: number;
  alive: boolean;
  /** How long it has been running, for those who charge. */
  run?: number;
  /** Kept by the view. */
  v?: FigView;
}
export interface FigView {
  phase: number;
  ready: number;
  flash: number;
  wheel: number;
  seed: number;
  born: number;
  /** The way it is drawn, when that has to lag behind the way it faces. */
  dir?: number;
}

export type GoOrder = {
  kind: 'go';
  x: number;
  z: number;
  face?: number | null;
  cols?: number;
  run?: boolean;
  /** Somebody chose which way to face. Only noted when `World.facing` is on. */
  set?: boolean;
  castle?: undefined;
};
export type AttackOrder = { kind: 'attack'; target?: number; castle?: boolean; run?: boolean };
export type Order = GoOrder | AttackOrder;
/** What a player, or the machine, may ask of some squads. */
export type Command =
  | { kind: 'halt'; hold?: boolean }
  | (AttackOrder & { queue?: boolean })
  | {
      kind: 'go';
      x: number;
      z: number;
      face?: number | null;
      width?: number;
      run?: boolean;
      queue?: boolean;
    };

/** As much of a squad as it takes to find it a place to stand. */
export interface Piece extends Spot {
  id: number;
  type: UnitKey;
  u: Stats;
  dir: number;
  figs: { length: number };
}
export interface Place extends Spot {
  id: number;
  face: number;
  cols: number;
  n: number;
}
export interface Squad extends Piece {
  side: Side;
  u: Unit;
  figs: Fig[];
  cols: number;
  order: Order | null;
  next: Order[];
  path: Point[] | null;
  post: Point;
  mode: 'idle' | 'march' | 'fight' | 'shoot' | 'rout';
  foe: Foe | null;
  morale: number;
  kills: number;
  rank: number;
  calm: number;
  mendAt: number;
  rush: number;
  slow: number;
  hold: boolean;
  moved: number;
  born: number;
  /** How far `foe` is. Set whenever `foe` is looked for. */
  far?: number;
  fear?: boolean;
  aura?: boolean;
  raid?: boolean;
  mending?: boolean;
  /** When it ran away. */
  routed?: number;
  repath?: number;
  dirWant?: number | null;
  /** It faces the way it was told to, and doesn't look round for enemies. */
  kept?: boolean;
  /** Kept by the machine: when these shooters may step back again. */
  stepped?: number;
  /** Kept by the view: where its flag is on the screen. */
  badge?: ScreenPoint | null;
  castle?: undefined;
}
/** Pixels, and how far from the eye. */
export type ScreenPoint = [x: number, y: number, depth: number];

export interface Job {
  type: UnitKey;
  left: number;
  time: number;
}
export interface Castle extends Spot {
  castle: true;
  id?: undefined;
  side: Side;
  r: number;
  hp: number;
  max: number;
  cd: number;
  queue: Job[];
  rally: Point | null;
  hurt: number;
}
export interface Village extends Spot {
  village: true;
  castle?: undefined;
  id: number;
  grade: number;
  owner: Side;
  hold: number;
  by: Side;
  build: BuildKey | null;
  making: BuildKey | null;
  left: number;
  cd: number;
  queue: Job[];
  rally: Point | null;
  crowd: number[];
}
export type Site = Castle | Village;
export type Foe = Squad | Castle;

export interface Shot {
  kind: 'gun' | 'shot';
  side: Side;
  /** Nobody, if it came from a wall. */
  squad: Squad | null;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  t0: number;
  t1: number;
  foe: Fig | null;
  wall: Castle | null;
  dmg: number;
  high: number;
}
export interface Effect extends Spot {
  id: number;
  key: PowerKey;
  side: Side;
  r: number;
  born: number;
  at: number;
  end: number;
  done: boolean;
}
export interface SideState {
  sugar: number;
  candles: number;
  rate: number;
  income: number;
  allow: UnitKey[] | null;
  kills: number;
  lost: number;
  trained: number;
  taken: number;
  held: number;
  spent: number;
  repeat: UnitKey[];
}

// ---------- how a battle is set up, and how it ends ----------
export type GoalSetup = (
  | { kind: 'castle' }
  | { kind: 'survive'; secs: number }
  | { kind: 'hold'; n: number; secs: number; which?: number[]; keep?: boolean; done?: number }
  | { kind: 'slay'; seen?: boolean }
) & { side?: Side; only?: boolean; limit?: number };
export type Goal = GoalSetup & { side: Side };
export interface Wave {
  at: number;
  units: UnitKey[];
  raid?: boolean;
  side?: Side;
}
export interface Setup {
  seed?: number;
  layout?: number | null;
  income?: number[];
  sugar?: number[];
  goal?: GoalSetup;
  squads?: UnitKey[][];
  allow?: (UnitKey[] | null)[];
  waves?: Wave[];
  pieces?: [side: Side, type: UnitKey, x: number, z: number, n?: number][];
  owned?: number[][];
  castleHp?: number[];
  candles?: number[];
  king?: number;
}
export type Why = 'castle' | 'survive' | 'hold' | 'slay' | 'time' | 'army';
export interface Over {
  winner: Side;
  why: Why;
}

// ---------- the story ----------
/** What can be on the table; the first levels bring these out one by one. */
export type TableItem =
  'map' | 'sugar' | 'cards' | 'second' | 'loop' | 'castles' | 'shops' | 'magic';
export type LessonKey = 'steps' | 'sugar' | 'keep' | 'pikes' | 'shops';
export interface Chapter {
  name: string;
  tag: string;
  goalText: string;
  level: number;
  story: string;
  won?: string;
  show: TableItem[];
  first?: TableItem[];
  lesson?: LessonKey;
  look?: { x: number; z: number; dist: number };
  /** The mice have no commander. */
  passive?: boolean;
  charge?: boolean;
  patience?: number;
  kingAt?: number;
  /** The skill check: losing it twice earns some advice. */
  check?: boolean;
  setup: Setup;
}

// ---------- what happened ----------
type At = { side: Side; x: number; z: number };
interface EventMap {
  queue: { side: Side; type: UnitKey };
  build: At & { what: BuildKey };
  built: At & { what: BuildKey; id: number };
  cast: At & { key: PowerKey; at: number };
  gone: At & { type: UnitKey; id: number };
  trained: At & { type: UnitKey; id: number };
  lost: At & { id: number };
  taken: At & { id: number; grade: number };
  wave: At & { left: number };
  king: At;
  rout: At & { id: number; type: UnitKey };
  rally: At & { id: number };
  mend: At;
  shoot: At & { dir: number; d: number } & (
      { type: UnitKey; y?: undefined } | { type: 'wall'; y: number }
    );
  boom: At & { wall: boolean };
  miss: At;
  charge: At;
  hit: At & { id: number; shot: boolean };
  die: At & { type: UnitKey; dir: number; dx: number; dz: number; force: number; id?: number };
  rank: At & { id: number; rank: number };
  fallen: At;
  siege: At;
  crumble: At;
  gift: At & { id: number };
  crash: At;
  over: Over;
}
export type EventKey = keyof EventMap;
export type EventData<K extends EventKey> = EventMap[K];
/** Something the view, the music and the news may want to know about. */
export type Happening = {
  [K in EventKey]: { k: K; side?: Side; x?: number; z?: number } & EventMap[K];
}[EventKey];
export type BattleEvent = Happening & { t: number };
