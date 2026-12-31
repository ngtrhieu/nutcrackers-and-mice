// How a hand on a mouse, a trackpad or a phone becomes an order. One squad at a time. The rules, in order of importance:
//   1. Touching your own squad, or its flag, selects it and only it. Dragging it moves it, as you would a piece on a board.
//      Hook the end of the drag round to say which way it should face.
//   2. With a squad selected, a tap (or a right-click) does the obvious thing: go there, or attack.
//   3. Dragging the ground slides the view. Two fingers slide, zoom and turn it at once; so does the right button, which turns.
// The buttons at the right edge are in pad.ts.
import { MIDDLE, cellAt, facing, height, nearest, turnTo } from '../sim/map.ts';
import { BONUS } from '../sim/units.ts';
import type { Game } from '../app/game.ts';
import type { Cell, Facing, Form, Point, Squad } from '../sim/types.ts';
import type { SoundName } from '../audio/audio.ts';

type Pixel = [x: number, y: number];
/** What letting go would do. */
export interface Aim {
  verb: 'go' | 'attack';
  cell: Cell;
  dir: Facing | null;
  target: number;
}
/** A button or finger that is down. */
interface Press {
  at: Pixel;
  last: Pixel;
  hit: Squad | null;
  moved: boolean;
  /** The right button: a click is an order, a drag turns the view. */
  right: boolean;
  kind: 'pan' | 'order' | 'piece';
  aim?: Aim | null;
  /** Follows the finger as if on a short rope. The way the rope lies is the way the squad will face. */
  rope: Point;
  /** Where on the snow it began. */
  from: Point;
}

const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  /** How far two fingers have to twist before the view turns. Nobody pinches quite straight. */
  TWIST = 0.17,
  ROPE = 2.4, // as long as this, on the ground
  HOOK = 0.7; // the end of a drag has to bend this far from the way there to count
export const FORM_KEYS: Record<string, Form> = {
  KeyZ: 'compact',
  KeyX: 'line',
  KeyC: 'scattered',
};

export class Controls {
  g: Game;
  el: HTMLCanvasElement;
  /** The squad the player has chosen, by id: one or none. The stage draws it. */
  sel: Set<number>;
  keys: Set<string>;
  mouse: Pixel | null;
  press: Press | null;
  touches: Map<number, Pixel>;
  /** Two fingers: how far apart, which way the line between them lies, the point between them, the place on the snow they took hold of, how far they
   * have twisted, and whether that turns the view by now. */
  pinch?: {
    d: number;
    a: number;
    m: Pixel;
    at: Point | null;
    twist: number;
    turns: boolean;
  } | null;
  touch: boolean;
  /** Where the flag of the squad in the player's hand flies, and what it would do there. */
  carried: { s: Squad; at: Pixel; does: 'go' | 'attack' | 'no' } | null;

