// The running game: which screen is up, which battle is on, and how one leads to the other.
// It owns the parts and starts and ends battles. What each part does is in its own file.
import { Audio } from '../audio/audio.ts';
import { Hearing } from '../audio/hearing.ts';
import { Renderer } from '../gfx/renderer.ts';
import { advance, demoBattle, quickBattle, storyBattle } from '../sim/battle.ts';
import { ALL, CHAPTERS } from '../sim/chapters.ts';
import { Camera } from '../ui/camera.ts';
import { LESSONS } from '../ui/lessons.ts';
import { Orders } from '../ui/orders.ts';
import { $ } from '../ui/page.ts';
import { Stage } from '../view/stage.ts';
import { Loop } from './loop.ts';
import {
  forgetTry,
  fromTry,
  readSwitches,
  turn,
  writeSwitches,
  type Switch,
  type Switches,
} from './prototype.ts';
import { readSave, writeSave, type Save } from './save.ts';
import { toLink } from './share.ts';
import { Tempo } from './tempo.ts';
import type { Commander } from '../sim/commander.ts';
import type { Chapter, Side, TableItem } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Coach } from '../ui/coach.ts';
import type { Controls } from '../ui/controls.ts';
import type { Hud } from '../ui/hud.ts';
import type { Menus } from '../ui/menus.ts';

