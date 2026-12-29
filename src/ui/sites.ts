// The places that train squads: the castle, and every village with a workshop. Each has a queue of its own, and a loop for
// one kind of squad. Each queue hangs in the air above its own place on the board, and a tap on it makes the cards work
// for that place.
import { BUILDS, UNITS, named } from '../sim/units.ts';
import { svg } from './icons.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Site, UnitKey } from '../sim/types.ts';

/** How much room a queue takes below the bar along the top. */
const TALL = 62;

export class Sites {
  g: Game;
  box: HTMLElement;
  /** The one the cards work for, unless it has been lost. */
  chosen: Site | null;
  key: string;
  hand: HTMLElement;
  /** Are the cards out? They open beside the place they work for, and are away otherwise. */
  out: boolean;
  /** How high a queue may hang: just below the bar along the top. */
  top: number;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#sites');
    this.chosen = null;
    this.key = '';
    this.hand = $('#hand');
    this.out = false;
    this.top = 0;
  }
  open() {
    this.chosen = null;
    this.key = '';
    this.show(!!this.g.chapter); // the lessons point at the cards
    this.draw();
  }
  show(out: boolean) {
    this.out = out;
    document.body.classList.toggle('training', out);
  }
  list() {
    return this.g.world.sites(this.g.you);
  }
  now(): Site {
    const l = this.list();
    return this.chosen && l.includes(this.chosen) ? this.chosen : l[0];
  }
  /** Makes the cards work for this place. False if they do already, or if it trains nobody. */
  choose(site: Site) {
    if (this.now() === site || !this.list().includes(site)) return false;
    this.chosen = site;
    this.show(true);
    this.g.audio.sound('pick');
    this.g.hud.refresh();
    return true;
  }
  /** From a number key. Once more goes there. */
  pick(i: number) {
    const site = this.list()[i];
    if (site && !this.choose(site)) this.g.cam.go({ x: site.x, z: site.z });
  }
  name(site: Site) {
    if (site.castle) return 'Castle';
    const l = this.list().filter((s) => !s.castle),
      n = named(BUILDS.workshop.name, this.g.you);
    return l.length > 1 ? `${n} ${l.indexOf(site) + 1}` : n;
  }
  draw() {
    const bar = $('#tools');
    this.top = bar.offsetTop + bar.offsetHeight + TALL;
    const l = this.list(),
      now = this.now(),
      many = l.length > 1;
    // Made again only when something other than the time left has changed, or a tap could fall between two.
    const key = l
      .map((s) => [s.x, s.z, s === now, s.loop, ...s.queue.map((q) => q.type)].join())
      .join('|');
    if (key !== this.key) {
      this.key = key;
      this.box.replaceChildren(...l.map((s) => this.sign(s, many && s === now)));
    }
    l.forEach((s, i) => {
      const q = s.queue[0],
        el = this.box.children[i] as HTMLElement;
      el.style.setProperty('--k', String(q ? 1 - q.left / q.time : 0));
    });
  }
  /** What one place is making: a portrait in a ring that fills, and what waits behind it. */
  sign(s: Site, on: boolean) {
    const b = document.createElement('button'),
      [job, ...rest] = s.queue.map((q) => q.type),
      runs: { type: UnitKey; n: number }[] = [];
    for (const type of rest) {
      const last = runs.at(-1);
      if (last?.type === type) last.n++;
      else runs.push({ type, n: 1 });
    }
    const front = job ?? s.loop;
    b.className = `site${on ? ' on' : ''}${job ? '' : ' idle'}`;
    b.hidden = !this.g.has('cards');
    b.setAttribute(
      'aria-label',
      `${this.name(s)}: ${s.queue.map((q) => UNITS[this.g.you][q.type].name).join(', ') || 'idle'}`,
    );
    b.innerHTML = `<span class="dial"></span>${s.loop ? `<em>${svg('loop')}</em>` : ''}${runs.map((r) => `<span class="next">${svg(r.type)}${r.n > 1 ? `<i>${r.n}</i>` : ''}</span>`).join('')}`;
    const dial = b.querySelector('.dial')!;
    if (front) dial.append(this.face(front));
    else dial.innerHTML = svg(s.castle ? 'tower' : 'workshop');
    b.addEventListener('click', () => {
      b.blur();
      this.g.hud.closeTown();
      if (!this.choose(s)) this.show(!this.out);
    });
    return b;
  }
  face(type: UnitKey) {
    const c = document.createElement('canvas');
    c.width = 120;
    c.height = 120;
    c.getContext('2d')!.drawImage(
      this.g.faces[type + this.g.you],
      62,
      58,
      122,
      122,
      0,
      0,
      120,
      120,
    );
    return c;
  }
  /** Is this place in view, and not behind the bar? */
  seen(s: Site) {
    const p = this.at(s, 0.6);
    return !!p && p[0] > 0 && p[0] < innerWidth && p[1] > this.top - TALL && p[1] < innerHeight;
  }
  at(s: Site, up: number) {
    const y = this.g.world.board.height(s.x, s.z) + up;
    return this.g.cam.screen(s.x, y, s.z, innerWidth, innerHeight);
  }
  /** Every frame, as the view moves under them. */
  place() {
    if (this.out) {
      // To the right of the building, or to the left when there is no room.
      const p = this.at(this.now(), 0.8),
        w = this.hand.offsetWidth,
        h = this.hand.offsetHeight,
        gap = this.now().castle ? 62 : 48;
      if (p) {
        const x = p[0] + gap + w > innerWidth - 8 ? p[0] - gap - w : p[0] + gap,
          y = Math.min(p[1] - h / 2, innerHeight - 74 - h);
        this.hand.style.transform = `translate(${Math.max(8, Math.min(x, innerWidth - w - 8))}px, ${Math.max(y, this.top - TALL + 6)}px)`;
      }
    }
    this.list().forEach((s, i) => {
      const el = this.box.children[i] as HTMLElement | undefined,
        p = this.at(s, s.castle ? 3.6 : 2.3);
      if (!el) return;
      el.style.visibility = p && this.seen(s) ? '' : 'hidden';
      // Near the top edge it stays below the bar, where it can be read and tapped.
      if (p)
        el.style.transform = `translate(${p[0]}px, ${Math.max(p[1], this.top)}px) translate(-50%, -100%)`;
    });
  }
}
