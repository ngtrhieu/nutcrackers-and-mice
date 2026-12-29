// The places that train squads: the castle, and every village with a workshop. Each has a queue of its own, and a loop for
// one kind of squad. Each queue hangs in the air above its own place on the board, and a tap on it makes the cards work
// for that place.
import { BUILDS, UNITS, named } from '../sim/units.ts';
import { svg } from './icons.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Site, UnitKey } from '../sim/types.ts';

export class Sites {
  g: Game;
  box: HTMLElement;
  /** The one the cards work for, unless it has been lost. */
  chosen: Site | null;
  key: string;
  /** How high a queue may hang: just below the bar along the top. */
  top: number;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#sites');
    this.chosen = null;
    this.key = '';
    this.top = 0;
  }
  open() {
    this.chosen = null;
    this.key = '';
    this.draw();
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
    this.g.audio.sound('pick');
    this.g.hud.note(`${this.name(site)}: the cards train squads here now`);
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
    this.top = bar.offsetTop + bar.offsetHeight + 36;
    const l = this.list(),
      now = this.now(),
      many = l.length > 1;
    // Made again only when something other than the time left has changed, or a tap could fall between two.
    const key = l
      .map((s) => [s.x, s.z, s === now, s.loop, ...s.queue.map((q) => q.type)].join())
      .join('|');
    if (key !== this.key) {
      this.key = key;
      this.box.replaceChildren(...l.map((s) => this.sign(s, many && s === now, many)));
    }
    l.forEach((s, i) => {
      const q = s.queue[0],
        line = this.box.children[i].querySelector<HTMLElement>('.line b')!;
      line.style.width = `${q ? (1 - q.left / q.time) * 100 : 0}%`;
    });
  }
  /** What one place is making, in order. Several of a kind in a row are one picture and a number. */
  sign(s: Site, on: boolean, many: boolean) {
    const b = document.createElement('button'),
      runs: { type: UnitKey; n: number }[] = [];
    for (const { type } of s.queue) {
      const last = runs.at(-1);
      if (last?.type === type) last.n++;
      else runs.push({ type, n: 1 });
    }
    const says = runs.map((r) => `${r.n} ${UNITS[this.g.you][r.type].plural}`).join(', ');
    b.className = `site${on ? ' on' : ''}`;
    // A castle on its own with nothing to do has nothing to say.
    b.hidden = !many && !runs.length && !s.loop;
    b.setAttribute('aria-label', `${this.name(s)}: ${says || 'idle'}`);
    b.innerHTML = `${runs.map((r) => `<span>${svg(r.type)}${r.n > 1 ? `<i>${r.n}</i>` : ''}</span>`).join('') || (s.loop ? svg(s.loop) : svg(s.castle ? 'tower' : 'workshop'))}${s.loop ? `<em>${svg('loop')}</em>` : ''}<span class="line"><b></b></span>`;
    b.addEventListener('click', () => {
      b.blur();
      if (!this.choose(s) && !s.castle) this.g.hud.openTown(s);
    });
    return b;
  }
  /** Is this place in view, and not behind the bar? */
  seen(s: Site) {
    const p = this.at(s, 0.6);
    return !!p && p[0] > 0 && p[0] < innerWidth && p[1] > this.top - 36 && p[1] < innerHeight;
  }
  at(s: Site, up: number) {
    const y = this.g.world.board.height(s.x, s.z) + up;
    return this.g.cam.screen(s.x, y, s.z, innerWidth, innerHeight);
  }
  /** Every frame, as the view moves under them. */
  place() {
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
