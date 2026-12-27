// Every sound is made here, out of oscillators and noise: a toy orchestra, and the things that fall off a table.
import { march, trepak, plum, read, type Note, type Song } from './scores.ts';

export type SongName = 'march' | 'trepak' | 'plum';
export type SoundName =
  | 'hit'
  | 'die'
  | 'squeak'
  | 'shoot'
  | 'match'
  | 'cannon'
  | 'twang'
  | 'boom'
  | 'crash'
  | 'glass'
  | 'tile'
  | 'pick'
  | 'order'
  | 'attack'
  | 'take'
  | 'card'
  | 'no'
  | 'ready'
  | 'built'
  | 'taken'
  | 'lost'
  | 'alarm'
  | 'rout'
  | 'rank'
  | 'rush'
  | 'frost'
  | 'bells'
  | 'whistle'
  | 'dig'
  | 'chime'
  | 'clock'
  | 'win'
  | 'lose';

declare global {
  interface Window {
    /** What older Safaris call it. */
    webkitAudioContext?: typeof AudioContext;
  }
}
interface ToneOptions {
  type?: OscillatorType;
  /** The pitch it slides to. */
  to?: number | null;
  attack?: number;
  cut?: number;
  bend?: number;
  dest?: AudioNode;
  wet?: number;
  pan?: number;
}
interface HissOptions {
  type?: BiquadFilterType;
  f?: number;
  to?: number | null;
  q?: number;
  attack?: number;
  dest?: AudioNode;
  wet?: number;
  pan?: number;
}

const SONGS = Object.fromEntries(
  Object.entries({ march, trepak, plum }).map(([k, s]) => [
    k,
    { ...s, tune: s.tune.map(read), bass: s.bass.map(read) },
  ]),
) as Record<SongName, Song<Note[]>>;
const R = Math.random;

export class Audio {
  on: boolean;
  /** When each sound was last heard. */
  last: Partial<Record<SoundName, number>>;
  heat: number;
  wish: SongName | null;
  song: SongName | null;
  muted: boolean;
  level: { music: number; sound: number };
  ctx!: AudioContext;
  master!: GainNode;
  music!: GainNode;
  fx!: GainNode;
  room!: ConvolverNode;
  hush!: AudioBuffer;
  timer!: number;
  bar!: number;
  /** When the next bar starts. */
  at?: number;

