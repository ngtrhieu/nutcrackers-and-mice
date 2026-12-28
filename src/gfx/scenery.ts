// Everything that is not a playing piece: the tiles, castles, villages, trees, and what else is lying on the table.
import { MAT, mix, type Builder, type Colour, type Vec3 } from './kit.ts';
import type { Kind, Point, Rand } from '../sim/types.ts';
import { R, hexNorm, rng } from '../sim/board.ts';
import { EDGE } from '../sim/hexes.ts';
import { HALF_W, HALF_H } from '../sim/board.ts';

const TAU = Math.PI * 2,
  B = MAT.bare,
  M = MAT.metal,
  T = MAT.team,
  W = '#ffffff';
const GOLD = '#e9b44c',
  RED = '#c23a2e',
  GREEN = '#2f6b4f',
  SNOW = '#f7fbff',
  WOOD = '#7a4a2c',
  DARK = '#33261f',
  CREAM = '#fff0da',
  STEEL = '#c9d2dc',
  INK = '#1d1a20',
  COOKIE = '#b06c34',
  CHEESE = '#f2bd45',
  RIND = '#d9922b';
const BULBS = ['#ff4b38', '#ffc24a', '#49d08a', '#58a8ff', '#ff8ad0'];
const corner = (i: number, r: number) => [Math.sin((i / 6) * TAU) * r, Math.cos((i / 6) * TAU) * r];

// ---------- the tiles ----------
export const TILE_H = 0.22;
const TONE: Record<Kind, string> = {
  field: '#f1f5fb',
  forest: '#dfe9ec',
  hill: '#f3f5fa',
  pond: '#9cc7dc',
  peak: '#dfe5ee',
  village: '#f5f0ea',
  castle: '#efe7e2',
};
export function tile(b: Builder, kind: Kind, height: (x: number, z: number) => number) {
  const N = 14,
    r = R * 0.992,
    ice = kind === 'pond',
    col = TONE[kind],
    at = (i: number, j: number, k: number): Vec3 => {
      // a sixth at a time
      const a = corner(k, r),
        c = corner(k + 1, r),
        u = i / N,
        v = j / N,
        x = a[0] * u + c[0] * v,
        z = a[1] * u + c[1] * v;
      return [x, height(x, z), z];
    };
  const nor = (p: Vec3): Vec3 => {
    const e = 0.06,
      dx = height(p[0] + e, p[2]) - height(p[0] - e, p[2]),
      dz = height(p[0], p[2] + e) - height(p[0], p[2] - e);
    return [-dx, 2 * e, -dz];
  };
  const put = (q: [Vec3, Vec3, Vec3]) =>
    b.tri(
      ...q,
      col,
      ice ? MAT.ice : MAT.ground,
      q.map((p) => hexNorm(p[0], p[2])),
      q.map(nor),
    );
  for (let k = 0; k < 6; k++)
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N - i; j++) {
        put([at(i, j, k), at(i + 1, j, k), at(i, j + 1, k)]);
        if (i + j < N - 1) put([at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k)]);
      }
  for (let k = 0; k < 6; k++) {
    const a = corner(k, r),
      c = corner(k + 1, r),
      lip = 0.035;
    b.quad([a[0], -lip, a[1]], [c[0], -lip, c[1]], [c[0], 0, c[1]], [a[0], 0, a[1]], SNOW, B);
    b.quad(
      [a[0], -TILE_H, a[1]],
      [c[0], -TILE_H, c[1]],
      [c[0], -lip, c[1]],
      [a[0], -lip, a[1]],
      '#a9784a',
      B,
    );
  }
  const back = [...Array(6)].map((_, i) => corner(i, r));
  b.poly(back, -TILE_H, '#7c2f2a', B);
  b.poly(
    [...Array(6)].map((_, i) => corner(i, r * 0.82)),
    -TILE_H - 0.002,
    '#93392f',
    B,
  );
  b.star(0, -TILE_H - 0.004, 0, 0.001, GOLD);
}

export function conifer(b: Builder, r: Rand, h: number, { lights = false } = {}) {
  const tiers = h > 1.5 ? 5 : 4,
    w = h * 0.32,
    seg = 12,
    spin = r() * TAU,
    green = mix(mix('#1f5a43', '#3f7d4d', r() * 0.7), '#2b6a6b', r() * 0.4);
  b.cyl(0, -0.05, 0, h * 0.05, h * 0.04, h * 0.28 + 0.05, 6, WOOD, B);
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers,
      y0 = h * (0.15 + f * 0.79),
      rad = w * (1 - f) ** 0.85 + h * 0.02,
      top = Math.min(h, y0 + h * (0.36 - f * 0.1));
    for (let i = 0; i < seg; i++) {
      const a = spin + k + (i / seg) * TAU,
        c = spin + k + ((i + 1) / seg) * TAU,
        ra = i % 2 ? rad : rad * 0.8,
        rc = i % 2 ? rad * 0.8 : rad,
        pa: Vec3 = [Math.cos(a) * ra, y0 - (i % 2 ? h * 0.025 : 0), Math.sin(a) * ra],
        pc: Vec3 = [Math.cos(c) * rc, y0 - (i % 2 ? 0 : h * 0.025), Math.sin(c) * rc],
        na: Vec3 = [Math.cos(a), 0.55, Math.sin(a)],
        nc: Vec3 = [Math.cos(c), 0.55, Math.sin(c)];
      b.tri(pa, pc, [0, top, 0], green, B, 0, [
        na,
        nc,
        [(na[0] + nc[0]) / 2, 0.8, (na[2] + nc[2]) / 2],
      ]);
      b.tri(pa, pc, [0, y0 + h * 0.03, 0], mix(green, '#0c2a24', 0.6), B);
      const s = 0.4,
        lie = (p: Vec3, j: number): Vec3 => {
          const g = 0.8 - (j % 2) * 0.13;
          return [p[0] * g, y0 + (top - y0) * (1 - g) + 0.004, p[2] * g];
        },
        qa: Vec3 = [pa[0] * s, y0 + (top - y0) * (1 - s), pa[2] * s],
        qc: Vec3 = [pc[0] * s, y0 + (top - y0) * (1 - s), pc[2] * s],
        q = h * 0.03;
      b.quad(
        lie(pa, i),
        lie(pc, i + 1),
        qc,
        qa,
        SNOW,
        MAT.cap,
        [q * 0.5, q * 0.5, q, q],
        [na, nc, nc, na],
      );
      if (k === tiers - 1)
        b.tri(qa, qc, [0, top, 0], SNOW, MAT.cap, [q, q, q], [na, nc, [0, 1, 0]]);
      if (lights && i % 2 === 0)
        b.gem(
          Math.cos(a) * rad * 0.86,
          y0 + h * 0.02,
          Math.sin(a) * rad * 0.86,
          0.028 + h * 0.012,
          BULBS[(i / 2 + k) % 5],
          MAT.bulb,
          0.1 + r() * 0.9,
        );
    }
  }
  if (lights) b.star(0, h + 0.1, 0, h * 0.09, '#ffd98a', MAT.bulb, 0);
}
export function peak(b: Builder, r: Rand) {
  const list = [
    [0, 0, 1.75, 2.5],
    [-0.95, 0.55, 1.15, 1.35],
    [0.95, -0.45, 1.25, 1.6],
    [0.55, 0.95, 0.95, 1.0],
    [-0.6, -0.95, 1.0, 1.15],
  ];
  for (const [x, z, w, h] of list) {
    const seg = 9,
      spin = r() * TAU,
      rings = [
        [1, 0],
        [0.74, 0.27],
        [0.46, 0.58],
        [0.2, 0.84],
        [0, 1],
      ],
      p = rings.map(([q, y]) =>
        [...Array(seg)].map((_, i): Vec3 => {
          const a = spin + (i / seg) * TAU + (r() - 0.5) * 0.35,
            k = q * w * (0.8 + r() * 0.36);
          return [x + Math.cos(a) * k, y * h * (0.93 + r() * 0.14) - 0.03, z + Math.sin(a) * k];
        }),
      );
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg,
          col = mix('#6d6a7a', '#8d8894', r());
        b.tri(p[k][i], p[k][j], p[k + 1][j], col, MAT.rock);
        b.tri(p[k][i], p[k + 1][j], p[k + 1][i], col, MAT.rock);
      }
  }
}

