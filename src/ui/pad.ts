// What the chosen squad can do, under the thumb at the right edge: its ability, its formation and the way it faces.
// Every button works the same way. Hold it: time slows, and what there is to choose opens around the thumb, like a pie. Swipe towards one and
// let go to choose it. Let go without a swipe and nothing happens. Held a little longer, the left side says what it is.
// They lie on a tray. It listens, and a little around it, so that a touch beside a button never reaches the board.
import { FORM, FORMS, CHANGE, shape } from '../sim/forms.ts';
import { MIDDLE, angleOf, forward, height } from '../sim/map.ts';
import { locked } from '../sim/fight.ts';
import { ICON, svg, type IconKey } from './icons.ts';
import { $ } from './page.ts';
import type { Game } from '../app/game.ts';
import type { Facing, Form, Squad } from '../sim/types.ts';

type Kind = 'skill' | 'form' | 'face';
/** One thing to choose. */
interface Choice {
  icon: IconKey;
  name: string;
  text: string;
  /** How good it is at a few things, 0 to 3. */
  rates?: [what: string, n: number][];
  /** Where it opens, in degrees: 180 is to the left, 90 is up. */
  at: number;
  on: boolean;
  form?: Form;
  run: () => void;
}
interface Hold {
  kind: Kind;
  pointer: number;
  id: number;
  from: [number, number];
  /** Half the width of the button. */
  size: number;
  since: number;
  choices: Choice[];
  /** What the finger points at: one of the choices, or for facing one of the six ways. */
  pick: number;
  drawn: string;
}
const WAYS: Facing[] = [0, 1, 2, 3, 4, 5],
  AWAY = 24, // pixels a finger has to go to mean one of the choices
  READ = 550, // milliseconds until the left side explains
  // The pie around a held button, in pixels: the gap to it, how wide its slices are, and how wide those for facing, which have
  // nothing to read in them.
  GAP = 6,
  WIDE = 81,
  NARROW = 31,
  BOX = 130, // half of the picture they are drawn in
  SLICE = 60; // degrees