  constructor() {
    this.on = false;
    this.last = {};
    this.heat = 0;
    this.wish = null;
    this.song = null;
    this.muted = false;
    this.level = { music: 0.7, sound: 0.8 };
  }
  wake() {
    if (this.on) {
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.on = true;
    const out = c.createDynamicsCompressor();
    out.threshold.value = -14;
    out.ratio.value = 5;
    out.connect(c.destination);
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(out);
    this.music = c.createGain();
    this.music.connect(this.master);
    this.fx = c.createGain();
    this.fx.connect(this.master);
    const ir = c.createBuffer(2, c.sampleRate * 1.6, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const d = ir.getChannelData(k);
      for (let i = 0; i < d.length; i++) d[i] = (R() * 2 - 1) * Math.exp((-i / c.sampleRate) * 4.4);
    }
    this.room = c.createConvolver();
    this.room.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.3;
    this.room.connect(wet).connect(this.master);
    this.hush = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const n = this.hush.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = R() * 2 - 1;
    this.volume();
    this.timer = setInterval(() => this.ahead(), 70);
    document.addEventListener('visibilitychange', () =>
      document.hidden ? c.suspend() : c.resume(),
    );
  }
  volume(o: Partial<Audio['level']> = {}) {
    Object.assign(this.level, o);
    if (!this.on) return;
    const t = this.ctx.currentTime;
    this.music.gain.setTargetAtTime(this.level.music * 1.5, t, 0.1);
    this.fx.gain.setTargetAtTime(this.level.sound * 0.95, t, 0.05);
  }
  mute(v: boolean) {
    this.muted = v;
    if (this.on) this.master.gain.setTargetAtTime(v ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  // ---------- two ways of making a noise ----------
  tone(
    f: number,
    t: number,
    d: number,
    v: number,
    {
      type = 'sine',
      to = null,
      attack = 0.004,
      cut = 0,
      bend = 0,
      dest = this.music,
      wet = 0,
      pan = 0,
    }: ToneOptions = {},
  ) {
    const c = this.ctx,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + (bend || d));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, d));
    let n: AudioNode = o;
    if (cut) {
      const l = c.createBiquadFilter();
      l.type = 'lowpass';
      l.frequency.value = cut;
      n = n.connect(l);
    }
    n = n.connect(g);
    if (pan) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      n = n.connect(p);
    }
    n.connect(dest);
    if (wet) {
      const w = c.createGain();
      w.gain.value = wet;
      n.connect(w).connect(this.room);
    }
    o.start(t);
    o.stop(t + d + 0.05);
  }
  hiss(
    t: number,
    d: number,
    v: number,
    {
      type = 'bandpass',
      f = 1200,
      to = null,
      q = 0.8,
      attack = 0.002,
      dest = this.music,
      wet = 0,
      pan = 0,
    }: HissOptions = {},
  ) {
    const c = this.ctx,
      s = c.createBufferSource(),
      l = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.hush;
    l.type = type;
    l.Q.value = q;
    l.frequency.setValueAtTime(f, t);
    if (to) l.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    let n: AudioNode = s.connect(l).connect(g);
    if (pan) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      n = n.connect(p);
    }
    n.connect(dest);
    if (wet) {
      const w = c.createGain();
      w.gain.value = wet;
      n.connect(w).connect(this.room);
    }
    s.start(t, R() * 1.5, d + 0.05);
  }

  // ---------- the orchestra ----------
  celesta(f: number, t: number, v = 0.2) {
    this.tone(f, t, 1.3, v, { wet: 0.7 });
    this.tone(f * 4, t, 0.35, v * 0.28, { wet: 0.4 });
    this.tone(f * 2, t, 0.7, v * 0.2);
  }
  pluck(f: number, t: number, v = 0.2, d = 0.28) {
    this.tone(f, t, d, v, { type: 'triangle', cut: 1700, wet: 0.3 });
    this.tone(f * 2, t, d * 0.4, v * 0.2);
  }
  pipe(f: number, t: number, d: number, v = 0.12) {
    this.tone(f, t, d, v, { attack: 0.02, wet: 0.4 });
    this.tone(f * 2, t, d, v * 0.25, { attack: 0.02 });
    this.hiss(t, 0.05, v * 0.2, { f: f * 2, q: 3 });
  }
  brass(f: number, t: number, d: number, v = 0.1) {
    this.tone(f, t, d, v, { type: 'sawtooth', cut: 1500, attack: 0.02, wet: 0.4 });
    this.tone(f * 1.004, t, d, v * 0.7, { type: 'square', cut: 900, attack: 0.025 });
  }
  snare(t: number, v = 0.1) {
    this.hiss(t, 0.09, v, { type: 'highpass', f: 1700, wet: 0.2 });
    this.tone(210, t, 0.06, v * 0.7, { type: 'triangle', to: 130 });
  }
  thud(t: number, v = 0.3) {
    this.tone(92, t, 0.28, v, { to: 48, bend: 0.12, wet: 0.2 });
  }

  play(name: SongName | null, now = false) {
    // changes at the end of the phrase, unless it is a new scene
    this.wish = name;
    if (now && this.on && this.song !== name) {
      const g = this.music.gain,
        t = this.ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0, t, 0.12);
      g.setTargetAtTime(this.level.music * 1.5, t + 0.55, 0.05);
      this.at = t + 0.6;
      this.begin(name);
    } else if (!this.song || now) this.begin(name);
  }
  begin(name: SongName | null) {
    this.song = SONGS[name!] ? name : null;
    this.bar = 0;
    if (this.on) this.at = Math.max(this.at ?? 0, this.ctx.currentTime + 0.1);
  }
  ahead() {
    const c = this.ctx;
    if (c.state !== 'running') return;
    if (!this.song && this.wish) this.begin(this.wish);
    if (!this.song) return;
    if (!this.at || this.at < c.currentTime - 0.3) this.at = c.currentTime + 0.05;
    while (this.at < c.currentTime + 0.3) {
      const S = SONGS[this.song];
      if (this.bar % 8 === 0 && this.wish !== this.song) {
        this.begin(this.wish);
        if (!this.song) return;
        continue;
      }
      this.write(S, this.bar % S.tune.length, this.at, 60 / S.bpm / 4);
      this.at += (60 / S.bpm / 4) * 8;
      this.bar++;
    }
  }
  write(S: Song<Note[]>, i: number, t0: number, s: number) {
    const h = this.heat,
      calm = S === SONGS.plum,
      when = (n: Note) => t0 + n.at * s;
    for (const n of S.tune[i]) {
      const t = when(n),
        d = n.len * s;
      n.notes.forEach((f, k) => {
        const top = k === n.notes.length - 1;
        if (calm) this.celesta(f * 2, t, 0.2);
        else {
          if (h < 0.55) this.celesta(f, t, top ? 0.13 : 0.07);
          if (h > 0.25) this.pipe(f * 2, t, d * 0.85, (top ? 0.1 : 0.04) * Math.min(1, h * 1.4));
          if (h > 0.5) this.brass(f, t, d * 0.8, top ? 0.075 : 0.045);
          this.pluck(f, t, 0.07);
        }
      });
    }
    for (const n of S.bass[i]) {
      const t = when(n),
        d = n.len * s;
      for (const f of n.notes) {
        this.pluck(f, t, calm ? 0.1 : 0.13, Math.max(0.25, d * 0.8));
        if (!calm && h > 0.45) this.brass(f / 2, t, Math.min(0.4, d), 0.07);
      }
    }
    if (S.drum) {
      const D = S.drum[i % 4 === 3 ? 1 : 0];
      for (let k = 0; k < 8; k++)
        if (D[k] !== '.') this.snare(t0 + k * s, (D[k] === 'X' ? 0.075 : 0.032) * (0.3 + h));
      if (h > 0.35) {
        this.thud(t0, 0.26 * h);
        if (i % 2) this.thud(t0 + 4 * s, 0.18 * h);
      }
      if (h > 0.7 && i % 8 === 0) this.hiss(t0, 1.1, 0.07, { type: 'highpass', f: 5200, wet: 0.4 });
    }
  }

  // ---------- the battle ----------
  // near: 0..1, how close it is to where you are looking. pan: -1..1.
  sound(name: SoundName, near = 1, pan = 0) {
    if (!this.on || this.muted || near < 0.04 || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime,
      gap =
        (
          { hit: 0.035, shoot: 0.03, step: 0.2, die: 0.05, tile: 0.03, squeak: 0.12 } as Record<
            string,
            number
          >
        )[name] ?? 0.05;
    if (t - (this.last[name] ?? -1) < gap) return;
    this.last[name] = t;
    const v = near,
      o = { dest: this.fx, pan },
      w = { ...o, wet: 0.5 },
      r = 0.9 + R() * 0.2;
    (
      ({
        hit: () => {
          if (R() < 0.5) {
            this.tone(1900 * r, t, 0.07, 0.05 * v, { ...o, type: 'square', to: 1300 });
            this.tone(3130 * r, t, 0.12, 0.035 * v, o);
          } else {
            this.tone(480 * r, t, 0.05, 0.14 * v, { ...o, type: 'triangle', to: 240 });
            this.hiss(t, 0.03, 0.12 * v, { ...o, f: 1500 });
          }
        },
        die: () => {
          for (let i = 0; i < 3; i++)
            this.tone((620 - i * 90) * r, t + i * 0.075 + R() * 0.02, 0.05, (0.16 - i * 0.04) * v, {
              ...o,
              type: 'triangle',
              to: 260,
            });
        },
        squeak: () => this.tone(2100 * r, t, 0.12, 0.04 * v, { ...o, to: 3300 * r, bend: 0.05 }),
        shoot: () => {
          this.hiss(t, 0.1, 0.24 * v, { ...w, f: 1600 * r, to: 500 });
          this.tone(190, t, 0.06, 0.16 * v, { ...o, to: 80 });
        },
        match: () =>
          this.hiss(t, 0.18, 0.13 * v, { ...o, f: 3200 * r, to: 1100, q: 1.4, attack: 0.03 }),
        cannon: () => {
          this.tone(120, t, 0.5, 0.65 * v, { ...w, to: 34, bend: 0.22 });
          this.hiss(t, 0.35, 0.5 * v, { ...w, type: 'lowpass', f: 1500, to: 160 });
        },
        twang: () => {
          this.tone(150, t, 0.35, 0.3 * v, { ...o, type: 'sawtooth', cut: 900, to: 70, bend: 0.3 });
          this.hiss(t, 0.05, 0.3 * v, { ...o, f: 900 });
        },
        boom: () => {
          this.tone(86, t, 0.5, 0.55 * v, { ...w, to: 30 });
          this.hiss(t, 0.45, 0.35 * v, { ...w, type: 'lowpass', f: 2200, to: 200 });
        },
        crash: () => {
          this.tone(70, t, 1, 0.9 * v, { ...w, to: 24 });
          this.hiss(t, 0.8, 0.5 * v, { ...w, type: 'lowpass', f: 1800, to: 120 });
        },
        glass: () => {
          for (let i = 0; i < 16; i++)
            this.tone(1800 + R() * 4200, t + R() * 0.5, 0.25, 0.05 * v, { ...w });
        },
        tile: () => {
          this.tone(300 * r, t, 0.05, 0.1 * v, { ...o, type: 'triangle', to: 170 });
          this.hiss(t, 0.035, 0.09 * v, { ...o, f: 900 });
        },
        pick: () => {
          this.tone(720 * r, t, 0.05, 0.1, { ...o, type: 'triangle', to: 480 });
        },
        order: () => {
          for (const k of [0, 0.07]) {
            this.tone(230, t + k, 0.05, 0.12, { ...o, type: 'triangle', to: 150 });
            this.hiss(t + k, 0.05, 0.08, { ...o, type: 'highpass', f: 1800 });
          }
        },
        attack: () => {
          this.brass2([392, 523, 659], t, 0.075);
        },
        take: () => {
          this.tone(660, t, 0.12, 0.09, w);
          this.tone(880, t + 0.08, 0.16, 0.09, w);
        },
        card: () => this.hiss(t, 0.1, 0.2, { ...o, f: 2400, to: 900, q: 0.6, attack: 0.02 }),
        no: () => {
          this.tone(180, t, 0.1, 0.12, { ...o, type: 'triangle' });
          this.tone(150, t + 0.09, 0.14, 0.12, { ...o, type: 'triangle' });
        },
        ready: () => {
          this.tone(523, t, 0.16, 0.1, w);
          this.tone(784, t + 0.1, 0.25, 0.1, w);
        },
        built: () => {
          for (let i = 0; i < 4; i++)
            this.tone(900, t + i * 0.09, 0.04, 0.1 * v, {
              ...o,
              type: 'square',
              cut: 1800,
              to: 600,
            });
        },
        taken: () =>
          [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.08, 0.55, 0.1, w)),
        lost: () =>
          [523, 440, 349].forEach((f, i) =>
            this.tone(f, t + i * 0.13, 0.4, 0.11, { ...w, type: 'triangle' }),
          ),
        alarm: () => {
          for (let i = 0; i < 4; i++)
            this.tone(i % 2 ? 587 : 784, t + i * 0.12, 0.13, 0.1, {
              ...w,
              type: 'square',
              cut: 1700,
            });
        },
        rout: () => this.tone(700, t, 0.5, 0.11 * v, { ...o, type: 'triangle', to: 230 }),
        rank: () => [784, 988, 1175].forEach((f, i) => this.tone(f, t + i * 0.06, 0.3, 0.07, w)),
        rush: () => {
          for (let i = 0; i < 9; i++)
            this.tone(660 * 2 ** (i / 7), t + i * 0.035, 0.3, 0.07 * v, w);
        },
        frost: () => {
          this.hiss(t, 2.6, 0.3 * v, { ...w, f: 500, to: 1500, q: 1.6, attack: 0.5 });
        },
        bells: () => {
          for (let i = 0; i < 14; i++)
            this.tone(2300 + (i % 2) * 380, t + i * 0.13, 0.12, 0.05 * v, w);
        },
        whistle: () => this.tone(1500, t, 1.6, 0.09 * v, { ...o, to: 380 }),
        dig: () => {
          for (let i = 0; i < 9; i++)
            this.hiss(t + i * 0.22, 0.12, 0.2 * v, { ...o, f: 500 + R() * 300 });
        },
        chime: () => {
          for (const [i, f] of [659, 523, 587, 392].entries())
            this.tone(f, t + i * 0.42, 1.8, 0.12, { ...w, wet: 1 });
        },
        clock: () => {
          for (let i = 0; i < 4; i++) {
            this.tone(196, t + i * 0.9, 2.4, 0.2, { ...w, wet: 1 });
            this.tone(196 * 2.76, t + i * 0.9, 1.1, 0.05, w);
          }
        },
        win: () => {
          [
            [523, 0],
            [523, 0.14],
            [523, 0.28],
            [659, 0.42],
            [587, 0.7],
            [659, 0.84],
            [784, 0.98],
          ].forEach(([f, d]) => {
            this.brass2([f, f * 0.75, f / 2], t + d, 0.09, d === 0.98 ? 1.5 : 0.2);
          });
        },
        lose: () => {
          [392, 370, 349, 330].forEach((f, i) =>
            this.brass2([f, f / 2], t + i * 0.34, 0.09, i === 3 ? 1.4 : 0.32),
          );
        },
      }) satisfies Record<SoundName, () => void>
    )[name]?.();
  }
  brass2(notes: number[], t: number, v: number, d = 0.18) {
    for (const f of notes)
      this.tone(f, t, d, v, {
        type: 'sawtooth',
        cut: 1700,
        attack: 0.012,
        dest: this.fx,
        wet: 0.5,
      });
  }
}