// ---------- bits of buildings ----------
const win = (
  b: Builder,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry = 0,
  tint = '#ffc766',
) =>
  b.at(
    x,
    y,
    z,
    () => {
      b.box(0, -h / 2 - 0.02, -0.01, w + 0.05, h + 0.05, 0.025, CREAM, B);
      b.quad(
        [-w / 2, -h / 2, 0.018],
        [w / 2, -h / 2, 0.018],
        [w / 2, h / 2, 0.018],
        [-w / 2, h / 2, 0.018],
        tint,
        MAT.window,
        0.2 + ((((x * 7 + y * 3) % 1) + 1) % 1) * 0.6,
      );
      b.box(0, -h / 2, 0.018, 0.014, h, 0.008, CREAM, B);
      b.box(0, 0, 0.018, w, 0.014, 0.008, CREAM, B);
    },
    { ry },
  );
const swag = (b: Builder, a: Vec3, c: Vec3, sag: number, n = 10) => {
  const p = (t: number): Vec3 => [
    a[0] + (c[0] - a[0]) * t,
    a[1] + (c[1] - a[1]) * t - Math.sin(t * Math.PI) * sag,
    a[2] + (c[2] - a[2]) * t,
  ];
  for (let i = 0; i < n; i++) {
    b.bar(p(i / n), p((i + 1) / n), 0.01, DARK, B);
    const q = p((i + 0.5) / n);
    b.gem(q[0], q[1] - 0.03, q[2], 0.03, BULBS[i % 5], MAT.bulb, 0.1 + ((i * 37) % 9) / 10);
  }
};
const banner = (b: Builder, x: number, y: number, z: number, h = 0.5, l = 0.34) => {
  b.cyl(x, y, z, 0.014, 0.012, h, 6, GOLD, M);
  b.ball(x, y + h + 0.015, z, 0.026, GOLD, M, 0, 7);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = i / n,
      c = (i + 1) / n;
    b.quad(
      [x, y + h - 0.2, z - a * l],
      [x, y + h - 0.2 + c * 0.03, z - c * l],
      [x, y + h - 0.02 - c * 0.03, z - c * l],
      [x, y + h - 0.02, z - a * l],
      W,
      MAT.cloth,
      [a, c, c, a],
    );
  }
};
const ring = (
  y: number,
  rad: number,
  n: number,
  fn: (x: number, y: number, z: number, turn: number, i: number) => void,
  from = 0,
) => {
  for (let i = 0; i < n; i++) {
    const a = from + (i / n) * TAU;
    fn(Math.sin(a) * rad, y, Math.cos(a) * rad, a, i);
  }
};

const ARC: [number, number][] = [
  [0.45, 0],
  [0.9, 0.42],
  [0.91, 1],
  [0.985, 1],
  [1, 0],
];
/** A soft line, lying along the way ahead. */
function stroke(b: Builder, long: number, half: number) {
  const l = long / 2;
  b.quad([-half, 0, -l], [0, 0, -l], [0, 0, l], [-half, 0, l], W, MAT.over, [0, 1, 1, 0]);
  b.quad([0, 0, -l], [half, 0, -l], [half, 0, l], [0, 0, l], W, MAT.over, [1, 0, 0, 1]);
}
/** A piece of a round band in the middle of the way ahead. `rim` is how strong it is at each distance; the ends fade over `soft`. */
function fan(b: Builder, wide: number, n: number, soft: number, rim: [number, number][]) {
  const q = (a: number, r: number): Vec3 => [Math.sin(a) * r, 0, Math.cos(a) * r],
    k = (a: number) => (soft ? Math.min(1, Math.max(0, (wide / 2 - Math.abs(a)) / soft)) : 1);
  for (let i = 0; i < n; i++) {
    const a = (i / n - 0.5) * wide,
      c = ((i + 1) / n - 0.5) * wide;
    for (let j = 0; j < rim.length - 1; j++) {
      const [r0, v0] = rim[j],
        [r1, v1] = rim[j + 1];
      b.quad(q(a, r0), q(c, r0), q(c, r1), q(a, r1), W, MAT.over, [
        v0 * k(a),
        v0 * k(c),
        v1 * k(c),
        v1 * k(a),
      ]);
    }
  }
}

