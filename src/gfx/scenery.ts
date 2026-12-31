// Everything that is not a playing piece: the tiles, castles, villages, trees, and what else is lying on the table.
import { MAT, mix, type Builder, type Colour, type Vec3 } from './kit.ts';
import type { Point, Rand } from '../sim/types.ts';
import { GROUND, HALF_H, HALF_W, MIDDLE, NEAR, R, height, rng, type Ground } from '../sim/map.ts';

const TAU = Math.PI * 2,
  B = MAT.bare,
  M = MAT.metal,
  W = '#ffffff';
const GOLD = '#e9b44c',
  RED = '#c23a2e',
  GREEN = '#2f6b4f',
  SNOW = '#f7fbff',
  WOOD = '#7a4a2c',
  CREAM = '#fff0da',
  INK = '#1d1a20',
  CHEESE = '#f2bd45';
const BULBS = ['#ff4b38', '#ffc24a', '#49d08a', '#58a8ff', '#ff8ad0'];
const corner = (i: number, r: number) => [Math.sin((i / 6) * TAU) * r, Math.cos((i / 6) * TAU) * r];

// ---------- the ground ----------
const TONE: Record<Ground, string> = {
  snow: '#eef3fa',
  woods: '#d3e2de',
  hill: '#fbf3e2',
  cliff: '#a9adbf',
};
/** All the hexes of the map in one piece. How near a corner is to the rim of its hex goes with it, for the line between them. */
export function ground(b: Builder) {
  const lift = (x: number, z: number): Vec3 => [x, height(x, z), z],
    nor = ([x, , z]: Vec3): Vec3 => {
      const e = 0.12;
      return [height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)];
    },
    THICK = 0.24;
  MIDDLE.forEach(([mx, mz], c) => {
    const col = TONE[GROUND[c]],
      // Only slopes need many small pieces.
      N = [0, 1, 2, 3, 4, 5].some((k) => height(mx + corner(k, R)[0], mz + corner(k, R)[1]) > 0.004)
        ? b.coarse
          ? 2
          : 4
        : 1;
    for (let k = 0; k < 6; k++) {
      const p = corner(k, R),
        q = corner(k + 1, R),
        at = (i: number, j: number) =>
          lift(mx + (p[0] * i + q[0] * j) / N, mz + (p[1] * i + q[1] * j) / N),
        put = (t: [number, number][]) => {
          const v = t.map(([i, j]) => at(i, j)) as [Vec3, Vec3, Vec3];
          b.tri(
            ...v,
            col,
            MAT.ground,
            t.map(([i, j]) => (i + j) / N),
            v.map(nor),
          );
        };
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N - i; j++) {
          put([
            [i, j],
            [i + 1, j],
            [i, j + 1],
          ]);
          if (i + j < N - 1)
            put([
              [i + 1, j],
              [i + 1, j + 1],
              [i, j + 1],
            ]);
        }
      if (NEAR[c][k] < 0) {
        // the rim of the board
        const [x0, z0, x1, z1] = [mx + p[0], mz + p[1], mx + q[0], mz + q[1]];
        b.quad([x0, -THICK, z0], [x1, -THICK, z1], [x1, 0, z1], [x0, 0, z0], '#a9784a', B);
      }
    }
  });
}

export function conifer(b: Builder, r: Rand, h: number, { lights = false } = {}) {
  const tiers = h > 1.5 ? 5 : 4,
    w = h * 0.32,
    seg = b.coarse ? 8 : 12,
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
      if (!b.coarse) b.tri(pa, pc, [0, y0 + h * 0.03, 0], mix(green, '#0c2a24', 0.6), B);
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
/** What stands on a hex that nobody can cross. */
export function crag(b: Builder, r: Rand) {
  const list = [
    [0, 0, 0.78, 1.5],
    [-0.42, 0.3, 0.58, 0.95],
    [0.45, -0.24, 0.6, 1.15],
    [0.3, 0.42, 0.5, 0.75],
    [-0.3, -0.45, 0.52, 0.85],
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
    const up = b.coarse ? 2 : 1;
    for (let k = 0; k < rings.length - 1; k += up)
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % seg,
          col = mix('#6d6a7a', '#8d8894', r());
        b.tri(p[k][i], p[k][j], p[k + up][j], col, MAT.rock);
        b.tri(p[k][i], p[k + up][j], p[k + up][i], col, MAT.rock);
      }
  }
}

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

