// The places that train squads: the castle, and every village with a workshop. Each has a queue of its own, and a loop for
// one kind of squad. A sign above each on the board shows what it is making, how far that is, and how many more wait.
// A tap on it, or on the building, puts its panel in place of the squad cards: what can be trained there, and the queue.
import { BUILDS, RULES, UNITS, named } from '../sim/units.ts';
import { svg } from './icons.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Job, Site } from '../sim/types.ts';

/** How much room a queue takes below the bar along the top. */
const TALL = 62;

export class Sites {
  g: Game;
  box: HTMLElement;
  /** The one the cards work for, unless it has been lost. */
  chosen: Site | null;
  key: string;
  hand: HTMLElement;
  /** Is the panel open? It takes the place of the squad cards along the bottom edge. */
  out: boolean;
  /** The queue in the panel, and what it was drawn from. */
  row: HTMLElement;
  close: HTMLButtonElement;
  flag: HTMLButtonElement;
  jobs: Job[];
  rowKey: string;
  /** How high a queue may hang: just below the bar along the top. */
  top: number;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#sites');
    this.chosen = null;
    this.key = '';
    this.hand = $('#hand');
    this.out = false;
    this.row = document.createElement('div');
    this.row.className = 'jobs';
    this.jobs = [];
    this.rowKey = '';
    this.close = document.createElement('button');
    this.close.className = 'close';
    this.close.textContent = '✕';
    this.close.setAttribute('aria-label', 'Back to the squads');
    this.close.addEventListener('click', () => {
      this.close.blur();
      this.show(false);
    });
    this.flag = document.createElement('button');
    this.flag.className = 'gather';
    this.flag.innerHTML = svg('flag');
    this.flag.setAttribute('aria-label', 'Choose where new squads gather');
    this.flag.addEventListener('click', () => {
      this.flag.blur();
      const site = this.now();
      this.show(false);
      this.g.controls.gather(site);
    });
    this.top = 0;
  }
  open() {
    this.chosen = null;
    this.key = '';
    this.rowKey = '';
    this.hand.append(this.row, this.close);
    this.show(false);
  }
  show(out: boolean) {
    this.out = out;
    if (out) this.g.controls.sel.clear(); // a squad or a building, never both
    document.body.classList.toggle('training', out);
    this.draw();
  }
  list() {
    return this.g.world.sites(this.g.you);
  }
  now(): Site {
    const l = this.list();
    return this.chosen && l.includes(this.chosen) ? this.chosen : l[0];
  }
  /** A tap on the building. False if there is nothing here to open: it trains nobody, or its panel is open already. */
  tap(site: Site) {
    if (this.choose(site)) return true;
    if (this.out || !this.list().includes(site)) return false;
    this.show(true);
    return true;
  }
  /** Opens the panel for this place. False if it is the chosen one already, or if it trains nobody. */
  choose(site: Site) {
    if (this.now() === site || !this.list().includes(site)) return false;
    this.chosen = site;
    this.show(true);
    this.g.audio.sound('pick');
    this.g.hud.refresh();
    return true;
  }
  /** From a number key. */
  pick(i: number) {
    const site = this.list()[i];
    if (!site) return;
    if (!this.seen(site)) this.g.cam.go({ x: site.x, z: site.z });
    this.tap(site);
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
      { out } = this;
    // Made again only when something other than the time left has changed, or a tap could fall between two.
    const key = `${this.g.has('cards')}|${l
      .map((s) => [s.x, s.z, out && s === now, s.loop, s.queue[0]?.type, s.queue.length].join())
      .join('|')}`;
    if (key !== this.key) {
      this.key = key;
      this.box.replaceChildren(...l.map((s) => this.sign(s, this.out && s === now)));
    }
    l.forEach((s, i) => {
      const q = s.queue[0],
        el = this.box.children[i] as HTMLElement;
      el.style.setProperty('--k', String(q ? 1 - q.left / q.time : 0));
    });
    this.line(now);
  }
  /** The queue of the open place. A tap on a squad in it takes it out again. */
  line(site: Site) {
    const { jobs, row } = this,
      q = site.queue,
      key = `${site.x},${site.z}`;
    // By the squads themselves: the next one may be of the same kind, and a tap has to find the one it was meant for.
    if (key !== this.rowKey || jobs.length !== q.length || q.some((job, i) => job !== jobs[i])) {
      this.rowKey = key;
      this.jobs = [...q];
      row.dataset.title = `Queue ${q.length}/${RULES.queue}`;
      row.replaceChildren(
        ...Array.from({ length: RULES.queue }, (_, i) => {
          const job = q[i],
            b = document.createElement('button');
          b.className = 'job';
          b.disabled = !job;
          if (!job) {
            b.textContent = String(i + 1);
            return b;
          }
          b.setAttribute('aria-label', `Cancel ${UNITS[this.g.you][job.type].name}`);
          b.innerHTML = `<span>${svg(job.type)}</span><i>✕</i>`;
          b.addEventListener('click', () => this.g.orders.cancel(site, job));
          return b;
        }),
        this.flag,
      );
    }
    row.style.setProperty('--k', String(q[0] ? 1 - q[0].left / q[0].time : 0));
  }
  /** What one place is making: its picture in a ring that fills, and how many more wait behind it. */
  sign(s: Site, on: boolean) {
    const b = document.createElement('button'),
      job = s.queue[0]?.type,
      more = s.queue.length - 1,
      front = job ?? s.loop;
    b.className = `site${on ? ' on' : ''}${job ? '' : ' idle'}`;
    b.hidden = !this.g.has('cards');
    b.setAttribute(
      'aria-label',
      `${this.name(s)}: ${job ? `${UNITS[this.g.you][job].name}${more ? ` and ${more} more` : ''}` : 'idle'}`,
    );
    b.innerHTML = `<span class="dial">${front ? `<span>${svg(front)}</span>` : svg(s.castle ? 'tower' : 'workshop')}</span>${s.loop ? `<em>${svg('loop')}</em>` : ''}${more > 0 ? `<b class="more">+${more}</b>` : ''}`;
    b.addEventListener('click', () => {
      b.blur();
      this.g.hud.closeTown();
      if (!this.tap(s)) this.show(false);
    });
    return b;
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
    this.list().forEach((s, i) => {
      const el = this.box.children[i] as HTMLElement | undefined,
        p = this.at(s, s.castle ? 3.6 : 2.3);
      if (!el) return;
      el.style.visibility = p && this.seen(s) ? '' : 'hidden';
      if (!p) return;
      // Near the top edge it stays below the bar, and moves aside so that the building can still be seen.
      const low = Math.max(0, this.top - p[1]),
        x = Math.max(30, p[0] - Math.min(46, low * 1.4));
      el.style.transform = `translate(${x}px, ${p[1] + low}px) translate(-50%, -100%)`;
    });
  }
}