export const SCENERY: Record<string, (b: Builder) => void> = {
  castle0(b: Builder) {
    // painted blocks, stacked by someone who has done this before
    const wall = '#f0e2c8',
      red = '#c9443a';
    b.cyl(0, 0, 0, 1.52, 1.46, 0.14, 24, '#a99c94', MAT.matte);
    b.lathe(
      [
        [1.12, 0.1],
        [1.12, 0.85],
      ],
      8,
      [wall],
      B,
      0,
      { smooth: false, from: TAU / 16, to: (TAU * 17) / 16 },
    );
    b.lathe(
      [
        [1.16, 0.85],
        [1.2, 0.95],
        [0, 0.95],
      ],
      8,
      red,
      MAT.matte,
      0,
      { smooth: false, from: TAU / 16, to: (TAU * 17) / 16 },
    );
    ring(0.95, 1.1, 16, (x, y, z, a) => b.box(x, y, z, 0.2, 0.13, 0.12, wall, MAT.matte, 0, a));
    const tower = (x: number, z: number, w: number, h: number, cone: number) => {
      b.cyl(x, 0.1, z, w, w * 0.95, h, 14, wall, B);
      for (const y of [0.3, 0.72]) b.cyl(x, 0.1 + h * y, z, w * 1.03, w * 1.03, 0.07, 14, red, B);
      b.cyl(x, 0.1 + h, z, w * 1.22, w * 1.22, 0.08, 14, red, MAT.matte);
      b.at(x, 0.18 + h, z, () => {
        b.lathe(
          [
            [w * 1.3, 0],
            [w * 0.62, cone * 0.5],
            [0, cone],
          ],
          14,
          W,
          T,
        );
        b.lathe(
          [
            [w * 0.42, cone * 0.67],
            [w * 0.2, cone * 0.86],
            [0, cone + 0.02],
          ],
          10,
          SNOW,
          MAT.cap,
          0.015,
        );
      });
      b.ball(x, 0.2 + h + cone, z, 0.05, GOLD, M, 0, 8);
      for (let i = 0; i < 3; i++) {
        const a = Math.atan2(x, z) + (i - 1) * 0.9;
        win(
          b,
          x + Math.sin(a) * w * 0.98,
          0.1 + h * (0.5 + (i % 2) * 0.1),
          z + Math.cos(a) * w * 0.98,
          0.09,
          0.16,
          a,
        );
      }
    };
    for (const [x, z] of [
      [-0.98, 0.98],
      [0.98, 0.98],
      [-0.98, -0.98],
      [0.98, -0.98],
    ]) {
      tower(x * 0.86, z * 0.86, 0.29, 1.35, 0.72);
      banner(b, x * 0.86, 2.24, z * 0.86, 0.34, 0.26);
    }
    b.box(0, 0.9, -0.12, 1.02, 1.1, 0.95, wall, B);
    b.box(0, 1.95, -0.12, 1.12, 0.09, 1.05, red, MAT.matte);
    ring(
      2.04,
      0.56,
      4,
      (x, y, z) => {
        b.box(x > 0 ? 0.46 : -0.46, y, z > 0 ? 0.32 : -0.56, 0.14, 0.12, 0.14, wall, MAT.matte);
      },
      TAU / 8,
    );
    b.at(0, 2.02, -0.12, () => {
      b.lathe(
        [
          [0.34, 0],
          [0.34, 0.34],
          [0.4, 0.36],
          [0.4, 0.42],
        ],
        12,
        [wall, red, red],
        B,
      );
      b.lathe(
        [
          [0.46, 0.42],
          [0.2, 0.86],
          [0, 1.2],
        ],
        14,
        W,
        T,
      );
      b.lathe(
        [
          [0.13, 0.96],
          [0, 1.22],
        ],
        10,
        SNOW,
        MAT.cap,
        0.01,
      );
      b.star(0, 1.36, 0, 0.13, '#ffd98a', MAT.bulb, 0);
      ring(0.18, 0.345, 6, (x, y, z, a) => win(b, x, y, z, 0.1, 0.16, a));
    });
    b.at(0, 1.55, 0.365, () => {
      b.at(
        0,
        0,
        0,
        () => {
          b.lathe(
            [
              [0.27, 0],
              [0.27, 0.04],
              [0, 0.04],
            ],
            20,
            GOLD,
            M,
          );
        },
        { rx: Math.PI / 2 },
      );
      b.at(0, 0, 0.045, () =>
        b.at(
          0,
          0,
          0,
          () =>
            b.lathe(
              [
                [0.22, 0],
                [0, 0.002],
              ],
              20,
              '#fff3cf',
              MAT.window,
              0.5,
            ),
          { rx: Math.PI / 2 },
        ),
      );
      b.bar([0, 0, 0.055], [0, 0.17, 0.055], 0.018, INK, B);
      b.bar([0, 0, 0.055], [-0.05, 0.1, 0.055], 0.024, INK, B);
    }); // nearly midnight
    b.box(0, 0.1, 1.0, 0.72, 0.72, 0.2, red, B);
    b.box(0, 0.1, 1.09, 0.46, 0.5, 0.04, '#5a3520', B);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI,
        c = ((i + 1) / 6) * Math.PI;
      b.tri(
        [0, 0.6, 1.112],
        [Math.cos(a) * 0.23, 0.6 + Math.sin(a) * 0.16, 1.112],
        [Math.cos(c) * 0.23, 0.6 + Math.sin(c) * 0.16, 1.112],
        '#5a3520',
        B,
      );
    }
    b.ball(0.08, 0.36, 1.12, 0.026, GOLD, M, 0, 6);
    ring(0, 0.13, 9, (x, y, z, a, i) => b.gem(x, 0.56 + z, 1.13, 0.04, i % 3 ? GREEN : RED, B));
    b.box(0, 0.05, 1.32, 0.6, 0.06, 0.36, '#a99c94', MAT.matte);
    swag(b, [-0.84, 1.3, 1.12], [0, 1.2, 1.14], 0.12);
    swag(b, [0, 1.2, 1.14], [0.84, 1.3, 1.12], 0.12);
    for (const s of [-1, 1]) {
      win(b, s * 0.36, 0.55, 1.115, 0.001, 0.001);
      win(b, s * 0.33, 1.25, 0.37, 0.12, 0.18);
    }
  },
  castle1(b: Builder) {
    // two good cheeses, some sewing things, and no cat
    b.cyl(0, 0, 0, 1.52, 1.46, 0.12, 24, '#8d7d70', MAT.matte);
    b.lathe(
      [
        [1.3, 0.1],
        [1.34, 0.2],
        [1.34, 0.95],
        [1.28, 1.06],
        [0, 1.06],
      ],
      28,
      [RIND, CHEESE, RIND, CHEESE],
      B,
    );
    const holes = (rad: number, y0: number, y1: number, n: number, k: number) => {
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + k,
          y = y0 + ((i * 0.618) % 1) * (y1 - y0),
          s = 0.07 + ((i * 37) % 10) * 0.009;
        b.at(
          Math.sin(a) * rad,
          y,
          Math.cos(a) * rad,
          () =>
            b.at(
              0,
              0,
              0,
              () =>
                b.lathe(
                  [
                    [s, 0],
                    [s * 0.8, 0.012],
                    [0, 0.004],
                  ],
                  10,
                  ['#c98a22', '#a86c14'],
                  B,
                ),
              { rx: Math.PI / 2 },
            ),
          { ry: a },
        );
      }
    };
    holes(1.342, 0.28, 0.88, 20, 0.6);
    b.lathe(
      [
        [0.88, 1.06],
        [0.9, 1.12],
        [0.9, 1.7],
        [0.85, 1.78],
        [0, 1.78],
      ],
      24,
      [RIND, '#f6cd66', RIND, '#f6cd66'],
      B,
    );
    holes(0.903, 1.2, 1.62, 11, 0.2);
    const spool = (x: number, z: number, h: number, y = 0.1, k = 1) =>
      b.at(
        x,
        y,
        z,
        () => {
          b.cyl(0, 0, 0, 0.3, 0.3, 0.09, 14, '#c79a62', B);
          b.lathe(
            [...Array(13)].map((_, i) => [i % 2 ? 0.225 : 0.205, 0.09 + (i / 12) * (h - 0.18)]),
            14,
            W,
            T,
          );
          b.cyl(0, h - 0.09, 0, 0.3, 0.3, 0.09, 14, '#c79a62', MAT.matte);
          b.at(0, h, 0, () => {
            b.lathe(
              [
                [0.235, 0],
                [0.24, 0.03],
                [0.2, 0.05],
                [0.15, 0.3],
                [0.07, 0.36],
                [0, 0.36],
              ],
              14,
              STEEL,
              M,
            );
          });
          const a = Math.atan2(x, z);
          win(b, Math.sin(a) * 0.232, h * 0.55, Math.cos(a) * 0.232, 0.1, 0.17, a);
        },
        { s: k },
      );
    for (const [x, z] of [
      [-0.92, 0.88],
      [0.92, 0.88],
      [-0.92, -0.88],
      [0.92, -0.88],
    ]) {
      spool(x, z, 1.35);
      banner(b, x, 1.78, z, 0.46, 0.28);
    }
    spool(0, 0, 0.9, 1.78, 1.05);
    b.at(0, 3.06, 0, () => {
      b.lathe(
        [
          [0.13, 0],
          [0.15, 0.1],
        ],
        12,
        GOLD,
        M,
      );
      ring(0.1, 0.145, 7, (x, y, z, a, i) => {
        b.gem(x, y + 0.05, z, 0.05, GOLD, M);
        b.gem(x, y + 0.115, z, 0.022, i % 2 ? '#ff5a4a' : '#c48aff', MAT.bulb, 0);
      });
    });
    b.at(0, 0.1, 1.31, () => {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI,
          c = ((i + 1) / 10) * Math.PI;
        b.tri(
          [0, 0.22, 0.045],
          [Math.cos(a) * 0.25, 0.22 + Math.sin(a) * 0.27, 0.045],
          [Math.cos(c) * 0.25, 0.22 + Math.sin(c) * 0.27, 0.045],
          '#ff9c3a',
          MAT.window,
          0.4,
        );
        b.bar(
          [Math.cos(a) * 0.28, 0.22 + Math.sin(a) * 0.3, 0.05],
          [Math.cos(c) * 0.28, 0.22 + Math.sin(c) * 0.3, 0.05],
          0.05,
          WOOD,
          B,
        );
      }
      b.quad(
        [-0.25, 0, 0.045],
        [0.25, 0, 0.045],
        [0.25, 0.22, 0.045],
        [-0.25, 0.22, 0.045],
        '#ff9c3a',
        MAT.window,
        0.4,
      );
      for (const s of [-1, 1]) b.bar([s * 0.28, 0, 0.05], [s * 0.28, 0.24, 0.05], 0.05, WOOD, B);
    });
    for (const s of [-1, 1])
      b.at(s * 0.5, 1.06, 1.02, () => {
        b.cyl(0, 0, 0, 0.075, 0.07, 0.24, 10, CREAM, B);
        b.lathe(
          [
            [0.03, 0.24],
            [0.042, 0.29],
            [0, 0.4],
          ],
          7,
          '#ffab45',
          MAT.fire,
          0.24,
        );
      });
    swag(b, [-0.9, 1.25, 1.14], [0, 1.15, 1.42], 0.1);
    swag(b, [0, 1.15, 1.42], [0.9, 1.25, 1.14], 0.1);
    for (let i = 0; i < 26; i++) {
      const a = i * 0.7,
        s = 1.02;
      b.gem(Math.sin(a) * s, 1.07, Math.cos(a) * s, 0.03, SNOW, B);
    }
  },
  house(b: Builder) {
    // gingerbread, with somebody in
    b.cyl(0, 0, 0, 0.78, 0.74, 0.07, 18, '#e9e4e0', MAT.matte);
    const w = 0.86,
      d = 0.74,
      h = 0.5;
    b.box(0, 0.06, 0, w, h, d, COOKIE, B);
    for (const z of [d / 2, -d / 2])
      b.tri([-w / 2, 0.06 + h, z], [w / 2, 0.06 + h, z], [0, 1.08, z], COOKIE, B);
    for (const s of [-1, 1]) {
      const a: Vec3 = [s * (w / 2 + 0.09), 0.5, d / 2 + 0.09],
        c: Vec3 = [s * (w / 2 + 0.09), 0.5, -d / 2 - 0.09],
        e: Vec3 = [0, 1.13, -d / 2 - 0.09],
        f: Vec3 = [0, 1.13, d / 2 + 0.09];
      b.quad(a, c, e, f, '#8a4a26', B);
      b.snow(
        [a[0], a[1] + 0.03, a[2]],
        [c[0], c[1] + 0.03, c[2]],
        [e[0], e[1] + 0.03, e[2]],
        [f[0], f[1] + 0.03, f[2]],
        0.09,
      );
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        b.ball(a[0], a[1] - 0.02 - (i % 2) * 0.025, a[2] + (c[2] - a[2]) * t, 0.045, W, B, 0, 6);
      }
      for (const z of [d / 2 + 0.1, -d / 2 - 0.1])
        for (let i = 0; i <= 5; i++) {
          const t = i / 5;
          b.ball(
            a[0] * (1 - t),
            0.53 + t * 0.64,
            z,
            0.048,
            BULBS[(i + (s > 0 ? 2 : 0)) % 5],
            B,
            0,
            7,
          );
        }
    }
    b.box(0, 0.06, d / 2, 0.22, 0.34, 0.03, '#5a2f18', B);
    for (const s of [-1, 1]) {
      b.bar([s * 0.14, 0.06, d / 2 + 0.03], [s * 0.14, 0.42, d / 2 + 0.03], 0.035, W, B);
      win(b, s * 0.29, 0.33, d / 2 + 0.012, 0.13, 0.15);
      win(b, s * (w / 2 + 0.012), 0.33, 0, 0.16, 0.17, (s * Math.PI) / 2);
      b.cyl(s * 0.37, 0.06, d / 2 + 0.06, 0.028, 0.028, 0.34, 7, W, B, 0, {
        stripes: ['#e2332a', W],
      });
    }
    b.bar([-0.14, 0.43, d / 2 + 0.03], [0.14, 0.43, d / 2 + 0.03], 0.035, W, B);
    b.gem(0.06, 0.22, d / 2 + 0.035, 0.018, GOLD, M);
    win(b, 0, 0.75, d / 2 + 0.012, 0.13, 0.13);
    b.box(0.22, 0.85, -0.14, 0.15, 0.36, 0.15, '#8a4a26', B);
    b.snow(
      [0.13, 1.21, -0.23],
      [0.31, 1.21, -0.23],
      [0.31, 1.21, -0.05],
      [0.13, 1.21, -0.05],
      0.06,
      { g: 3 },
    );
  },
  market(b: Builder) {
    // the big one in the middle
    const r = rng(77);
    b.cyl(0, 0, 0, 0.8, 0.76, 0.08, 20, '#e9e4e0', MAT.matte);
    b.at(0, 0.06, 0, () => conifer(b, r, 2.7, { lights: true }));
    ring(0.07, 0.62, 5, (x, y, z, a, i) =>
      b.at(
        x,
        y,
        z,
        () => {
          b.box(0, 0, 0, 0.34, 0.17, 0.2, WOOD, B);
          for (const s of [-1, 1])
            b.bar([s * 0.16, 0, 0.09], [s * 0.16, 0.36, 0.09], 0.022, CREAM, B);
          for (let k = 0; k < 6; k++)
            b.quad(
              [-0.2 + k * 0.067, 0.34, 0.17],
              [-0.133 + k * 0.067, 0.34, 0.17],
              [-0.133 + k * 0.067, 0.44, -0.1],
              [-0.2 + k * 0.067, 0.44, -0.1],
              k % 2 ? W : [RED, GREEN, '#e2a13f', '#5f8bb0', '#c96a3b'][i],
              MAT.matte,
            );
          for (let k = 0; k < 4; k++)
            b.gem(-0.11 + k * 0.075, 0.2, 0.04, 0.032, BULBS[(k + i) % 5], B);
          b.gem(0, 0.31, 0.1, 0.032, '#ffd48a', MAT.bulb, 0);
        },
        { ry: a },
      ),
    );
  },
  bakery(b: Builder) {
    b.at(-0.95, 0, -0.35, () => {
      b.lathe(
        [
          [0.3, 0],
          [0.32, 0.1],
          [0.29, 0.3],
          [0.17, 0.44],
          [0, 0.48],
        ],
        14,
        '#b5533c',
        MAT.matte,
      );
      b.at(0, 0.16, 0.26, () => {
        b.box(0, -0.1, 0, 0.24, 0.2, 0.08, '#7b3a2c', B);
        b.box(0, -0.07, 0.03, 0.17, 0.13, 0.03, '#ffa033', MAT.window, 0.4);
      });
      b.cyl(-0.06, 0.4, -0.08, 0.07, 0.06, 0.38, 8, '#8a4a3b', MAT.matte);
      b.box(0.36, 0, 0.12, 0.26, 0.2, 0.18, WOOD, B);
      for (let i = 0; i < 5; i++)
        b.ball(0.27 + i * 0.045, 0.22, 0.1 + (i % 2) * 0.05, 0.035, '#d9984a', B, 0, 6, 0.7);
      b.bar([0.34, 0, -0.1], [0.34, 0.62, -0.1], 0.03, WOOD, B);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU,
          c = ((i + 1) / 12) * TAU,
          p = (t: number): Vec3 => [
            0.34 + Math.sin(t) * 0.12,
            0.7 + Math.cos(t) * 0.085 + Math.abs(Math.sin(t)) * 0.03,
            -0.06,
          ];
        b.bar(p(a), p(c), 0.032, '#a8602c', B);
      }
    });
  },
  tower(b: Builder) {
    b.at(0.95, 0, -0.35, () => {
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        b.bar([x * 0.26, 0, z * 0.26], [x * 0.18, 1.35, z * 0.18], 0.05, WOOD, B);
      for (const y of [0.3, 0.75]) {
        const k = 0.25 - y * 0.05;
        b.bar([-k, y, k], [k, y + 0.35, k], 0.03, WOOD, B);
        b.bar([k, y, -k], [-k, y + 0.35, -k], 0.03, WOOD, B);
        b.bar([k, y, k], [k, y + 0.35, -k], 0.03, WOOD, B);
        b.bar([-k, y, -k], [-k, y + 0.35, k], 0.03, WOOD, B);
      }
      b.box(0, 1.33, 0, 0.56, 0.05, 0.56, '#8a5a36', MAT.matte);
      for (const s of [-1, 1]) {
        b.box(s * 0.26, 1.38, 0, 0.04, 0.16, 0.56, W, T);
        b.box(0, 1.38, s * 0.26, 0.56, 0.16, 0.04, W, T);
      }
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        b.bar([x * 0.24, 1.38, z * 0.24], [x * 0.24, 1.82, z * 0.24], 0.03, WOOD, B);
      b.lathe(
        [
          [0.44, 1.8],
          [0, 2.2],
        ],
        4,
        W,
        T,
        0,
        { smooth: false, from: TAU / 8, to: (TAU * 9) / 8 },
      );
      b.lathe(
        [
          [0.2, 2.04],
          [0, 2.22],
        ],
        4,
        SNOW,
        MAT.cap,
        0.01,
        { smooth: false, from: TAU / 8, to: (TAU * 9) / 8 },
      );
      b.gem(0, 1.72, 0, 0.06, '#ffd48a', MAT.bulb, 0);
    });
  },
  workshop(b: Builder) {
    b.at(-0.1, 0, -1.05, () => {
      b.box(0, 0, 0, 0.8, 0.42, 0.46, '#c9443a', B);
      for (let i = 0; i < 4; i++) b.box(-0.3 + i * 0.2, 0, 0.235, 0.02, 0.42, 0.01, CREAM, B);
      for (const s of [-1, 1]) {
        const a: Vec3 = [-0.46, 0.38, s * 0.3],
          c: Vec3 = [0.46, 0.38, s * 0.3];
        b.quad(a, c, [0.46, 0.68, 0], [-0.46, 0.68, 0], '#4a3a34', B);
        b.snow(
          [a[0], a[1] + 0.03, a[2]],
          [c[0], c[1] + 0.03, c[2]],
          [0.46, 0.71, 0],
          [-0.46, 0.71, 0],
          0.07,
        );
      }
      win(b, 0.41, 0.22, 0, 0.14, 0.16, Math.PI / 2);
      win(b, -0.41, 0.22, 0, 0.14, 0.16, -Math.PI / 2);
      b.at(0.2, 0.78, 0, () => {
        b.at(
          0,
          0,
          0,
          () => {
            b.cyl(0, -0.03, 0, 0.13, 0.13, 0.06, 12, GOLD, M);
            ring(0, 0.14, 8, (x, y, z, a) =>
              b.box(x, y - 0.03, z, 0.06, 0.06, 0.06, GOLD, M, 0, a),
            );
          },
          { rx: Math.PI / 2 },
        );
      });
    });
  },
  pole(b: Builder) {
    b.cyl(0, 0, 0, 0.09, 0.07, 0.08, 10, '#a99c94', MAT.matte);
    b.cyl(0, 0.06, 0, 0.024, 0.018, 1.75, 7, W, B, 0, { stripes: ['#e2a13f', '#fff0da'] });
    b.ball(0, 1.84, 0, 0.045, GOLD, M, 0, 8);
  },
  flag(b: Builder) {
    const n = 9,
      l = 0.68,
      h = 0.42;
    for (let i = 0; i < n; i++) {
      const a = i / n,
        c = (i + 1) / n;
      b.quad([a * l, 0, 0], [c * l, 0, 0], [c * l, h, 0], [a * l, h, 0], W, MAT.cloth, [
        a,
        c,
        c,
        a,
      ]);
    }
  },
  snowman(b: Builder) {
    b.ball(0, 0.2, 0, 0.26, SNOW, B, 0, 14, 0.9);
    b.ball(0, 0.55, 0, 0.18, SNOW, B, 0, 12);
    b.ball(0, 0.81, 0, 0.13, SNOW, B, 0, 12);
    for (const s of [-1, 1]) {
      b.gem(s * 0.045, 0.84, 0.118, 0.015, INK, B);
      b.bar([s * 0.15, 0.58, 0], [s * 0.36, 0.72, 0.04], 0.02, WOOD, B);
    }
    b.at(0, 0.81, 0.12, () => b.cyl(0, 0, 0, 0.022, 0.002, 0.13, 6, '#ee7a2c', B), {
      rx: Math.PI / 2,
    });
    b.cyl(0, 0.9, 0, 0.14, 0.14, 0.015, 12, INK, B);
    b.cyl(0, 0.91, 0, 0.09, 0.09, 0.15, 12, INK, MAT.matte);
    b.lathe(
      [
        [0.12, 0.68],
        [0.13, 0.71],
        [0.11, 0.735],
      ],
      12,
      RED,
      B,
    );
    b.box(0.06, 0.52, 0.13, 0.05, 0.19, 0.02, RED, B);
  },
  rocks(b: Builder) {
    const r = rng(5);
    for (const [x, z, s] of [
      [0, 0, 0.26],
      [0.3, 0.12, 0.17],
      [-0.2, 0.24, 0.13],
    ]) {
      const p = [...Array(3)].map((_, k) =>
        [...Array(7)].map((_, i): Vec3 => {
          const a = (i / 7) * TAU + r() * 0.4,
            q = s * [1.1, 0.95, 0.4][k] * (0.85 + r() * 0.3);
          return [x + Math.cos(a) * q, s * [0, 0.5, 0.92][k], z + Math.sin(a) * q];
        }),
      );
      for (let k = 0; k < 2; k++)
        for (let i = 0; i < 7; i++) {
          const j = (i + 1) % 7;
          b.quad(p[k][i], p[k][j], p[k + 1][j], p[k + 1][i], '#7b7683', MAT.rock);
        }
      for (let i = 0; i < 7; i++) b.tri(p[2][i], p[2][(i + 1) % 7], [x, s, z], '#7b7683', MAT.rock);
    }
  },
  signpost(b: Builder) {
    for (let i = 0; i < 8; i++)
      b.cyl(0, i * 0.1, 0, 0.032, 0.032, 0.1, 8, i % 2 ? '#e2332a' : W, B);
    let p: Vec3 = [0, 0.8, 0];
    for (let i = 1; i <= 7; i++) {
      const a = (i / 7) * Math.PI * 1.1,
        n: Vec3 = [0.12 - Math.cos(a) * 0.12, 0.8 + Math.sin(a) * 0.13, 0];
      b.bar(p, n, 0.06, i % 2 ? W : '#e2332a', B);
      p = n;
    }
    b.gem(0, 0.62, 0.05, 0.06, GREEN, B);
    b.gem(0.05, 0.63, 0.05, 0.03, RED, B);
  },
  parcel(b: Builder) {
    for (const [x, z, s, c, k, ry] of [
      [0, 0, 0.26, RED, GOLD, 0.2],
      [0.3, 0.05, 0.19, GREEN, W, 0.8],
      [0.12, 0.27, 0.15, '#e2a13f', RED, 1.4],
    ] as [number, number, number, Colour, Colour, number][])
      b.at(
        x,
        0,
        z,
        () => {
          b.box(0, 0, 0, s, s * 0.8, s, c, B);
          b.box(0, 0, 0, s * 0.18, s * 0.82, s * 1.03, k, B);
          b.box(0, 0, 0, s * 1.03, s * 0.82, s * 0.18, k, B);
          for (const q of [-1, 1]) b.gem(q * s * 0.14, s * 0.92, 0, s * 0.16, k, B);
        },
        { ry },
      );
  },

  // ---------- falling, flying and thrown ----------
  ball(b: Builder) {
    b.ball(0, 0, 0, 0.1, '#8e3f8f', B, 0, 9);
    b.gem(0.04, 0.07, 0.05, 0.03, W, B);
  },
  chunk(b: Builder) {
    b.ball(0, 0, 0, 0.11, CHEESE, B, 0, 7);
    b.gem(0.05, 0.06, 0.05, 0.04, '#c98a22', B);
  },
  cork(b: Builder) {
    b.ball(0, 0, 0, 0.032, '#ffe2a8', MAT.bulb, 0, 6);
  },
  match(b: Builder) {
    b.bar([0, 0, -0.1], [0, 0, 0.08], 0.016, '#e8d3a0', B);
    b.ball(0, 0, 0.09, 0.026, '#ff8a2c', MAT.bulb, 0, 6);
  },
  slipper(b: Builder) {
    const P = '#e67f9d',
      L = '#fbe3e8';
    const prof = [
      [-1.0, 0.36, 0.02],
      [-0.8, 0.44, 0.02],
      [-0.3, 0.38, 0.03],
      [0.25, 0.42, 0.03],
      [0.75, 0.46, 0.02],
      [1.15, 0.36, 0.05],
      [1.35, 0.12, 0.1],
    ];
    const top = [0.62, 0.62, 0.45, 0.42, 0.42, 0.32, 0.2];
    for (let i = 0; i < prof.length - 1; i++) {
      const [z0, w0, y0] = prof[i],
        [z1, w1, y1] = prof[i + 1];
      b.quad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], '#8a5a3a', B);
      for (const s of [-1, 1])
        b.quad(
          [s * w0, y0, z0],
          [s * w1, y1, z1],
          [s * w1 * 0.86, top[i + 1], z1],
          [s * w0 * 0.86, top[i], z0],
          P,
          MAT.felt,
        );
      if (i > 2)
        b.quad(
          [-w0 * 0.86, top[i], z0],
          [w0 * 0.86, top[i], z0],
          [w1 * 0.86, top[i + 1], z1],
          [-w1 * 0.86, top[i + 1], z1],
          P,
          MAT.felt,
        );
      else
        b.quad(
          [-w0 * 0.84, 0.12, z0],
          [w0 * 0.84, 0.12, z0],
          [w1 * 0.84, 0.12, z1],
          [-w1 * 0.84, 0.12, z1],
          L,
          MAT.felt,
        );
    }
    b.quad([-0.36, 0.02, -1], [0.36, 0.02, -1], [0.31, 0.62, -1], [-0.31, 0.62, -1], P, MAT.felt);
    b.ball(0, 0.56, 0.42, 0.2, L, MAT.felt, 0, 10);
    for (const s of [-1, 1]) b.ball(s * 0.28, 0.52, 0.42, 0.13, '#ffffff', MAT.felt, 0, 8, 0.7);
  },
  bauble(b: Builder) {
    b.ball(0, 1, 0, 1, '#d8322c', M, 0, 26);
    b.lathe(
      [
        [1.004, 0.93],
        [1.006, 1],
        [1.004, 1.07],
      ],
      26,
      GOLD,
      M,
    );
    ring(1, 0.96, 10, (x, y, z, a) => b.star(x * 1.03, y + 0.28, z * 1.03, 0.1, GOLD, M, 0, a));
    b.cyl(0, 1.95, 0, 0.2, 0.18, 0.18, 12, GOLD, M);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU,
        c = ((i + 1) / 8) * TAU;
      b.bar(
        [Math.cos(a) * 0.12, 2.25 + Math.sin(a) * 0.12, 0],
        [Math.cos(c) * 0.12, 2.25 + Math.sin(c) * 0.12, 0],
        0.03,
        GOLD,
        M,
      );
    }
  },
  shard(b: Builder) {
    b.tri([-0.12, 0, 0], [0.1, 0.02, 0.05], [0, 0.03, 0.16], '#d8322c', M);
    b.tri([-0.12, -0.012, 0], [0.1, 0.008, 0.05], [0, 0.018, 0.16], '#f6e6c8', M);
  },
  sleigh(b: Builder) {
    const S = '#c23a2e';
    b.box(0, 0.12, 0, 0.62, 0.28, 1.0, S, B);
    b.box(0, 0.4, -0.46, 0.62, 0.34, 0.08, S, B);
    b.box(0, 0.38, 0, 0.68, 0.04, 1.06, GOLD, M);
    for (const s of [-1, 1]) {
      b.bar([s * 0.26, 0, -0.6], [s * 0.26, 0, 0.62], 0.04, GOLD, M);
      b.bar([s * 0.26, 0, 0.62], [s * 0.26, 0.28, 0.84], 0.04, GOLD, M);
      for (const z of [-0.36, 0.36]) b.bar([s * 0.26, 0, z], [s * 0.24, 0.14, z], 0.03, GOLD, M);
    }
    b.ball(0, 0.62, -0.28, 0.3, '#6b4a36', B, 0, 10, 1.1);
    b.at(0, 0.3, 0.14, () => {
      b.lathe(
        [
          [0.2, 0],
          [0.22, 0.16],
          [0.13, 0.36],
        ],
        12,
        '#d63a30',
        B,
      );
      b.lathe(
        [
          [0.225, 0.14],
          [0.225, 0.19],
        ],
        12,
        INK,
        B,
      );
      b.ball(0, 0.47, 0, 0.13, '#f0c6a0', B, 0, 10);
      b.ball(0, 0.4, 0.07, 0.12, W, B, 0, 9);
      b.lathe(
        [
          [0.14, 0.52],
          [0.14, 0.57],
          [0.11, 0.6],
          [0.02, 0.8],
        ],
        10,
        [W, '#d63a30', '#d63a30'],
        B,
      );
      b.ball(0.02, 0.82, 0, 0.045, W, B, 0, 7);
    });
    for (let k = 0; k < 3; k++)
      for (const s of [-1, 1])
        b.at(s * 0.24, 0.05 + k * 0.05, 1.5 + k * 0.85, () => {
          const D = '#8a5f3e';
          b.at(0, 0.36, 0, () => b.ball(0, 0, 0, 1, D, B, 0, 9), { s: [0.11, 0.12, 0.25] });
          b.bar([0, 0.42, 0.18], [0, 0.6, 0.3], 0.09, D, B);
          b.at(0, 0.65, 0.38, () => b.ball(0, 0, 0, 1, D, B, 0, 8), { s: [0.055, 0.06, 0.11] });
          if (k === 2) b.gem(0, 0.65, 0.5, 0.045, '#ff4030', MAT.bulb, 0);
          for (const q of [-1, 1]) {
            b.bar([q * 0.03, 0.7, 0.34], [q * 0.14, 0.9, 0.3], 0.02, CREAM, B);
            b.bar([q * 0.1, 0.82, 0.32], [q * 0.08, 0.95, 0.38], 0.016, CREAM, B);
            b.bar([q * 0.06, 0.3, 0.16], [q * 0.06, 0.1, 0.36], 0.035, D, B);
            b.bar([q * 0.06, 0.3, -0.16], [q * 0.06, 0.1, -0.36], 0.035, D, B);
          }
          b.bar([0, 0.4, -0.2], [-s * 0.24, 0.36, -0.9], 0.012, GOLD, B);
        });
  },
  hole(b: Builder) {
    b.poly(
      [...Array(18)].map((_, i) => {
        const a = (i / 18) * TAU,
          k = 0.85 + 0.1 * Math.sin(i * 2.6);
        return [Math.sin(a) * k, Math.cos(a) * k];
      }),
      0.02,
      '#160e0a',
      B,
    );
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      b.box(
        Math.sin(a) * 0.92,
        0,
        Math.cos(a) * 0.92,
        0.2,
        0.05 + (i % 3) * 0.05,
        0.13,
        i % 2 ? '#a9784a' : '#8d6038',
        B,
        0,
        a + 0.3,
      );
    }
  },
  // ---------- drawn on top ----------
  disc(b: Builder) {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c = ((i + 1) / n) * TAU;
      b.tri(
        [0, 0, 0],
        [Math.cos(a), 0, Math.sin(a)],
        [Math.cos(c), 0, Math.sin(c)],
        W,
        MAT.over,
        [0.35, 1, 1],
      );
    }
  },
  halo(b: Builder) {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c = ((i + 1) / n) * TAU,
        q = (t: number, r: number): Vec3 => [Math.cos(t) * r, 0, Math.sin(t) * r];
      b.quad(q(a, 0.9), q(c, 0.9), q(c, 1), q(a, 1), W, MAT.over, 1);
      b.quad(q(a, 0.55), q(c, 0.55), q(c, 0.9), q(a, 0.9), W, MAT.over, [0, 0, 0.35, 0.35]);
    }
  },
  arrow(b: Builder) {
    b.quad([-0.5, 0, -0.35], [0, 0, 0.1], [0, 0, 0.45], [-0.5, 0, 0], W, MAT.over, 1);
    b.quad([0.5, 0, -0.35], [0, 0, 0.1], [0, 0, 0.45], [0.5, 0, 0], W, MAT.over, 1);
  },
  beam(b: Builder) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c = ((i + 1) / n) * TAU;
      b.quad(
        [Math.cos(a), 0, Math.sin(a)],
        [Math.cos(c), 0, Math.sin(c)],
        [Math.cos(c), 2.4, Math.sin(c)],
        [Math.cos(a), 2.4, Math.sin(a)],
        W,
        MAT.over,
        [0.6, 0.6, 0, 0],
      );
    }
  },
  // The marks of the prototype (issue 19). `edge` and `bit` are sides of a small hex, whole and a third; `bit` can follow a hill.
  edge: (b: Builder) => stroke(b, EDGE, 0.045),
  bit: (b: Builder) => stroke(b, EDGE / 3, 0.045),
  dash: (b: Builder) => stroke(b, 0.24, 0.07),
  chevron(b: Builder) {
    b.quad([-0.5, 0, -0.4], [0, 0, 0.12], [0, 0, 0.45], [-0.5, 0, -0.07], W, MAT.over, 1);
    b.quad([0.5, 0, -0.4], [0, 0, 0.12], [0, 0, 0.45], [0.5, 0, -0.07], W, MAT.over, 1);
  },
  hex(b: Builder) {
    // one side of it lies straight ahead
    const q = (k: number, r: number): Vec3 => {
      const a = ((k + 0.5) / 6) * TAU;
      return [Math.sin(a) * r * EDGE, 0, Math.cos(a) * r * EDGE];
    };
    for (let k = 0; k < 6; k++) {
      b.tri([0, 0, 0], q(k, 0.78), q(k + 1, 0.78), W, MAT.over, [0.16, 0.24, 0.24]);
      b.quad(q(k, 0.78), q(k + 1, 0.78), q(k + 1, 0.9), q(k, 0.9), W, MAT.over, [0.24, 0.24, 1, 1]);
      b.quad(q(k, 0.9), q(k + 1, 0.9), q(k + 1, 0.96), q(k, 0.96), W, MAT.over, 1);
    }
  },
  ring: (b: Builder) =>
    fan(b, TAU, 48, 0, [
      [0.8, 0],
      [0.88, 1],
      [0.96, 1],
      [1, 0],
    ]),
  // Straight ahead, and as wide as the front of a squad: 120 degrees. A flank is 60.
  front: (b: Builder) => fan(b, TAU / 3, 24, 0.09, ARC),
  flank: (b: Builder) => fan(b, TAU / 6, 14, 0.09, ARC),
};