/** A soft line, lying along the way ahead. */
function stroke(b: Builder, long: number, half: number) {
  const l = long / 2;
  b.quad([-half, 0, -l], [0, 0, -l], [0, 0, l], [-half, 0, l], W, MAT.over, [0, 1, 1, 0]);
  b.quad([0, 0, -l], [half, 0, -l], [half, 0, l], [0, 0, l], W, MAT.over, [1, 0, 0, 1]);
}
export const SCENERY: Record<string, (b: Builder) => void> = {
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
  // ---------- drawn on top ----------
  /** One side of a hex, seen from its middle outwards, with a faint glow on the inside: the edge of what a squad can shoot at.
   * The ends lie over those of its neighbours. */
  edge(b: Builder) {
    const t = 0.075,
      q = (s: number, wide: number, z: number): Vec3 => [s * wide, 0, z],
      near = R / 2 - t * 0.6,
      deep = R / 2 - 0.29;
    b.quad(
      q(-1, R / 2 + t, -t),
      q(1, R / 2 + t, -t),
      q(1, R / 2 + t, t),
      q(-1, R / 2 + t, t),
      W,
      MAT.over,
      1,
    );
    b.quad(
      q(-1, deep, -0.5),
      q(1, deep, -0.5),
      q(1, near, -t),
      q(-1, near, -t),
      W,
      MAT.over,
      [0, 0, 0.22, 0.22],
    );
  },
  /** Stripes across a whole hex, which run on over the next ones: too near for a cannon. */
  stripes(b: Builder) {
    const lean = Math.tan(Math.PI / 6),
      step = (R * Math.sqrt(3)) / 3,
      hex = [0, 1, 2, 3, 4, 5].map((k) => [
        Math.sin((k / 6) * TAU) * R,
        Math.cos((k / 6) * TAU) * R,
      ]),
      /** What is left of a shape on one side of a slanted line. */
      cut = (p: number[][], at: number, side: number) =>
        p.flatMap((a, i) => {
          const c = p[(i + 1) % p.length],
            [u, v] = [a, c].map(([x, z]) => (x + lean * z - at) * side),
            out = u >= 0 ? [a] : [];
          if (u * v < 0) {
            const t = u / (u - v);
            out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
          }
          return out;
        });
    for (let n = -3; n <= 3; n++) {
      const p = cut(cut(hex, (n - 0.17) * step, 1), (n + 0.17) * step, -1);
      if (p.length > 2) b.poly(p, 0, W, MAT.over, 1);
    }
  },
  arrow(b: Builder) {
    b.quad([-0.5, 0, -0.35], [0, 0, 0.1], [0, 0, 0.45], [-0.5, 0, 0], W, MAT.over, 1);
    b.quad([0.5, 0, -0.35], [0, 0, 0.1], [0, 0, 0.45], [0.5, 0, 0], W, MAT.over, 1);
  },
  // The marks on the snow.
  dash: (b: Builder) => stroke(b, 0.24, 0.07),
  /** A streak of wind, along the way: bright in front, and gone at its end. */
  streak(b: Builder) {
    const w = 0.032;
    b.quad([-w, 0, -1], [w, 0, -1], [w, 0, 0], [-w, 0, 0], W, MAT.over, [0, 0, 1, 1]);
    b.quad([0, -w, -1], [0, w, -1], [0, w, 0], [0, -w, 0], W, MAT.over, [0, 0, 1, 1]);
  },
  /** A piece of the arc of a shot, end to end with the next. Upright and flat at once, so that it can be seen from anywhere. */
  arc(b: Builder) {
    const l = 0.21;
    // Solid in the middle, soft at the edges.
    for (const [from, to, a, c] of [
      [-0.085, -0.045, 0, 1],
      [-0.045, 0.045, 1, 1],
      [0.045, 0.085, 1, 0],
    ]) {
      b.quad([from, 0, -l], [to, 0, -l], [to, 0, l], [from, 0, l], W, MAT.over, [a, c, c, a]);
      b.quad([0, from, -l], [0, to, -l], [0, to, l], [0, from, l], W, MAT.over, [a, c, c, a]);
    }
  },
  /** The point at its end. */
  point(b: Builder) {
    b.quad([-0.2, 0, -0.2], [0, 0, -0.1], [0, 0, 0.28], [0, 0, 0.28], W, MAT.over, 1);
    b.quad([0, 0, -0.1], [0.2, 0, -0.2], [0, 0, 0.28], [0, 0, 0.28], W, MAT.over, 1);
    b.quad([0, 0.2, -0.2], [0, 0, -0.1], [0, 0, 0.28], [0, 0, 0.28], W, MAT.over, 1);
    b.quad([0, 0, -0.1], [0, -0.2, -0.2], [0, 0, 0.28], [0, 0, 0.28], W, MAT.over, 1);
  },
  chevron(b: Builder) {
    b.quad([-0.5, 0, -0.4], [0, 0, 0.12], [0, 0, 0.45], [-0.5, 0, -0.07], W, MAT.over, 1);
    b.quad([0.5, 0, -0.4], [0, 0, 0.12], [0, 0, 0.45], [0.5, 0, -0.07], W, MAT.over, 1);
  },
  /** A hex a squad has in front of it: open, with only its corners marked, and arrows that point ahead. Nothing like the filled
   * hexes a squad stands on. */
  ahead(b: Builder) {
    const p = (k: number, r: number): Vec3 => {
      const a = (k / 6) * TAU;
      return [Math.sin(a) * r * R, 0, Math.cos(a) * r * R];
    };
    for (let k = 0; k < 6; k++)
      for (const n of [k + 1, k + 5]) {
        const to = (r: number): Vec3 => {
          const [a, c] = [p(k, r), p(n, r)];
          return [a[0] + (c[0] - a[0]) * 0.24, 0, a[2] + (c[2] - a[2]) * 0.24];
        };
        b.quad(p(k, 0.8), to(0.8), to(0.92), p(k, 0.92), W, MAT.over, 1);
      }
    for (const z of [-0.26, 0.12])
      for (const s of [-1, 1])
        b.quad(
          [s * 0.34, 0, z - 0.1],
          [0, 0, z + 0.14],
          [0, 0, z + 0.32],
          [s * 0.34, 0, z + 0.08],
          W,
          MAT.over,
          1,
        );
  },
  /** A whole hex without a gap to the next. */
  floor(b: Builder) {
    const q = (k: number): Vec3 => {
      const a = ((k + 0.5) / 6) * TAU;
      return [Math.sin(a) * R, 0, Math.cos(a) * R];
    };
    for (let k = 0; k < 6; k++) b.tri([0, 0, 0], q(k), q(k + 1), W, MAT.over, 1);
  },
  hex(b: Builder) {
    // one side of it lies straight ahead
    const q = (k: number, r: number): Vec3 => {
      const a = ((k + 0.5) / 6) * TAU;
      return [Math.sin(a) * r * R, 0, Math.cos(a) * r * R];
    };
    for (let k = 0; k < 6; k++) {
      b.tri([0, 0, 0], q(k, 0.78), q(k + 1, 0.78), W, MAT.over, [0.16, 0.24, 0.24]);
      b.quad(q(k, 0.78), q(k + 1, 0.78), q(k + 1, 0.9), q(k, 0.9), W, MAT.over, [0.24, 0.24, 1, 1]);
      b.quad(q(k, 0.9), q(k + 1, 0.9), q(k + 1, 0.96), q(k, 0.96), W, MAT.over, 1);
    }
  },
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
/** Things on the table are placed as around a tray of 21 by 15. The tray is bigger than that, so they lie further out. */
const out = (x: number, z: number): Point => [
  x + (Math.abs(x) > 22 ? Math.sign(x) * (HALF_W - 21.2) : 0),
  z + (Math.abs(z) > 16 ? Math.sign(z) * (HALF_H - 15) : 0),
];
export function clutter(b: Builder) {
  // set down at the start of the evening and forgotten
  const y = -0.95,
    r = rng(12),
    keep = b.at;
  // Only the outermost things are moved; what they are made of goes with them.
  let deep = 0;
  b.at = function (x, h, z, fn, o) {
    const [ox, oz] = deep ? [x, z] : out(x, z);
    deep++;
    keep.call(b, ox, h, oz, fn, o);
    deep--;
    return b;
  };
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
    b.at(x, y + s, z, () => {
      b.ball(0, 0, 0, s, c, M, 0, 20);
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
/** Where the candles are, and how bright. */
export const LAMPS = [
  [-27.6, 7.5, 3],
  [-29.4, 4.6, 2],
  [28.4, -9, 3],
  [27.4, -12.4, 2],
  [-13, -20.6, 3],
].map(([x, z, k]) => [...out(x, z), k]);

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
  card(0, '#8e2a24', '♛', 'Charge');
  card(1, '#2b5d73', '❄', 'Hold Fast');
  card(2, '#4c3a8e', '★', 'The Mouse King');
  card(3, '#1f5a43', '❄', 'N & M');
  return cv;
}