type State = 'load' | 'title' | 'play';
/** Either a level of the story, or a quick battle with the other three. */
export interface Start {
  chapter?: number;
  seed?: number;
  foe?: number;
  side?: Side;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Game {
  state: State;
  paused: boolean;
  rate: number;
  /** The side the player is on. */
  you: Side;
  save: Save;
  /** What the player has turned on of the prototype. */
  tries: Switches;
  tempo: Tempo;
  canvas: HTMLCanvasElement;
  audio: Audio;
  cam: Camera;
  gfx: Renderer;
  stage: Stage;
  hearing: Hearing;
  orders: Orders;
  loop: Loop;
  // These need the page's fonts and the figures, so `load` makes them.
  /** The pictures on the cards. */
  faces!: Record<string, HTMLCanvasElement>;
  hud!: Hud;
  controls!: Controls;
  coach!: Coach;
  menus!: Menus;
  // And these belong to the battle that is on.
  world!: World;
  minds!: Commander[];
  chapter!: Chapter | null;
  last?: Start;
  losses!: number;
  table!: Set<TableItem>;
  briefed?: boolean;
  arrive!: () => void;
  arriving?: number;

  constructor() {
    this.state = 'load';
    this.paused = false;
    this.rate = 1;
    this.you = 0;
    this.save = readSave();
    this.tries = readSwitches();
    const asked = fromTry(location.search);
    if (asked) writeSwitches((this.tries = asked));
    this.tempo = new Tempo(this);
    this.canvas = $<HTMLCanvasElement>('#view');
    this.audio = new Audio();
    this.audio.level = { music: this.save.music, sound: this.save.sound };
    this.cam = new Camera();
    this.gfx = new Renderer(this.canvas);
    this.stage = new Stage(this.gfx);
    this.hearing = new Hearing(this);
    this.orders = new Orders(this);
    this.loop = new Loop(this);
  }
  get playing() {
    return this.state === 'play' && !this.stage.dealing && !this.open && !this.world.over;
  }
  /** What is open over the table. The browser checks use this and `closeDialog` too. */
  get open() {
    return this.menus.open;
  }
  closeDialog() {
    return this.menus.closeDialog();
  }
  wake() {
    this.audio.wake();
  }

  // ---------- the prototype ----------
  try(key: Switch, on: boolean) {
    this.tries = turn(this.tries, key, on);
    forgetTry();
    this.tried();
  }
  /** The switches have changed, or a battle has begun with them. */
  tried(keep = true) {
    const T = this.tries,
      w = this.world,
      was = w.hexes[this.you];
    if (keep) writeSwitches(T);
    document.body.dataset.try = Object.entries(T)
      .filter(([, v]) => v === true)
      .map(([k]) => k)
      .join(' ');
    this.stage.tries = T;
    this.stage.smooth = T.slow;
    w.facing = T.facing;
    w.spells = !T.nospells;
    if (T.nospells) this.controls.aim(null);
    w.hexes[this.you] = T.hexes;
    // Whoever has nothing to do steps onto a hex.
    if (T.hexes && !was)
      for (const s of w.mine(this.you)) if (!s.order && s.mode === 'idle') w.stand(s);
    if (!T.facing) for (const s of w.squads) s.kept = false;
    this.controls.box = null;
    this.controls.wheel = null;
    this.hud.squads.open();
  }
  ready() {
    return this.controls
      .chosen()
      .filter((s) => s.mode !== 'rout')
      .map((s) => s.id);
  }
  holding() {
    return this.controls.press?.kind === 'piece' || this.hud.squads.held;
  }
  carryOn() {
    this.tempo.carryOn();
    this.audio.sound('pick');
  }

  // ---------- which screen ----------
  show(state: State) {
    this.state = state;
    document.body.dataset.state = state;
  }
  title() {
    this.show('title');
    this.menus.closeDialog();
    this.chapter = null;
    this.paused = false;
    document.body.classList.remove('paused');
    this.you = 0;
    this.demo();
    this.audio.heat = 0;
    this.audio.play('plum', true);
    this.coach.clear();
    this.hud.tipEl.hidden = true;
    this.menus.front();
  }
  leave() {
    history.replaceState(null, '', location.pathname);
    this.menus.open && (this.state = 'title');
    this.menus.closeDialog(true);
    this.title();
  }
  demo() {
    const { world: w, minds } = demoBattle(Math.floor(Math.random() * 9999));
    this.world = w;
    this.minds = minds;
    this.stage.quiet = true;
    this.stage.you = 0;
    this.stage.open(w, { deal: false });
    this.stage.night = 0.25;
    this.loop.acc = 0;
    this.rate = 1;
    this.cam.go({ x: 0, z: 0, yaw: -0.5, tilt: -0.1, dist: 24 }, true);
    for (let i = 0; i < 260; i++) {
      advance(this);
      w.events.length = 0;
    }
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
    this.menus.closeDialog();
    this.chapter = o.chapter === undefined ? null : CHAPTERS[o.chapter];
    const C = this.chapter;
    this.you = C ? 0 : o.side!;
    const { world: w, minds } = C
      ? storyBattle(C)
      : quickBattle({ seed: o.seed!, foe: o.foe!, side: this.you });
    this.world = w;
    this.minds = minds;
    this.table = new Set();
    this.reveal(C?.first);
    this.loop.acc = 0;
    this.rate = 1;
    this.paused = false;
    document.body.classList.remove('paused');
    this.stage.quiet = false;
    this.stage.you = this.you;
    this.stage.open(w);
    this.stage.night = 0;
    this.controls.sel.clear();
    this.controls.groups = {};
    this.tempo.reset();
    this.tried(false);
    this.controls.aim(null);
    this.controls.home = null;
    this.hearing.heat = 0;
    this.audio.heat = 0;
    this.show('play');
    this.hud.open();
    this.hud.drawBar();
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
      this.menus.brief(C, o.chapter!);
    } else history.replaceState(null, '', toLink(o));
  }
  /** The player has read what the level is about. */
  briefingRead() {
    this.stage.start = this.stage.time;
    this.briefed = true;
    clearTimeout(this.arriving);
    this.arriving = setTimeout(() => this.arrive(), 2300);
  }
  finish() {
    const { winner, why } = this.world.over!,
      won = winner === this.you,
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
      writeSave(this.save);
    }
    if (!won) this.losses++;
    this.menus.over();
    setTimeout(
      () => {
        if (this.state === 'play' && this.world.over) this.menus.dialog('over');
      },
      why === 'castle' ? 3400 : 2400,
    );
  }

  // ---------- the clock, the sound and the view ----------
  pause(v = !this.paused) {
    if (this.state !== 'play') return;
    this.paused = v;
    document.body.classList.toggle('paused', v);
    this.hud.drawBar();
    this.audio.sound('pick');
    if (v) this.orders.did('pause');
  }
  pace(d: number) {
    const all = [0.5, 1, 2, 3];
    let i = all.indexOf(this.rate);
    i = d ? clamp(i + d, 0, 3) : (i + 1) % 4;
    this.rate = all[i];
    this.hud.drawBar();
    this.hud.note(`Speed ×${this.rate === 0.5 ? '½' : this.rate}`);
  }
  mute() {
    this.wake();
    this.audio.mute(!this.audio.muted);
    this.hud.drawBar();
  }
  hide() {
    document.body.classList.toggle('bare');
    this.stage.quiet = document.body.classList.contains('bare');
  }
  home() {
    const c = this.world.castles[this.you];
    this.cam.go({ x: c.x * 0.7, z: c.z * 0.75 });
  }
}
