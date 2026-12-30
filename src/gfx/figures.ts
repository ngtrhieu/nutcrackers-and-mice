// The playing pieces. Each stands on y = 0 and looks along +z, so its right hand is at -x.
// Whatever swings (a sabre, a barrel, a throwing arm) is moving part 1; wheels are part 2.
import { MAT, mix, type Builder, type Colour, type Vec3 } from './kit.ts';

const TAU = Math.PI * 2,
  B = MAT.bare,
  M = MAT.metal,
  T = MAT.team,
  W = '#ffffff';
const GOLD = '#e9b44c',
  STEEL = '#c9d2dc',
  INK = '#1d1a20',
  SKIN = '#f0c6a0',
  PINK = '#e58f8f',
  WOOD = '#7a4a2c',
  DARK = '#3a2519',
  CREAM = '#fff0da',
  COOKIE = '#a9642f',
  ICING = '#fff6ea',
  NAVY = '#27365e';

const stand = (b: Builder, rx = 0.165, rz = rx, seg = 20) =>
  b.at(
    0,
    0,
    0,
    () => {
      b.lathe(
        [
          [1, 0],
          [1, 0.03],
        ],
        seg,
        '#241a16',
        MAT.base,
        1,
      );
      b.lathe(
        [
          [1, 0.03],
          [0.93, 0.045],
          [0, 0.045],
        ],
        seg,
        '#3b2b22',
        MAT.base,
        0,
      );
    },
    { s: [rx, 1, rz] },
  );
const eyes = (b: Builder, y: number, z: number, gap = 0.032, r = 0.015) => {
  for (const s of [-1, 1]) {
    b.ball(s * gap, y, z, r * 1.5, W, B, 0, 6);
    b.gem(s * gap, y, z + r * 1.2, r, INK, B);
  }
};

function boots(b: Builder, trousers = CREAM, s = 1) {
  for (const k of [-1, 1]) {
    b.box(k * 0.048 * s, 0.04, 0.012, 0.066 * s, 0.075, 0.1 * s, INK, B);
    b.box(k * 0.048 * s, 0.11, 0, 0.06 * s, 0.1, 0.062 * s, trousers, B);
  }
}
function coat(
  b: Builder,
  col: Colour,
  mat: number,
  { skirt = 0.118, y0 = 0.19, belt = GOLD } = {},
) {
  b.lathe(
    [
      [skirt, y0],
      [0.092, y0 + 0.07],
      [0.105, y0 + 0.15],
      [0.07, y0 + 0.2],
      [0.035, y0 + 0.21],
    ],
    12,
    col,
    mat,
  );
  b.lathe(
    [
      [0.097, y0 + 0.06],
      [0.097, y0 + 0.085],
    ],
    12,
    belt,
    M,
  );
  for (let i = 0; i < 3; i++) b.gem(0, y0 + 0.105 + i * 0.03, 0.1 - i * 0.004, 0.011, GOLD, M);
  for (const s of [-1, 1]) {
    b.ball(s * 0.1, y0 + 0.175, 0, 0.036, GOLD, M, 0, 7, 0.55);
  }
}
const arm = (b: Builder, a: Vec3, e: Vec3, col: Colour, mat = T, t = 0.048) => {
  b.bar(a, e, t, col, mat);
  b.ball(...e, 0.026, CREAM, B, 0, 6);
};
function shako(
  b: Builder,
  y: number,
  col: Colour,
  plume = W,
  { tall = 0.14, r = 0.082, mat = B, plumeMat = T } = {},
) {
  b.cyl(0, y, 0, r, r * 1.14, tall, 12, col, mat);
  b.cyl(0, y, 0, r * 1.06, r * 1.06, 0.022, 12, GOLD, M);
  b.cyl(0, y + tall - 0.018, 0, r * 1.17, r * 1.17, 0.02, 12, GOLD, M);
  b.box(0, y - 0.004, r * 0.95, r * 1.3, 0.012, 0.05, INK, B);
  b.gem(0, y + tall * 0.5, r * 1.12, 0.026, GOLD, M);
  b.ball(0, y + tall + 0.035, r * 0.75, 0.03, plume, plumeMat, 0, 7, 1.5);
}
function nutHead(b: Builder, y: number, { crown = false } = {}) {
  // the jaw is the point of him
  b.cyl(0, y, 0, 0.078, 0.082, 0.15, 12, SKIN, B);
  b.box(0, y - 0.045, 0.045, 0.085, 0.075, 0.05, SKIN, B);
  b.box(0, y + 0.012, 0.074, 0.08, 0.034, 0.012, W, B);
  for (let i = -2; i <= 2; i++) b.box(i * 0.016, y + 0.013, 0.081, 0.003, 0.032, 0.002, INK, B);
  b.box(0, y - 0.075, 0.066, 0.075, 0.065, 0.03, W, B);
  for (const s of [-1, 1]) {
    b.bar([0, y + 0.058, 0.09], [s * 0.052, y + 0.072, 0.078], 0.018, W, B);
    b.ball(s * 0.076, y + 0.06, -0.012, 0.04, W, B, 0, 7, 1.7);
    b.gem(s * 0.052, y + 0.082, 0.07, 0.013, PINK, B);
    b.box(s * 0.032, y + 0.128, 0.078, 0.034, 0.009, 0.01, INK, B);
  }
  b.gem(0, y + 0.085, 0.09, 0.019, '#e8a584', B);
  eyes(b, y + 0.108, 0.076, 0.032, 0.012);
  if (crown) coronet(b, y + 0.15, 0.085);
}
function coronet(b: Builder, y: number, r: number, pts = 6) {
  b.lathe(
    [
      [r, y],
      [r * 1.12, y + r * 0.5],
    ],
    12,
    GOLD,
    M,
  );
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * TAU;
    b.at(Math.cos(a) * r * 1.1, y + r * 0.45, Math.sin(a) * r * 1.1, () => {
      b.gem(0, r * 0.28, 0, r * 0.28, GOLD, M);
      b.gem(0, r * 0.62, 0, r * 0.13, i % 2 ? '#ff5a4a' : '#7fd0ff', MAT.bulb, 0);
    });
  }
}
const sabre = (b: Builder, h: Vec3, l = 0.36) => {
  b.bar(h, [h[0], h[1] + l * 0.55, h[2] + 0.02], 0.022, STEEL, M);
  b.bar([h[0], h[1] + l * 0.55, h[2] + 0.02], [h[0], h[1] + l, h[2] - 0.03], 0.018, STEEL, M);
  b.box(h[0], h[1] + 0.015, h[2], 0.075, 0.016, 0.05, GOLD, M);
};

