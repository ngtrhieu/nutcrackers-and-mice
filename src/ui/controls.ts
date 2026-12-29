// How a hand on a mouse, a trackpad or a phone becomes an order. The rules, in order of importance:
//   1. Touching your own squad selects it. Dragging it moves it, as you would a piece on a board.
//   2. With squads selected, right-click (or tap) does the obvious thing: march, attack, take the village, regroup.
//   3. Hold that and drag to draw the line they should form.
// Nothing needs a key, but there is a key for everything.
// The prototype (issue 19) can change some of this: with `add`, taps add squads and send them, an order lets go of them,
// and dragging the ground always slides the view. With `facing`, pulling away from a destination turns them to a side.
import { faceAcross } from '../sim/arrange.ts';
import { POWERS, ORDER, BONUS, named } from '../sim/units.ts';
import { FACES, turnTo } from '../sim/hexes.ts';
import { TINT } from '../view/stage.ts';
import { Planner, pulled } from './plan.ts';
import type { Game } from '../app/game.ts';
import type { Castle, Place, Point, PowerKey, Squad, UnitKey, Village } from '../sim/types.ts';
import type { Verb } from './coach.ts';

type Pixel = [x: number, y: number];
/** What is under the pointer. Only one of these. */
type Hit = { squad?: Squad; castle?: Castle; village?: Village };
/** What would happen there. */
interface Aim {
  verb: Verb;
  x: number;
  z: number;
  target?: number;
  castle?: boolean;
  squad?: Squad;
  village?: Village;
}
interface Line {
  x: number;
  z: number;
  face: number;
  width: number;
}
/** A button or finger that is down. */
interface Press {
  at: Pixel;
  last: Pixel;
  spot: Point | null;
  hit: Hit | null;
  button: number;
  moved: boolean;
  add: boolean;
  t: number;
  kind?: 'turn' | 'cast' | 'order' | 'pan' | 'piece' | 'box';
  /** Who is being dragged, and what letting go would do. */
  team?: Squad[];
  aim?: Aim;
  /** The line being drawn. */
  line?: Line | null;
  /** The side they will face, pulled out from where they are sent. */
  face?: number | null;
}
export interface How {
  queue?: boolean;
  run?: boolean;
  face?: number;
  width?: number;
}

