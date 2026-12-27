// Puts the pieces together: the battle ticks twenty times a second, the picture as often as the screen allows.
import { Renderer, lens } from './gfx/renderer.ts';
import { stock } from './gfx/library.ts';
import { MOTION } from './gfx/figures.ts';
import { Stage, TINT, mood } from './view/stage.ts';
import { World, DT } from './sim/world.ts';
import { Commander, LEVELS } from './sim/commander.ts';
import { CHAPTERS, ALL, advice } from './sim/chapters.ts';
import { UNITS, ORDER, POWERS, named } from './sim/units.ts';
import { Camera } from './ui/camera.ts';
import { Controls } from './ui/controls.ts';
import { Hud } from './ui/hud.ts';
import { Coach } from './ui/coach.ts';
import { LESSONS } from './ui/lessons.ts';
import { svg } from './ui/icons.ts';
import { Audio, type SoundName } from './audio/audio.ts';
import type {
  BuildKey,
  Castle,
  Chapter,
  Happening,
  Point,
  PowerKey,
  Setup,
  Side,
  Squad,
  TableItem,
  UnitKey,
  Village,
} from './sim/types.ts';
import type { Deed, Verb } from './ui/coach.ts';
import type { How } from './ui/controls.ts';
import type { IconKey } from './ui/icons.ts';

declare global {
  interface Window {
    game: Game;
    /** The title screen can be used. The browser checks wait for it. */
    ready?: boolean;
  }
}
/** What a browser remembers between visits. Every field here is in somebody's save: see AGENTS.md. */
interface Save {
  chapter: number;
  music: number;
  sound: number;
  foe: number;
  side: Side;
}
type State = 'load' | 'title' | 'play';
type Dialog = 'brief' | 'menu' | 'over' | 'help';
/** Either a level of the story, or a quick battle with the other three. */
interface Start {
  chapter?: number;
  seed?: number;
  foe?: number;
  side?: Side;
}
export type { Game };

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!,
  $$ = <T extends HTMLElement = HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)],
  clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
  SAVE = 'nutcrackers.save';
const today = () => {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  },
  clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

class Game {
  state: State;
  paused: boolean;
  rate: number;
  /** The side the player is on. */
  you: Side;
  /** Time that has passed but hasn't been played yet. */
  acc: number;
  scale: number;
  slowness: number;
  heat: number;
  /** The pictures on the cards. */
  faces: Record<string, HTMLCanvasElement>;
  save: Save;
  canvas: HTMLCanvasElement;
  audio: Audio;
  cam: Camera;
  gfx: Renderer;
  stage: Stage;
  hud!: Hud;
  controls!: Controls;
  coach!: Coach;
  /** What the setup screen shows. */
  pick: { seed: number; foe: number; side: Side };
  /** The page was opened with a link to a board. */
  invited?: boolean;
  world!: World;
  minds!: Commander[];
  chapter!: Chapter | null;
  level!: number;
  last?: Start;
  losses!: number;
  table!: Set<TableItem>;
  open?: Dialog | null;
  briefed?: boolean;
  arrive!: () => void;
  arriving?: number;
  since?: number;

  constructor() {
    this.state = 'load';
    this.paused = false;
    this.rate = 1;
    this.you = 0;
    this.acc = 0;
    this.scale = 1;
    this.slowness = 16;
    this.heat = 0;
    this.faces = {};
    this.save = { chapter: 0, music: 0.7, sound: 0.8, foe: 0, side: 0 };
    try {
      Object.assign(this.save, JSON.parse(localStorage.getItem(SAVE) ?? '{}'));
    } catch {
      /* fresh start */
    }
    this.canvas = $<HTMLCanvasElement>('#view');
    this.audio = new Audio();
    this.audio.level = { music: this.save.music, sound: this.save.sound };
    this.cam = new Camera();
    this.gfx = new Renderer(this.canvas);
    this.stage = new Stage(this.gfx);
    this.pick = {
      seed: Math.floor(Math.random() * 9000) + 1000,
      foe: this.save.foe,
      side: this.save.side,
    };
    const q = new URLSearchParams(location.search);
    if (q.has('board')) {
      this.pick.seed = clamp(parseInt(q.get('board')!, 10) || 1, 1, 99999999);
      if (q.has('foe')) this.pick.foe = clamp(parseInt(q.get('foe')!, 10) || 0, 0, 2);
      if (q.has('side')) this.pick.side = q.get('side') === '1' ? 1 : 0;
      this.invited = true;
    }
  }
  keep() {
    try {
      localStorage.setItem(SAVE, JSON.stringify(this.save));
    } catch {
      /* private window */
    }
  }
  get playing() {
    return this.state === 'play' && !this.stage.dealing && !this.open && !this.world.over;
  }
  wake() {
    this.audio.wake();
  }