// ---------- the table ----------
export function table(b: Builder) {
  const y = -0.95,
    n = 48;
  b.poly(
    [...Array(n)].map((_, i) => [Math.sin((i / n) * TAU) * 95, Math.cos((i / n) * TAU) * 95]),
    y,
    '#6a3a1e',
    MAT.wood,
  );
  // the tray the tiles sit in
  const w = HALF_W + 0.75,
    h = HALF_H + 0.75,
    felt = -0.3,
    top = 0.12,
    t = 0.85,
    F = '#17402f';
  b.quad([-w, felt, h], [w, felt, h], [w, felt, -h], [-w, felt, -h], F, MAT.felt);
  const rail = (x: number, z: number, l: number, ry: number) =>
    b.at(
      x,
      0,
      z,
      () => {
        const p = [
          [0, felt],
          [0, top - 0.06],
          [0.08, top],
          [t - 0.12, top],
          [t, top - 0.12],
          [t, y],
        ];
        for (let i = 0; i < p.length - 1; i++)
          b.quad(
            [-l / 2 - p[i][0], p[i][1], p[i][0]],
            [l / 2 + p[i][0], p[i][1], p[i][0]],
            [l / 2 + p[i + 1][0], p[i + 1][1], p[i + 1][0]],
            [-l / 2 - p[i + 1][0], p[i + 1][1], p[i + 1][0]],
            i === 2 ? '#8a4b28' : '#74391f',
            B,
          );
        b.quad(
          [-l / 2 - 0.3, top + 0.004, 0.3],
          [l / 2 + 0.3, top + 0.004, 0.3],
          [l / 2 + 0.36, top + 0.004, 0.36],
          [-l / 2 - 0.36, top + 0.004, 0.36],
          GOLD,
          M,
        );
      },
      { ry },
    );
  rail(0, h, w * 2, 0);
  rail(0, -h, w * 2, Math.PI);
  rail(w, 0, h * 2, Math.PI / 2);
  rail(-w, 0, h * 2, -Math.PI / 2);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    b.cyl(x * (w + 0.4), top, z * (h + 0.4), 0.34, 0.3, 0.05, 20, GOLD, M);
    b.star(x * (w + 0.4), top + 0.06, z * (h + 0.4), 0.001, GOLD, M);
    b.ball(x * (w + 0.4), top + 0.05, z * (h + 0.4), 0.15, RED, M, 0, 12, 0.7);
  }
}
export function clutter(b: Builder) {
  // set down at the start of the evening and forgotten
  const y = -0.95,
    r = rng(12);
  const candle = (x: number, z: number, rad: number, h: number, col: Colour) =>
    b.at(x, y, z, () => {
      b.lathe(
        [
          [rad * 1.9, 0],
          [rad * 2, 0.12],
          [rad * 1.5, 0.16],
          [rad * 1.2, 0.12],
          [0, 0.12],
        ],
        22,
        GOLD,
        M,
      );
      b.lathe(
        [
          [rad, 0.1],
          [rad, h],
          [rad * 0.88, h + 0.06],
          [rad * 0.7, h - 0.05],
          [0, h - 0.08],
        ],
        18,
        col,
        B,
      );
      for (let i = 0; i < 5; i++) {
        const a = r() * TAU,
          l = 0.3 + r() * 0.8;
        b.bar(
          [Math.cos(a) * rad, h, Math.sin(a) * rad],
          [Math.cos(a) * rad * 1.02, h - l, Math.sin(a) * rad * 1.02],
          0.13,
          col,
          B,
        );
      }
      b.bar([0, h - 0.1, 0], [0.02, h + 0.2, 0], 0.04, INK, B);
      b.lathe(
        [
          [0.02, h + 0.12],
          [0.15, h + 0.35],
          [0.1, h + 0.62],
          [0, h + 1.0],
        ],
        10,
        '#ffab45',
        MAT.fire,
        h,
      );
    });
  candle(-27.6, 7.5, 0.62, 3.4, '#f3e6cf');
  candle(-29.4, 4.6, 0.55, 2.1, '#a62c26');
  candle(28.4, -9, 0.62, 3, '#f3e6cf');
  candle(27.4, -12.4, 0.5, 1.9, '#2f6b4f');
  candle(-13, -20.6, 0.6, 2.6, '#f3e6cf');
  // cocoa
  b.at(28.6, y, 6.5, () => {
    b.lathe(
      [
        [1.35, 0],
        [1.6, 0.15],
        [1.65, 2.5],
        [1.5, 2.55],
        [1.45, 2.1],
        [0, 2.1],
      ],
      28,
      ['#c23a2e', '#c23a2e', '#fff0da', '#5b321d', '#5b321d'],
      B,
    );
    for (let i = 0; i < 9; i++) {
      const a = r() * TAU,
        q = r() * 1.1;
      b.box(Math.cos(a) * q, 2.08, Math.sin(a) * q, 0.4, 0.24, 0.34, '#fffaf0', B, 0, r() * 3);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI - Math.PI / 2,
        c = ((i + 1) / 9) * Math.PI - Math.PI / 2;
      b.bar(
        [1.55 + Math.cos(a) * 0.8, 1.3 + Math.sin(a) * 0.8, 0],
        [1.55 + Math.cos(c) * 0.8, 1.3 + Math.sin(c) * 0.8, 0],
        0.3,
        '#c23a2e',
        B,
      );
    }
    ring(1.2, 1.655, 12, (x, yy, z, a) => b.star(x, yy, z, 0.2, W, B, 0, a));
  });
  // the lid of the box, leaning on its own bottom half
  b.at(
    -15,
    y,
    21.6,
    () => {
      b.box(0, 0, 0, 13, 1.1, 5.4, '#7c211b', B);
      b.quad(
        [-6.4, 1.102, 2.6],
        [6.4, 1.102, 2.6],
        [6.4, 1.102, -2.6],
        [-6.4, 1.102, -2.6],
        [0, 0, 0],
        MAT.paper,
      );
      b.d.splice(-6 * 12);
      const u: Point[] = [
          [0, 0.5],
          [1, 0.5],
          [1, 1],
          [0, 1],
        ],
        p: Vec3[] = [
          [-6.4, 1.104, 2.6],
          [6.4, 1.104, 2.6],
          [6.4, 1.104, -2.6],
          [-6.4, 1.104, -2.6],
        ];
      paper(b, p, u);
    },
    { ry: 0.06 },
  );
  // cards, a rulebook, and dice
  const card = (x: number, z: number, ry: number, k: number, h = 0) =>
    b.at(
      x,
      y + 0.02 + h,
      z,
      () => {
        b.box(0, -0.02, 0, 2.1, 0.03, 3.1, CREAM, B);
        paper(
          b,
          [
            [-1, 0.014, 1.5],
            [1, 0.014, 1.5],
            [1, 0.014, -1.5],
            [-1, 0.014, -1.5],
          ],
          [
            [k * 0.25, 0],
            [k * 0.25 + 0.25, 0],
            [k * 0.25 + 0.25, 0.5],
            [k * 0.25, 0.5],
          ],
        );
      },
      { ry },
    );
  card(6, 21, 0.2, 0);
  card(8, 21.3, -0.12, 1, 0.035);
  card(10, 20.8, -0.4, 2, 0.07);
  card(12.4, 21.4, 0.9, 3);
  for (let i = 0; i < 14; i++) card(17, 21.2, 0.05 + (i % 3) * 0.02, 3, i * 0.045);
  const die = (x: number, z: number, ry: number, up: boolean) =>
    b.at(
      x,
      y,
      z,
      () => {
        b.box(0, 0, 0, 0.95, 0.95, 0.95, up ? '#c23a2e' : CREAM, B);
        const c = up ? W : INK,
          dot = (px: number, py: number, pz: number) => b.ball(px, py, pz, 0.085, c, B, 0, 7);
        for (const [a, c2] of [
          [-1, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [0, 0],
        ])
          dot(a * 0.25, 0.95, c2 * 0.25);
        for (const a of [-1, 0, 1]) dot(a * 0.25, 0.475 + a * 0.25, 0.475);
        for (const a of [-1, 1]) dot(0.475, 0.475 + a * 0.2, a * 0.2);
      },
      { ry },
    );
  die(1.6, 20.3, 0.5, true);
  die(2.9, 21.6, 1.1, false);
  // cookies
  b.at(29, y, -1.2, () => {
    b.lathe(
      [
        [1.4, 0],
        [2.6, 0.2],
        [2.75, 0.34],
        [2.5, 0.3],
        [1.3, 0.12],
        [0, 0.12],
      ],
      30,
      W,
      B,
    );
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        q = 0.35 + (i % 3) * 0.55;
      b.at(Math.cos(a) * q, 0.2 + (i >> 2) * 0.16, Math.sin(a) * q, () => {
        b.star(0, 0, 0, 0.001, W);
        b.lathe(
          [
            [0.5, 0],
            [0.52, 0.08],
            [0.46, 0.14],
            [0, 0.15],
          ],
          12,
          '#c98a45',
          B,
        );
        for (let k = 0; k < 6; k++)
          b.gem(
            Math.cos(k * 1.1) * 0.28,
            0.16,
            Math.sin(k * 1.1) * 0.28,
            0.06,
            k % 2 ? RED : '#4a2a18',
            B,
          );
      });
    }
  });
  // presents behind the board, as big as houses
  const gift = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: Colour,
    k: Colour,
    ry: number,
  ) =>
    b.at(
      x,
      y,
      z,
      () => {
        b.box(0, 0, 0, w, h, d, c, B);
        b.box(0, 0, 0, w * 0.13, h + 0.04, d + 0.05, k, B);
        b.box(0, 0, 0, w + 0.05, h + 0.04, d * 0.13, k, B);
        for (const s of [-1, 1])
          for (let i = 0; i < 8; i++) {
            const p = (t: number): Vec3 => [
              s * Math.sin(t * Math.PI) * w * 0.28,
              h +
                0.05 +
                Math.sin(t * Math.PI * 2) * 0.3 * w * 0.3 +
                Math.sin(t * Math.PI) * w * 0.16,
              0,
            ];
            b.bar(p(i / 8), p((i + 1) / 8), 0.32, k, B);
          }
      },
      { ry },
    );
  gift(-4, -25, 8, 5, 6, '#8e2a24', GOLD, 0.15);
  gift(6, -26.5, 6, 8, 6, '#2b5d73', W, -0.25);
  gift(14.5, -24.6, 7, 3.6, 5, GREEN, RED, 0.3);
  gift(-22, -23.5, 6.5, 6, 6, '#d9a441', RED, -0.35);
  gift(25, -24, 5, 5.5, 5, CREAM, RED, 0.5);
  gift(-34, -10, 6, 4, 6, GREEN, GOLD, 0.7);
  // the lowest branches of the tree, with what hangs from them
  for (const [x, z, a, l] of [
    [-19, -20, 0.5, 8],
    [-9, -22, -0.1, 7],
    [1, -21.5, 0.15, 8],
    [11, -20.5, -0.35, 8],
    [22, -19.6, -0.6, 8],
    [-31, -3, 1.4, 6],
  ])
    b.at(
      x,
      y + 0.7,
      z,
      () => {
        b.bar([0, 1.6, -l], [0, 0, 0], 0.26, WOOD, B);
        for (let i = 0; i < 230; i++) {
          const t = r(),
            s = r() < 0.5 ? -1 : 1,
            q: Vec3 = [0, 1.6 * t, -l * t],
            len = 0.7 + r() * 0.8 + t * 0.9;
          b.bar(
            q,
            [s * len * (0.75 + r() * 0.3), q[1] - 0.1 + r() * 0.5, q[2] + len * (0.5 + r() * 0.3)],
            0.075,
            mix('#1f5a43', '#4a8a4d', r()),
            B,
          );
        }
        for (let i = 0; i < 5; i++) {
          const t = 0.05 + i * 0.17,
            s = i % 2 ? 1 : -1;
          b.ball(
            s * (0.9 + r() * 0.5),
            1.6 * t + 0.15,
            -l * t + 0.7,
            0.2,
            BULBS[i % 5],
            MAT.bulb,
            0.2 + r() * 0.6,
            9,
          );
        }
      },
      { ry: a },
    );
  for (const [x, z, s, c] of [
    [-24.5, 20.2, 1.1, RED],
    [-26.6, 18.4, 0.8, GOLD],
    [24.6, 18.8, 1.0, '#2f7f7b'],
    [23, -19.2, 0.9, GOLD],
    [-28, -14, 1.2, RED],
  ] as [number, number, number, Colour][]) {
    b.ball(x, y + s, z, s, c, M, 0, 20);
    b.at(x, y + s, z, () => {
      b.at(
        0,
        0,
        0,
        () => {
          b.cyl(0, s * 0.95, 0, s * 0.2, s * 0.18, s * 0.2, 10, GOLD, M);
        },
        { rx: 1.1 },
      );
    });
  }
}
function paper(b: Builder, p: Vec3[], u: Point[]) {
  const n: Vec3[] = [
    [0, 1, 0],
    [0, 1, 0],
    [0, 1, 0],
    [0, 1, 0],
  ];
  const tri = (i: number, j: number, k: number) => {
    for (const q of [i, j, k]) {
      const P = b.p(p[q]),
        N = b.n(n[q]);
      b.d.push(...P, ...N, u[q][0], u[q][1], 0, MAT.paper, 0, 0);
    }
  };
  tri(0, 1, 2);
  tri(0, 2, 3);
}
export const LAMPS = [
  [-27.6, 7.5, 3],
  [-29.4, 4.6, 2],
  [28.4, -9, 3],
  [27.4, -12.4, 2],
  [-13, -20.6, 3],
]; // where the candles are

