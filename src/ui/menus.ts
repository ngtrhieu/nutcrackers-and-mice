// The title screen, the setup of a quick battle, the list of levels, and everything that opens over the table.
import { boardNumber, fromLink, newBoard, toLink } from '../app/share.ts';
import { writeSave } from '../app/save.ts';
import { CHAPTERS, advice } from '../sim/chapters.ts';
import { LEVELS } from '../sim/commander.ts';
import { $, $$ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Quick } from '../sim/battle.ts';
import type { Chapter } from '../sim/types.ts';

export type Dialog = 'brief' | 'menu' | 'over' | 'help' | 'pad';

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

export class Menus {
  g: Game;
  /** The one that is open. */
  open: Dialog | null;
  /** What the setup screen shows. */
  pick: Quick;
  /** The page was opened with a link to a board. */
  invited: boolean;

  constructor(game: Game) {
    this.g = game;
    this.open = null;
    const usual = { seed: newBoard(), foe: game.save.foe, side: game.save.side },
      link = fromLink(location.search, usual);
    this.pick = link ?? usual;
    this.invited = !!link;
    this.screens();
  }
  /** The first thing on the title screen. A link goes straight to its board, once. */
  front() {
    this.panel(this.invited ? 'setup' : 'home');
    this.invited = false;
  }

  // ---------- the title screen ----------
  panel(name: 'home' | 'setup' | 'story') {
    for (const p of $$('#title [data-panel]')) p.hidden = p.dataset.panel !== name;
    if (name === 'setup') this.drawSetup();
    if (name === 'story') this.drawStory();
  }

  // ---------- dialogs ----------
  brief(C: Chapter, i: number) {
    const d = $('#d-brief');
    d.querySelector('small')!.textContent = `Level ${i + 1}: ${C.tag}`;
    d.querySelector('h2')!.textContent = C.name;
    d.querySelector('.story')!.textContent = C.story;
    d.querySelector('.goal')!.textContent = C.goalText;
    this.dialog('brief');
    this.g.audio.sound('clock');
  }
  /** Fills in how it went. It is shown a little later. */
  over() {
    const { winner, why } = this.g.world.over!,
      won = winner === this.g.you,
      S = this.g.world.sides,
      d = $('#d-over');
    const end = this.g.chapter && won && this.g.last!.chapter === CHAPTERS.length - 1;
    d.querySelector('h2')!.textContent = end
      ? 'Merry Christmas'
      : won
        ? this.g.you
          ? 'The mice have the table'
          : 'The toys have it'
        : this.g.you
          ? 'Back behind the wainscot'
          : 'Mice on the tablecloth';
    d.querySelector('.story')!.textContent =
      won && this.g.chapter?.won
        ? this.g.chapter.won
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
    const tip = d.querySelector<HTMLElement>('.tip')!;
    tip.hidden = won || !this.g.chapter?.check || this.g.losses < 2;
    if (!tip.hidden) tip.textContent = advice(this.g.world);
    const rows = [
      ['Time', clock(this.g.world.time)],
      ['Figures felled', S[this.g.you].kills],
      ['Figures lost', S[this.g.you].lost],
      ['Villages taken', S[this.g.you].taken],
      ['Sugar spent', Math.round(S[this.g.you].spent)],
    ];
    d.querySelector('dl')!.innerHTML = rows
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');
    const next = $('#o-next');
    next.hidden = !(this.g.chapter && won) || end!;
    $('#o-again').textContent = won ? 'Play it again' : 'Try again';
    $('#o-new').hidden = !!this.g.chapter;
    $('#o-link').hidden = !!this.g.chapter;
  }
  dialog(name: Dialog) {
    this.closeDialog(true);
    this.open = name;
    const d = $(`#d-${name}`);
    d.hidden = false;
    $('#shade').hidden = false;
    this.g.hud.tip(null);
    if (name === 'menu') {
      $<HTMLInputElement>('#v-music').value = String(this.g.save.music);
      $<HTMLInputElement>('#v-sound').value = String(this.g.save.sound);
    }
    d.querySelector<HTMLElement>('.main')?.focus({ preventScroll: true });
  }
  closeDialog(swap = false) {
    if (!this.open) return false;
    if (!swap && this.open === 'over' && this.g.state === 'play') return true;
    const was = this.open;
    $(`#d-${was}`).hidden = true;
    $('#shade').hidden = true;
    this.open = null;
    if (was === 'brief') this.g.briefingRead();
    return true;
  }
  menu() {
    if (this.g.state !== 'play' || this.g.world.over) return;
    this.dialog('menu');
  }