/** By name: the kind of squad and its side. */
export const FIGURES: Record<string, (b: Builder) => void> = {
  guard0(b: Builder) {
    stand(b);
    boots(b);
    coat(b, W, T);
    nutHead(b, 0.44);
    shako(b, 0.585, INK);
    arm(b, [0.105, 0.35, 0], [0.14, 0.23, 0.05], W);
    b.moving(1, () => {
      arm(b, [-0.105, 0.35, 0], [-0.14, 0.25, 0.09], W);
      sabre(b, [-0.14, 0.25, 0.095]);
    });
  },
  pike0(b: Builder) {
    // a gingerbread man, iced by somebody in a hurry
    stand(b);
    const flat = (x: number, y: number, w: number, h: number, rz = 0) =>
      b.at(
        x,
        y,
        0,
        () => {
          b.ball(0, 0, 0, 1, COOKIE, B, 0, 12);
        },
        { rz, s: [w, h, 0.042] },
      );
    flat(-0.058, 0.12, 0.05, 0.1, -0.16);
    flat(0.058, 0.12, 0.05, 0.1, 0.16);
    flat(0, 0.27, 0.098, 0.14);
    flat(0.12, 0.31, 0.085, 0.042, 0.5);
    flat(0, 0.475, 0.108, 0.108);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++)
        b.bar(
          [s * (0.03 + i * 0.022), 0.085, 0.04],
          [s * (0.041 + i * 0.022), i % 2 ? 0.07 : 0.1, 0.038],
          0.009,
          ICING,
          B,
        );
      b.gem(s * 0.036, 0.495, 0.041, 0.014, ICING, B);
      b.gem(s * 0.036, 0.495, 0.05, 0.008, INK, B);
      b.gem(s * 0.06, 0.462, 0.036, 0.013, PINK, B);
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (1.2 + i * 0.15),
        c = Math.PI * (1.2 + (i + 1) * 0.15);
      b.bar(
        [Math.cos(a) * 0.05, 0.478 + Math.sin(a) * 0.045, 0.041],
        [Math.cos(c) * 0.05, 0.478 + Math.sin(c) * 0.045, 0.041],
        0.009,
        ICING,
        B,
      );
    }
    ['#e2452f', '#49a86a', '#f0b43c'].forEach((c, i) =>
      b.ball(0, 0.2 + i * 0.055, 0.042, 0.017, c, B, 0, 7),
    );
    b.lathe(
      [
        [0.085, 0.365],
        [0.092, 0.385],
        [0.07, 0.402],
      ],
      12,
      W,
      T,
    );
    b.box(0.045, 0.27, 0.05, 0.04, 0.11, 0.014, W, T);
    b.moving(1, () => {
      b.at(-0.12, 0.31, 0.02, () => b.ball(0, 0, 0, 1, COOKIE, B, 0, 10), {
        rz: -0.5,
        s: [0.085, 0.042, 0.042],
      });
      const x = -0.165,
        z = 0.045;
      // From far away the stripes are longer, as the small ones can't be told apart.
      const n = b.coarse ? 5 : 13,
        long = 0.91 / n,
        bend = b.coarse ? 2 : 6;
      for (let i = 0; i < n; i++)
        b.cyl(x, 0.06 + i * long, z, 0.019, 0.019, long, 7, i % 2 ? '#e2332a' : W, B);
      let p: Vec3 = [x, 0.97, z];
      for (let i = 1; i <= bend; i++) {
        const a = (i / bend) * Math.PI * 1.05,
          q: Vec3 = [x, 0.97 + Math.sin(a) * 0.075, z + 0.07 - Math.cos(a) * 0.07];
        b.bar(p, q, 0.036, i % 2 ? '#e2332a' : W, B);
        p = q;
      }
    });
  },
  shot0(b: Builder) {
    // tin, painted; one of them has only one leg, but he will not say which
    stand(b);
    boots(b, '#dfe4ea', 0.95);
    coat(b, W, T, { skirt: 0.1, belt: W });
    for (const s of [-1, 1])
      b.bar([s * 0.062, 0.375, 0.07], [-s * 0.055, 0.265, 0.088], 0.02, W, B);
    b.ball(0, 0.475, 0, 0.074, SKIN, B, 0, 10);
    eyes(b, 0.485, 0.066, 0.027, 0.009);
    b.gem(0, 0.465, 0.076, 0.012, '#e8a584', B);
    b.bar([-0.03, 0.448, 0.068], [0.03, 0.448, 0.068], 0.012, DARK, B);
    shako(b, 0.51, NAVY, W, { tall: 0.17, r: 0.07 });
    b.box(0, 0.23, -0.1, 0.1, 0.12, 0.05, DARK, B);
    b.moving(1, () => {
      arm(b, [-0.095, 0.35, 0], [-0.075, 0.3, 0.12], W);
      arm(b, [0.095, 0.35, 0], [-0.035, 0.42, 0.13], W);
      b.bar([-0.085, 0.2, 0.1], [-0.07, 0.34, 0.125], 0.042, WOOD, B);
      b.bar([-0.07, 0.33, 0.125], [-0.03, 0.72, 0.15], 0.022, STEEL, M);
      b.bar([-0.03, 0.72, 0.16], [-0.02, 0.83, 0.165], 0.01, W, M);
    });
  },
  rider0(b: Builder) {
    stand(b, 0.2, 0.36);
    const H = '#e9e4da',
      spot = '#a9a096';
    b.at(0, 0.4, 0, () => b.ball(0, 0, 0, 1, H, B, 0, 12), { s: [0.115, 0.125, 0.235] });
    b.bar([0, 0.44, 0.16], [0, 0.64, 0.29], 0.12, H, B);
    b.at(
      0,
      0.69,
      0.35,
      () => {
        b.ball(0, 0, 0, 1, H, B, 0, 10);
      },
      { rx: 0.55, s: [0.058, 0.062, 0.125] },
    );
    for (const s of [-1, 1]) {
      b.gem(s * 0.055, 0.72, 0.33, 0.014, INK, B);
      b.at(s * 0.035, 0.76, 0.27, () => b.cyl(0, 0, 0, 0.02, 0.002, 0.07, 5, H, B));
      for (const z of [-0.15, 0.17])
        b.bar([s * 0.07, 0.36, z], [s * 0.1, 0.13, z * 1.45], 0.05, z > 0 ? spot : H, B);
      let p: Vec3 | null = null;
      for (let i = 0; i <= 8; i++) {
        const t = i / 4 - 1,
          q: Vec3 = [s * 0.105, 0.075 + t * t * 0.09, t * 0.38];
        if (p) b.bar(p, q, 0.042, W, T);
        p = q;
      }
    }
    for (const z of [-0.14, 0.14]) b.bar([-0.1, 0.1, z], [0.1, 0.1, z], 0.03, GOLD, B);
    for (let i = 0; i < 6; i++)
      b.ball(0, 0.5 + i * 0.05, 0.13 + i * 0.028, 0.034, '#8b3a2a', B, 0, 6);
    for (let i = 0; i < 4; i++)
      b.ball(0, 0.44 - i * 0.055, -0.24 - i * 0.018, 0.036 - i * 0.004, '#8b3a2a', B, 0, 6);
    for (let i = 0; i < 5; i++)
      b.gem(i % 2 ? 0.1 : -0.1, 0.4 + (i % 3) * 0.03, -0.12 + i * 0.05, 0.02, spot, B);
    b.box(0, 0.5, 0, 0.17, 0.03, 0.15, W, T);
    b.bar([-0.055, 0.7, 0.4], [0.055, 0.7, 0.4], 0.018, GOLD, M);
    b.at(0, 0.36, -0.01, () => {
      coat(b, W, T, { skirt: 0.09 });
      for (const s of [-1, 1]) b.bar([s * 0.05, 0.2, 0], [s * 0.115, 0.06, 0.05], 0.052, CREAM, B);
      b.ball(0, 0.475, 0, 0.072, SKIN, B, 0, 10);
      eyes(b, 0.485, 0.064, 0.027, 0.009);
      b.bar([-0.035, 0.452, 0.068], [0.035, 0.452, 0.068], 0.014, DARK, B);
      shako(b, 0.515, INK, W, { tall: 0.1 });
      arm(b, [0.1, 0.35, 0], [0.06, 0.25, 0.15], W);
      b.moving(1, () => {
        arm(b, [-0.1, 0.35, 0], [-0.15, 0.24, 0.08], W);
        b.bar([-0.15, 0.06, 0.06], [-0.15, 0.92, 0.13], 0.02, GOLD, B);
        b.gem(-0.15, 0.95, 0.133, 0.035, STEEL, M);
        for (const y of [0.7, 0.76])
          b.quad(
            [-0.15, y, 0.11],
            [-0.15, y, -0.09],
            [-0.15, y + 0.06, -0.08],
            [-0.15, y + 0.06, 0.118],
            y > 0.72 ? '#ffffff' : W,
            y > 0.72 ? MAT.cloth : B,
            [0, 1, 1, 0],
          );
      });
    });
  },
  gun0(b: Builder) {
    stand(b, 0.42, 0.52, 24);
    for (const s of [-1, 1]) b.bar([s * 0.075, 0.2, 0.05], [s * 0.05, 0.08, -0.42], 0.06, W, T);
    b.box(0, 0.17, 0.02, 0.2, 0.05, 0.12, GOLD, M);
    b.moving(2, () => {
      for (const s of [-1, 1])
        b.at(s * 0.17, 0.2, 0.05, () => {
          b.at(
            0,
            0,
            0,
            () => {
              b.lathe(
                [
                  [0.155, -0.02],
                  [0.155, 0.02],
                  [0.125, 0.02],
                  [0.125, -0.02],
                  [0.155, -0.02],
                ],
                16,
                W,
                T,
              );
              b.cyl(0, -0.035, 0, 0.035, 0.035, 0.07, 8, GOLD, M);
            },
            { rz: Math.PI / 2 },
          );
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU;
            b.bar([0, 0, 0], [0, Math.cos(a) * 0.13, Math.sin(a) * 0.13], 0.02, GOLD, B);
          }
        });
    });
    b.moving(1, () =>
      b.at(
        0,
        0.27,
        0.02,
        () => {
          b.lathe(
            [
              [0.03, -0.2],
              [0.095, -0.17],
              [0.1, -0.08],
              [0.084, 0.12],
              [0.075, 0.32],
              [0.095, 0.34],
              [0.095, 0.38],
              [0.058, 0.38],
              [0.055, 0.2],
            ],
            14,
            GOLD,
            M,
          );
          b.ball(0, -0.22, 0, 0.035, GOLD, M, 0, 8);
        },
        { rx: Math.PI / 2 - 0.22 },
      ),
    );
    for (const s of [-1, 1])
      b.at(s * 0.29, 0, -0.24, () => {
        b.at(
          0,
          0,
          0,
          () => {
            boots(b, '#dfe4ea', 0.95);
            coat(b, W, T, { skirt: 0.1 });
            b.ball(0, 0.475, 0, 0.074, SKIN, B, 0, 9);
            eyes(b, 0.485, 0.066, 0.027, 0.009);
            b.at(0, 0.52, 0, () =>
              b.lathe(
                [
                  [0.075, 0],
                  [0.09, 0.03],
                  [0.07, 0.06],
                  [0, 0.07],
                ],
                10,
                NAVY,
                B,
              ),
            );
            arm(b, [0.095, 0.35, 0], [0.1, 0.24, 0.1], W);
            arm(b, [-0.095, 0.35, 0], [-0.1, 0.26, 0.1], W);
            if (s > 0) {
              b.bar([-0.1, 0.08, 0.1], [-0.1, 0.6, 0.1], 0.018, WOOD, B);
              b.ball(-0.1, 0.61, 0.1, 0.034, CREAM, B, 0, 7);
            }
          },
          { ry: s > 0 ? -0.3 : 0.3 },
        );
      });
    for (let i = 0; i < 4; i++)
      b.ball(
        -0.06 + (i % 2) * 0.1 + (i > 2 ? 0.02 : 0),
        0.085 + (i > 2 ? 0.07 : 0),
        -0.4 - (i >> 1) * 0.05,
        0.045,
        ['#8e3f8f', '#c23a5e', '#5a4aa8', '#c23a5e'][i],
        B,
        0,
        8,
      );
  },
  hero0(b: Builder) {
    stand(b, 0.3, 0.3, 28);
    b.lathe(
      [
        [0.27, 0.045],
        [0.25, 0.075],
        [0, 0.075],
      ],
      24,
      GOLD,
      M,
    );
    b.at(
      0,
      0.03,
      0,
      () => {
        boots(b, W);
        coat(b, W, T, { skirt: 0.125 });
        for (let i = 0; i < 3; i++)
          b.bar([-0.05, 0.3 + i * 0.03, 0.095], [0.05, 0.3 + i * 0.03, 0.095], 0.009, GOLD, M);
        nutHead(b, 0.44, { crown: true });
        b.ball(0, 0.6, 0, 0.078, '#f7f2ea', B, 0, 10, 0.5);
        for (let i = 0; i < 6; i++) {
          const x0 = -0.12 + i * 0.04,
            x1 = x0 + 0.04,
            k = 1.5;
          b.quad(
            [x0, 0.385, -0.06],
            [x1, 0.385, -0.06],
            [x1 * k, 0.06, -0.2],
            [x0 * k, 0.06, -0.2],
            i % 5 ? W : '#ffffff',
            MAT.cloth,
            [0, 0, 1, 1],
          );
        }
        b.bar([-0.12, 0.385, -0.045], [0.12, 0.385, -0.045], 0.04, W, B);
        arm(b, [0.105, 0.35, 0], [0.16, 0.24, 0.02], W);
        b.moving(1, () => {
          arm(b, [-0.105, 0.35, 0], [-0.15, 0.27, 0.1], W);
          b.bar([-0.15, 0.27, 0.1], [-0.15, 0.72, 0.12], 0.03, '#ffe9b0', MAT.bulb, 0);
          b.gem(-0.15, 0.75, 0.121, 0.03, '#ffe9b0', MAT.bulb, 0);
          b.box(-0.15, 0.285, 0.1, 0.12, 0.02, 0.05, GOLD, M);
        });
      },
      { s: 1.62 },
    );
  },

  guard1(b: Builder) {
    stand(b);
    mouse(b, 0.42, { hat: 'acorn' });
    b.at(
      0.12,
      0.25,
      0.09,
      () => {
        b.at(
          0,
          0,
          0,
          () => {
            b.lathe(
              [
                [0.095, 0],
                [0.085, 0.022],
                [0, 0.026],
              ],
              14,
              W,
              T,
            );
            b.lathe(
              [
                [0.1, -0.012],
                [0.095, 0.004],
              ],
              14,
              GOLD,
              M,
            );
            for (let i = 0; i < 14; i++) {
              const a = (i / 14) * TAU;
              b.gem(Math.cos(a) * 0.098, -0.006, Math.sin(a) * 0.098, 0.014, STEEL, M);
            }
            b.star(0, 0.028, 0, 0.001, GOLD, M);
          },
          { rx: Math.PI / 2 },
        );
      },
      { ry: 0.25 },
    );
    b.moving(1, () => {
      arm(b, [-0.09, 0.3, 0.01], [-0.13, 0.23, 0.1], '#8d8792', B, 0.04);
      b.bar([-0.13, 0.23, 0.1], [-0.13, 0.52, 0.12], 0.02, STEEL, M);
      b.gem(-0.13, 0.54, 0.121, 0.016, STEEL, M);
      b.ball(-0.13, 0.215, 0.1, 0.02, GOLD, M, 0, 6);
      b.box(-0.13, 0.245, 0.1, 0.07, 0.014, 0.03, GOLD, M);
    });
  },
  pike1(b: Builder) {
    stand(b);
    mouse(b, 0.42, { hat: 'thimble', fur: '#a58f7c' });
    arm(b, [0.09, 0.3, 0.01], [-0.04, 0.3, 0.13], '#a58f7c', B, 0.04);
    b.moving(1, () => {
      arm(b, [-0.09, 0.3, 0.01], [-0.12, 0.22, 0.09], '#a58f7c', B, 0.04);
      const x = -0.12,
        z = 0.1;
      b.bar([x, 0.05, z], [x, 0.3, z], 0.034, STEEL, M);
      b.bar([x, 0.3, z], [x, 0.74, z], 0.02, STEEL, M);
      b.box(x, 0.73, z, 0.115, 0.05, 0.022, STEEL, M);
      for (let i = 0; i < 4; i++)
        b.bar([x + (i - 1.5) * 0.032, 0.77, z], [x + (i - 1.5) * 0.03, 0.93, z], 0.014, STEEL, M);
    });
  },
  shot1(b: Builder) {
    stand(b);
    mouse(b, 0.42, { hat: 'hood', fur: '#6f6a78' });
    b.box(0.05, 0.22, -0.13, 0.09, 0.15, 0.05, '#c9a45c', B);
    for (let i = 0; i < 3; i++) {
      b.bar([0.02 + i * 0.03, 0.34, -0.13], [0.02 + i * 0.03, 0.42, -0.13], 0.012, '#e8d3a0', B);
      b.gem(0.02 + i * 0.03, 0.43, -0.13, 0.014, '#d8402f', B);
    }
    b.moving(1, () => {
      arm(b, [-0.085, 0.3, 0.02], [-0.03, 0.31, 0.13], '#6f6a78', B, 0.038);
      arm(b, [0.085, 0.3, 0.02], [0.01, 0.31, 0.17], '#6f6a78', B, 0.038);
      b.bar([-0.01, 0.31, 0.02], [-0.01, 0.33, 0.27], 0.03, WOOD, B);
      let p: Vec3 | null = null;
      for (let i = 0; i <= 8; i++) {
        const t = i / 4 - 1,
          q: Vec3 = [-0.01 + t * 0.17, 0.335, 0.25 - t * t * 0.08];
        if (p) b.bar(p, q, 0.02, WOOD, B);
        p = q;
      }
      b.bar([-0.18, 0.335, 0.17], [-0.01, 0.335, 0.09], 0.006, CREAM, B);
      b.bar([0.16, 0.335, 0.17], [-0.01, 0.335, 0.09], 0.006, CREAM, B);
      b.bar([-0.01, 0.35, 0.09], [-0.01, 0.35, 0.32], 0.014, '#e8d3a0', B);
      b.gem(-0.01, 0.35, 0.33, 0.02, '#ff9a3c', MAT.bulb, 0);
    });
  },
  rider1(b: Builder) {
    stand(b, 0.2, 0.36);
    const F = '#5d5048',
      G = '#7d6d60';
    b.at(0, 0.24, -0.04, () => b.ball(0, 0, 0, 1, F, B, 0, 12), { s: [0.135, 0.14, 0.26] });
    b.at(0, 0.27, 0.26, () => b.ball(0, 0, 0, 1, F, B, 0, 10), { s: [0.088, 0.085, 0.13] });
    b.at(0, 0.245, 0.37, () => b.cyl(0, 0, 0, 0.05, 0.02, 0.09, 8, G, B), { rx: Math.PI / 2 });
    b.gem(0, 0.25, 0.465, 0.022, PINK, B);
    for (const s of [-1, 1]) b.box(s * 0.012, 0.205, 0.42, 0.016, 0.03, 0.008, CREAM, B);
    for (const s of [-1, 1]) {
      b.gem(s * 0.06, 0.31, 0.33, 0.017, '#ff5a3c', MAT.bulb, 0);
      b.at(s * 0.075, 0.36, 0.21, () => b.ball(0, 0, 0, 1, G, B, 0, 8), {
        s: [0.045, 0.05, 0.014],
      });
      for (const z of [-0.18, 0.14]) {
        b.ball(s * 0.11, 0.15, z, 0.055, F, B, 0, 7, 1.3);
        b.box(s * 0.12, 0.045, z + 0.03, 0.045, 0.025, 0.09, PINK, B);
      }
      for (let i = -1; i <= 1; i++)
        b.bar([s * 0.03, 0.245, 0.42], [s * 0.13, 0.25 + i * 0.03, 0.4], 0.004, W, B);
    }
    let p: Vec3 = [0, 0.22, -0.28];
    for (let i = 1; i <= 7; i++) {
      const q: Vec3 = [
        Math.sin(i * 0.9) * 0.05,
        0.22 - i * 0.012 + Math.sin(i * 0.6) * 0.05,
        -0.28 - i * 0.035,
      ];
      b.bar(p, q, 0.034 - i * 0.003, PINK, B);
      p = q;
    }
    b.box(0, 0.36, -0.04, 0.2, 0.03, 0.17, W, T);
    b.bar([-0.05, 0.27, 0.4], [-0.08, 0.42, 0.06], 0.012, DARK, B);
    b.bar([0.05, 0.27, 0.4], [0.08, 0.42, 0.06], 0.012, DARK, B);
    b.at(0, 0.31, -0.04, () => {
      mouse(b, 0.42, { hat: 'thimble', tail: false });
      arm(b, [0.09, 0.3, 0.01], [0.07, 0.2, 0.12], '#8d8792', B, 0.04);
      b.moving(1, () => {
        arm(b, [-0.09, 0.3, 0.01], [-0.14, 0.22, 0.08], '#8d8792', B, 0.04);
        b.bar([-0.14, 0.02, 0.06], [-0.14, 0.86, 0.12], 0.014, STEEL, M);
        b.gem(-0.14, 0.88, 0.121, 0.02, STEEL, M);
        b.quad(
          [-0.14, 0.62, 0.1],
          [-0.14, 0.62, -0.08],
          [-0.14, 0.72, -0.08],
          [-0.14, 0.72, 0.11],
          W,
          MAT.cloth,
          [0, 1, 1, 0],
        );
      });
    });
  },
  gun1(b: Builder) {
    // a mousetrap, turned on the household
    stand(b, 0.42, 0.52, 24);
    const P = '#c79a62';
    b.box(0, 0.13, 0, 0.36, 0.05, 0.72, P, B);
    b.box(0, 0.181, 0.2, 0.22, 0.006, 0.2, W, T);
    b.moving(2, () => {
      for (const s of [-1, 1])
        for (const z of [-0.22, 0.24])
          b.at(s * 0.215, 0.135, z, () => {
            b.at(
              0,
              0,
              0,
              () => {
                b.cyl(0, -0.02, 0, 0.1, 0.1, 0.04, 14, W, T);
                for (const [x, y] of [
                  [0.03, 0.03],
                  [-0.03, 0.03],
                  [0.03, -0.03],
                  [-0.03, -0.03],
                ])
                  b.cyl(x, s > 0 ? 0.018 : -0.026, y, 0.012, 0.012, 0.008, 6, INK, B);
              },
              { rz: -Math.PI / 2 },
            );
          });
    });
    b.at(
      0,
      0.22,
      0.02,
      () =>
        b.lathe(
          [...Array(9)].map((_, i) => [i % 2 ? 0.045 : 0.034, -0.15 + i * 0.0375]),
          10,
          STEEL,
          M,
        ),
      { rz: Math.PI / 2 },
    );
    b.moving(1, () => {
      for (const s of [-1, 1])
        b.bar([s * 0.14, 0.22, 0.02], [s * 0.13, 0.24, -0.34], 0.022, STEEL, M);
      b.bar([-0.14, 0.24, -0.34], [0.14, 0.24, -0.34], 0.022, STEEL, M);
      b.at(0, 0.25, -0.33, () => {
        b.lathe(
          [
            [0.02, 0],
            [0.09, 0.03],
            [0.1, 0.06],
          ],
          10,
          WOOD,
          B,
        );
        b.ball(0, 0.085, 0, 0.075, '#f0b83a', B, 0, 8);
        b.gem(0.03, 0.14, 0.03, 0.022, '#c98a1e', B);
      });
    });
    for (const s of [-1, 1])
      b.at(
        s * 0.31,
        0,
        -0.16,
        () => {
          mouse(b, 0.42, { hat: s > 0 ? 'acorn' : 'hood' });
          arm(b, [-0.085, 0.3, 0.02], [-0.07, 0.24, 0.13], '#8d8792', B, 0.038);
          arm(b, [0.085, 0.3, 0.02], [0.07, 0.24, 0.13], '#8d8792', B, 0.038);
        },
        { ry: s * -0.5 },
      );
    b.at(0.05, 0.045, -0.46, () => {
      b.tri([0, 0, 0], [0.14, 0, 0.02], [0, 0.09, 0], '#f0b83a', B);
      b.tri([0, 0, 0.07], [0.14, 0, 0.02], [0, 0.09, 0.07], '#f0b83a', B);
      b.quad([0, 0.09, 0], [0.14, 0, 0.02], [0.14, 0, 0.02], [0, 0.09, 0.07], '#d99a2a', B);
      b.quad([0, 0, 0], [0, 0.09, 0], [0, 0.09, 0.07], [0, 0, 0.07], '#f0b83a', B);
    });
  },
  hero1(b: Builder) {
    // Hoffmann gave him seven heads and seven crowns, so he has them
    stand(b, 0.32, 0.32, 28);
    b.lathe(
      [
        [0.29, 0.045],
        [0.27, 0.075],
        [0, 0.075],
      ],
      24,
      GOLD,
      M,
    );
    const F = '#77707e';
    b.at(
      0,
      0.03,
      0,
      () => {
        for (const s of [-1, 1]) b.ball(s * 0.06, 0.06, 0.03, 0.045, PINK, B, 0, 7, 0.6);
        b.lathe(
          [
            [0.1, 0.05],
            [0.155, 0.14],
            [0.15, 0.24],
            [0.11, 0.33],
            [0.06, 0.39],
          ],
          14,
          F,
          B,
        );
        b.lathe(
          [
            [0.16, 0.13],
            [0.157, 0.24],
            [0.118, 0.335],
            [0.1, 0.345],
          ],
          14,
          W,
          T,
        );
        b.lathe(
          [
            [0.162, 0.2],
            [0.162, 0.225],
          ],
          14,
          GOLD,
          M,
        );
        const head = (x: number, y: number, z: number, k: number, ry: number, rz = 0) =>
          b.at(
            x,
            y,
            z,
            () => {
              muzzle(b, F, k > 0.7);
              coronet(b, 0.075, 0.05, 5);
            },
            { ry, rz, s: k },
          );
        head(0, 0.46, 0.05, 1.08, 0);
        [
          [-0.12, 0.42, 0.04, -0.45, 0.4],
          [0.12, 0.42, 0.04, 0.45, -0.4],
          [-0.17, 0.52, -0.02, -0.6, 0.55],
          [0.17, 0.52, -0.02, 0.6, -0.55],
          [-0.075, 0.61, -0.03, -0.2, 0.18],
          [0.075, 0.61, -0.03, 0.2, -0.18],
        ].forEach(([x, y, z, ry, rz]) => {
          b.bar([x * 0.4, 0.36, 0], [x, y - 0.03, z], 0.055, F, B);
          head(x, y, z, 0.62, ry, rz);
        });
        for (let i = 0; i < 7; i++) {
          const x0 = -0.14 + i * 0.04,
            x1 = x0 + 0.04,
            k = 1.55;
          b.quad(
            [x0, 0.36, -0.07],
            [x1, 0.36, -0.07],
            [x1 * k, 0.04, -0.24],
            [x0 * k, 0.04, -0.24],
            W,
            MAT.cloth,
            [0, 0, 1, 1],
          );
          b.ball(x0 * k + 0.03, 0.05, -0.24, 0.03, W, B, 0, 6);
        }
        for (let i = 0; i < 9; i++) {
          const a = Math.PI * (0.05 + i * 0.11);
          b.ball(
            Math.cos(a) * 0.115,
            0.355,
            -Math.sin(a) * 0.08 + 0.02,
            0.033,
            i % 3 === 1 ? INK : W,
            B,
            0,
            6,
          );
        }
        let p: Vec3 = [0, 0.1, -0.15];
        for (let i = 1; i <= 7; i++) {
          const q: Vec3 = [Math.sin(i * 0.7) * 0.1, 0.1 - i * 0.007, -0.15 - i * 0.035];
          b.bar(p, q, 0.032 - i * 0.003, PINK, B);
          p = q;
        }
        arm(b, [0.12, 0.3, 0.01], [0.17, 0.2, 0.1], F, B, 0.05);
        b.moving(1, () => {
          arm(b, [-0.12, 0.3, 0.01], [-0.17, 0.23, 0.11], F, B, 0.05);
          b.bar([-0.17, 0.23, 0.11], [-0.17, 0.5, 0.15], 0.032, STEEL, M);
          b.bar([-0.17, 0.5, 0.15], [-0.17, 0.68, 0.09], 0.026, STEEL, M);
          b.box(-0.17, 0.245, 0.11, 0.12, 0.02, 0.05, GOLD, M);
        });
      },
      { s: 1.5 },
    );
  },
};
function muzzle(b: Builder, fur: Colour, ears = true) {
  b.at(0, 0, 0, () => b.ball(0, 0, 0, 1, fur, B, 0, 11), { s: [0.082, 0.078, 0.092] });
  b.at(0, -0.016, 0.07, () => b.cyl(0, 0, 0, 0.044, 0.014, 0.07, 8, mix(fur, '#ffffff', 0.25), B), {
    rx: Math.PI / 2,
  });
  b.gem(0, -0.012, 0.147, 0.017, PINK, B);
  b.box(0, -0.056, 0.118, 0.02, 0.022, 0.006, CREAM, B);
  for (const s of [-1, 1]) {
    b.gem(s * 0.042, 0.022, 0.073, 0.0145, INK, B);
    b.gem(s * 0.045, 0.029, 0.083, 0.005, W, B);
    b.at(
      s * (ears ? 0.078 : 0.07),
      0.07,
      -0.014,
      () => {
        b.ball(0, 0, 0, 1, fur, B, 0, 9);
        b.at(0, 0, 0.55, () => b.ball(0, 0, 0, 0.74, PINK, B, 0, 8));
      },
      { ry: s * 0.3, s: [0.058, 0.06, 0.013] },
    );
    for (const k of [-1, 1])
      b.bar([s * 0.02, -0.018, 0.115], [s * 0.095, -0.018 + k * 0.018, 0.1], 0.004, W, B);
  }
}
function mouse(b: Builder, y: number, { hat = 'acorn', fur = '#8d8792', tail = true } = {}) {
  for (const s of [-1, 1]) b.ball(s * 0.05, 0.055, 0.03, 0.034, PINK, B, 0, 6, 0.55);
  b.lathe(
    [
      [0.07, 0.045],
      [0.118, 0.1],
      [0.122, 0.18],
      [0.09, 0.29],
      [0.05, 0.36],
    ],
    12,
    fur,
    B,
  );
  b.lathe(
    [
      [0.121, 0.13],
      [0.126, 0.19],
      [0.095, 0.29],
      [0.07, 0.315],
    ],
    12,
    W,
    T,
  );
  b.lathe(
    [
      [0.129, 0.165],
      [0.128, 0.19],
    ],
    12,
    DARK,
    B,
  );
  b.gem(0, 0.178, 0.13, 0.018, GOLD, M);
  b.at(0, y, 0.02, () => muzzle(b, fur));
  if (tail) {
    let p: Vec3 = [0, 0.08, -0.1];
    for (let i = 1; i <= 6; i++) {
      const q: Vec3 = [
        Math.sin(i * 0.8) * 0.045,
        0.08 + (i > 3 ? (i - 3) * 0.035 : -i * 0.006),
        -0.1 - i * 0.024,
      ];
      b.bar(p, q, 0.021 - i * 0.002, PINK, B);
      p = q;
    }
  }
  if (hat === 'acorn') {
    b.at(0, y + 0.045, 0, () => {
      b.lathe(
        [
          [0.078, 0],
          [0.086, 0.012],
          [0.076, 0.045],
          [0.04, 0.072],
          [0, 0.08],
        ],
        12,
        ['#7d5230', '#6b4425', '#7d5230', '#6b4425'],
        B,
      );
      b.bar([0, 0.07, 0], [0.012, 0.115, 0], 0.014, DARK, B);
    });
  } else if (hat === 'thimble')
    b.at(0, y + 0.045, 0, () => {
      b.lathe(
        [
          [0.08, 0],
          [0.078, 0.014],
          [0.07, 0.016],
          [0.058, 0.085],
          [0.03, 0.1],
          [0, 0.1],
        ],
        12,
        STEEL,
        M,
      );
    });
  else {
    b.at(0, y + 0.01, -0.012, () => {
      b.lathe(
        [
          [0.094, -0.02],
          [0.096, 0.03],
          [0.07, 0.085],
          [0.0, 0.125],
        ],
        12,
        W,
        T,
      );
    });
    b.bar([0, y + 0.12, -0.012], [0, y + 0.1, -0.09], 0.03, W, T);
  }
}

