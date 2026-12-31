// The running game: which screen is up, which battle is on, and how one leads to the other.
// It owns the parts and starts and ends battles. What each part does is in its own file.
import { Audio } from '../audio/audio.ts';
import { Hearing } from '../audio/hearing.ts';
import { Renderer } from '../gfx/renderer.ts';
import { advance, demoBattle, newBattle } from '../sim/battle.ts';
import { HALF_H } from '../sim/map.ts';
import { Camera } from '../ui/camera.ts';
import { $ } from '../ui/page.ts';
import { Stage } from '../view/stage.ts';
import { Loop } from './loop.ts';
import { readSave, writeSave, type Save } from './save.ts';
import { Tempo } from './tempo.ts';
import type { Machine } from '../sim/machine.ts';
import type { Side } from '../sim/types.ts';
import type { World } from '../sim/world.ts';
import type { Controls } from '../ui/controls.ts';
import type { Hud } from '../ui/hud.ts';
import type { Menus } from '../ui/menus.ts';

type State = 'load' | 'title' | 'play';
export interface Start {
  side: Side;
  /** Decides what is left to chance: when each cannon is first loaded, and so on. */
  seed?: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** How far the army is from the middle of the screen at the start. */
const ASIDE = 3;
export class Game {
  state: State;
  paused: boolean;
  rate: number;
  /** The side the player is on. */
  you: Side;
  save: Save;
  tempo: Tempo;
  canvas: HTMLCanvasElement;
  audio: Audio;
  cam: Camera;
  gfx: Renderer;
  stage: Stage;
  hearing: Hearing;
  loop: Loop;
  // These need the page's fonts and the figures, so `load` makes them.
  /** The pictures on the cards. */
  faces!: Record<string, HTMLCanvasElement>;
  hud!: Hud;
  controls!: Controls;
  menus!: Menus;
  // And these belong to the battle that is on.
  world!: World;
  minds!: Machine[];
  last?: Start;

  constructor() {
    this.state = 'load';
    this.paused = false;
    this.rate = 1;
    this.you = 0;
    this.save = readSave();
    this.tempo = new Tempo(this);
    this.canvas = $<HTMLCanvasElement>('#view');
    this.audio = new Audio();
    this.audio.level = { music: this.save.music, sound: this.save.sound };
    this.cam = new Camera();
    this.gfx = new Renderer(this.canvas);
    this.stage = new Stage(this.gfx);
    this.hearing = new Hearing(this);
    this.loop = new Loop(this);
  }
  get playing() {
    return this.state === 'play' && !this.open && !this.world.over;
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

  holding() {
    const { squads, pad, map } = this.hud;
    return this.controls.press?.kind === 'piece' || squads.held || pad.held || map.held;
  }
  surveying() {
    return this.cam.high;
  }
  // ---------- which screen ----------
  show(state: State) {
    this.state = state;
    document.body.dataset.state = state;
  }
  title() {
    this.show('title');
    this.menus.closeDialog(true);
    this.paused = false;
    document.body.classList.remove('paused', 'placing');
    this.you = 0;
    this.demo();
    this.audio.heat = 0;
    this.audio.play('plum', true);
    this.hud.tip(null);
  }
  leave() {
    history.replaceState(null, '', location.pathname);
    this.title();
  }
  demo() {
    const { world, minds } = demoBattle(Math.floor(Math.random() * 9999));
    this.take(world, minds, true);
    this.stage.night = 0.25;
    this.cam.go({ x: 0, z: 0, yaw: -0.5, tilt: -0.12, dist: 24 }, true);
    // The armies have met by the time anybody looks.
    for (let i = 0; i < 900; i++) {
      advance(this);
      world.events.length = 0;
    }
  }
  take(world: World, minds: Machine[], quiet: boolean) {
    this.world = world;
    this.minds = minds;
    this.stage.quiet = quiet;
    this.stage.you = this.you;
    this.stage.open(world);
    this.loop.acc = 0;
    this.rate = 1;
  }

  /** A new battle. The player places the squads first. */
  start({ side, seed = Math.floor(Math.random() * 1e6) }: Start) {
    this.last = { side };
    this.menus.closeDialog(true);
    this.you = side;
    this.save.side = side;
    writeSave(this.save);
    const { world, minds } = newBattle({ seed, side });
    this.take(world, minds, false);
    this.stage.night = 0;
    this.paused = false;
    document.body.classList.remove('paused');
    document.body.classList.add('placing');
    this.controls.sel.clear();
    this.tempo.reset();
    this.hearing.heat = 0;
    this.audio.heat = 0;
    this.show('play');
    this.hud.open();
    this.hud.drawBar();
    const yaw = side ? Math.PI : 0;
    this.cam.go({ x: 0, z: 0, yaw, tilt: 0, dist: 66 }, true);
    this.cam.speed = 2;
    this.cam.go(this.lines());
    this.audio.play('march', true);
  }
  /** Before the start all rows the player can use, then the player's army, clear of the cards and a little to the right, clear of the
   * tray of the camera. */
  lines() {
    const back = this.you ? -1 : 1,
      mine = this.world.mine(this.you).filter((s) => s.mode !== 'rout');
    if (!this.world.started || !mine.length)
      return { x: -ASIDE * back, z: (HALF_H - 13.3) * back, dist: this.cam.usual };
    const mean = (k: 'x' | 'z') => mine.reduce((sum, s) => sum + s[k], 0) / mine.length;
    return { x: mean('x') - ASIDE * back, z: mean('z') + 1 * back, dist: this.cam.usual };
  }
  /** The squads are where the player wants them. */
  begin() {
    if (!this.playing || this.world.started) return;
    this.world.started = true;
    document.body.classList.remove('placing');
    this.controls.letGo();
    this.audio.sound('taken');
    this.cam.speed = 2.5;
    this.cam.go(this.lines());
  }
  finish() {
    const won = this.world.over!.winner === this.you;
    this.audio.play(null, true);
    this.audio.sound(won ? 'win' : 'lose');
    this.controls.letGo();
    this.hud.tip(null);
    $('#alert').hidden = true;
    this.menus.over();
    setTimeout(() => {
      if (this.state === 'play' && this.world.over) this.menus.dialog('over');
    }, 2600);
  }

  // ---------- the clock, the sound and the view ----------
  pause(v = !this.paused) {
    if (this.state !== 'play') return;
    this.paused = v;
    document.body.classList.toggle('paused', v);
    this.hud.drawBar();
    this.audio.sound('pick');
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
  /** The view as it was at first: over the player's lines, or only turned and tilted back. */
  home(all = true) {
    this.cam.back();
    if (all) this.cam.go(this.lines());
  }
}