/** A slice of a ring, from one angle to another, clockwise from straight up. */
const slice = (from: number, to: number, r0: number, r1: number) => {
    const p = (a: number, r: number) =>
      `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
    return `M${p(from, r0)}L${p(from, r1)}A${r1} ${r1} 0 0 1 ${p(to, r1)}L${p(to, r0)}A${r0} ${r0} 0 0 0 ${p(from, r0)}z`;
  },
  round = (what: string) =>
    `<svg viewBox="${-BOX} ${-BOX} ${2 * BOX} ${2 * BOX}" aria-hidden="true">${what}</svg>`;

const STANCE: Record<Form, { text: string; rates: Choice['rates'] }> = {
  compact: {
    text: 'Shoulder to shoulder on one hex. Best in a close fight, but easy to shoot at and to get round.',
    rates: [
      ['Close fight', 3],
      ['Width', 1],
      ['Turning', 2],
      ['Under fire', 1],
    ],
  },
  line: {
    text: 'Two hexes wide. Covers ground and makes them fight your front, but is slow to turn.',
    rates: [
      ['Close fight', 2],
      ['Width', 2],
      ['Turning', 1],
      ['Under fire', 2],
    ],
  },
  scattered: {
    text: 'Loose, over three hexes. Hard to shoot, no weak side, but can’t brace and is worst in a close fight.',
    rates: [
      ['Close fight', 1],
      ['Width', 3],
      ['Turning', 3],
      ['Under fire', 3],
    ],
  },
};

export class Pad {
  g: Game;
  box: HTMLElement;
  fan: HTMLElement;
  about: HTMLElement;
  buttons: Record<Kind, HTMLButtonElement>;
  hold: Hold | null;

  constructor(game: Game) {
    this.g = game;
    this.box = $('#pad');
    this.fan = $('#choices');
    this.about = $('#about');
    this.hold = null;
    this.buttons = { skill: $('#p-skill'), form: $('#p-form'), face: $('#p-face') };
    const on = (type: 'down' | 'move' | 'up' | 'cancel', f: (e: PointerEvent) => void) =>
      this.box.addEventListener(`pointer${type}`, f);
    on('down', (e) => this.down(e));
    on('move', (e) => this.move(e));
    on('up', (e) => this.up(e));
    on('cancel', (e) => e.pointerId === this.hold?.pointer && this.close());
    this.box.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.close());
  }
  /** A button is held: time may slow. */
  get held() {
    return !!this.hold;
  }

  // ---------- the finger ----------
  down(e: PointerEvent) {
    e.preventDefault();
    this.g.wake();
    const kind = (e.target as Element).closest<HTMLElement>('[data-pad]')?.dataset.pad as
        Kind | undefined,
      s = this.g.controls.chosen();
    if (this.hold || e.button !== 0 || !this.g.playing || !kind || !s) return;
    this.box.setPointerCapture(e.pointerId);
    const r = this.buttons[kind].getBoundingClientRect();
    this.hold = {
      kind,
      pointer: e.pointerId,
      id: s.id,
      from: [r.left + r.width / 2, r.top + r.height / 2],
      size: r.width / 2,
      since: performance.now(),
      choices: kind === 'form' ? this.forms(s) : kind === 'skill' ? this.skills(s) : [],
      pick: -1,
      drawn: '',
    };
    this.g.audio.sound('pick');
    this.show();
    this.clear(s);
  }
  move(e: PointerEvent) {
    const H = this.hold;
    if (!H || e.pointerId !== H.pointer) return;
    const dx = e.clientX - H.from[0],
      dy = e.clientY - H.from[1],
      was = H.pick;
    H.pick = -1;
    if (Math.hypot(dx, dy) >= AWAY) {
      if (H.kind === 'face') H.pick = this.way(dx, dy);
      else {
        const a = (Math.atan2(-dy, dx) * 180) / Math.PI,
          off = (c: Choice) => Math.abs(((a - c.at + 540) % 360) - 180),
          best = H.choices.reduce((p, c, i) => (off(c) < off(H.choices[p]) ? i : p), 0);
        // To the right there is nothing. That is another way to let it be.
        if (off(H.choices[best]) < 60) H.pick = best;
      }
    }
    if (H.pick !== was && H.pick >= 0 && navigator.userActivation?.hasBeenActive)
      navigator.vibrate?.(5);
    this.show();
  }
  up(e: PointerEvent) {
    const H = this.hold;
    if (!H || e.pointerId !== H.pointer) return;
    this.move(e);
    this.close();
    if (H.pick < 0 || !this.g.playing || this.g.controls.chosen()?.id !== H.id) return;
    if (H.kind === 'face') this.g.controls.face(H.pick as Facing);
    else H.choices[H.pick].run();
  }
  close() {
    this.hold = null;
    this.box.classList.remove('open');
    this.fan.hidden = this.about.hidden = true;
    for (const b of Object.values(this.buttons)) b.classList.remove('held');
  }
  /** Slides the view if the squad is out of sight, or under what has opened: nobody can turn what they can't see. */
  clear(s: Squad) {
    const { cam } = this.g,
      W = innerWidth,
      H = innerHeight,
      p = cam.screen(s.x, height(s.x, s.z), s.z, W, H),
      // What moves the camera lies at the left edge, and may cover it too.
      over = ['#eye', '#north']
        .map((q) => $(q).getBoundingClientRect())
        .find((r) => p && p[1] > r.top - 20 && p[1] < r.bottom + 20),
      left = !this.about.hidden
        ? this.about.offsetLeft + this.about.offsetWidth + 95
        : over
          ? over.right + 25
          : 40,
      right = this.hold?.kind === 'face' ? 170 : 230,
      top = Math.min(110, H * 0.3),
      low = $('#roster').getBoundingClientRect().top - 30;
    if (!p) return;
    const x = Math.min(W - right, Math.max(left, p[0])),
      y = Math.min(low, Math.max(top, p[1]));
    if (Math.hypot(x - p[0], y - p[1]) < 2) return;
    const a = cam.ground(p[0], p[1], W, H, height),
      b = cam.ground(x, y, W, H, height);
    if (a && b) cam.go({ x: cam.now.x + a[0] - b[0], z: cam.now.z + a[1] - b[1] });
  }
  /** Where the arrow goes while a squad is being turned, and whether the finger already says which way. */
  turning() {
    const H = this.hold,
      s = this.g.controls.chosen();
    if (H?.kind !== 'face' || !s || this.why('face', s)) return null;
    const { aim, troops } = this.g.stage,
      sure = H.pick >= 0,
      dir = angleOf(sure ? (H.pick as Facing) : this.g.controls.faces(s)),
      cells = s.order?.kind === 'go' ? (aim?.plan?.cells ?? s.goal) : null,
      t = troops.by.get(s.id);
    if (!cells?.length) return { x: t?.x ?? s.x, z: t?.z ?? s.z, dir, sure };
    const mean = (k: 0 | 1) => cells.reduce((n, c) => n + MIDDLE[c][k], 0) / cells.length;
    return { x: mean(0), z: mean(1), dir, sure };
  }
  /** Which of the six slices the finger is over. */
  way(dx: number, dy: number): Facing {
    const a = Math.atan2(dx, -dy),
      off = (d: Facing) =>
        Math.abs(Math.atan2(Math.sin(a - this.seen(d)), Math.cos(a - this.seen(d))));
    return WAYS.reduce((p, d) => (off(d) < off(p) ? d : p));
  }

  // ---------- what there is to choose ----------
  forms(s: Squad): Choice[] {
    const now = s.forming > this.g.world.time ? s.next : s.form,
      all = FORMS.filter((f) => f !== 'scattered' || s.type !== 'gun');
    return all.map((form, i) => ({
      icon: form,
      name: FORM[form].name,
      ...STANCE[form],
      at: all.length === 3 ? [120, 180, 240][i] : [150, 210][i],
      on: form === now,
      form,
      run: () => this.g.controls.form(form),
    }));
  }
  skills(s: Squad): Choice[] {
    if (s.type !== 'rider') return [];
    return [true, false].map((again) => ({
      icon: again ? 'cycle' : 'guard',
      name: again ? 'Charge again' : 'Stay in',
      text: again
        ? 'After a charge they pull back in a straight line and charge again, if there is room for it.'
        : 'After a charge they stay and fight on where they are.',
      at: again ? 150 : 210,
      on: s.cycle === again,
      run: () => this.g.controls.cycle(again),
    }));
  }
  /** Why it can't be done now, or an empty string. */
  why(kind: Kind, s: Squad): string {
    if (kind === 'skill') return '';
    if (kind === 'face' && s.order?.kind === 'attack') return 'They face whoever they attack.';
    return locked(this.g.world, s) ? 'Not in the middle of a fight.' : '';
  }

  // ---------- drawing ----------
  /** A way to look as an angle on the dial, clockwise from straight up. It lies there as on a map from above, turned as the view
   * is. As the camera sees it, from the side, half of the slices would be too thin for a thumb. */
  seen(d: Facing) {
    const { cam } = this.g,
      yaw = cam.turn(cam.now),
      [x, z] = forward(angleOf(d));
    return Math.atan2(
      x * Math.cos(yaw) - z * Math.sin(yaw),
      -x * Math.sin(yaw) - z * Math.cos(yaw),
    );
  }
  /** Ten times a second, and when a squad is chosen. */
  draw() {
    const s = this.g.controls.chosen(),
      show = !!s && s.mode !== 'rout';
    this.box.hidden = !show;
    if (!show) {
      if (this.hold) this.close();
      return;
    }
    if (this.hold && this.hold.id !== s.id) this.close();
    const { skill, form, face } = this.buttons,
      { time } = this.g.world,
      changing = s.forming > time;
    skill.hidden = s.type !== 'rider';
    skill.classList.toggle('on', s.cycle);
    form.hidden = s.type === 'hero';
    this.picture(form, changing ? s.next : s.form);
    form.style.setProperty('--k', String(changing ? 1 - (s.forming - time) / CHANGE : 1));
    form.classList.toggle('busy', !!this.why('form', s));
    face.classList.toggle('busy', !!this.why('face', s));
    this.point(s);
  }
  picture(b: HTMLElement, icon: IconKey) {
    if (b.dataset.now === icon) return;
    b.dataset.now = icon;
    b.innerHTML = svg(icon);
  }
  point(s: Squad) {
    const H = this.hold,
      dir = H?.kind === 'face' && H.pick >= 0 ? H.pick : this.g.controls.faces(s);
    this.buttons.face.style.setProperty('--turn', `${this.seen(dir as Facing).toFixed(3)}rad`);
  }
  /** Every frame while it is held: what is open, and on the snow what it would look like. */
  show() {
    const H = this.hold,
      s = this.g.controls.chosen();
    if (!H || !s) return;
    const why = this.why(H.kind, s),
      read = performance.now() - H.since > READ,
      c = H.choices[H.pick] as Choice | undefined,
      // The view can still be moving, and the slices for facing turn with it.
      drawn = [H.pick, read, why, H.kind === 'face' && this.seen(0).toFixed(2)].join();
    this.foresee(s, H, why);
    if (H.kind === 'face') this.point(s);
    if (drawn === H.drawn) return;
    H.drawn = drawn;
    for (const [k, b] of Object.entries(this.buttons)) b.classList.toggle('held', k === H.kind);
    this.box.classList.add('open');
    this.fan.hidden = false;
    this.fan.style.translate = `${H.from[0]}px ${H.from[1]}px`;
    this.fan.classList.toggle('busy', !!why);
    this.fan.dataset.kind = H.kind;
    this.fan.innerHTML = H.kind === 'face' ? this.dial(s, H) : this.pie(H);
    const opens = read && this.about.hidden;
    this.about.hidden = !read;
    if (!read) return;
    // Without a swipe it is about what the squad does now.
    const q = c ?? H.choices.find((o) => o.on),
      turn = FORM[s.form].turn,
      [icon, name, text]: [string, string, string] = q
        ? [svg(q.icon), q.name, q.text]
        : [
            ARROW,
            'Facing',
            `Swipe the way they should look. ${s.form === 'scattered' ? 'Scattered, they have no weak side, so nobody can take them from behind.' : 'A blow from the side or behind does more harm and frightens them.'} Turning right round takes ${turn} seconds as they stand.`,
          ],
      rates = (q?.rates ?? [])
        .map(([what, n]) => `<dt>${what}</dt><dd data-n="${n}"><i></i><i></i><i></i></dd>`)
        .join('');
    this.about.innerHTML = `<h3>${icon}${name}${q?.on ? '<small>now</small>' : ''}</h3><p>${text}</p>${rates && `<dl>${rates}</dl>`}${why && `<p class="why">${why}</p>`}`;
    if (opens) this.clear(s);
  }
  /** One slice for each choice, with its picture and its name. */
  pie(H: Hold) {
    const half = (SLICE / 2) * (Math.PI / 180),
      inner = H.size + GAP,
      outer = inner + WIDE;
    return round(
      H.choices
        .map((c, i) => {
          const a = ((90 - c.at) * Math.PI) / 180,
            r = (inner + outer) / 2 + 2,
            x = Math.sin(a) * r,
            y = -Math.cos(a) * r,
            words = c.name.split(' '),
            top = y - (words.length > 1 ? 23 : 17);
          return `<g class="slice ${c.on ? 'on' : ''} ${i === H.pick ? 'pick' : ''}"><path class="back" d="${slice(a - half, a + half, inner, outer)}"/>${c.on ? `<path class="now" d="${slice(a - half, a + half, outer - 5, outer)}"/>` : ''}<path transform="translate(${(x - 14).toFixed(1)} ${(top - 3).toFixed(1)}) scale(1.17)" fill-rule="evenodd" d="${ICON[c.icon]}"/>${words.map((w, n) => `<text x="${x.toFixed(1)}" y="${(top + 38 + n * 13).toFixed(1)}">${w}</text>`).join('')}</g>`;
        })
        .join(''),
    );
  }
  /** Six slices, one for each way to look. */
  dial(s: Squad, H: Hold) {
    const now = this.g.controls.faces(s),
      inner = H.size + GAP,
      outer = inner + NARROW;
    return round(
      WAYS.map((d) => {
        const a = this.seen(d),
          half = Math.PI / 6,
          back = slice(a - half, a + half, inner, outer),
          edge = slice(a - half, a + half, outer - 4, outer);
        return `<g class="slice ${d === now ? 'on' : ''} ${d === H.pick ? 'pick' : ''}"><path class="back" d="${back}"/>${d === now ? `<path class="now" d="${edge}"/>` : ''}<path transform="rotate(${((a * 180) / Math.PI).toFixed(1)}) translate(0 ${-(inner + outer) / 2 + 1})" d="M0-10L8.500 0H3V8H-3V0H-8.500z"/></g>`;
      }).join(''),
    );
  }
  foresee(s: Squad, H: Hold, why: string) {
    const { stage, world: w, controls } = this.g;
    stage.aim = null;
    if (why || H.pick < 0) return;
    if (H.kind === 'face') {
      const plan = w.plan(s, controls.bound(s), H.pick as Facing);
      if (plan) stage.aim = { id: s.id, plan, target: 0, front: true };
    } else if (H.choices[H.pick].form) {
      const form = H.choices[H.pick].form!,
        cells = shape(form, s.cell, s.dir, (c) => w.room(c, s), s.cells);
      stage.aim = {
        id: s.id,
        plan: { cell: s.cell, cells, dir: s.dir, path: [] },
        target: 0,
        form,
      };
    }
  }
}
export const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICON.face}"/></svg>`;