  constructor(game: Game, el: HTMLCanvasElement) {
    this.g = game;
    this.el = el;
    this.sel = game.stage.select;
    this.keys = new Set();
    this.mouse = null;
    this.press = null;
    this.touches = new Map();
    this.carried = null;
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
        this.g.cam.zoom(k, k < 1 ? this.spot([e.clientX, e.clientY]) : null);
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
  /** The squad that is selected, if any. */
  chosen(): Squad | null {
    for (const id of this.sel) {
      const s = this.w.byId.get(id);
      if (s) return s;
      this.sel.delete(id);
    }
    return null;
  }
  spot([x, y]: Pixel) {
    return this.g.cam.ground(x, y, innerWidth, innerHeight, height);
  }
  sound(name: SoundName) {
    this.g.audio.sound(name);
  }

  /** The squad under the finger: flags first, then figures, generously. */
  under(x: number, y: number): Squad | null {
    const { cam, hud, stage } = this.g,
      slack = this.touch ? 13 : 7;
    let best: Squad | null = null,
      bd = this.touch ? 26 : 18;
    for (const s of this.w.squads) {
      const b = hud.badges.get(s.id);
      if (!b) continue;
      const d = Math.max(Math.abs(x - b[0]) - hud.flagSize, Math.abs(y - b[1]) - hud.flagSize, 0);
      if (d < slack && d < bd) {
        bd = d;
        best = s;
      }
    }
    if (best) return best;
    for (const { s, figs } of stage.troops.by.values())
      for (const f of figs) {
        const p = cam.screen(f.x, height(f.x, f.z) + 0.3, f.z, innerWidth, innerHeight);
        if (!p) continue;
        const size = (0.35 * innerHeight) / (p[2] * 0.54),
          d = Math.max(0, far(p, [x, y]) - size * 0.6);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
    return best;
  }

  // ---------- pointers ----------
  down(e: PointerEvent) {
    this.g.wake();
    if (!this.on) return;
    this.el.setPointerCapture?.(e.pointerId);
    this.touch = e.pointerType !== 'mouse';
    const at: Pixel = [e.clientX, e.clientY];
    if (!this.touch) this.mouse = at;
    else {
      this.touches.set(e.pointerId, at);
      if (this.touches.size === 2) {
        this.press = null;
        const { d, a, m } = this.between();
        // When the view is almost level, the snow between them may be miles away. Then they hold nothing.
        const spot = this.spot(m),
          { now } = this.g.cam,
          at = spot && far(spot, [now.x, now.z]) < now.dist * 1.6 ? spot : null;
        this.pinch = { d, a, m, at, twist: 0, turns: false };
        return;
      }
      if (this.touches.size > 2) return;
    }
    const hit = this.under(...at),
      own = hit?.side === this.you && hit.mode !== 'rout';
    this.press = {
      at,
      last: at,
      hit,
      moved: false,
      right: e.button === 2,
      kind: e.button === 2 ? (this.chosen() ? 'order' : 'pan') : own && !e.button ? 'piece' : 'pan',
      rope: hit ? [hit.x, hit.z] : [0, 0],
      from: hit ? [hit.x, hit.z] : [0, 0],
    };
  }
  between(): { d: number; a: number; m: Pixel } {
    const [a, b] = [...this.touches.values()];
    return {
      d: Math.max(1, far(a, b)),
      a: Math.atan2(b[1] - a[1], b[0] - a[0]),
      m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    };
  }
  move(e: PointerEvent) {
    const at: Pixel = [e.clientX, e.clientY];
    if (e.pointerType === 'mouse') this.mouse = e.target === this.el || this.press ? at : null;
    if (!this.on) return;
    if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, at);
    const c = this.g.cam;
    if (this.pinch && this.touches.size === 2) {
      const P = this.pinch,
        { d, a, m } = this.between(),
        by = turnTo(P.a, a);
      c.zoom(P.d / d);
      P.twist += by;
      if (P.turns) c.rotate(by);
      else if (Math.abs(P.twist) > TWIST) {
        P.turns = true;
        c.rotate(P.twist - Math.sign(P.twist) * TWIST);
      }
      P.d = d;
      P.a = a;
      // What they took hold of stays between them.
      if (P.at)
        c.hold(
          [P.at[0], height(...P.at), P.at[1]],
          (m[0] / innerWidth) * 2 - 1,
          1 - (m[1] / innerHeight) * 2,
        );
      else {
        const k = this.scale();
        c.slide((P.m[0] - m[0]) * k, (P.m[1] - m[1]) * k * c.steep);
      }
      P.m = m;
      return;
    }
    const P = this.press;
    if (!P || (e.pointerType !== 'mouse' && !this.touches.has(e.pointerId))) return;
    const dx = at[0] - P.last[0],
      dy = at[1] - P.last[1];
    if (!P.moved && far(at, P.at) < (this.touch ? 11 : 7)) return;
    if (!P.moved && P.kind === 'piece' && P.hit) {
      this.choose(P.hit);
      this.sound('pick');
    }
    P.moved = true;
    P.last = at;
    if (P.right) {
      c.rotate((-dx / innerWidth) * 3.5);
      c.lower((-dy / innerHeight) * 1.6);
      return;
    }
    if (P.kind === 'pan') {
      const k = this.scale();
      c.slide(-dx * k, -dy * k * c.steep);
      c.now.x = c.want.x;
      c.now.z = c.want.z;
    } else if (P.kind === 'piece') {
      // A slow picture gets several moves in one. Every one of them pulls the rope, or the hook at the end would be lost.
      const all = e.getCoalescedEvents?.() ?? [];
      for (const { clientX, clientY } of all.length ? all : [e]) {
        const spot = this.spot([clientX, clientY]);
        if (!spot) continue;
        const d = far(spot, P.rope);
        if (d > ROPE)
          for (const i of [0, 1]) P.rope[i] = spot[i] + ((P.rope[i] - spot[i]) * ROPE) / d;
      }
    }
  }
  up(e: PointerEvent) {
    // A quick drag may end before its first move has been heard of.
    if (this.press && !this.pinch) this.move(e);
    const known = this.touches.delete(e.pointerId);
    if (this.pinch) {
      if (this.touches.size < 2) this.pinch = null;
      this.press = null;
      return;
    }
    const P = this.press;
    if (!P || !this.on || (e.pointerType !== 'mouse' && !known)) return;
    const at: Pixel = [e.clientX, e.clientY],
      s = this.chosen(),
      aim = P.kind === 'piece' && P.moved ? this.aimAt(P, at) : null;
    this.press = null;
    this.g.stage.aim = this.carried = null;
    if (P.kind === 'piece') {
      if (P.moved) s && this.command(s, aim);
      else this.click(P.hit);
    } else if (P.kind === 'order' || (this.touch && !P.moved && s)) {
      if (s && !P.moved) this.command(s, this.meaning(P.hit, this.spot(at)));
    } else if (!P.moved) this.click(P.hit);
  }
  drop(e: PointerEvent) {
    this.touches.delete(e.pointerId);
    this.press = null;
    this.pinch = null;
    this.g.stage.aim = this.carried = null;
  }
  scale() {
    return (this.g.cam.now.dist * 0.54) / innerHeight;
  }

  /** Selects this squad and lets go of any other. */
  choose(s: Squad) {
    this.sel.clear();
    this.sel.add(s.id);
    this.g.hud.squads.draw();
    this.g.hud.drawForms();
  }
  letGo() {
    this.sel.clear();
    this.g.hud.squads.draw();
    this.g.hud.drawForms();
  }
  click(s: Squad | null) {
    if (s?.side === this.you) {
      if (this.sel.has(s.id)) this.letGo();
      else this.choose(s);
      this.sound('pick');
    } else if (!this.touch) this.letGo();
  }

  // ---------- what would happen here? ----------
  meaning(hit: Squad | null, spot: Point | null, dir: Facing | null = null): Aim | null {
    if (hit && hit.side !== this.you)
      return { verb: 'attack', target: hit.id, cell: hit.cell, dir: null };
    if (!spot) return null;
    // A little beside the map is still meant for the hex at its edge.
    const cell = cellAt(...spot) >= 0 ? cellAt(...spot) : nearest(...spot);
    if (cellAt(...spot) < 0 && far(spot, MIDDLE[cell]) > 2.5) return null;
    return { verb: 'go', cell, dir, target: 0 };
  }
  /** Where a squad that is being dragged would go. */
  aimAt(P: Press, at: Pixel): Aim | null {
    const spot = this.spot(at);
    let dir: Facing | null = null;
    if (spot && this.w.started) {
      const [x, z] = P.rope,
        pull = Math.atan2(spot[0] - x, spot[1] - z),
        before = Math.atan2(x - P.from[0], z - P.from[1]);
      if (far(P.rope, P.from) > 1 && Math.abs(turnTo(before, pull)) > HOOK) dir = facing(pull);
    }
    const over = this.under(...at);
    return this.meaning(over === P.hit ? null : over, spot, dir);
  }
  command(s: Squad, a: Aim | null) {
    if (!a) return;
    const why = a.verb === 'attack' ? this.w.attack(s, a.target) : this.w.go(s, a.cell, a.dir);
    if (why) {
      this.g.hud.note(why);
      this.sound('no');
    } else {
      this.sound(!this.w.started ? 'take' : a.verb === 'attack' ? 'attack' : 'order');
      this.g.hud.drawForms();
    }
  }
  form(form: Form) {
    const s = this.chosen();
    if (!s) return;
    const why = this.w.change(s, form);
    if (why) this.g.hud.note(why);
    this.sound(why ? 'no' : 'take');
    this.g.hud.drawForms();
  }
  /** Where the squad is going to stand: where it was sent, or where it is. */
  bound(s: Squad): Cell {
    return s.order?.kind === 'go' ? s.order.cell : s.cell;
  }
  /** The way it will look in the end. */
  faces(s: Squad): Facing {
    return (s.order?.kind === 'go' ? s.order.dir : null) ?? s.want;
  }
  /** Turns the squad, or says which way it should look once it is there. */
  face(dir: Facing) {
    const s = this.chosen();
    if (!s) return;
    const why = this.g.hud.pad.why('face', s) || this.w.go(s, this.bound(s), dir);
    if (why) this.g.hud.note(why);
    this.sound(why ? 'no' : 'take');
    this.g.hud.drawForms();
  }
  /** Riders only: whether they pull back after a charge, to charge again. */
  cycle(again?: boolean) {
    const s = this.chosen();
    if (s?.type !== 'rider') return;
    s.cycle = again ?? !s.cycle;
    this.sound('take');
    this.g.hud.note(s.cycle ? 'Charge, pull back, charge again' : 'Charge and stay in the fight');
    this.g.hud.drawForms();
  }

  // ---------- keys ----------
  key(e: KeyboardEvent) {
    if (!this.g.world) return;
    if (e.code === 'Escape') {
      if (this.g.closeDialog() || !this.on) return;
      if (this.press) {
        this.press = null;
        this.g.stage.aim = this.carried = null;
      } else if (this.sel.size) this.letGo();
      else this.g.menus.menu();
      return;
    }
    if (!this.on || e.metaKey || e.ctrlKey) return;
    const k = e.code;
    if (/^(Arrow|Key[WASD]$|Comma$|Period$)/.test(k)) {
      e.preventDefault();
      this.keys.add(k);
      return;
    }
    if (e.repeat) return;
    const place = /^Digit([0-9])$/.exec(k);
    if (place) {
      const s = this.w.mine(this.you)[(Number(place[1]) + 9) % 10];
      if (s) this.g.hud.squads.pick(s.id);
    } else if (FORM_KEYS[k]) this.form(FORM_KEYS[k]);
    else if (k === 'KeyV') this.cycle();
    else if (k === 'KeyQ' || k === 'KeyE') {
      const s = this.chosen();
      if (s) this.face(((this.faces(s) + (k === 'KeyQ' ? 1 : 5)) % 6) as Facing);
    } else if (k === 'Space') {
      e.preventDefault();
      this.g.pause();
    } else if (k === 'Tab') {
      e.preventDefault();
      this.next(e.shiftKey);
    } else if (k === 'Enter') {
      if (this.w.started) this.g.hud.visit();
      else this.g.begin();
    } else if (k === 'KeyM') this.g.mute();
    else if (k === 'Equal' || k === 'NumpadAdd') this.g.pace(1);
    else if (k === 'Minus' || k === 'NumpadSubtract') this.g.pace(-1);
    else if (k === 'KeyP') this.g.hide();
    else if (k === 'Home' || k === 'Backspace') this.g.home();
  }
  next(back: boolean) {
    const l = this.w.mine(this.you),
      i = l.findIndex((s) => this.sel.has(s.id));
    if (!l.length) return;
    const s = l[(i + (back ? -1 : 1) + l.length) % l.length];
    this.choose(s);
    this.g.cam.go({ x: s.x, z: s.z });
  }

  /** Once a frame. */
  update(dt: number) {
    const st = this.g.stage,
      { hud, cam: c } = this.g;
    st.aim = this.carried = null;
    st.hover = 0;
    this.el.style.cursor = 'default';
    if (!this.on) {
      hud.tip(null);
      return;
    }
    const k = this.keys,
      v = c.want.dist * 0.95 * dt,
      has = (...l: string[]) => l.some((q) => k.has(q)),
      m = this.mouse;
    let dx = 0,
      dz = 0;
    if (has('KeyA', 'ArrowLeft')) dx--;
    if (has('KeyD', 'ArrowRight')) dx++;
    if (has('KeyW', 'ArrowUp')) dz--;
    if (has('KeyS', 'ArrowDown')) dz++;
    if (m && !this.touch && !this.press && document.hasFocus()) {
      const e = 5;
      if (m[0] < e) dx--;
      if (m[0] > innerWidth - e) dx++;
      if (m[1] < e) dz--;
      if (m[1] > innerHeight - e) dz++;
    }
    if (dx || dz) c.slide(dx * v, dz * v);
    const round = (has('Comma') ? 1 : 0) - (has('Period') ? 1 : 0);
    if (round) c.rotate(round * 1.6 * dt);
    st.hover = hud.squads.focus;

    if (hud.pad.held) {
      hud.tip(null);
      hud.pad.show();
      return;
    }
    const P = this.press,
      s = this.chosen();
    if (P) {
      hud.tip(null);
      if (P.kind === 'piece' && P.moved && s) {
        const aim = this.aimAt(P, P.last);
        this.foresee(s, aim);
        this.carried = {
          s,
          at: P.last,
          does: !aim ? 'no' : aim.verb === 'attack' ? 'attack' : st.aim ? 'go' : 'no',
        };
      }
      return;
    }
    if (!m || this.touch) return hud.tip(null);
    // A mouse can point at things without touching them.
    const hit = this.under(...m);
    if (hit) st.hover = hit.id;
    const aim = s && hit?.side !== this.you ? this.meaning(hit, this.spot(m)) : null;
    if (s && aim) this.foresee(s, aim);
    this.el.style.cursor = aim?.verb === 'attack' ? 'crosshair' : hit ? 'pointer' : 'default';
    if (hit) hud.tip(m, hit.u.name, hit.side === this.you ? hit.u.text : this.advice(s, hit));
    else hud.tip(null);
  }
  /** The marks on the snow for what the player is about to do. */
  foresee(s: Squad, a: Aim | null) {
    const plan = a?.verb === 'go' ? this.w.plan(s, a.cell, a.dir) : null;
    this.g.stage.aim = a && (a.target || plan) ? { id: s.id, plan, target: a.target } : null;
  }
  /** Who is good against whom. */
  advice(s: Squad | null, foe: Squad) {
    if (!s) return foe.u.text;
    const good = BONUS[s.type][foe.type] ?? 1,
      bad = BONUS[foe.type][s.type] ?? 1;
    return good > 1
      ? `Your ${s.u.plural} strike them ×${good}`
      : bad > 1
        ? `They strike your ${s.u.plural} ×${bad}`
        : foe.u.text;
  }
}