export function print(cv: HTMLCanvasElement) {
  // the printed things: the box lid along the top, four cards along the bottom
  cv.width = 2048;
  cv.height = 1024;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#7c211b';
  g.fillRect(0, 0, 2048, 512);
  const glow = g.createRadialGradient(1024, 270, 30, 1024, 270, 900);
  glow.addColorStop(0, '#c9503a');
  glow.addColorStop(1, '#5a1512');
  g.fillStyle = glow;
  g.fillRect(24, 24, 2000, 464);
  g.strokeStyle = '#e9b44c';
  g.lineWidth = 8;
  g.strokeRect(34, 34, 1980, 444);
  g.lineWidth = 2;
  g.strokeRect(50, 50, 1948, 412);
  const r = rng(9);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 160; i++) {
    g.globalAlpha = 0.2 + r() * 0.5;
    g.beginPath();
    g.arc(60 + r() * 1928, 60 + r() * 392, 1 + r() * 5, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  g.textAlign = 'center';
  g.fillStyle = '#fbe6b8';
  g.font = '700 190px "Grenze Gotisch", "Old English Text MT", Georgia, serif';
  g.fillText('Nutcrackers & Mice', 1024, 268, 1800);
  g.font = '500 50px Alegreya, Georgia, serif';
  g.fillText('A war game for the night before Christmas', 1024, 350);
  g.font = '500 36px Alegreya, Georgia, serif';
  g.fillText('For one player and one opponent  ·  Ages 6 to 134', 1024, 412);
  const card = (k: number, col: string, sign: string, name: string) => {
    const x = k * 512;
    g.fillStyle = '#fff3dd';
    g.fillRect(x, 512, 512, 512);
    g.fillStyle = col;
    g.fillRect(x + 26, 538, 460, 460);
    g.strokeStyle = '#e9b44c';
    g.lineWidth = 6;
    g.strokeRect(x + 44, 556, 424, 424);
    g.fillStyle = '#fbe6b8';
    g.font = '260px Georgia, serif';
    g.fillText(sign, x + 256, 850);
    g.font = '600 54px Alegreya, Georgia, serif';
    g.fillText(name, x + 256, 940, 400);
  };
  card(0, '#8e2a24', '♛', 'Sugar Rush');
  card(1, '#2b5d73', '❄', 'Snow Flurry');
  card(2, '#4c3a8e', '★', 'The Mouse King');
  card(3, '#1f5a43', '❄', 'N & M');
  return cv;
}