// What each one's weapon does: where it turns, how it is carried, how it is held ready, and how far it swings.
export interface Motion {
  /** What the moving parts turn about. */
  p1: Vec3;
  p2?: Vec3;
  carry: number;
  ready: number;
  swing: number;
  thrust?: number;
  recoil?: number;
  /** How far a horse rocks. */
  rock?: number;
  /** How big its wheels are. */
  wheel?: number;
}
export const MOTION: Record<string, Motion> = {
  guard0: { p1: [-0.105, 0.35, 0], carry: -0.15, ready: -0.35, swing: 1.9 },
  pike0: { p1: [-0.165, 0.32, 0.045], carry: 0.08, ready: 1.2, swing: 0.32, thrust: 0.3 },
  shot0: { p1: [-0.07, 0.33, 0.1], carry: -0.1, ready: 1.4, swing: -0.18, recoil: 0.07 },
  rider0: {
    p1: [-0.15, 0.6, 0.07],
    carry: 0.1,
    ready: 1.25,
    swing: 0.25,
    thrust: 0.22,
    rock: 0.13,
  },
  gun0: {
    p1: [0, 0.27, 0.02],
    p2: [0, 0.2, 0.05],
    wheel: 0.155,
    carry: 0.1,
    ready: 0,
    swing: -0.16,
    recoil: 0.2,
  },
  hero0: { p1: [-0.17, 0.6, 0], carry: -0.1, ready: -0.5, swing: 2.2 },
  guard1: { p1: [-0.09, 0.3, 0.01], carry: 0, ready: -0.2, swing: 1.8 },
  pike1: { p1: [-0.12, 0.3, 0.1], carry: 0.08, ready: 1.2, swing: 0.3, thrust: 0.3 },
  shot1: { p1: [0, 0.31, 0.02], carry: 0.45, ready: -0.12, swing: -0.2, recoil: 0.05 },
  rider1: {
    p1: [-0.14, 0.53, 0.02],
    carry: 0.1,
    ready: 1.2,
    swing: 0.25,
    thrust: 0.22,
    rock: 0.06,
  },
  gun1: {
    p1: [0, 0.22, 0.02],
    p2: [0, 0.135, 0],
    wheel: 0.1,
    carry: 0,
    ready: 0,
    swing: 1.9,
    recoil: 0.06,
  },
  hero1: { p1: [-0.18, 0.48, 0], carry: 0, ready: -0.4, swing: 2.1 },
};
