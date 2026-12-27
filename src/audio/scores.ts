// Tchaikovsky, written down in sixteenths. A bar is "note+note:length ..." and "r" is a rest; every piece is in 2/4.
// The march is op. 39 no. 5, read from the CC0 Mutopia engraving of the 1904 Schirmer edition (mutopiaproject.org, 1806).
// The other two are from The Nutcracker, op. 71: the tunes are his, the accompaniments are cut down for a toy orchestra.
export interface Song<Bar> {
  name: string;
  bpm: number;
  tune: Bar[];
  bass: Bar[];
  drum: string[] | null;
}
/** Where it starts and how long it lasts, in sixteenths, and what sounds. */
export interface Note {
  at: number;
  len: number;
  notes: number[];
}
const list = (o: Record<string, string>, s: string) =>
  s
    .trim()
    .split(/\s+/)
    .map(
      (k) =>
        o[k] ??
        (() => {
          throw new Error('no bar ' + k);
        })(),
    );

const U = {
  a: 'A4+D5:2 r:2 D5:2 r:2',
  b: 'B4:3 A#4:1 B4:2 r:1 C#5:1',
  c: 'A4+D5:2 r:2 C#5+E5:2 r:2',
  d: 'F#5:2 r:2 D5+F#5:2 r:2',
  e: 'E5+G5:2 r:1 D5+F#5:1 C#5+E5:2 r:1 B4+D5:1',
  f: 'C#5+E5:2 r:6',
  g: 'C#5+E5:2 r:1 B4+D5:1 A4+C#5:2 r:1 G#4+B4:1',
  h: 'A4:2 r:6',
  i: 'E4+A4:2 r:2 A4:2 r:2',
  j: 'A#4:3 A4:1 A#4:2 r:1 G#4:1',
  k: 'A4:2 r:2 A4:2 r:2',
  l: 'A4:2 r:2 B4:2 r:2',
  m: 'G#4+C#5:2 r:2 A4+C#5:2 r:2',
  n: 'B4+D5:2 r:1 C#5:1 B4:2 r:1 A4:1',
  o: 'G#4:2 r:6',
  p: 'B4+D5:2 r:1 C#5:1 B4:2 r:1 C#5:1',
  q: 'E5:2 r:1 D#5:1 E5:2 r:1 F#5:1',
  z: 'D5:2 r:6',
};
const L = {
  a: 'D4+F#4:2 r:6',
  b: 'D4+G4:3 F#4:1 G4:2 r:1 E4:1',
  c: 'D4+F#4:2 r:2 A4:2 r:2',
  d: 'D5:2 r:6',
  e: 'D4+A4:2 r:6',
  f: 'A4:2 A4:1 A4:1 A4:2 A4:2',
  g: 'D5:2 r:2 D4:2 r:2',
  h: 'E4:8',
  i: 'A3:2 A3:1 A3:1 A3:2 A3:2',
  j: 'A3+C#4:2 r:6',
  k: 'A3+D4+F4:8',
  l: 'A3+C#4+E4:2 r:6',
  m: 'A3+C#4+E4:2 r:2 E4+G#4:2 r:2',
  n: 'C#4+F4:2 r:2 F#4:2 r:2',
  o: 'B3+F#4:2 r:6',
  p: 'E4:2 r:1 D4:1 C#4:2 r:1 B3:1',
  q: 'B3+F#4:2 r:2 E4+G#4:2 r:2',
  s: 'A3:2 r:1 A3:1 B3:2 r:1 C#4:1',
  t: 'D5:2 r:2 B4:2 r:2',
  u: 'G4+B4:2 r:2 A4+C#5:2 r:2',
  z: 'D4:2 r:6',
};
export const march: Song<string> = {
  name: 'March of the Wooden Soldiers',
  bpm: 126,
  tune: list(
    U,
    'a b a b c d e f  a b a b c d g h  i j k j l m n o  i j k j l m p h  a b a b c d e f  a b a b c d q z',
  ),
  bass: list(
    L,
    'a b a b c d e f  a b a b c g h i  j k l k m n o p  j k l k m n q s  a b a b c d e f  a b a b c t u z',
  ),
  drum: ['x.xxx.x.', 'x.xxx.xx'],
};

const T = {
  a: 'G5:2 G5:1 F#5:1 G5:2 G5:2',
  b: 'E5:2 D5:2 C5:2 r:2',
  c: 'D5:2 D5:1 C#5:1 D5:2 D5:2',
  d: 'B4:2 A4:2 G4:2 r:2',
  e: 'B4:2 A4:2 G4:2 B4:1 D5:1',
  f: 'A4:2 A4:1 D5:1 G4:2 G4:1 D5:1',
  g: 'F#4:2 F#4:1 D5:1 A4:2 A4:1 D5:1',
  h: 'B4:2 B4:1 D5:1 G4:2 G4:1 D5:1',
  i: 'F#4:2 E4:2 F#4:2 D4:1 F#4:1',
};
const B = {
  g: 'G2:2 D4+B3:2 D3:2 D4+B3:2',
  c: 'C3:2 E4+G3:2 G2:2 E4+G3:2',
  d: 'D3:2 C4+F#3:2 A2:2 C4+F#3:2',
  x: 'G2:2 D4+B3:2 G2:2 r:2',
};
export const trepak: Song<string> = {
  name: 'Trepak',
  bpm: 152,
  tune: list(T, 'a b c d a b c d  a b c d a b c e  f g h i f g h i  a b c d a b c d'),
  bass: list(B, 'g c g x g c g x  g c g x g c g g  d d g d d d g d  g c g x g c g x'),
  drum: ['x.xXx.xX', 'x.xXxxXX'],
};

const S = {
  o: 'r:8',
  a: 'r:2 G5:1 E5:1 G5:2 F#5:2',
  b: 'D#5:2 E5:2 D5:1 D5:1 D5:2',
  c: 'C#5:1 C#5:1 C#5:2 C5:1 C5:1 C5:2',
  d: 'B4:1 E5:1 C5:1 E5:1 B4:2 r:2',
  e: 'C6:2 B5:2 G5:1 G5:1 G5:2',
  f: 'F#5:1 F#5:1 F#5:2 E5:1 E5:1 E5:2',
  g: 'D#5:1 F#5:1 E5:1 F#5:1 D#5:2 r:2',
};
const P = {
  e: 'E3:2 G3+B3:2 E3:2 G3+B3:2',
  f: 'E3:2 G3+B3:2 E3:2 G#3+D4:2',
  a: 'E3:2 A3+C#4:2 E3:2 A3+C4:2',
  b: 'B2:2 A3+D#4:2 C3:2 G3+E4:2',
  c: 'A2:2 E3+C4:2 E3:2 G3+B3:2',
  d: 'B2:2 F#3+D#4:2 B2:2 r:2',
};
export const plum: Song<string> = {
  name: 'Dance of the Sugar Plum Fairy',
  bpm: 58,
  tune: list(S, 'o o o o  a b c d  a e f g  a b c d  a e f g'),
  bass: list(P, 'e e e e  e f a e  e c b d  e f a e  e c b d'),
  drum: null,
};

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const hertz = (n: string) => {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) throw new Error('no note ' + n);
  return 440 * 2 ** ((STEP[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
};
export const read = (bar: string) => {
  let at = 0;
  const out: Note[] = [];
  for (const w of bar.trim().split(/\s+/)) {
    const [n, d] = w.split(':'),
      len = Number(d);
    if (n !== 'r') out.push({ at, len, notes: n.split('+').map(hertz) });
    at += len;
  }
  if (at !== 8) throw new Error(`bar of ${at}: ${bar}`);
  return out;
};