/** How many seconds the six sides stay lit. */
const LIT = 1.9;
const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export class Controls {
  g: Game;
  el: HTMLCanvasElement;
  /** The squads the player has chosen, by id. The stage draws them. */
  sel: Set<number>;
  keys: Set<string>;
  mouse: Pixel | null;
  press: Press | null;
  touches: Map<number, Pixel>;
  /** Two fingers: how far apart, at what angle, and the point between them. */
  pinch?: { d: number; a: number; m: Pixel } | null;
  hold?: number;
  groups: Record<string, number[]>;
  aiming: PowerKey | null;
  touchAim?: Pixel;
  lastClick: { t: number; type?: UnitKey; id?: number };
  lastOrder: { t: number; at?: Pixel; ids?: number[]; aim?: Aim };
  /** The six sides of the last destination, while they are lit, and who was sent there. */
  wheel: { ids: number[]; aim: Aim; run?: boolean; places: Place[] } | null;
  planner: Planner;
  lastDigit?: string;
  digitAt?: number;
  box: number[] | null;
  verb: null;
  touch: boolean;
  /** The castle whose gathering place is being chosen. */
  home?: Castle | null;
  /** What the label last said, and where. */
  said?: { a: Aim; at: Pixel; t: number };

  constructor(game: Game, el: HTMLCanvasElement) {
    this.g = game;
    this.el = el;
    this.sel = game.stage.select;
    this.keys = new Set();
    this.mouse = null;
    this.press = null;
    this.touches = new Map();
    this.groups = {};
    this.aiming = null;
    this.lastClick = { t: 0 };
    this.lastOrder = { t: 0 };
    this.box = null;
    this.wheel = null;
    this.planner = new Planner();
    this.verb = null;
    this.touch = matchMedia('(pointer: coarse)').matches;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => this.drop(e));
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.on) return;
        const k = Math.exp(
          Math.max(-90, Math.min(90, e.deltaY * (e.deltaMode ? 30 : 1))) *
            (e.ctrlKey ? 0.009 : 0.0016),
        );
        this.g.cam.zoom(k, k < 1 ? this.spot(e) : null);
      },
      { passive: false },
    );
    addEventListener('keydown', (e) => this.key(e));
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.mouse = null;
    });
    document.addEventListener('mouseleave', () => {
      this.mouse = null;
    });
  }
  get on() {
    return this.g.playing;
  }
  get w() {
    return this.g.world;
  }
  get you() {
    return this.g.you;
  }
  get tries() {
    return this.g.tries;
  }
  /** The squads that are selected. */
  chosen() {
    const out: Squad[] = [];
    for (const id of this.sel) {
      const s = this.w.byId.get(id);
      if (s && s.side === this.you) out.push(s);
      else this.sel.delete(id);
    }
    return out;
  }
  spot(e: MouseEvent) {
    return this.g.cam.ground(e.clientX, e.clientY, innerWidth, innerHeight, (x, z) =>
      this.w.board.tileAt(x, z) ? this.w.board.height(x, z) : 0,
    );
  }

  // What is under the finger? Figures first, generously, then buildings.
  under(x: number, y: number): Hit | null {
    let best: Hit | null = null,
      bd = this.touch ? 34 : 24;
    const { cam } = this.g;
    for (const s of this.w.squads) {
      const b = s.badge;
      if (b && Math.abs(x - b[0]) < 24 && Math.abs(y - b[1]) < 18) return { squad: s };
      for (const f of s.figs) {
        const p = cam.screen(
          f.x,
          this.w.board.height(f.x, f.z) + 0.3,
          f.z,
          innerWidth,
          innerHeight,
        );
        if (!p) continue;
        const size = (0.35 * innerHeight) / (p[2] * 0.54),
          d = Math.max(0, far(p, [x, y]) - size * 0.6);
        if (d < bd) {
          bd = d;
          best = { squad: s };
          if (d === 0 && s.side === this.you) return best;
        }
      }
    }
    if (best) return best;
    const g = cam.ground(x, y, innerWidth, innerHeight, () => 0.5);
    if (!g) return null;
    for (const c of this.w.castles) if (far(g, [c.x, c.z]) < 1.8) return { castle: c };
    for (const v of this.w.villages) if (far(g, [v.x, v.z]) < 1.1) return { village: v };
    return null;
  }

  // ---------- pointers ----------
  down(e: PointerEvent) {
    this.g.wake();
    if (!this.on) {
      if (this.g.stage.dealing) this.g.stage.hurry();
      return;
    }
    this.el.setPointerCapture?.(e.pointerId);
    this.touch = e.pointerType !== 'mouse';
    const at: Pixel = [e.clientX, e.clientY];
    if (e.pointerType === 'mouse') this.mouse = at;
    if (this.touch) {
      this.touches.set(e.pointerId, at);
      if (this.touches.size === 2) {
        clearTimeout(this.hold);
        this.press = null;
        this.box = null;
        this.quiet();
        const [a, b] = [...this.touches.values()];
        this.pinch = {
          d: far(a, b),
          a: Math.atan2(b[1] - a[1], b[0] - a[0]),
          m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        };
        return;
      }
      if (this.touches.size > 2) return;
    }
    const spot = this.spot(e),
      hit = this.under(...at),
      P: Press = (this.press = {
        at,
        last: at,
        spot,
        hit,
        button: e.button,
        moved: false,
        add: e.shiftKey,
        t: performance.now(),
      });
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      P.kind = 'turn';
      e.preventDefault();
      return;
    }
    if (this.aiming) {
      P.kind = 'cast';
      if (e.button === 2) {
        this.aim(null);
        this.press = null;
      }
      return;
    }
    if (e.button === 0 && !this.inWay(hit, spot) && this.pickSide(spot)) {
      this.press = null;
      return;
    }
    if (e.button === 2) {
      P.kind = this.chosen().length || this.home ? 'order' : 'pan';
      return;
    }
    P.kind =
      hit?.squad?.side === this.you && hit.squad.mode !== 'rout'
        ? 'piece'
        : this.touch || this.tries.add
          ? 'pan'
          : 'box';
    if (this.tries.add) {
      // Hold still on a destination and it is planted: pull from there to choose the way they face.
      if (P.kind === 'pan' && this.tries.facing && this.chosen().length)
        this.hold = setTimeout(() => {
          if (this.press !== P || P.moved || !P.spot) return;
          P.kind = 'order';
          navigator.vibrate?.(12);
        }, 380);
    } else if (this.touch && P.kind === 'pan')
      this.hold = setTimeout(() => {
        if (this.press === P && !P.moved) {
          P.kind = 'box';
          navigator.vibrate?.(12);
          this.box = [...at, ...at];
        }
      }, 380);
  }
  move(e: PointerEvent) {
    const at: Pixel = [e.clientX, e.clientY];
    if (e.pointerType === 'mouse') this.mouse = e.target === this.el || this.press ? at : null;
    if (!this.on) return;
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, at);
    if (this.pinch && this.touches.size === 2) {
      const [a, b] = [...this.touches.values()],
        d = far(a, b),
        t = Math.atan2(b[1] - a[1], b[0] - a[0]),
        m: Pixel = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        c = this.g.cam;
      c.zoom(this.pinch.d / d);
      let turn = t - this.pinch.a;
      if (turn > Math.PI) turn -= 2 * Math.PI;
      if (turn < -Math.PI) turn += 2 * Math.PI;
      c.go({ yaw: c.want.yaw + turn });
      const k = this.scale();
      c.slide(-(m[0] - this.pinch.m[0]) * k, -(m[1] - this.pinch.m[1]) * k * 1.2);
      this.pinch = { d, a: t, m };
      return;
    }
    const P = this.press;
    if (!P) return;
    const dx = at[0] - P.last[0],
      dy = at[1] - P.last[1];
    if (!P.moved && far(at, P.at) < (this.touch ? 11 : 7)) return;
    P.moved = true;
    P.last = at;
    const c = this.g.cam,
      spot = this.spot(e);
    if (P.kind === 'turn') c.go({ yaw: c.want.yaw - dx * 0.006, tilt: c.want.tilt + dy * 0.004 });
    else if (P.kind === 'pan') {
      const k = this.scale();
      c.slide(-dx * k, -dy * k * 1.25);
      c.now.x = c.want.x;
      c.now.z = c.want.z;
    } else if (P.kind === 'box') this.box = [P.at[0], P.at[1], ...at];
    else if (P.kind === 'piece' && spot) {
      if (!P.team) {
        if (!this.sel.has(P.hit!.squad!.id)) {
          if (!P.add) this.sel.clear();
          this.sel.add(P.hit!.squad!.id);
        }
        P.team = this.chosen();
        this.g.orders.say('pick');
      }
      const aim = this.meaning(this.under(...at), spot);
      P.aim = aim;
      const s = P.hit!.squad!;
      this.g.stage.drag = [s.x, s.z, ...spot, aim.verb === 'attack' ? [1, 0.3, 0.2] : undefined];
      this.preview(P.team, aim.verb === 'attack' ? null : aim, {});
      this.label(aim, at);
    } else if (P.kind === 'order' && spot && P.spot && !this.home) {
      const vx = spot[0] - P.spot[0],
        vz = spot[1] - P.spot[1],
        d = Math.hypot(vx, vz);
      if (this.tries.facing) {
        P.aim ??= this.meaning(P.hit, P.spot);
        P.face = P.aim.verb === 'attack' ? null : pulled(P.spot, spot);
        if (P.face === null) this.quiet();
        else this.preview(this.chosen(), P.aim, { face: P.face });
      } else if (d > 0.7) {
        P.line = {
          x: (spot[0] + P.spot[0]) / 2,
          z: (spot[1] + P.spot[1]) / 2,
          face: faceAcross(vx, vz),
          width: d,
        };
        this.preview(this.chosen(), P.line, P.line);
        this.g.stage.drag = [...P.spot, ...spot];
      } else {
        P.line = null;
        this.quiet();
      }
    }
  }
  up(e: PointerEvent) {
    clearTimeout(this.hold);
    this.touches.delete(e.pointerId);
    if (this.pinch) {
      if (this.touches.size < 2) this.pinch = null;
      this.press = null;
      return;
    }
    const P = this.press;
    this.press = null;
    if (!P || !this.on) return;
    const at: Pixel = [e.clientX, e.clientY],
      spot = this.spot(e);
    this.quiet();
    const add = e.shiftKey;
    if (P.kind === 'cast') {
      if (spot) this.g.orders.cast(this.aiming!, ...spot);
      return;
    }
    if (P.kind === 'box' && P.moved) {
      this.gather(P.at, at, add);
      this.box = null;
      return;
    }
    this.box = null;
    if (P.kind === 'order' && typeof P.face === 'number' && P.aim) {
      this.command(P.aim, { face: P.face, queue: add });
      return;
    }
    if (this.tries.add && (P.kind === 'order' || (P.kind === 'pan' && !P.moved)) && !P.line) {
      this.tapped(P, at, spot, add);
      return;
    }
    if (P.kind === 'piece' && P.moved) {
      if (P.aim) this.command(P.aim, { queue: add });
      return;
    }
    if (
      P.kind === 'order' ||
      (this.touch && !P.moved && P.kind === 'pan' && this.chosen().length)
    ) {
      if (P.line) {
        this.command({ verb: 'march', x: P.line.x, z: P.line.z }, { ...P.line, queue: add });
        return;
      }
      if (!spot) return;
      if (this.home) {
        this.g.orders.rally(this.home, spot);
        return;
      }
      if (this.touch && P.hit?.village?.owner === this.you && this.g.has('shops')) {
        this.g.hud.openTown(P.hit.village);
        return;
      }
      const twice = performance.now() - this.lastOrder.t < 340 && far(at, this.lastOrder.at!) < 30;
      this.lastOrder = { t: performance.now(), at };
      this.command(this.promised(P.at) ?? this.meaning(P.hit, spot), { queue: add, run: twice });
      return;
    }
    if (P.moved) return;
    this.click(P.hit, at, add);
  }
  drop(e: PointerEvent) {
    this.touches.delete(e.pointerId);
    clearTimeout(this.hold);
    this.press = null;
    this.pinch = null;
    this.box = null;
    this.quiet();
  }
  quiet() {
    this.g.stage.ghosts = [];
    this.g.stage.drag = null;
  }
  scale() {
    const c = this.g.cam.now;
    return (c.dist * 0.54) / innerHeight;
  }

  /** With `add`: a tap that wasn't on a squad of yours. It sends whoever is selected. */
  tapped(P: Press, at: Pixel, spot: Point | null, add: boolean) {
    const now = performance.now(),
      L = this.lastOrder,
      off = !spot || (!P.hit && !this.w.board.tileAt(...spot));
    if (this.home) {
      if (!off) this.g.orders.rally(this.home, spot);
      this.home = null;
      return;
    }
    if (!this.chosen().length) {
      // They were let go with the first tap; a second one on the same place makes them run.
      if (L.ids && L.aim && now - L.t < 340 && far(at, L.at!) < 30) {
        for (const id of L.ids) this.sel.add(id);
        const aim = L.aim;
        this.lastOrder = { t: 0 };
        this.command(aim, { run: true });
      } else if (P.button !== 2) this.click(P.hit, at, add);
      return;
    }
    if (off) {
      this.sel.clear(); // the table isn't a place to go
      return;
    }
    const aim = this.promised(P.at) ?? this.meaning(P.hit, spot);
    this.lastOrder = { t: now, at, aim, ids: this.chosen().map((s) => s.id) };
    this.command(aim, { queue: add });
  }
  toggle(s: Squad) {
    this.sel.has(s.id) ? this.sel.delete(s.id) : this.sel.add(s.id);
  }

  click(hit: Hit | null, at: Pixel, add: boolean) {
    const now = performance.now(),
      s = hit?.squad,
      twice =
        s &&
        now - this.lastClick.t < 380 &&
        this.lastClick.type === s.type &&
        (!this.tries.add || this.lastClick.id === s.id); // two quick taps on one squad keep it, on two squads add both
    this.lastClick = { t: now, type: s?.type, id: s?.id };
    this.g.hud.closeTown();
    this.home = null;
    if (s?.side === this.you) {
      this.wheel = null;
      if (twice && this.tries.add) this.sel.add(s.id);
      else if (twice) {
        this.sel.add(s.id);
        for (const o of this.w.mine(this.you))
          if (o.type === s.type && this.seen(o)) this.sel.add(o.id);
      } else if (add || this.tries.add) this.toggle(s);
      else {
        this.sel.clear();
        this.sel.add(s.id);
      }
      this.g.orders.say('pick', s);
      return;
    }
    if (hit?.village) {
      this.g.hud.openTown(hit.village);
      return;
    }
    if (hit?.castle?.side === this.you && this.g.has('cards')) {
      this.sel.clear();
      this.home = hit.castle;
      this.g.hud.note(
        this.tries.add
          ? 'Tap where new squads should gather'
          : 'Right-click where new squads should gather',
      );
      return;
    }
    if (!add && !this.touch) this.sel.clear();
  }
  seen(s: Squad) {
    const p = this.g.cam.screen(s.x, 0.3, s.z, innerWidth, innerHeight);
    return p && p[0] > 0 && p[1] > 0 && p[0] < innerWidth && p[1] < innerHeight;
  }
  gather(a: Pixel, b: Pixel, add: boolean) {
    const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])],
      [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    if (!add) this.sel.clear();
    this.home = null;
    for (const s of this.w.mine(this.you))
      if (
        s.figs.some((f) => {
          const p = this.g.cam.screen(
            f.x,
            this.w.board.height(f.x, f.z) + 0.25,
            f.z,
            innerWidth,
            innerHeight,
          );
          return p && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
        })
      )
        this.sel.add(s.id);
    if (this.sel.size) this.g.orders.say('pick');
  }

  // ---------- what would happen here? ----------
  meaning(hit: Hit | null, spot: Point): Aim {
    if (!hit) {
      let best = 1.1;
      for (const s of this.w.foes(this.you))
        for (const f of s.figs) {
          const d = far(spot, [f.x, f.z]);
          if (d < best) {
            best = d;
            hit = { squad: s };
          }
        }
    } // near enough is good enough: they move
    if (hit?.squad && hit.squad.side !== this.you)
      return {
        verb: 'attack',
        target: hit.squad.id,
        squad: hit.squad,
        x: hit.squad.x,
        z: hit.squad.z,
      };
    if (hit?.castle && hit.castle.side !== this.you)
      return { verb: 'attack', castle: true, x: hit.castle.x, z: hit.castle.z };
    const v = hit?.village ?? this.w.villages.find((o) => far(spot, [o.x, o.z]) < 1.6);
    if (v)
      return {
        verb: v.owner === this.you ? 'regroup' : 'take',
        x: v.x + (spot[0] >= v.x ? 0.4 : -0.4),
        z: v.z + 1.45,
        village: v,
      };
    if (hit?.castle) return { verb: 'regroup', x: spot[0], z: spot[1] };
    return { verb: 'march', x: spot[0], z: spot[1] };
  }
  promised(at: Pixel) {
    const s = this.said;
    return s &&
      s.a.verb === 'attack' &&
      performance.now() - s.t < 350 &&
      far(at, s.at) < 16 &&
      (s.a.castle || this.w.byId.has(s.a.target!))
      ? s.a
      : null;
  } // if the label said attack, it is an attack, however fast they run
  preview(
    team: Squad[],
    at: { x: number; z: number; verb?: Verb } | null,
    o: { face?: number; width?: number },
  ) {
    this.g.stage.ghosts = at
      ? this.w.places(this.you, team, at.x, at.z, o).map((p) => ({
          ...p,
          u: this.w.byId.get(p.id)!.u,
          col: at.verb === 'take' ? TINT[this.you] : undefined,
        }))
      : [];
  }
  command(a: Aim, o: How = {}) {
    const ids = this.chosen()
      .filter((s) => s.mode !== 'rout')
      .map((s) => s.id);
    if (!ids.length) {
      if (this.sel.size) this.g.hud.note('They are running away. Give them a moment.');
      return;
    }
    this.g.stage.ping(a.x, a.z, a.verb === 'attack' ? 'attack' : 'go');
    if (a.verb === 'attack')
      this.w.order(this.you, ids, {
        kind: 'attack',
        target: a.target,
        castle: a.castle,
        queue: o.queue,
      });
    else
      this.w.order(this.you, ids, {
        kind: 'go',
        x: a.x,
        z: a.z,
        face: o.face ?? null,
        width: o.width ?? 0,
        run: o.run,
        queue: o.queue,
      });
    this.g.orders.say(a.verb, this.w.byId.get(ids[0]));
    this.g.orders.did(a.verb, o);
    this.sent(ids, a, o);
  }
  /** After an order, with the prototype: let go of the squads, let the clock run, and offer the six sides. */
  sent(ids: number[], a?: Aim, o: How = {}) {
    const T = this.tries;
    this.wheel = null;
    if (o.queue && (T.add || T.stop)) return; // more stops to come
    if (a && a.verb !== 'attack' && T.facing && o.face === undefined && !o.queue)
      this.offer(ids, a, o.run);
    this.g.tempo.ordered();
    if (T.add || T.stop) this.sel.clear();
  }

  // ---------- facing ----------
  offer(ids: number[], aim: Aim, run?: boolean) {
    const places = ids.flatMap((id): Place[] => {
      const o = this.w.byId.get(id)?.order;
      return o?.kind === 'go'
        ? [{ id, x: o.x, z: o.z, face: o.face ?? 0, cols: o.cols ?? 1, n: 1 }]
        : [];
    });
    if (!places.length) return;
    this.wheel = { ids, aim, run, places };
    // In a group, around the one that stands where you pointed.
    const p = places.reduce((b, q) =>
      Math.hypot(q.x - aim.x, q.z - aim.z) < Math.hypot(b.x - aim.x, b.z - aim.z) ? q : b,
    );
    const st = this.g.stage,
      tile = this.tries.hexes ? this.w.board.tileAt(p.x, p.z) : null;
    st.wheel = {
      // With hexes, the sides of the tile itself.
      x: tile?.x ?? p.x,
      z: tile?.z ?? p.z,
      // At least a fingertip apart, however far away the camera is.
      r: Math.min(3.2, Math.max(tile ? 1.9 : 1.35, (this.touch ? 46 : 30) * this.scale())),
      face: p.face,
      over: null,
      until: st.time + LIT,
      lit: LIT,
    };
  }
  /** One of your squads is under the pointer. Not the ones that were just sent: they can still stand on a lit side. Nor
   * one that shares their hex, if the pointer is out at the sides. */
  inWay(hit: Hit | null, spot: Point | null) {
    const s = hit?.squad,
      o = this.g.stage.wheel;
    if (this.tries.hexes && s && o && spot && this.sideAt(spot) !== null) {
      const { board } = this.w,
        far = Math.hypot(spot[0] - o.x, spot[1] - o.z) > o.r * 0.75;
      if (far && board.tileAt(...s.post) === board.tileAt(o.x, o.z)) return false;
    }
    return !!s && s.side === this.you && !this.wheel?.ids.includes(s.id);
  }
  /** The side of the lit destination that this point is on, if any. */
  sideAt(spot: Point | null) {
    const o = this.g.stage.wheel;
    if (!this.wheel || !o || !spot || o.until < this.g.stage.time) return null;
    const x = spot[0] - o.x,
      z = spot[1] - o.z,
      d = Math.hypot(x, z) / o.r;
    if (d < 0.5 || d > 1.6) return null;
    return FACES.reduce((a, b) =>
      Math.abs(turnTo(b, Math.atan2(x, z))) < Math.abs(turnTo(a, Math.atan2(x, z))) ? b : a,
    );
  }
  pickSide(spot: Point | null) {
    const face = this.sideAt(spot),
      W = this.wheel;
    if (face === null || !W) return false;
    const st = this.g.stage;
    this.w.order(this.you, W.ids, { kind: 'go', x: W.aim.x, z: W.aim.z, face, run: W.run });
    Object.assign(st.wheel!, { face, over: null, until: Math.min(st.wheel!.until, st.time + 0.6) });
    this.wheel = null;
    this.g.orders.say(W.aim.verb);
    this.g.hud.note('They will face that way');
    return true;
  }
  /** What the player is about to do, for the marks on the snow. */
  foresee(hover: Aim | null) {
    const T = this.tries,
      st = this.g.stage,
      P = this.press;
    st.plan = null;
    if (st.wheel && (st.wheel.until < st.time || (!this.wheel && st.wheel.until > st.time + 0.6)))
      st.wheel = null;
    if (this.wheel && !st.wheel) this.wheel = null;
    if (!(T.paths || T.hexes || T.facing)) return;
    let aim = hover,
      team = this.chosen(),
      face: number | null = null,
      line: Line | null = null;
    if (P?.kind === 'piece') {
      aim = P.moved ? (P.aim ?? null) : null;
      team = P.team ?? team;
    } else if (P?.kind === 'order' || (P?.kind === 'pan' && !P.moved && (this.touch || T.add))) {
      const there = P.spot && (P.hit || this.w.board.tileAt(...P.spot));
      aim = there && !this.home ? (P.aim ?? this.meaning(P.hit, P.spot!)) : null;
      face = P.face ?? null;
      line = P.line ?? null;
    } else if (P) aim = null;
    if (!aim || !team.length) return;
    const at = line ?? aim;
    st.plan = this.planner.make(
      this.w,
      this.you,
      team,
      {
        x: at.x,
        z: at.z,
        attack: aim.verb === 'attack' && !line,
        target: aim.target,
        castle: aim.castle,
        face: line?.face ?? face,
        width: line?.width,
      },
      T.paths,
    );
  }
  advice(squad: Squad): [text: string, tone: '' | 'good' | 'bad'] {
    // who is good against whom, said out loud
    const mine = this.chosen();
    let good = 1,
      bad = 1,
      who: Squad | null = null,
      fear: Squad | null = null;
    for (const s of mine) {
      const g = BONUS[s.type]?.[squad.type] ?? 1,
        b = BONUS[squad.type]?.[s.type] ?? 1;
      if (g > good) {
        good = g;
        who = s;
      }
      if (b > bad) {
        bad = b;
        fear = s;
      }
    }
    if (who && good >= bad) return [`Your ${who.u.plural} hit them ×${good}`, 'good'];
    if (fear) return [`They hit your ${fear.u.plural} ×${bad}`, 'bad'];
    return ['An even fight', ''];
  }
  label(a: Aim, at: Pixel) {
    const T = this.g.hud;
    if (a.verb === 'attack' && a.squad) {
      const [t, k] = this.advice(a.squad);
      T.tip(at, `Attack ${a.squad.u.name}`, t, k);
    } else if (a.verb === 'attack') {
      const guns = this.chosen().some((s) => s.type === 'gun');
      T.tip(
        at,
        'Attack the castle',
        guns
          ? 'Your guns are made for this'
          : this.g.hud.offers('gun')
            ? 'Slow work without a cannon'
            : 'Bring everybody',
        guns ? 'good' : this.g.hud.offers('gun') ? 'bad' : '',
      );
    } else if (a.verb === 'take')
      T.tip(
        at,
        a.village!.owner < 0 ? 'Take this village' : 'Take it from them',
        !this.g.has('sugar')
          ? ''
          : a.village!.grade === 2
            ? 'The market pays almost double'
            : 'More sugar, and a place to recover',
      );
    else if (a.verb === 'regroup')
      T.tip(at, 'Regroup here', this.g.has('sugar') ? 'Losses are replaced near home' : '');
    else T.tip(null);
  }

  // ---------- powers ----------
  aim(key: PowerKey | null) {
    this.aiming = this.aiming === key ? null : key;
    const P = POWERS.find((p) => p.key === this.aiming);
    this.g.hud.lit(this.aiming);
    if (P) this.g.hud.note(`${named(P.name, this.you)}: choose a place`);
    else this.g.stage.aim = null;
  }

  // ---------- keys ----------
  key(e: KeyboardEvent) {
    if ((e.target as Partial<Element>).matches?.('input,select,textarea') || !this.g.world) return;
    if (e.code === 'Escape') {
      if (this.g.hud.escape()) return;
      if (!this.on) return;
      if (this.aiming) this.aim(null);
      else if (this.press) {
        this.press = null;
        this.box = null;
        this.quiet();
      } else if (this.sel.size) this.sel.clear();
      else this.g.menus.menu();
      return;
    }
    if (!this.on || e.metaKey) return;
    const k = e.code,
      digit = /^Digit([1-9])$/.exec(k)?.[1];
    if (digit) {
      e.preventDefault();
      if (e.ctrlKey || e.altKey) {
        this.groups[digit] = [...this.sel];
        this.g.hud.note(`Group ${digit} is these ${this.sel.size}`);
      } else {
        const ids = (this.groups[digit] ?? []).filter((i) => this.w.byId.has(i));
        if (ids.length) {
          const again = this.lastDigit === digit && performance.now() - this.digitAt! < 400;
          if (!e.shiftKey) this.sel.clear();
          ids.forEach((i) => this.sel.add(i));
          if (again) this.look();
          this.lastDigit = digit;
          this.digitAt = performance.now();
        } else this.g.hud.note(`Select some squads, then Ctrl+${digit} makes them group ${digit}`);
      }
      return;
    }
    if (e.ctrlKey) {
      if (k === 'KeyA') {
        e.preventDefault();
        this.all();
      }
      return;
    }
    if (e.repeat && !/^(Arrow|Key[WASDQE])/.test(k)) return;
    if (/^(Arrow|Key[WASDQE]$)/.test(k)) {
      e.preventDefault();
      this.keys.add(k);
      return;
    }
    const train = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN'].indexOf(k),
      power = ['KeyR', 'KeyT', 'KeyG', 'KeyY'].indexOf(k);
    if (train >= 0)
      return e.shiftKey ? this.g.orders.loop(ORDER[train]) : this.g.orders.train(ORDER[train]);
    if (power >= 0) return this.g.orders.arm(POWERS[power].key);
    if (k === 'Space') {
      e.preventDefault();
      this.g.pause();
    } else if (k === 'KeyF') this.all();
    else if (k === 'KeyH') this.halt();
    else if (k === 'Tab') {
      e.preventDefault();
      this.next(e.shiftKey);
    } else if (k === 'Enter') this.g.hud.visit();
    else if (k === 'KeyM') this.g.mute();
    else if (k === 'Equal' || k === 'NumpadAdd') this.g.pace(1);
    else if (k === 'Minus' || k === 'NumpadSubtract') this.g.pace(-1);
    else if (k === 'KeyP') this.g.hide();
    else if (k === 'Slash' || k === 'F1') {
      e.preventDefault();
      this.g.hud.help();
    } else if (k === 'Home' || k === 'Backspace') this.g.home();
  }
  all() {
    if (this.tries.add) return; // squads are chosen one by one
    this.sel.clear();
    for (const s of this.w.mine(this.you)) this.sel.add(s.id);
    this.g.orders.say('pick');
  }
  halt() {
    const ids = this.chosen().map((s) => s.id);
    if (ids.length) {
      this.w.order(this.you, ids, { kind: 'halt', hold: true });
      this.g.hud.note('Holding this ground');
      this.g.orders.say('halt');
      this.sent(ids);
    }
  }
  next(back: boolean) {
    const l = this.w.mine(this.you),
      i = l.findIndex((s) => this.sel.has(s.id));
    if (!l.length) return;
    const s = l[(i + (back ? -1 : 1) + l.length) % l.length];
    this.sel.clear();
    this.sel.add(s.id);
    this.look();
  }
  look() {
    const l = this.chosen();
    if (l.length)
      this.g.cam.go({
        x: l.reduce((n, s) => n + s.x, 0) / l.length,
        z: l.reduce((n, s) => n + s.z, 0) / l.length,
      });
  }

  update(dt: number) {
    if (!this.on) {
      this.el.style.cursor = 'default';
      this.wheel = null;
      this.g.stage.plan = this.g.stage.wheel = null;
      return;
    }
    let hover: Aim | null = null;
    const c = this.g.cam,
      k = this.keys,
      v = c.want.dist * 0.95 * dt;
    let dx = 0,
      dz = 0;
    const has = (...l: string[]) => l.some((q) => k.has(q));
    if (has('KeyA', 'ArrowLeft')) dx--;
    if (has('KeyD', 'ArrowRight')) dx++;
    if (has('KeyW', 'ArrowUp')) dz--;
    if (has('KeyS', 'ArrowDown')) dz++;
    if (has('KeyQ')) c.go({ yaw: c.want.yaw - dt * 1.7 });
    if (has('KeyE')) c.go({ yaw: c.want.yaw + dt * 1.7 });
    const m = this.mouse;
    if (m && !this.touch && !this.press && document.hasFocus()) {
      const e = 5;
      if (m[0] < e) dx--;
      if (m[0] > innerWidth - e) dx++;
      if (m[1] < e) dz--;
      if (m[1] > innerHeight - e) dz++;
    }
    if (dx || dz) c.slide(dx * v, dz * v);
    const st = this.g.stage,
      T = this.g.hud;
    st.hover = this.g.hud.squads.focus;
    if (this.aiming) {
      this.foresee(null);
      const P = POWERS.find((p) => p.key === this.aiming)!,
        at = m ?? this.touchAim,
        spot = at && c.ground(...at, innerWidth, innerHeight, () => 0);
      st.aim = spot
        ? {
            x: spot[0],
            z: spot[1],
            r: P.radius,
            col: P.mine
              ? [1, 0.5, 0.65]
              : P.key === 'frost'
                ? [0.6, 0.85, 1]
                : P.key === 'gift'
                  ? TINT[this.you]
                  : [1, 0.3, 0.2],
          }
        : null;
      this.el.style.cursor = 'crosshair';
      T.tip(
        at ?? [innerWidth * 0.2, innerHeight * 0.3],
        named(P.name, this.you),
        named(P.text, this.you),
      );
      return;
    }
    st.aim = null;
    if (!m || this.press?.moved) {
      if (!this.press) T.tip(null);
      this.foresee(null);
      return;
    }
    const hit = this.under(...m),
      spot = c.ground(...m, innerWidth, innerHeight, () => 0);
    if (hit?.squad) st.hover = hit.squad.id;
    const side = this.inWay(hit, spot) ? null : this.sideAt(spot);
    if (st.wheel) st.wheel.over = side;
    if (side !== null) {
      this.el.style.cursor = 'pointer';
      T.tip(m, 'Face this way');
      this.foresee(null);
      return;
    }
    const any = this.chosen().length;
    if (any && spot && !(hit?.squad?.side === this.you)) {
      const a = this.meaning(hit, spot);
      this.el.style.cursor =
        a.verb === 'attack' ? 'crosshair' : a.verb === 'march' ? 'default' : 'pointer';
      this.label(a, m);
      this.said = { a, at: m, t: performance.now() };
      if (hit || this.w.board.tileAt(...spot)) hover = a;
    } else {
      this.el.style.cursor = hit ? 'pointer' : 'default';
      if (hit?.squad) {
        const s = hit.squad,
          own = s.side === this.you;
        T.tip(
          m,
          s.u.name + (s.rank ? ' ' + '★'.repeat(s.rank) : ''),
          own
            ? s.mode === 'rout'
              ? 'Running away'
              : s.mending
                ? 'Recovering near home'
                : 'Drag to move, click to select'
            : s.u.text,
        );
      } else if (hit?.village)
        T.tip(
          m,
          hit.village.owner === this.you
            ? 'Your village'
            : hit.village.owner < 0
              ? 'A village nobody holds'
              : 'Their village',
          hit.village.owner === this.you
            ? hit.village.build || !this.g.has('shops')
              ? ''
              : 'Click to build something'
            : 'Stand a squad here to take it',
        );
      else if (hit?.castle)
        T.tip(
          m,
          hit.castle.side === this.you ? 'Your castle' : 'Their castle',
          `${Math.max(0, Math.ceil((hit.castle.hp / hit.castle.max) * 100))}% standing`,
        );
      else T.tip(null);
    }
    this.foresee(hover);
  }
}