  async load() {
    const bar = $('#veil b');
    try {
      await Promise.race([
        Promise.all([
          document.fonts.load('700 40px "Grenze Gotisch"'),
          document.fonts.load('500 20px Alegreya'),
        ]),
        new Promise((r) => setTimeout(r, 1800)),
      ]);
    } catch {
      /* the fallbacks will do */
    }
    let n = 0,
      t = performance.now();
    for (const _ of stock(this.gfx)) {
      n++;
      if (performance.now() - t > 40) {
        bar.style.width = `${Math.min(92, n * 1.7)}%`;
        await new Promise((r) => setTimeout(r));
        t = performance.now();
      }
    }
    this.size();
    this.portraits();
    bar.style.width = '100%';
    this.stage.landed = () => this.sound('tile', 0, 0, 0.8);
    this.hud = new Hud(this);
    this.controls = new Controls(this, this.canvas);
    this.coach = new Coach(this);
    this.screens();
    this.title();
    addEventListener('resize', () => this.size());
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      location.reload();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play' && !this.paused) this.pause(true);
    });
    let last = performance.now();
    const loop = (now: number) => {
      requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      last = now;
      this.frame(Math.min(0.1, dt), dt);
    };
    requestAnimationFrame(loop);
    setTimeout(() => {
      $('#veil').classList.add('gone');
      window.ready = true;
    }, 250);
  }
  size() {
    const k = Math.min(devicePixelRatio || 1, 2) * this.scale,
      w = Math.max(320, Math.round(innerWidth * k)),
      h = Math.max(240, Math.round(innerHeight * k));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }
  portraits() {
    // every card has its picture taken by the same camera that shows the battle
    const G = this.gfx,
      W = 240,
      H = 288,
      DIST = { guard: 2.35, pike: 2.75, shot: 2.35, rider: 3.5, gun: 3.4, hero: 3.1 },
      MID = { guard: 0.44, pike: 0.52, shot: 0.44, rider: 0.6, gun: 0.42, hero: 0.58 },
      L = mood(0);
    if (this.canvas.width < W || this.canvas.height < H) {
      this.canvas.width = 400;
      this.canvas.height = 400;
    }
    for (const side of [0, 1])
      for (const type of ORDER) {
        const key = type + side,
          M = MOTION[key];
        G.reset();
        G.put(
          key,
          0,
          0,
          0,
          1,
          0,
          Math.sin(0.27),
          0,
          Math.cos(0.27),
          M.carry ?? 0,
          0,
          0,
          0,
          ...TINT[side],
          1,
        );
        G.draw(
          {
            light: {
              ...L,
              sun: [0.5, 0.75, 0.6],
              sunCol: [1.5, 1.2, 0.95],
              ambS: [0.4, 0.42, 0.55],
              ambG: [0.32, 0.22, 0.2],
            },
            time: 0,
            portrait: side ? [0.13, 0.1, 0.24] : [0.09, 0.2, 0.17],
          },
          lens({
            x: 0,
            y: MID[type],
            z: 0,
            yaw: 0,
            pitch: 0.2,
            dist: DIST[type],
            aspect: W / H,
            fov: 26,
          }),
          { w: W, h: H },
        );
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        c.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - H, W, H, 0, 0, W, H);
        this.faces[key] = c;
      }
    G.reset();
  }

  // ---------- which screen ----------
  show(state: State) {
    this.state = state;
    document.body.dataset.state = state;
  }
  title() {
    this.show('title');
    this.closeDialog();
    this.chapter = null;
    this.paused = false;
    document.body.classList.remove('paused');
    this.you = 0;
    this.demo();
    this.audio.heat = 0;
    this.audio.play('plum', true);
    this.coach.clear();
    this.hud.tipEl.hidden = true;
    if (this.invited) {
      this.invited = false;
      this.panel('setup');
    } else this.panel('home');
  }
  demo() {
    const w = (this.world = new World({
      seed: Math.floor(Math.random() * 9999),
      sugar: [900, 900],
      squads: [
        ['guard', 'shot', 'pike', 'rider'],
        ['guard', 'shot', 'guard', 'rider'],
      ],
    }));
    this.minds = [
      new Commander(w, 0, 1, { charge: true }),
      new Commander(w, 1, 1, { charge: true }),
    ];
    this.stage.quiet = true;
    this.stage.you = 0;
    this.stage.open(w, { deal: false });
    this.stage.night = 0.25;
    this.acc = 0;
    this.rate = 1;
    this.cam.go({ x: 0, z: 0, yaw: -0.5, tilt: -0.1, dist: 24 }, true);
    for (let i = 0; i < 260; i++) {
      for (const m of this.minds) m.update();
      w.step();
      w.events.length = 0;
    }
  }
  panel(name: 'home' | 'setup' | 'story') {
    for (const p of $$('#title [data-panel]')) p.hidden = p.dataset.panel !== name;
    if (name === 'setup') this.drawSetup();
    if (name === 'story') this.drawStory();
  }

  // What is on the table. The first levels bring things out one by one.
  has(what: TableItem) {
    return this.table.has(what);
  }
  reveal(list = this.chapter?.show ?? ALL) {
    for (const k of list) this.table.add(k);
    document.body.dataset.table = [...this.table].join(' ');
  }

  start(o: Start) {
    if (o.chapter === undefined || o.chapter !== this.last?.chapter) this.losses = 0;
    this.last = o;
    this.closeDialog();
    this.chapter = o.chapter === undefined ? null : CHAPTERS[o.chapter];
    const C = this.chapter;
    this.you = C ? 0 : o.side!;
    this.level = C ? C.level : o.foe!;
    const L = LEVELS[this.level];
    const setup: Setup = C
        ? C.setup
        : { seed: o.seed, income: this.you ? [L.income, 1] : [1, L.income] },
      w = (this.world = new World(structuredClone(setup)));
    this.minds = C?.passive
      ? []
      : [
          new Commander(w, 1 - this.you, this.level, {
            charge: C?.charge,
            patience: C?.patience,
            kingAt: C?.kingAt,
            spells: !C,
          }),
        ];
    this.table = new Set();
    this.reveal(C?.first);
    this.acc = 0;
    this.rate = 1;
    this.paused = false;
    document.body.classList.remove('paused');
    this.stage.quiet = false;
    this.stage.you = this.you;
    this.stage.open(w);
    this.stage.night = 0;
    this.controls.sel.clear();
    this.controls.groups = {};
    this.controls.aim(null);
    this.controls.home = null;
    this.heat = 0;
    this.audio.heat = 0;
    this.show('play');
    this.hud.open();
    this.drawBar();
    const c = w.castles[this.you],
      yaw = this.you ? Math.PI : 0;
    this.cam.go({ x: 0, z: 2, yaw: yaw - 0.35, tilt: 0, dist: 50 }, true);
    this.cam.speed = 1.5;
    const tall = innerWidth < innerHeight;
    this.arrive = C?.look
      ? () =>
          this.cam.go({
            x: C.look!.x - (tall ? 1.2 : 0),
            z: C.look!.z,
            yaw: tall ? -Math.PI / 2 : 0,
            dist: C.look!.dist * (tall ? 1.4 : 1),
          })
      : () =>
          this.cam.go({
            x: c.x * 0.62,
            z: c.z * 0.72 + (innerHeight < 500 ? 3 : 1) * (this.you ? -1 : 1),
            yaw,
            dist: innerWidth < innerHeight ? 26 : 23,
          });
    clearTimeout(this.arriving);
    this.arriving = setTimeout(() => {
      this.arrive();
    }, 2300);
    setTimeout(() => {
      this.cam.speed = 9;
    }, 5200);
    this.audio.play('march', true);
    if (C?.lesson) this.coach.start(LESSONS[C.lesson](this));
    else this.coach.clear();
    if (C) {
      this.briefed = false;
      this.brief(C, o.chapter!);
    } else history.replaceState(null, '', `?board=${o.seed}&foe=${o.foe}&side=${o.side}`);
  }
  brief(C: Chapter, i: number) {
    const d = $('#d-brief');
    d.querySelector('small')!.textContent = `Level ${i + 1}: ${C.tag}`;
    d.querySelector('h2')!.textContent = C.name;
    d.querySelector('.story')!.textContent = C.story;
    d.querySelector('.goal')!.textContent = C.goalText;
    this.dialog('brief');
    this.audio.sound('clock');
  }
  finish() {
    const { winner, why } = this.world.over!,
      won = winner === this.you,
      S = this.world.sides,
      d = $('#d-over'),
      i = this.last!.chapter!;
    this.audio.play(null, true);
    this.audio.sound(won ? 'win' : 'lose');
    this.controls.sel.clear();
    this.controls.aim(null);
    this.hud.tip(null);
    this.hud.closeTown();
    $('#alert').hidden = true;
    this.coach.clear();
    const c = this.world.castles[1 - winner];
    if (why === 'castle') {
      this.cam.speed = 2.5;
      this.cam.go({ x: c.x, z: c.z, dist: 13 });
    }
    if (won && this.chapter && this.save.chapter <= i) {
      this.save.chapter = i + 1;
      this.keep();
    }
    const end = this.chapter && won && i === CHAPTERS.length - 1;
    d.querySelector('h2')!.textContent = end
      ? 'Merry Christmas'
      : won
        ? this.you
          ? 'The mice have the table'
          : 'The toys have it'
        : this.you
          ? 'Back behind the wainscot'
          : 'Mice on the tablecloth';
    d.querySelector('.story')!.textContent =
      won && this.chapter?.won
        ? this.chapter.won
        : end
          ? 'The slipper lands, seven crowns roll off in seven directions, and the rest of them go home. In the morning Marie finds one under the sofa. It fits on her little finger.'
          : {
              castle: won ? 'Their castle is down.' : 'Your castle is down.',
              survive: 'Five to twelve. The box lid opens, and the hussars ride out.',
              hold: won
                ? 'Every window you needed is lit.'
                : 'They kept the lights for long enough.',
              slay: 'The king is down, and the army with him.',
              time: 'Midnight. Time is up.',
              army: won ? 'There is nobody left to fight.' : 'There is nobody left to send.',
            }[why];
    if (!won) this.losses++;
    const tip = d.querySelector<HTMLElement>('.tip')!;
    tip.hidden = won || !this.chapter?.check || this.losses < 2;
    if (!tip.hidden) tip.textContent = advice(this.world);
    const rows = [
      ['Time', clock(this.world.time)],
      ['Figures felled', S[this.you].kills],
      ['Figures lost', S[this.you].lost],
      ['Villages taken', S[this.you].taken],
      ['Sugar spent', Math.round(S[this.you].spent)],
    ];
    d.querySelector('dl')!.innerHTML = rows
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');
    const next = $('#o-next');
    next.hidden = !(this.chapter && won) || end!;
    $('#o-again').textContent = won ? 'Play it again' : 'Try again';
    $('#o-new').hidden = !!this.chapter;
    $('#o-link').hidden = !!this.chapter;
    setTimeout(
      () => {
        if (this.state === 'play' && this.world.over) this.dialog('over');
      },
      why === 'castle' ? 3400 : 2400,
    );
  }

  // ---------- dialogs ----------
  dialog(name: Dialog) {
    this.closeDialog(true);
    this.open = name;
    const d = $(`#d-${name}`);
    d.hidden = false;
    $('#shade').hidden = false;
    this.hud?.tip(null);
    if (name === 'menu') {
      $<HTMLInputElement>('#v-music').value = String(this.save.music);
      $<HTMLInputElement>('#v-sound').value = String(this.save.sound);
    }
    d.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
  }
  closeDialog(swap = false) {
    if (!this.open) return false;
    if (!swap && this.open === 'over' && this.state === 'play') return true;
    const was = this.open;
    $(`#d-${was}`).hidden = true;
    $('#shade').hidden = true;
    this.open = null;
    if (was === 'brief') {
      this.stage.start = this.stage.time;
      this.briefed = true;
      clearTimeout(this.arriving);
      this.arriving = setTimeout(() => this.arrive(), 2300);
    }
    return true;
  }
  menu() {
    if (this.state !== 'play' || this.world.over) return;
    this.dialog('menu');
  }

  screens() {
    const on = (q: string, fn: () => void) =>
      $(q).addEventListener('click', () => {
        this.wake();
        this.audio.sound('card');
        fn();
      });
    document.addEventListener('pointerdown', () => this.wake());
    document.addEventListener('keydown', () => this.wake());
    on('#t-story', () => (this.save.chapter ? this.panel('story') : this.start({ chapter: 0 })));
    on('#t-battle', () => this.panel('setup'));
    on('#t-help', () => this.dialog('help'));
    for (const b of $$('.back'))
      b.addEventListener('click', () => {
        this.audio.sound('card');
        this.panel('home');
      });
    on('#s-play', () =>
      this.start({ seed: this.pick.seed, foe: this.pick.foe, side: this.pick.side }),
    );
    on('#s-dice', () => {
      this.pick.seed = Math.floor(Math.random() * 9000) + 1000;
      this.drawSetup();
    });
    on('#s-today', () => {
      this.pick.seed = today();
      this.drawSetup();
    });
    $('#s-seed').addEventListener('change', (e) => {
      this.pick.seed = clamp(parseInt((e.target as HTMLInputElement).value, 10) || 1, 1, 99999999);
      this.drawSetup();
    });
    on('#m-back', () => this.closeDialog());
    on('#m-again', () => this.start(this.last!));
    on('#m-help', () => this.dialog('help'));
    on('#m-leave', () => this.leave());
    on('#h-close', () => this.closeDialog());
    on('#b-begin', () => this.closeDialog());
    on('#o-next', () => this.start({ chapter: this.last!.chapter! + 1 }));
    on('#o-again', () => this.start(this.last!));
    on('#o-new', () => this.start({ ...this.last, seed: Math.floor(Math.random() * 9000) + 1000 }));
    on('#o-leave', () => this.leave());
    on('#o-link', () => this.share());
    for (const [q, k] of [
      ['#v-music', 'music'],
      ['#v-sound', 'sound'],
    ] as const)
      $(q).addEventListener('input', (e) => {
        this.save[k] = Number((e.target as HTMLInputElement).value);
        this.keep();
        this.audio.volume({ [k]: this.save[k] });
      });
    $('#shade').addEventListener('click', () => {
      if (this.open === 'help' || this.open === 'menu') this.closeDialog();
    });
    $$('#s-sides button').forEach((b, i) => {
      b.prepend(this.face('hero' + i));
      b.addEventListener('click', () => {
        this.pick.side = i;
        this.save.side = i;
        this.keep();
        this.audio.sound('pick');
        this.drawSetup();
      });
    });
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<b>${L.name}</b><small>${L.text}</small>`;
      b.addEventListener('click', () => {
        this.pick.foe = i;
        this.save.foe = i;
        this.keep();
        this.audio.sound('pick');
        this.drawSetup();
      });
      $('#s-foes').append(b);
    });
  }
  face(key: string) {
    const c = document.createElement('canvas'),
      f = this.faces[key];
    c.width = f.width;
    c.height = f.height;
    c.getContext('2d')!.drawImage(f, 0, 0);
    return c;
  }
  drawSetup() {
    const mark = (b: HTMLElement, v: boolean) => {
      b.classList.toggle('on', v);
      b.setAttribute('aria-pressed', String(v));
    };
    $$('#s-sides button').forEach((b, i) => mark(b, i === this.pick.side));
    $$('#s-foes button').forEach((b, i) => mark(b, i === this.pick.foe));
    $<HTMLInputElement>('#s-seed').value = String(this.pick.seed);
    const d = today();
    $('#s-today').textContent =
      `Today’s board, ${d % 100} ${MONTHS[(Math.floor(d / 100) % 100) - 1]}`;
    $('#s-today').classList.toggle('on', this.pick.seed === d);
  }
  drawStory() {
    const box = $('#chapters');
    box.replaceChildren(
      ...CHAPTERS.map((C, i) => {
        const b = document.createElement('button'),
          locked = i > this.save.chapter;
        b.className = 'chapter';
        b.disabled = locked;
        b.innerHTML = `<i>${i + 1}</i><span><b>${C.name}</b><small>${locked ? 'Finish the one before' : C.tag}</small></span><em>${i < this.save.chapter ? '★' : ''}</em>`;
        b.addEventListener('click', () => {
          this.wake();
          this.start({ chapter: i });
        });
        return b;
      }),
    );
  }
  leave() {
    history.replaceState(null, '', location.pathname);
    this.open && (this.state = 'title');
    this.closeDialog(true);
    this.title();
  }
  async share() {
    const url = `${location.origin}${location.pathname}?board=${this.last!.seed}&foe=${this.last!.foe}&side=${this.last!.side}`;
    try {
      await navigator.clipboard.writeText(url);
      $('#o-link').textContent = 'Link copied';
    } catch {
      $('#o-link').textContent = `Board ${this.last!.seed}`;
    }
    setTimeout(() => {
      $('#o-link').textContent = 'Copy a link to this board';
    }, 2600);
  }

  // ---------- what the player asks for ----------
  pause(v = !this.paused) {
    if (this.state !== 'play') return;
    this.paused = v;
    document.body.classList.toggle('paused', v);
    this.drawBar();
    this.audio.sound('pick');
    if (v) this.did('pause');
  }
  pace(d: number) {
    const all = [0.5, 1, 2, 3];
    let i = all.indexOf(this.rate);
    i = d ? clamp(i + d, 0, 3) : (i + 1) % 4;
    this.rate = all[i];
    this.drawBar();
    this.hud.note(`Speed ×${this.rate === 0.5 ? '½' : this.rate}`);
  }
  drawBar() {
    const swap = (q: string, k: IconKey) => {
      const b = $(q);
      if (b.dataset.now === k) return;
      b.dataset.now = k;
      b.innerHTML = svg(k);
    };
    swap('#b-pause', this.paused ? 'play' : 'pause');
    swap('#b-sound', this.audio.muted ? 'quiet' : 'sound');
    $('#b-speed').textContent = `×${this.rate === 0.5 ? '½' : this.rate}`;
  }
  mute() {
    this.wake();
    this.audio.mute(!this.audio.muted);
    this.drawBar();
  }
  hide() {
    document.body.classList.toggle('bare');
    this.stage.quiet = document.body.classList.contains('bare');
  }
  home() {
    const c = this.world.castles[this.you];
    this.cam.go({ x: c.x * 0.7, z: c.z * 0.75 });
  }
  train(type: UnitKey) {
    if (!this.playing) return;
    if (!this.hud.offers(type)) return;
    const why = this.world.train(this.you, type);
    if (why) {
      this.hud.note(why);
      this.audio.sound('no');
    } else {
      this.audio.sound('card');
      this.did('train');
    }
  }
  loop(type: UnitKey) {
    if (!this.playing || !this.has('loop') || !this.hud.offers(type) || UNITS[this.you][type].one)
      return;
    const on = this.world.repeat(this.you, type, !this.world.sides[this.you].repeat.includes(type));
    this.audio.sound(on ? 'ready' : 'card');
    this.hud.note(
      on
        ? `The castle will keep making ${UNITS[this.you][type].plural}`
        : `No more ${UNITS[this.you][type].plural} unless you ask`,
    );
    this.hud.refresh();
    if (on) this.did('repeat');
  }
  untrain(type: UnitKey) {
    for (const site of this.world.sites(this.you)) {
      const i = site.queue.findLastIndex((q) => q.type === type);
      if (i >= 0) {
        this.world.cancel(this.you, site, i);
        this.audio.sound('card');
        this.hud.note('Put back in the box. Sugar returned.');
        return;
      }
    }
  }
  build(v: Village, what: BuildKey) {
    const why = this.world.build(this.you, v.id, what);
    if (why) {
      this.hud.note(why);
      this.audio.sound('no');
    } else {
      this.audio.sound('built');
      this.did('build');
    }
  }
  arm(key: PowerKey) {
    if (!this.playing || !this.has('magic')) return;
    const P = POWERS.find((p) => p.key === key)!,
      S = this.world.sides[this.you];
    if (this.controls.aiming !== key && S.candles < P.cost) {
      this.hud.note(`${named(P.name, this.you)} needs ${P.cost} candles`);
      this.audio.sound('no');
      return;
    }
    this.controls.aim(key);
    this.audio.sound('pick');
  }
  cast(key: PowerKey, x: number, z: number) {
    const why = this.world.cast(this.you, key, x, z);
    if (why) {
      this.hud.note(why);
      this.audio.sound('no');
      return;
    }
    this.controls.aim(null);
    this.did('cast');
  }
  rally(home: Castle, [x, z]: Point) {
    if (!this.world.board.tileAt(x, z)) return;
    home.rally = this.world.board.settle(x, z);
    this.stage.ping(x, z, 'go');
    this.audio.sound('order');
    this.hud.note('New squads will gather there');
  }
  say(what: Verb | 'pick' | 'halt', squad?: Squad) {
    this.audio.sound(
      what === 'pick' ? 'pick' : what === 'attack' ? 'attack' : what === 'take' ? 'take' : 'order',
    );
    if (what === 'pick' && squad?.side === 1) this.audio.sound('squeak', 1, 0);
  }
  did(what: Deed, o: How = {}) {
    this.coach.did(o.width ? 'line' : what);
    if (o.width) this.coach.did(what);
  }

  // ---------- what the battle sounds like ----------
  sound(name: SoundName, x: number, z: number, k = 1) {
    const c = this.cam.now,
      d = Math.hypot(x - c.x, z - c.z),
      near = clamp(1.25 - d / (8 + c.dist * 0.9), 0, 1) * clamp(1.25 - c.dist / 75, 0.35, 1) * k,
      r = (x - c.x) * Math.cos(c.yaw) - (z - c.z) * Math.sin(c.yaw);
    this.audio.sound(
      name,
      this.state === 'title' ? near * 0.25 : near,
      clamp(r / (c.dist * 0.6), -0.9, 0.9),
    );
  }
  hear(e: Happening) {
    const S = (n: SoundName, k?: number) => this.sound(n, e.x!, e.z!, k),
      A = (n: SoundName) => this.state === 'play' && this.audio.sound(n),
      mine = e.side === this.you;
    if (e.k === 'hit') {
      S('hit');
      this.heat += 0.012;
    } else if (e.k === 'die') {
      S('die');
      if (e.side === 1 && Math.random() < 0.5) S('squeak');
      this.heat += 0.05;
    } else if (e.k === 'shoot') {
      S(e.type === 'gun' ? (e.side ? 'twang' : 'cannon') : e.side ? 'match' : 'shoot');
      this.heat += 0.012;
    } else if (e.k === 'boom') {
      S('boom');
      this.heat += 0.1;
    } else if (e.k === 'crumble') S('boom', 0.5);
    else if (e.k === 'taken') A(mine ? 'taken' : 'lost');
    else if (e.k === 'lost' && mine) A('lost');
    else if (e.k === 'trained' && mine) A('ready');
    else if (e.k === 'built' && mine) A('built');
    else if (e.k === 'siege' && mine) A('alarm');
    else if (e.k === 'wave' || e.k === 'king') A('alarm');
    else if (e.k === 'rout') S('rout');
    else if (e.k === 'rank' && mine) A('rank');
    else if (e.k === 'crash') {
      S('crash');
      if (e.side) S('glass');
    } else if (e.k === 'cast') {
      S(
        (
          { rush: 'rush', frost: 'frost', gift: e.side ? 'dig' : 'bells', drop: 'whistle' } as const
        )[e.key],
      );
    }
  }

  // ---------- the loop ----------
  tick() {
    const w = this.world;
    for (const m of this.minds) m.update();
    w.step();
    for (const e of w.events) {
      this.stage.on(e);
      this.hear(e);
      if (this.state === 'play') {
        this.hud.on(e);
        if (e.k === 'taken' && e.side === this.you) this.did('taken');
      }
    }
    w.events.length = 0;
    if (w.over && this.state === 'play' && !w.told) {
      w.told = true;
      this.finish();
    }
  }
  frame(dt: number, real: number) {
    if (this.state === 'load') return;
    const w = this.world,
      run =
        !this.paused &&
        !(this.open && this.open !== 'over') &&
        !(this.state === 'play' && this.stage.dealing),
      rate = run ? this.rate : 0;
    if (this.open === 'brief') {
      this.stage.start = this.stage.time;
    }
    if (rate) {
      this.acc += dt * rate;
      let n = 0;
      while (this.acc >= DT && n++ < 14) {
        this.acc -= DT;
        this.tick();
      }
      if (n >= 14) this.acc = 0;
    }
    const alpha = clamp(this.acc / DT, 0, 1);
    this.heat *= Math.exp(-dt / 5);
    if (this.state === 'play') {
      const h = clamp(this.heat / 1.7, 0, 1);
      this.audio.heat += (h - this.audio.heat) * (1 - Math.exp(-dt * 0.8));
      if (!w.over && !this.open)
        this.audio.play(
          this.audio.heat > 0.72
            ? 'trepak'
            : this.audio.heat < 0.3 || this.audio.wish === 'plum'
              ? 'march'
              : (this.audio.wish ?? 'march'),
        );
    }
    if (this.state === 'title') {
      const hot = w.squads.filter((s) => s.mode === 'fight' || s.mode === 'shoot'),
        l = hot.length ? hot : w.squads;
      if (l.length)
        this.cam.go({
          x: l.reduce((n, s) => n + s.x, 0) / l.length - (innerWidth > 900 ? 2.5 : 0),
          z: l.reduce((n, s) => n + s.z, 0) / l.length,
          dist: 15 + 3 * Math.sin(this.stage.time * 0.09),
          yaw: -0.4 + this.stage.time * 0.022,
        });
      this.cam.speed = 0.5;
      if ((w.over && this.stage.time - this.stage.done > 9) || w.time > 420) this.demo();
    } else this.controls.update(dt);
    if (this.stage.start > this.stage.time - 2 && this.state === 'play' && this.open !== 'brief')
      this.cam.speed = 1.5;
    else if (this.state === 'play' && !w.over && !this.stage.dealing) this.cam.speed = 9;
    this.stage.ring = this.controls.home
      ? { x: this.controls.home.x, z: this.controls.home.z, r: 2.4, col: TINT[this.you] }
      : null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.stage.shake = 0;
    this.stage.update(dt, rate);
    const view = this.cam.update(dt, innerWidth / innerHeight, this.stage.shake, (x, z) =>
        w.board.tileAt(x, z) ? w.board.height(x, z) : 0,
      ),
      scene = this.stage.fill(alpha),
      near = clamp((26 - this.cam.now.dist) / 20, 0, 1);
    this.gfx.draw({ ...scene, lensing: this.state === 'title' ? 0.8 : 0.22 + near * 0.45 }, view);
    if (this.state === 'play') {
      this.hud.frame(dt);
      this.coach.update(dt);
    }
    this.slowness += (real * 1000 - this.slowness) * 0.03;
    this.since = (this.since ?? 0) + dt;
    if (this.since > 3 && !document.hidden) {
      if (this.slowness > 27 && this.scale > 0.5) {
        this.scale = Math.max(0.5, this.scale * 0.84);
        this.since = 0;
        this.size();
      } else if (this.scale <= 0.6 && this.slowness > 30 && this.gfx.dofOn) {
        this.gfx.dofOn = false;
        this.since = 0;
      }
    }
  }
}

try {
  const game = (window.game = new Game());
  game.load().catch((e) => {
    console.error(e);
    $('#veil p').textContent = 'Something in the box is broken. Reloading may help.';
  });
} catch (e) {
  console.error(e);
  $('#veil p').textContent = 'This game needs WebGL 2, which this browser does not offer.';
}
