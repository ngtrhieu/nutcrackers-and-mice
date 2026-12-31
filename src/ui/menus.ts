// The title screen, and everything that opens over the table.
import { fromLink } from '../app/share.ts';
import { writeSave } from '../app/save.ts';
import { $, $$ } from './page.ts';
import type { Game } from '../app/game.ts';

export type Dialog = 'menu' | 'over';

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class Menus {
  g: Game;
  /** The one that is open. */
  open: Dialog | null;

  constructor(game: Game) {
    this.g = game;
    this.open = null;
    this.screens(fromLink(location.search) ?? game.save.side);
  }

  /** Fills in how it went. It is shown a little later. */
  over() {
    const { world: w, you } = this.g,
      { winner, why } = w.over!,
      won = winner === you,
      d = $('#d-over'),
      left = [you, 1 - you].map((side) => w.mine(side).filter((s) => s.mode !== 'rout').length);
    d.querySelector('h2')!.textContent = won
      ? you
        ? 'The mice have the table'
        : 'The toys have it'
      : you
        ? 'Back behind the wainscot'
        : 'Mice on the tablecloth';
    d.querySelector('.story')!.textContent = won
      ? why === 'destroyed'
        ? 'There is nobody left to fight.'
        : 'The last of them have lost heart.'
      : why === 'destroyed'
        ? 'There is nobody left to send.'
        : 'What was left of your line has lost heart.';
    d.querySelector('dl')!.innerHTML = [
      ['Time', clock(w.time)],
      ['Your squads still standing', `${left[0]} of ${w.size[you]}`],
      ['Theirs', `${left[1]} of ${w.size[1 - you]}`],
    ]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');
  }
  dialog(name: Dialog) {
    this.closeDialog(true);
    this.open = name;
    const d = $(`#d-${name}`);
    d.hidden = false;
    d.scrollTop = 0;
    $('#shade').hidden = false;
    this.g.hud.tip(null);
    if (name === 'menu') {
      $<HTMLInputElement>('#v-music').value = String(this.g.save.music);
      $<HTMLInputElement>('#v-sound').value = String(this.g.save.sound);
    }
    d.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
  }
  /** `swap`: something else comes in its place. Otherwise the end of a battle stays until the player has chosen. */
  closeDialog(swap = false) {
    if (!this.open) return false;
    if (!swap && this.open === 'over') return true;
    $(`#d-${this.open}`).hidden = true;
    $('#shade').hidden = true;
    this.open = null;
    return true;
  }
  menu() {
    if (this.g.state !== 'play' || this.g.world.over) return;
    this.dialog('menu');
  }

  screens(usual: number) {
    const on = (q: string, fn: () => void) =>
      $(q).addEventListener('click', () => {
        this.g.wake();
        this.g.audio.sound('card');
        fn();
      });
    document.addEventListener('pointerdown', () => this.g.wake());
    document.addEventListener('keydown', () => this.g.wake());
    on('#m-back', () => this.closeDialog());
    on('#m-again', () => this.g.start(this.g.last!));
    on('#m-leave', () => this.g.leave());
    on('#o-again', () => this.g.start(this.g.last!));
    on('#o-swap', () => this.g.start({ side: 1 - this.g.you }));
    on('#o-leave', () => this.g.leave());
    for (const [q, k] of [
      ['#v-music', 'music'],
      ['#v-sound', 'sound'],
    ] as const)
      $(q).addEventListener('input', (e) => {
        this.g.save[k] = Number((e.target as HTMLInputElement).value);
        writeSave(this.g.save);
        this.g.audio.volume({ [k]: this.g.save[k] });
      });
    $('#shade').addEventListener('click', () => this.closeDialog());
    $$('#s-sides button').forEach((b, side) => {
      b.prepend(this.face('hero' + side));
      b.classList.toggle('on', side === usual);
      b.addEventListener('click', () => {
        this.g.wake();
        this.g.start({ side });
        $$('#s-sides button').forEach((o, i) => o.classList.toggle('on', i === side));
      });
    });
  }
  face(key: string) {
    const c = document.createElement('canvas'),
      f = this.g.faces[key];
    c.width = f.width;
    c.height = f.height;
    c.getContext('2d')!.drawImage(f, 0, 0);
    return c;
  }
}