  /** Buttons for the board number. A phone's own keyboard would come up across a game that lies on its side. */
  pad() {
    const field = $<HTMLInputElement>('#s-seed'),
      d = $('#d-pad'),
      shown = d.querySelector('output')!;
    let typed = '';
    const draw = () => {
        shown.textContent = typed || String(this.pick.seed);
        shown.classList.toggle('old', !typed);
      },
      type = (k: string) => {
        typed = k === '⌫' ? typed.slice(0, -1) : (typed + k).slice(0, field.maxLength);
        this.g.audio.sound('pick');
        draw();
      };
    const open = () => {
      field.blur();
      typed = '';
      draw();
      this.dialog('pad');
    };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '⌫']) {
      const b = document.createElement('button');
      b.textContent = k;
      if (k === '⌫') b.setAttribute('aria-label', 'Rub out');
      b.addEventListener('click', () => type(k));
      d.querySelector('.digits')!.append(b);
    }
    // Real keys work on it too: some tablets have them.
    addEventListener('keydown', (e) => {
      if (this.open !== 'pad' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) type(e.key);
      else if (e.key === 'Backspace') type('⌫');
      else if (e.key === 'Enter' && !e.repeat) take();
      else return;
      e.preventDefault(); // or Enter would press the button that was touched last as well
    });
    const take = () => {
      if (typed) this.pick.seed = boardNumber(typed);
      this.drawSetup();
      this.closeDialog();
    };
    d.querySelector('.main')!.addEventListener('click', take);
    field.readOnly = matchMedia('(pointer: coarse)').matches; // and so no keyboard comes up
    field.addEventListener('click', () => {
      if (field.readOnly) open();
    });
    field.addEventListener('keydown', (e) => {
      if (!field.readOnly || !/^(\d|Enter|Backspace)$/.test(e.key)) return;
      e.stopPropagation();
      e.preventDefault();
      open();
      if (/^\d$/.test(e.key)) type(e.key);
    });
  }
  screens() {
    const on = (q: string, fn: () => void) =>
      $(q).addEventListener('click', () => {
        this.g.wake();
        this.g.audio.sound('card');
        fn();
      });
    document.addEventListener('pointerdown', () => this.g.wake());
    document.addEventListener('keydown', () => this.g.wake());
    on('#t-story', () =>
      this.g.save.chapter ? this.panel('story') : this.g.start({ chapter: 0 }),
    );
    on('#t-battle', () => this.panel('setup'));
    on('#t-help', () => this.dialog('help'));
    for (const b of $$('.back'))
      b.addEventListener('click', () => {
        this.g.audio.sound('card');
        this.panel('home');
      });
    on('#s-play', () =>
      this.g.start({ seed: this.pick.seed, foe: this.pick.foe, side: this.pick.side }),
    );
    on('#s-dice', () => {
      this.pick.seed = newBoard();
      this.drawSetup();
    });
    on('#s-today', () => {
      this.pick.seed = today();
      this.drawSetup();
    });
    $('#s-seed').addEventListener('change', (e) => {
      this.pick.seed = boardNumber((e.target as HTMLInputElement).value);
      this.drawSetup();
    });
    this.pad();
    on('#m-back', () => this.closeDialog());
    on('#m-again', () => this.g.start(this.g.last!));
    on('#m-help', () => this.dialog('help'));
    on('#m-leave', () => this.g.leave());
    on('#h-close', () => this.closeDialog());
    on('#b-begin', () => this.closeDialog());
    on('#o-next', () => this.g.start({ chapter: this.g.last!.chapter! + 1 }));
    on('#o-again', () => this.g.start(this.g.last!));
    on('#o-new', () => this.g.start({ ...this.g.last, seed: newBoard() }));
    on('#o-leave', () => this.g.leave());
    on('#o-link', () => this.share());
    for (const [q, k] of [
      ['#v-music', 'music'],
      ['#v-sound', 'sound'],
    ] as const)
      $(q).addEventListener('input', (e) => {
        this.g.save[k] = Number((e.target as HTMLInputElement).value);
        writeSave(this.g.save);
        this.g.audio.volume({ [k]: this.g.save[k] });
      });
    $('#shade').addEventListener('click', () => {
      if (this.open && ['help', 'menu', 'pad'].includes(this.open)) this.closeDialog();
    });
    $$('#s-sides button').forEach((b, i) => {
      b.prepend(this.face('hero' + i));
      b.addEventListener('click', () => {
        this.pick.side = i;
        this.g.save.side = i;
        writeSave(this.g.save);
        this.g.audio.sound('pick');
        this.drawSetup();
      });
    });
    LEVELS.forEach((L, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<b>${L.name}</b><small>${L.text}</small>`;
      b.addEventListener('click', () => {
        this.pick.foe = i;
        this.g.save.foe = i;
        writeSave(this.g.save);
        this.g.audio.sound('pick');
        this.drawSetup();
      });
      $('#s-foes').append(b);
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
          locked = i > this.g.save.chapter;
        b.className = 'chapter';
        b.disabled = locked;
        b.innerHTML = `<i>${i + 1}</i><span><b>${C.name}</b><small>${locked ? 'Finish the one before' : C.tag}</small></span><em>${i < this.g.save.chapter ? '★' : ''}</em>`;
        b.addEventListener('click', () => {
          this.g.wake();
          this.g.start({ chapter: i });
        });
        return b;
      }),
    );
  }
  async share() {
    const url = `${location.origin}${location.pathname}${toLink(this.g.last!)}`;
    try {
      await navigator.clipboard.writeText(url);
      $('#o-link').textContent = 'Link copied';
    } catch {
      $('#o-link').textContent = `Board ${this.g.last!.seed}`;
    }
    setTimeout(() => {
      $('#o-link').textContent = 'Copy a link to this board';
    }, 2600);
  }
}
