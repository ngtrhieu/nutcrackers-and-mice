// Squad cards: a hand of cards along the bottom edge, one for each squad you own, half in sight.
// Tap one to choose it, or keep the finger down: they come up in a fan, slide to the one you want, and let go. Slide out of
// the hand and they go down again. A tap beside the cards lets go of everybody. With a mouse, pointing is enough to bring them up.
import { svg, type IconKey } from './icons.ts';
import { $ } from './page.ts';
import { shaken } from '../sim/morale.ts';
import type { Game } from '../app/game.ts';
import type { Squad } from '../sim/types.ts';

interface Card {
  b: HTMLButtonElement;
  bar: HTMLElement;
  n: HTMLElement;
  mark: HTMLElement;
  said: string;
}
const TWICE = 380, // milliseconds for a double click
  RISE = 80, // only after this do the cards come up, so that they don't jump at every tap
  STILL = 9, // pixels a finger may slip and still be tapping
  FREE = 50; // room at the right end that no card takes, to tap for letting go

interface Hold {
  pointer: number;
  at: [number, number];
  moved: boolean;
}

export class SquadCards {
  g: Game;
  box: HTMLElement;
  clear: HTMLButtonElement;
  who: HTMLElement;
  cards: Map<number, Card>;
  last: { id: number; t: number };
  /** The finger or button that is down on the hand. */
  hold: Hold | null;
  /** The cards are up. */
  up: boolean;
  /** The squad whose card is magnified, or 0. */
  focus: number;
  rise: ReturnType<typeof setTimeout> | undefined;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#roster');
    this.clear = $<HTMLButtonElement>('#clear');
    this.who = $('#who');
    this.cards = new Map();
    this.last = { id: 0, t: 0 };
    this.hold = null;
    this.up = false;
    this.focus = 0;
    this.clear.addEventListener('click', () => {
      this.clear.blur();
      this.letGo();
    });
    const on = (type: 'down' | 'move' | 'up' | 'cancel' | 'leave', f: (e: PointerEvent) => void) =>
      this.box.addEventListener(`pointer${type}`, f);
    on('down', (e) => this.down(e));
    on('move', (e) => this.move(e));
    on('up', (e) => this.release(e));
    on('cancel', (e) => e.pointerId === this.hold?.pointer && this.lower());
    on('leave', () => !this.hold && this.lower());
    this.box.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.lower());
  }
  /** A squad is being held by its card: time may slow. */
  get held() {
    return !!this.hold && this.up;
  }

  // ---------- fingers and the mouse ----------
  down(e: PointerEvent) {
    if (this.hold || e.button !== 0 || !this.g.playing) return;
    this.box.setPointerCapture(e.pointerId);
    this.hold = {
      pointer: e.pointerId,
      at: [e.clientX, e.clientY],
      moved: false,
    };
    if (e.pointerType === 'mouse') this.point(e);
    else {
      const { clientX, clientY } = e;
      this.rise = setTimeout(() => this.point({ clientX, clientY }), RISE);
    }
  }
  move(e: PointerEvent) {
    const H = this.hold;
    if (!H) {
      if (e.pointerType === 'mouse' && this.g.playing) this.point(e);
      return;
    }
    if (e.pointerId !== H.pointer) return;
    if (Math.hypot(e.clientX - H.at[0], e.clientY - H.at[1]) > STILL) H.moved = true;
    if (!H.moved && !this.up) return; // the timer brings them up
    clearTimeout(this.rise);
    this.point(e);
  }
  release(e: PointerEvent) {
    const H = this.hold;
    if (!H || e.pointerId !== H.pointer) return;
    const mouse = e.pointerType === 'mouse';
    clearTimeout(this.rise);
    this.hold = null;
    this.point(e, !H.moved);
    if (this.focus) this.pick(this.focus, e.timeStamp);
    else if (!H.moved) this.letGo();
    if (!mouse) this.lower();
  }
  /** Brings up the card at this place, or puts them all down if it is outside the hand. `exact`: only if it is really on one. */
  point({ clientX: x, clientY: y }: { clientX: number; clientY: number }, exact = false) {
    const r = this.box.getBoundingClientRect(),
      { ids, w, h, step, first } = this.spread();
    if (y < r.bottom - h * 1.5 || x < r.left - 30 || x > r.right + 30) {
      if (this.up) this.lay(false, 0);
      return;
    }
    // Each card lies on the one before it, so what shows of a card starts at its left edge.
    const from = x - (r.left + r.width / 2 + first - w / 2),
      over = from - (ids.length - 1) * step - w,
      slack = exact ? 0 : w * 0.4,
      i = Math.min(ids.length - 1, Math.max(0, Math.floor(from / step))),
      id = ids.length && from >= -slack && over <= slack ? ids[i] : 0;
    if (id && id !== this.focus && this.hold && navigator.userActivation?.hasBeenActive)
      navigator.vibrate?.(5);
    this.lay(true, id);
  }
  lower() {
    clearTimeout(this.rise);
    this.hold = null;
    this.lay(false, 0);
  }
  letGo() {
    const { controls, audio } = this.g;
    if (controls.sel.size) audio.sound('card');
    controls.letGo();
  }

  // ---------- where the cards lie ----------
  spread() {
    const ids = [...this.cards.keys()],
      b = this.cards.get(ids[0])?.b,
      w = b?.offsetWidth ?? 1,
      h = b?.offsetHeight ?? 1,
      room = this.box.clientWidth - FREE - w,
      step = Math.max(1, Math.min(w * 0.94, room / Math.max(1, ids.length - 1)));
    // `first` is the middle of the first card, counted from the middle of the strip.
    return { ids, w, h, step, first: -FREE / 2 - ((ids.length - 1) / 2) * step };
  }
  lay(up: boolean, focus: number) {
    this.up = up;
    this.focus = focus;
    document.body.classList.toggle('fan', up);
    const { ids, w, h, step, first } = this.spread(),
      peek = this.box.clientHeight - 6,
      middle = (ids.length - 1) / 2,
      at = ids.indexOf(focus),
      lean = Math.min(3, 26 / Math.max(1, ids.length));
    ids.forEach((id, i) => {
      const { b } = this.cards.get(id)!,
        on = this.g.controls.sel.has(id),
        from = i - middle,
        d = at < 0 ? 0 : i - at;
      let x = first + i * step,
        y = h - peek - (on ? 9 : 0),
        turn = 0,
        scale = 1;
      if (up) {
        // A fan, open around the magnified card.
        y = -12 + Math.abs(from) ** 1.6 * lean * 0.5 - (on ? 9 : 0);
        turn = from * lean;
        if (d) x += (Math.sign(d) * w * 0.3) / Math.abs(d);
        else if (at >= 0) {
          y = -26;
          turn = 0;
          scale = 1.35;
        }
      }
      b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turn.toFixed(1)}deg) scale(${scale})`;
      // The icon and the number stay in the part that the next card leaves in sight.
      const whole = i === ids.length - 1 || (up && !d);
      b.style.setProperty('--seen', `${(whole ? w : Math.min(w, step)).toFixed(1)}px`);
      b.style.zIndex = String(up && !d && at >= 0 ? 50 : i + 1);
    });
    const s = this.g.world.byId.get(focus);
    this.who.hidden = !s;
    if (!s) return;
    this.who.textContent = this.cards.get(focus)!.b.getAttribute('aria-label');
    const r = this.box.getBoundingClientRect(),
      half = this.who.offsetWidth / 2 + 8,
      x = r.left + r.width / 2 + first + at * step;
    this.who.style.left = `${Math.min(innerWidth - half, Math.max(half, x)) - r.left}px`;
    this.who.style.bottom = `${26 + h * 1.35 + 8}px`;
  }
  open() {
    for (const c of this.cards.values()) c.b.remove();
    this.cards.clear();
    this.lower();
    this.draw();
  }
  /** `now` is when the finger came up, not when the page got round to it. */
  pick(id: number, now = performance.now()) {
    const { controls: C, audio, world } = this.g,
      s = world.byId.get(id),
      twice = this.last.id === id && now - this.last.t < TWICE;
    this.last = { id: twice ? 0 : id, t: now };
    if (!s || !this.g.playing) return;
    if (twice) {
      C.choose(s);
      this.g.cam.go({ x: s.x, z: s.z });
    } else if (C.sel.has(id)) C.letGo();
    else C.choose(s);
    audio.sound('pick');
  }
  make(s: Squad): Card {
    const b = document.createElement('button');
    b.className = 'squad';
    b.dataset.squad = String(s.id);
    b.innerHTML = `<canvas width="150" height="200"></canvas><span class="kind">${svg(s.type)}</span><span class="mark"></span><i></i><span class="line"><b></b></span>`;
    // The figure stands beside its flag. Its backdrop goes on behind the flag.
    const f = this.g.faces[s.type + s.side],
      ctx = b.querySelector('canvas')!.getContext('2d')!;
    ctx.drawImage(f, 0, 0, 6, f.height, 0, 0, 40, 200);
    ctx.drawImage(f, 18, 0, (200 * f.width) / f.height, 200);
    // Pointers are followed by the whole hand. This is for the keyboard.
    b.addEventListener('click', (e) => e.detail === 0 && this.pick(s.id));
    this.box.insertBefore(b, this.clear);
    const q = (p: string) => b.querySelector<HTMLElement>(p)!;
    return { b, bar: q('.line b'), n: q('i'), mark: q('.mark'), said: '' };
  }
  /** Ten times a second, and at once when a card is tapped. */
  draw() {
    const { controls, world: w, you } = this.g,
      sel = controls.sel;
    this.clear.hidden = !sel.size;
    let moved = false;
    const seen = new Set<number>();
    for (const s of w.mine(you)) {
      seen.add(s.id);
      let c = this.cards.get(s.id);
      if (!c) {
        this.cards.set(s.id, (c = this.make(s)));
        moved = true;
      }
      const one = s.u.figures === 1,
        left = s.health / s.u.health,
        n = this.g.stage.troops.count(s),
        count = one ? `${Math.ceil(left * 100)}%` : String(n),
        fight = s.mode === 'fight' || s.mode === 'shoot' || s.mode === 'leave',
        worried = shaken(s),
        [mark, doing]: [IconKey | '', string] =
          s.mode === 'rout'
            ? ['flag', s.lost ? 'gone for good' : 'running away']
            : worried
              ? ['fear', 'losing heart']
              : s.mode === 'shoot'
                ? ['shot', 'shooting']
                : fight
                  ? ['guard', 'fighting']
                  : s.mode === 'form'
                    ? ['', 'changing formation']
                    : s.order
                      ? ['', 'on the way']
                      : ['', 'waiting'],
        on = sel.has(s.id),
        said = [this.box.clientWidth, count, left.toFixed(2), s.cap, mark, doing, on].join();
      if (said === c.said) continue;
      c.said = said;
      moved = true;
      c.bar.style.width = `${left * 100}%`;
      c.bar.parentElement!.style.setProperty('--cap', `${s.cap * 100}%`);
      c.bar.className = left > 0.5 ? '' : left > 0.25 ? 'low' : 'last';
      c.n.textContent = one ? '' : count; // his bar says it all
      c.mark.innerHTML = mark ? svg(mark) : '';
      c.b.className = `squad ${on ? 'on' : ''} ${s.mode === 'rout' ? 'rout' : worried ? 'worried' : fight ? 'fight' : ''}`;
      c.b.setAttribute('aria-pressed', String(on));
      c.b.setAttribute(
        'aria-label',
        `${s.u.name}, ${one ? count : `${count} of ${s.u.figures}`}, ${doing}`,
      );
    }
    for (const [id, c] of this.cards)
      if (!seen.has(id)) {
        c.b.remove();
        this.cards.delete(id);
        moved = true;
      }
    if (moved) this.lay(this.up, this.cards.has(this.focus) ? this.focus : 0);
  }
}
