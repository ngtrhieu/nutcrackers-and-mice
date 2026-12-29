// Squad cards (option 4 of the prototype): a strip along the bottom edge with a card for each squad you own.
import { svg, type IconKey } from './icons.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Squad } from '../sim/types.ts';

interface Card {
  b: HTMLButtonElement;
  bar: HTMLElement;
  n: HTMLElement;
  stars: HTMLElement;
  mark: HTMLElement;
  said: string;
}
const TWICE = 380; // milliseconds for a double tap

export class SquadCards {
  g: Game;
  box: HTMLElement;
  clear: HTMLButtonElement;
  cards: Map<number, Card>;
  last: { id: number; t: number };
  /** A finger or a button is down on a card. */
  held: boolean;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#roster');
    this.clear = $<HTMLButtonElement>('#clear');
    this.cards = new Map();
    this.last = { id: 0, t: 0 };
    this.held = false;
    for (const up of ['pointerup', 'pointercancel', 'blur'])
      addEventListener(up, () => (this.held = false));
    this.clear.addEventListener('click', () => {
      this.clear.blur();
      game.controls.sel.clear();
      game.audio.sound('card');
      this.draw();
    });
  }
  open() {
    for (const c of this.cards.values()) c.b.remove();
    this.cards.clear();
    this.draw();
  }
  /** `now` is when the finger came up, not when the page got round to it: a slow frame can't break up a double tap. */
  tap(id: number, now = performance.now()) {
    const { controls: C, orders, world } = this.g,
      s = world.byId.get(id),
      twice = this.last.id === id && now - this.last.t < TWICE;
    this.last = { id: twice ? 0 : id, t: now };
    if (!s || !this.g.playing) return;
    C.home = null;
    C.wheel = null;
    if (twice) {
      C.sel.add(id);
      this.g.cam.go({ x: s.x, z: s.z });
    } else C.toggle(s);
    orders.say('pick', s);
    this.draw();
  }
  make(s: Squad): Card {
    const b = document.createElement('button');
    b.className = 'squad';
    b.dataset.squad = String(s.id);
    b.innerHTML = `<canvas width="120" height="120"></canvas><span class="kind">${svg(s.type)}</span><span class="stars"></span><span class="mark"></span><i></i><span class="line"><b></b></span>`;
    // The upper part of the picture on the card that trains them.
    const f = this.g.faces[s.type + s.side];
    b.querySelector('canvas')!
      .getContext('2d')!
      .drawImage(f, 0, f.height * 0.05, f.width, f.width, 0, 0, 120, 120);
    b.addEventListener('click', (e) => {
      b.blur();
      this.tap(s.id, e.timeStamp);
    });
    b.addEventListener('pointerdown', () => (this.held = true));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    this.box.insertBefore(b, this.clear);
    const q = (p: string) => b.querySelector<HTMLElement>(p)!;
    return { b, bar: q('.line b'), n: q('i'), stars: q('.stars'), mark: q('.mark'), said: '' };
  }
  /** Ten times a second, and at once when a card is tapped. */
  draw() {
    const { controls, world: w, you, tries } = this.g,
      sel = controls.sel;
    this.clear.hidden = !sel.size || !(tries.cards || tries.add);
    this.clear.querySelector('b')!.textContent = String(sel.size);
    if (!tries.cards) return;
    const seen = new Set<number>();
    for (const s of w.mine(you)) {
      seen.add(s.id);
      let c = this.cards.get(s.id);
      if (!c) this.cards.set(s.id, (c = this.make(s)));
      const one = s.type === 'hero',
        left = one ? s.figs[0].hp / s.u.hp : s.figs.length / s.u.n,
        count = one ? `${Math.ceil(left * 100)}%` : String(s.figs.length),
        fight = s.mode === 'fight' || s.mode === 'shoot',
        [mark, doing]: [IconKey | '', string] =
          s.mode === 'rout'
            ? ['flag', 'running away']
            : fight
              ? ['guard', 'fighting']
              : s.mending
                ? ['house', 'recovering']
                : s.hold
                  ? ['halt', 'holding']
                  : s.order
                    ? ['', 'on the way']
                    : ['', 'waiting'],
        on = sel.has(s.id),
        said = [count, left.toFixed(2), s.rank, mark, doing, on].join();
      if (said === c.said) continue;
      c.said = said;
      c.bar.style.width = `${left * 100}%`;
      c.bar.className = left > 0.5 ? '' : left > 0.25 ? 'low' : 'last';
      c.n.textContent = count;
      c.stars.textContent = '★'.repeat(s.rank);
      c.mark.innerHTML = mark ? svg(mark) : '';
      c.b.className = `squad ${on ? 'on' : ''} ${s.mode === 'rout' ? 'rout' : fight ? 'fight' : ''}`;
      c.b.setAttribute('aria-pressed', String(on));
      c.b.setAttribute(
        'aria-label',
        `${s.u.name}, ${one ? count : `${count} of ${s.u.n}`}, ${doing}`,
      );
    }
    for (const [id, c] of this.cards)
      if (!seen.has(id)) {
        c.b.remove();
        this.cards.delete(id);
      }
    this.box.classList.toggle('many', this.cards.size > 8);
  }
}
