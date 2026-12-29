// Everything printed: the hand of cards, the map, the labels at the pointer and the flags above the squads.
import { UNITS, ORDER, POWERS, BUILDS, RULES, SIDES, BONUS, named } from '../sim/units.ts';
import { HALF_W, HALF_H, R as TILE } from '../sim/board.ts';
import { ICON, svg, type IconKey } from './icons.ts';
import { SquadCards } from './squadcards.ts';
import type { Game } from '../app/game.ts';
import type {
  Building,
  BuildKey,
  Happening,
  Kind,
  Point,
  Power,
  PowerKey,
  ScreenPoint,
  Side,
  Squad,
  Unit,
  UnitKey,
  Village,
} from '../sim/types.ts';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!,
  clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`,
  clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const KEYS = ['Z', 'X', 'C', 'V', 'B', 'N'],
  MAGIC = ['R', 'T', 'G', 'Y'],
  PATHS = Object.fromEntries(Object.entries(ICON).map(([k, d]) => [k, new Path2D(d)]));
const LAND: Record<Kind, string> = {
  field: '#e6e4ee',
  forest: '#3e7660',
  hill: '#fbf7ef',
  pond: '#9fc7de',
  peak: '#8a86a0',
  village: '#f0d9b0',
  castle: '#f0d9b0',
};
const put = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s;
};
type Tone = '' | 'good' | 'bad';
interface Card {
  type: UnitKey;
  b: HTMLButtonElement;
  u: Unit;
  loop: HTMLButtonElement | null;
  line: HTMLElement;
  count: HTMLElement;
}

export class Hud {
  g: Game;
  marks: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  map: HTMLCanvasElement;
  mapCtx: CanvasRenderingContext2D;
  /** The board, drawn once; the map puts the rest on top. */
  land!: HTMLCanvasElement;
  mapping?: boolean;
  /** Where the last alert was. */
  last: Point | null;
  pulses: { x: number; z: number; t: number; kind: Tone }[];
  slow: number;
  /** The village whose menu is open. */
  town: Village | null;
  townKey?: string | null;
  chips: Map<number, { b: HTMLButtonElement; bar: HTMLElement; i: HTMLElement }>;
  cards!: Card[];
  powers?: { P: Power; b: HTMLButtonElement }[];
  tipEl: HTMLElement;
  tipKey?: string;
  /** The card whose explanation is showing. */
  over?: HTMLButtonElement | null;
  alertOff?: number;
  squads: SquadCards;
  /** Why the clock isn't running as usual, as the sign says it. */
  sign: string;
  hinted?: boolean;
  /** When a big moment last stopped the clock. */
  stopped: number;
  /** When each kind of news was last told. */
  told?: Record<string, number>;

  constructor(game: Game) {
    this.g = game;
    this.marks = $<HTMLCanvasElement>('#marks');
    this.ctx = this.marks.getContext('2d')!;
    this.map = $<HTMLCanvasElement>('#map');
    this.mapCtx = this.map.getContext('2d')!;
    this.last = null;
    this.pulses = [];
    this.slow = 0;
    this.town = null;
    this.chips = new Map();
    this.tipEl = $('#tip');
    this.squads = new SquadCards(game);
    this.sign = '';
    this.stopped = 0;
    for (const el of document.querySelectorAll<HTMLElement>('[data-icon]'))
      el.insertAdjacentHTML('afterbegin', svg(el.dataset.icon as IconKey));
    const on = (q: string, fn: () => void) =>
      $(q).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        fn();
      });
    on('#b-pause', () => game.pause());
    on('#b-speed', () => game.pace(0));
    on('#b-sound', () => game.mute());
    on('#b-help', () => this.help());
    on('#b-menu', () => game.menus.menu());
    on('#b-all', () => game.controls.all());
    on('#b-halt', () => game.controls.halt());
    on('#alert', () => this.visit());
    // While a big moment has stopped the clock, whatever the player does next only starts it again. Not at once: they
    // may have been in the middle of a tap.
    const go = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (performance.now() - this.stopped > 350) game.carryOn();
    };
    $('#moment').addEventListener('click', go);
    $('#moment').addEventListener('contextmenu', go);
    addEventListener(
      'keydown',
      (e) => {
        if (game.tempo.moment && game.playing && !e.repeat) go(e);
      },
      { capture: true },
    );
    const move = (e: PointerEvent) => {
      const [x, z] = this.fromMap(e);
      game.cam.go({ x, z });
    };
    this.map.addEventListener('contextmenu', (e) => e.preventDefault());
    this.map.addEventListener('pointerdown', (e) => {
      if (!game.playing) return;
      this.map.setPointerCapture(e.pointerId);
      if (e.button === 2) {
        const [x, z] = this.fromMap(e);
        game.controls.command(game.controls.meaning(null, [x, z]));
      } else {
        this.mapping = true;
        move(e);
      }
    });
    this.map.addEventListener('pointermove', (e) => {
      if (this.mapping) move(e);
    });
    addEventListener('pointerup', () => {
      this.mapping = false;
    });
  }

  // ---------- a new battle ----------
  open() {
    const { g } = this,
      side = g.you,
      allow = g.world.sides[side].allow;
    this.closeTown();
    this.last = null;
    this.pulses = [];
    $('#alert').hidden = true;
    this.chips.clear();
    $('#squads').replaceChildren();
    document.body.dataset.side = side ? 'mice' : 'toys';
    const hand = $('#hand');
    hand.replaceChildren();
    this.cards = ORDER.filter((t) => !allow || allow.includes(t)).map((type): Card => {
      const u = UNITS[side][type],
        b = document.createElement('button');
      b.className = 'card unit';
      b.dataset.type = type;
      b.setAttribute('aria-label', `Train ${u.name}, ${u.cost} sugar`);
      b.innerHTML = `<canvas width="180" height="216"></canvas><span class="kind">${svg(type)}</span><kbd>${KEYS[ORDER.indexOf(type)]}</kbd><span class="cost">${svg('sugar')}<i>${u.cost}</i></span><span class="line"><b></b></span><span class="count"></span>`;
      b.querySelector('canvas')!
        .getContext('2d')!
        .drawImage(g.faces[type + side], 0, 0, 180, 216);
      b.addEventListener('click', () => {
        b.blur();
        g.orders.train(type);
      });
      b.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        g.orders.untrain(type);
      });
      this.explain(b, () => {
        const why = g.world.cannot(side, type),
          good = Object.entries(BONUS[type] ?? {})
            .filter(([, v]) => v > 1.2)
            .map(([k]) => UNITS[1 - side][k as UnitKey].plural),
          bad = ORDER.filter((k) => (BONUS[k]?.[type] ?? 1) > 1.3).map(
            (k) => UNITS[1 - side][k].plural,
          );
        return `<h4>${u.name}</h4><p>${u.text}</p>${type === 'gun' ? '<p class="good">Good against castle walls</p>' : good.length ? `<p class="good">Good against ${good.join(', ')}</p>` : ''}${bad.length ? `<p class="bad">Watch out for ${bad.join(', ')}</p>` : ''}<p class="small">${u.n > 1 ? `${u.n} figures · ` : ''}${u.time} seconds to make</p>${why ? `<p class="why">${why}</p>` : ''}`;
      });
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.append(b);
      let loop: HTMLButtonElement | null = null;
      if (!u.one) {
        loop = document.createElement('button');
        loop.className = 'loop';
        loop.innerHTML = svg('loop');
        loop.setAttribute('aria-label', `Keep making ${u.name}`);
        loop.addEventListener('click', () => {
          loop!.blur();
          g.orders.loop(type);
        });
        this.explain(
          loop,
          () =>
            `<h4>${g.world.sides[side].repeat.includes(type) ? 'Stop making these' : 'Keep making these'}</h4><p>The castle trains ${u.plural} by itself whenever there is sugar. Choose more than one kind and they take turns.</p><p class="small">Shift + ${KEYS[ORDER.indexOf(type)]}</p>`,
        );
        slot.append(loop);
      }
      hand.append(slot);
      return {
        type,
        b,
        u,
        loop,
        line: b.querySelector<HTMLElement>('.line b')!,
        count: b.querySelector<HTMLElement>('.count')!,
      };
    });
    const magic = $('#magic');
    magic.replaceChildren();
    this.powers = POWERS.map((P, i) => {
      const b = document.createElement('button');
      b.className = `token ${P.key}`;
      b.setAttribute('aria-label', `${named(P.name, side)}, ${P.cost} candles`);
      b.innerHTML = `${svg(P.key)}<kbd>${MAGIC[i]}</kbd><span class="cost">${svg('candle')}<i>${P.cost}</i></span>`;
      b.addEventListener('click', () => {
        b.blur();
        g.orders.arm(P.key);
      });
      this.explain(
        b,
        () =>
          `<h4>${named(P.name, side)}</h4><p>${named(P.text, side)}</p><p class="small">${P.cost} candles. They light by themselves, and faster when you win fights.</p>`,
      );
      magic.append(b);
      return { P, b };
    });
    $('#goal').hidden = !g.chapter;
    if (g.chapter) put($('#goal b'), g.chapter.goalText);
    put($('#us'), SIDES[side].castle);
    put($('#them'), SIDES[1 - side].castle);
    this.drawBoard();
    this.squads.open();
    this.refresh();
  }
  offers(type: UnitKey) {
    const i = this.cards.findIndex((c) => c.type === type);
    return i >= 0 && this.g.has(i ? 'second' : 'cards');
  } // is that card on the table yet?
  explain(b: HTMLButtonElement, html: () => string) {
    b.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.over = b;
      const r = b.getBoundingClientRect(),
        t = this.tipEl;
      t.className = 'big';
      t.innerHTML = html();
      t.hidden = false;
      const w = t.offsetWidth;
      t.style.transform = `translate(${clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)}px, ${r.top - t.offsetHeight - 14}px)`;
    });
    const off = () => {
      if (this.over === b) {
        this.over = null;
        this.tipEl.hidden = true;
      }
    };
    b.addEventListener('pointerleave', off);
    b.addEventListener('click', off);
  }
  tip(at: number[] | null, title = '', text = '', kind: Tone = '') {
    const t = this.tipEl;
    if (this.over) return;
    if (!at || !title) {
      t.hidden = true;
      return;
    }
    if (this.town && !text.startsWith?.('Your') && this.g.controls.sel.size === 0) {
      t.hidden = true;
      return;
    }
    const key = title + text;
    if (this.tipKey !== key || t.className !== `at ${kind}`) {
      this.tipKey = key;
      t.className = `at ${kind}`;
      t.replaceChildren();
      const b = document.createElement('b');
      b.textContent = title;
      t.append(b);
      if (text) {
        const s = document.createElement('span');
        s.textContent = text;
        t.append(s);
      }
    }
    t.hidden = false;
    const w = t.offsetWidth,
      h = t.offsetHeight;
    t.style.transform = `translate(${at[0] + 20 + w > innerWidth ? at[0] - w - 14 : at[0] + 20}px, ${at[1] + 22 + h > innerHeight ? at[1] - h - 12 : at[1] + 22}px)`;
  }
  note(text: string) {
    const n = $('#note');
    n.textContent = text;
    n.classList.remove('go');
    void n.offsetWidth;
    n.classList.add('go');
  }
  lit(key: PowerKey | null) {
    for (const { P, b } of this.powers ?? []) b.classList.toggle('on', P.key === key);
  }

  // ---------- villages ----------
  openTown(v: Village) {
    if (v.owner === this.g.you && !this.g.has('shops')) return;
    if (v.owner !== this.g.you) {
      this.note(
        v.owner < 0
          ? 'Nobody holds this village. Send a squad to stand in it.'
          : 'Theirs, for now. Stand more figures in it than they do.',
      );
      return;
    }
    this.town = v;
    this.townKey = null;
    $('#town').hidden = false;
    this.drawTown();
  }
  closeTown() {
    this.town = null;
    $('#town').hidden = true;
  }
  drawTown() {
    const v = this.town,
      { g } = this,
      side = g.you;
    if (!v) return;
    if (v.owner !== side) return this.closeTown();
    const S = g.world.sides[side],
      key = [v.build, v.making, ...Object.values(BUILDS).map((b) => S.sugar >= b.cost)].join();
    if (key !== this.townKey) {
      this.townKey = key;
      const el = $('#town');
      el.innerHTML = `<h4>${v.making ? `Building: ${named(BUILDS[v.making].name, side)}` : v.build ? named(BUILDS[v.build].name, side) : v.grade === 2 ? 'Market village' : 'Village'}</h4>`;
      if (v.making) el.insertAdjacentHTML('beforeend', '<span class="line"><b></b></span>');
      else
        for (const [k, B] of Object.entries(BUILDS) as [BuildKey, Building][]) {
          if (k === v.build) continue;
          const b = document.createElement('button');
          b.className = 'pick';
          b.disabled = S.sugar < B.cost;
          b.innerHTML = `${svg(k)}<span><b>${v.build ? 'Change to ' : ''}${named(B.name, side)}</b><small>${B.text}</small></span><em>${B.cost}</em>`;
          b.addEventListener('click', () => {
            g.orders.build(v, k);
            this.townKey = null;
            if (matchMedia('(pointer: coarse)').matches) this.closeTown();
          });
          el.append(b);
        }
    }
    const line = $('#town .line b');
    if (line) line.style.width = `${(1 - v.left / BUILDS[v.making!].time) * 100}%`;
  }

  // ---------- news ----------
  alert(text: string, x: number, z: number, kind: Tone = '') {
    const a = $('#alert');
    this.last = [x, z];
    this.pulses.push({ x, z, t: 0, kind });
    a.textContent = text;
    a.className = kind;
    a.hidden = false;
    a.classList.remove('go');
    void a.offsetWidth;
    a.classList.add('go');
    clearTimeout(this.alertOff);
    this.alertOff = setTimeout(() => {
      a.hidden = true;
    }, 5200);
  }
  visit() {
    if (this.last)
      this.g.cam.go({ x: this.last[0], z: this.last[1], dist: Math.min(this.g.cam.want.dist, 17) });
  }
  on(e: Happening) {
    const you = this.g.you,
      mine = e.side === you,
      name = (t: UnitKey, s: Side) => UNITS[s][t].name,
      once = (k: string, gap: number) => {
        this.told ??= {};
        if (this.g.world.time - (this.told[k] ?? -99) < gap) return false;
        this.told[k] = this.g.world.time;
        return true;
      };
    if (e.k === 'taken')
      this.alert(
        mine ? 'The village is ours' : 'They have taken a village',
        e.x,
        e.z,
        mine ? 'good' : 'bad',
      );
    else if (e.k === 'lost' && mine) this.alert('We are losing a village', e.x, e.z, 'bad');
    else if (e.k === 'siege')
      this.alert(
        mine ? 'Our castle is under attack' : 'Their walls are taking damage',
        e.x,
        e.z,
        mine ? 'bad' : 'good',
      );
    else if (e.k === 'rout')
      this.alert(
        mine
          ? `Our ${UNITS[e.side][e.type].plural} are running`
          : `Their ${UNITS[e.side][e.type].plural} are running`,
        e.x,
        e.z,
        mine ? 'bad' : 'good',
      );
    else if (e.k === 'wave')
      this.alert(
        e.left ? 'More of them are coming' : 'The last of them are coming',
        e.x,
        e.z,
        'bad',
      );
    else if (e.k === 'king') this.alert('The Mouse King is coming himself', e.x, e.z, 'bad');
    else if (e.k === 'fallen')
      this.alert(
        mine ? `${name('hero', e.side)} has fallen` : `${name('hero', e.side)} is down`,
        e.x,
        e.z,
        mine ? 'bad' : 'good',
      );
    else if (e.k === 'built' && mine)
      this.alert(`${named(BUILDS[e.what].name, you)} finished`, e.x, e.z, 'good');
    else if (e.k === 'cast' && !mine && e.key !== 'rush')
      this.alert(
        {
          frost: 'They have thrown a blizzard',
          gift: you ? 'A sleigh is overhead' : 'Something is digging',
          drop: you ? 'Look out: a slipper' : 'Look out: a bauble',
        }[e.key],
        e.x,
        e.z,
        'bad',
      );
    else if (e.k === 'rank' && mine && e.rank === 3 && once('rank', 20))
      this.alert('A squad of veterans', e.x, e.z, 'good');
  }

  // ---------- ten times a second ----------
  refresh() {
    const { g } = this,
      w = g.world,
      S = w.sides[g.you],
      f = w.sides[1 - g.you];
    put($('#sugar i'), String(Math.floor(S.sugar)));
    put($('#sugar small'), `+${S.income.toFixed(1)}`);
    put($('#army i'), `${w.army(g.you)}/${RULES.cap}`);
    put($('#land i'), `${w.held(g.you)}`);
    put($('#clock'), clock(w.time));
    (
      [
        [g.you, '#hp-us'],
        [1 - g.you, '#hp-them'],
      ] as [Side, string][]
    ).forEach(([s, q]) => {
      const c = w.castles[s],
        k = Math.max(0, c.hp / c.max);
      $(q).style.width = `${k * 100}%`;
      $(q).parentElement!.classList.toggle('hurt', w.time - c.hurt < 1.2);
    });
    if (g.chapter) {
      const G = w.goal,
        soon = G.kind === 'hold' && G.secs < 5,
        k = soon
          ? w.villages
              .filter((v) => !G.which || G.which.includes(v.id))
              .map((v) => (v.by === g.you ? v.hold : 0))
              .sort((a, b) => b - a)
              .slice(0, G.n)
              .reduce((a, b) => a + b, 0) / G.n
          : G.kind === 'survive'
            ? w.time / G.secs
            : G.kind === 'hold'
              ? (G.done ?? 0) / G.secs
              : G.kind === 'castle'
                ? 1 - w.castles[1 - g.you].hp / w.castles[1 - g.you].max
                : (() => {
                    const h = w.foes(g.you).find((s) => s.type === 'hero');
                    return h ? 1 - h.figs[0].hp / h.u.hp : 1;
                  })();
      $('#goal .line b').style.width = `${clamp(k, 0, 1) * 100}%`;
      put(
        $('#goal small'),
        soon
          ? G.n > 1
            ? `${w.held(g.you)} / ${G.n}`
            : ''
          : G.kind === 'survive'
            ? clock(Math.max(0, G.secs - w.time))
            : G.kind === 'hold'
              ? `${Math.floor(G.done ?? 0)} / ${G.secs}`
              : `${Math.round(clamp(k, 0, 1) * 100)}%`,
      );
    }
    const sites = w.sites(g.you);
    for (const c of this.cards) {
      const why = w.cannot(g.you, c.type);
      const again = S.repeat.includes(c.type);
      c.loop?.classList.toggle('on', again);
      c.loop?.setAttribute('aria-pressed', String(again));
      c.b.classList.toggle('again', again);
      c.b.classList.toggle('off', !!why);
      c.b.classList.toggle('locked', !!why && why !== 'Not enough sugar');
      let n = 0,
        best = 0;
      for (const s of sites)
        s.queue.forEach((q, i) => {
          if (q.type === c.type) {
            n++;
            if (!i) best = Math.max(best, 1 - q.left / q.time);
          }
        });
      put(c.count, n ? String(n) : '');
      c.line.parentElement!.classList.toggle('on', n > 0);
      c.line.style.width = `${best * 100}%`;
    }
    $('#candles b').style.width = `${S.candles}%`;
    put($('#candles i'), String(Math.floor(S.candles)));
    for (const { P, b } of this.powers!) b.classList.toggle('off', S.candles < P.cost);
    this.strip();
    this.squads.draw();
    this.drawTown();
    void f;
  }
  strip() {
    // one chip for each squad
    const { g } = this,
      w = g.world,
      box = $('#squads'),
      seen = new Set();
    for (const s of w.mine(g.you)) {
      seen.add(s.id);
      let c = this.chips.get(s.id);
      if (!c) {
        const b = document.createElement('button');
        b.className = 'chip';
        b.innerHTML = `${svg(s.type)}<span class="line"><b></b></span><i></i>`;
        b.setAttribute('aria-label', s.u.name);
        b.addEventListener('click', (e) => {
          b.blur();
          const C = g.controls,
            had = C.sel.size === 1 && C.sel.has(s.id);
          if (!e.shiftKey) C.sel.clear();
          C.sel.add(s.id);
          if (had) C.look();
          g.orders.say('pick', s);
        });
        box.append(b);
        c = { b, bar: b.querySelector('b')!, i: b.querySelector('i')! };
        this.chips.set(s.id, c);
      }
      const left = s.type === 'hero' ? s.figs[0].hp / s.u.hp : s.figs.length / s.u.n;
      c.bar.style.width = `${left * 100}%`;
      put(c.i, s.rank ? '★'.repeat(s.rank) : '');
      c.b.className = `chip ${g.controls.sel.has(s.id) ? 'on' : ''} ${s.mode === 'rout' ? 'rout' : s.mode === 'fight' || s.mode === 'shoot' ? 'fight' : s.mode === 'idle' && !s.mending ? 'idle' : ''}`;
    }
    for (const [id, c] of this.chips)
      if (!seen.has(id)) {
        c.b.remove();
        this.chips.delete(id);
      }
  }

  /** Says plainly that time runs slowly or not at all, and why. */
  calm(run: boolean) {
    const { tempo, tries, paused, world } = this.g,
      calm = run && !paused && !world.over ? tempo.calm : '',
      m = tempo.moment,
      sign = calm + tries.pace + (m?.text ?? '');
    if (sign === this.sign) return;
    this.sign = sign;
    document.body.dataset.calm = calm;
    $('#moment').hidden = calm !== 'moment';
    if (!calm) return;
    put(
      $('#calm b'),
      calm === 'moment' ? m!.text : calm === 'stop' ? 'Paused' : `Slowed to ${tries.pace}%`,
    );
    put(
      $('#calm small'),
      calm === 'moment'
        ? matchMedia('(pointer: coarse)').matches
          ? 'Paused. Tap to carry on'
          : 'Paused. Click or press any key to carry on'
        : calm === 'stop'
          ? 'while you choose. An order starts the clock'
          : 'until you let go',
    );
    if (m) {
      this.stopped = performance.now();
      this.last = [m.x, m.z];
      this.pulses.push({ x: m.x, z: m.z, t: 0, kind: 'bad' });
      this.g.stage.ping(m.x, m.z, 'attack');
      this.g.audio.sound('clock');
    } else if (calm === 'slow' && !this.hinted) {
      this.hinted = true;
      this.note('Take your time: both sides are slow while you hold a squad.');
    }
  }

  // ---------- every frame ----------
  frame(dt: number) {
    this.slow += dt;
    if (this.slow > 0.1) {
      this.slow = 0;
      this.refresh();
      this.drawMap();
    }
    const m = this.marks,
      c = this.ctx,
      k = Math.min(2, devicePixelRatio || 1),
      W = innerWidth,
      H = innerHeight;
    if (m.width !== Math.round(W * k) || m.height !== Math.round(H * k)) {
      m.width = Math.round(W * k);
      m.height = Math.round(H * k);
    }
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);
    for (const p of this.pulses) p.t += dt;
    this.pulses = this.pulses.filter((p) => p.t < 4);
    const { g } = this,
      w = g.world;
    if (g.stage.dealing) return;
    const list = w.squads
      .map((s): [Squad, ScreenPoint | null] => {
        const y = w.board.height(s.x, s.z),
          n = s.figs.length || 1,
          k = g.stage.alpha,
          x = s.figs.reduce((a, f) => a + f.px + (f.x - f.px) * k, 0) / n,
          z = s.figs.reduce((a, f) => a + f.pz + (f.z - f.pz) * k, 0) / n;
        return [s, g.cam.screen(x, y + (s.u.big ? 1.4 : 1.02), z, W, H)];
      })
      .filter(([, p]) => p && p[0] > -30 && p[1] > -30 && p[0] < W + 30 && p[1] < H + 30)
      .sort((a, b) => b[1]![2] - a[1]![2]) as [Squad, ScreenPoint][];
    for (const s of w.squads) s.badge = null;
    for (const [s, p] of list) {
      s.badge = p;
      this.flag(c, s, p, g.controls.sel.has(s.id));
    }
    for (const v of w.villages)
      if (v.making || (v.by >= 0 && v.hold > 0 && v.hold < 1)) {
        const p = g.cam.screen(v.x, 2.5, v.z, W, H);
        if (!p) continue;
        const k2 = v.making ? 1 - v.left / BUILDS[v.making].time : v.hold,
          col = v.making ? '#e9b44c' : SIDES[v.by].color;
        c.fillStyle = 'rgba(30,14,14,.75)';
        c.beginPath();
        c.arc(p[0], p[1], 15, 0, 7);
        c.fill();
        c.strokeStyle = col;
        c.lineWidth = 4;
        c.beginPath();
        c.arc(p[0], p[1], 13, -Math.PI / 2, -Math.PI / 2 + k2 * Math.PI * 2);
        c.stroke();
        this.icon(c, v.making ?? 'flag', p[0], p[1], 14, '#fff3dd');
      }
    const b = g.controls.box;
    if (b) {
      c.strokeStyle = '#ffdf9a';
      c.fillStyle = 'rgba(255,214,130,.13)';
      c.lineWidth = 1.5;
      c.setLineDash([7, 5]);
      const r: [number, number, number, number] = [
        Math.min(b[0], b[2]),
        Math.min(b[1], b[3]),
        Math.abs(b[2] - b[0]),
        Math.abs(b[3] - b[1]),
      ];
      c.fillRect(...r);
      c.strokeRect(...r);
      c.setLineDash([]);
    }
    if (this.town) {
      const v = this.town,
        p = g.cam.screen(v.x, 1.4, v.z, W, H),
        el = $('#town');
      if (p)
        el.style.transform = `translate(${clamp(p[0] + 34, 8, W - el.offsetWidth - 8)}px, ${clamp(p[1] - el.offsetHeight / 2, 60, H - el.offsetHeight - 8)}px)`;
    }
  }
  icon(
    c: CanvasRenderingContext2D,
    name: IconKey,
    x: number,
    y: number,
    size: number,
    col: string,
  ) {
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(size / 24, size / 24);
    c.fillStyle = col;
    c.fill(PATHS[name], 'evenodd');
    c.restore();
  }
  flag(c: CanvasRenderingContext2D, s: Squad, [x, y]: ScreenPoint, sel: boolean) {
    const run = s.mode === 'rout',
      r = (sel ? 14 : 11.5) * (innerHeight < 500 ? 0.8 : 1),
      left = s.type === 'hero' ? s.figs[0].hp / s.u.hp : s.figs.length / s.u.n;
    c.globalAlpha = run ? 0.55 + 0.45 * Math.sin(performance.now() / 90) : 1;
    c.beginPath();
    c.moveTo(x - r, y - r);
    c.lineTo(x + r, y - r);
    c.lineTo(x + r, y + r * 0.45);
    c.quadraticCurveTo(x + r * 0.7, y + r * 1.05, x, y + r * 1.4);
    c.quadraticCurveTo(x - r * 0.7, y + r * 1.05, x - r, y + r * 0.45);
    c.closePath();
    c.fillStyle = run ? '#efe6d6' : SIDES[s.side].color;
    c.fill();
    c.lineWidth = sel ? 2.6 : 1.6;
    c.strokeStyle = sel ? '#ffd77a' : '#fff3dd';
    c.stroke();
    this.icon(c, run ? 'flag' : s.type, x, y, r * 1.35, run ? '#5a3a34' : '#fff3dd');
    const bw = 30,
      by = y - r - 8;
    c.fillStyle = 'rgba(30,14,14,.8)';
    c.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 7);
    c.fillStyle = left > 0.5 ? '#9fd18b' : left > 0.25 ? '#efc35a' : '#ef6a4a';
    c.fillRect(x - bw / 2, by, bw * left, 3);
    c.fillStyle = s.morale > 40 ? '#e8dcc6' : '#ef8a4a';
    c.fillRect(x - bw / 2, by + 3.6, bw * clamp(s.morale / 100, 0, 1), 1.4);
    if (s.rank) {
      c.fillStyle = '#ffd77a';
      c.font = '10px Georgia';
      c.textAlign = 'center';
      c.fillText('★'.repeat(s.rank), x, by - 3);
    }
    if (s.hold && !run) {
      c.fillStyle = '#ffd77a';
      c.fillRect(x - r, y + r * 1.6, r * 2, 2.5);
    }
    if (s.rush > this.g.world.time) this.icon(c, 'rush', x + r + 7, y, 12, '#ff9fc0');
    if (s.slow > this.g.world.time) this.icon(c, 'frost', x + r + 7, y, 12, '#bfe6ff');
    c.globalAlpha = 1;
  }

  // ---------- the map ----------
  toMap(x: number, z: number): [x: number, y: number] {
    const t = this.g.you ? -1 : 1;
    return [
      (0.5 + (t * x) / (HALF_W * 2 + 1)) * this.map.width,
      (0.5 + (t * z) / (HALF_H * 2 + 1)) * this.map.height,
    ];
  }
  fromMap(e: PointerEvent): Point {
    const r = this.map.getBoundingClientRect(),
      t = this.g.you ? -1 : 1;
    return [
      ((e.clientX - r.left) / r.width - 0.5) * (HALF_W * 2 + 1) * t,
      ((e.clientY - r.top) / r.height - 0.5) * (HALF_H * 2 + 1) * t,
    ];
  }
  drawBoard() {
    const m = this.map,
      cv = (this.land = document.createElement('canvas'));
    m.width = 420;
    m.height = Math.round((420 * (HALF_H * 2 + 1)) / (HALF_W * 2 + 1));
    cv.width = m.width;
    cv.height = m.height;
    const c = cv.getContext('2d')!,
      s = (TILE / (HALF_W * 2 + 1)) * m.width * 0.97;
    for (const t of this.g.world.board.tiles) {
      const [x, y] = this.toMap(t.x, t.z);
      c.fillStyle = LAND[t.kind];
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        c.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
      }
      c.fill();
    }
  }
  drawMap() {
    const c = this.mapCtx,
      { g } = this,
      w = g.world,
      W = this.map.width,
      H = this.map.height;
    c.clearRect(0, 0, W, H);
    c.drawImage(this.land, 0, 0);
    for (const v of w.villages) {
      const [x, y] = this.toMap(v.x, v.z);
      c.fillStyle = v.owner < 0 ? '#a98f73' : SIDES[v.owner].color;
      c.beginPath();
      c.moveTo(x, y - 13);
      c.lineTo(x + 13, y - 1);
      c.lineTo(x + 9, y - 1);
      c.lineTo(x + 9, y + 11);
      c.lineTo(x - 9, y + 11);
      c.lineTo(x - 9, y - 1);
      c.lineTo(x - 13, y - 1);
      c.fill();
    }
    for (const k of w.castles) {
      const [x, y] = this.toMap(k.x, k.z);
      c.fillStyle = SIDES[k.side].color;
      c.strokeStyle = '#fff3dd';
      c.lineWidth = 3;
      c.beginPath();
      c.rect(x - 15, y - 15, 30, 30);
      c.fill();
      c.stroke();
      this.icon(c, 'tower', x, y, 24, '#fff3dd');
    }
    for (const s of w.squads) {
      const [x, y] = this.toMap(s.x, s.z);
      c.fillStyle = SIDES[s.side].color;
      c.strokeStyle = g.controls.sel.has(s.id) ? '#ffd77a' : '#fff';
      c.lineWidth = g.controls.sel.has(s.id) ? 4 : 2;
      c.beginPath();
      c.arc(x, y, s.type === 'hero' ? 9 : 7, 0, 7);
      c.fill();
      c.stroke();
    }
    for (const p of this.pulses) {
      const [x, y] = this.toMap(p.x, p.z),
        k = (p.t * 1.4) % 1;
      c.globalAlpha = 1 - k;
      c.strokeStyle = p.kind === 'bad' ? '#ff5a3a' : '#ffcf5a';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(x, y, 6 + k * 34, 0, 7);
      c.stroke();
      c.globalAlpha = 1;
    }
    const pts = [
      [0, 0],
      [innerWidth, 0],
      [innerWidth, innerHeight],
      [0, innerHeight],
    ].map(([x, y]) => g.cam.ground(x, y, innerWidth, innerHeight, () => 0));
    if (pts.every(Boolean)) {
      c.strokeStyle = 'rgba(60,24,18,.75)';
      c.lineWidth = 3;
      c.beginPath();
      pts.forEach((p) => c.lineTo(...this.toMap(...p!)));
      c.closePath();
      c.stroke();
    }
  }

  /** The buttons for the clock and the sound. */
  drawBar() {
    const swap = (q: string, k: IconKey) => {
      const b = $(q);
      if (b.dataset.now === k) return;
      b.dataset.now = k;
      b.innerHTML = svg(k);
    };
    swap('#b-pause', this.g.paused ? 'play' : 'pause');
    swap('#b-sound', this.g.audio.muted ? 'quiet' : 'sound');
    $('#b-speed').textContent = `×${this.g.rate === 0.5 ? '½' : this.g.rate}`;
  }
  help() {
    this.g.menus.dialog('help');
  }
  escape() {
    if (this.town) {
      this.closeTown();
      return true;
    }
    return this.g.closeDialog();
  }
}
