// A small modelling kit, from A Town by Christmas. Everything on the table is built from these few shapes.
// Each corner also knows which moving part it belongs to: 0 stays still, 1 is the arm or weapon, 2 is wheels.

export const MAT = {
  matte: 0,
  bare: 1,
  window: 2,
  bulb: 3,
  cap: 4,
  ice: 5,
  metal: 6,
  ground: 7,
  fire: 8,
  glass: 9,
  wood: 10,
  paper: 11,
  felt: 12,
  over: 13,
  team: 14,
  base: 15,
  cloth: 16,
  rock: 17,
};
export const STRIDE = 12;

const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const cache = new Map();
export function rgb(hex) {
  if (Array.isArray(hex)) return hex;
  if (!cache.has(hex))
    cache.set(
      hex,
      [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)),
    );
  return cache.get(hex);
}
export const mix = (a, b, t) => {
  a = rgb(a);
  b = rgb(b);
  return a.map((v, i) => v + (b[i] - v) * t);
};

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const lerp3 = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export class Builder {
  constructor() {
    this.d = [];
    this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    this.stack = [];
    this.part = 0;
  }

  // Transforms nest: at(() => ..., x, y, z, turn, scale)
  at(x, y, z, fn, { ry = 0, rx = 0, rz = 0, s = 1 } = {}) {
    const keep = this.m;
    this.m = mul(keep, trs(x, y, z, ry, rx, rz, s));
    fn(this);
    this.m = keep;
    return this;
  }
  moving(part, fn) {
    this.part = part;
    fn(this);
    this.part = 0;
    return this;
  }
  p(v) {
    const m = this.m;
    return [
      m[0] * v[0] + m[3] * v[1] + m[6] * v[2] + m[9],
      m[1] * v[0] + m[4] * v[1] + m[7] * v[2] + m[10],
      m[2] * v[0] + m[5] * v[1] + m[8] * v[2] + m[11],
    ];
  }
  n(v) {
    const m = this.m;
    return unit([
      m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
      m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
      m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
    ]);
  }

  tri(a, b, c, col, mat = 0, aux = 0, ns = null) {
    const P = [a, b, c].map((v) => this.p(v));
    const flat = ns ? null : unit(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    const [r, g, bl] = rgb(col);
    for (let i = 0; i < 3; i++) {
      const n = flat || this.n(ns[i]);
      this.d.push(
        P[i][0],
        P[i][1],
        P[i][2],
        n[0],
        n[1],
        n[2],
        r,
        g,
        bl,
        mat,
        Array.isArray(aux) ? aux[i] : aux,
        this.part,
      );
    }
    return this;
  }
  quad(a, b, c, d, col, mat = 0, aux = 0, ns = null) {
    const x = Array.isArray(aux) ? aux : [aux, aux, aux, aux];
    this.tri(a, b, c, col, mat, [x[0], x[1], x[2]], ns && [ns[0], ns[1], ns[2]]);
    return this.tri(a, c, d, col, mat, [x[0], x[2], x[3]], ns && [ns[0], ns[2], ns[3]]);
  }
  poly(points, y, col, mat = 0, aux = 0) {
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length,
      cz = points.reduce((s, p) => s + p[1], 0) / points.length;
    const up = [
      [0, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ];
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      this.tri([p[0], y, p[1]], [q[0], y, q[1]], [cx, y, cz], col, mat, aux, up);
    });
    return this;
  }
  // A box standing on y.
  box(x, y, z, w, h, d, col, mat = 0, aux = 0, ry = 0) {
    return this.at(
      x,
      y,
      z,
      () => {
        const a = w / 2,
          b = d / 2,
          v = (sx, sy, sz) => [sx * a, sy ? h : 0, sz * b];
        this.quad(v(-1, 0, 1), v(1, 0, 1), v(1, 1, 1), v(-1, 1, 1), col, mat, aux);
        this.quad(v(1, 0, -1), v(-1, 0, -1), v(-1, 1, -1), v(1, 1, -1), col, mat, aux);
        this.quad(v(1, 0, 1), v(1, 0, -1), v(1, 1, -1), v(1, 1, 1), col, mat, aux);
        this.quad(v(-1, 0, -1), v(-1, 0, 1), v(-1, 1, 1), v(-1, 1, -1), col, mat, aux);
        this.quad(v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), v(-1, 1, -1), col, mat, aux);
      },
      { ry },
    );
  }
  // A square bar between two points.
  bar(a, b, t, col, mat = 0, aux = 0) {
    const f = unit(sub(b, a)),
      up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const r = unit(cross(f, up)),
      u = cross(r, f),
      h = t / 2;
    const v = (p, i, j) => [
      p[0] + r[0] * i * h + u[0] * j * h,
      p[1] + r[1] * i * h + u[1] * j * h,
      p[2] + r[2] * i * h + u[2] * j * h,
    ];
    const ring = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    ring.forEach(([i, j], k) => {
      const [m, n] = ring[(k + 1) % 4];
      this.quad(v(a, i, j), v(a, m, n), v(b, m, n), v(b, i, j), col, mat, aux);
    });
    this.quad(...ring.map(([i, j]) => v(b, i, j)), col, mat, aux);
    return this.quad(...ring.map(([i, j]) => v(a, i, j)), col, mat, aux);
  }
  // Turn a profile of [radius, height] points around the vertical axis.
  lathe(
    profile,
    seg,
    col,
    mat = 0,
    aux = 0,
    { smooth = true, stripes = null, from = 0, to = TAU } = {},
  ) {
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k],
        [r1, y1] = profile[k + 1];
      const ny = r0 - r1,
        nr = y1 - y0;
      for (let i = 0; i < seg; i++) {
        const a = from + ((to - from) * i) / seg,
          b = from + ((to - from) * (i + 1)) / seg;
        const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
        const na = [ca * nr, ny, sa * nr],
          nb = [cb * nr, ny, sb * nr];
        const c = stripes
          ? stripes[i % stripes.length]
          : (Array.isArray(col) && Array.isArray(col[0])) ||
              (Array.isArray(col) && typeof col[0] === 'string')
            ? col[k % col.length]
            : col;
        this.quad(
          [ca * r0, y0, sa * r0],
          [cb * r0, y0, sb * r0],
          [cb * r1, y1, sb * r1],
          [ca * r1, y1, sa * r1],
          c,
          mat,
          aux,
          smooth ? [na, nb, nb, na] : null,
        );
      }
    }
    return this;
  }
  cyl(x, y, z, r0, r1, h, seg, col, mat = 0, aux = 0, opt) {
    return this.at(x, y, z, () =>
      this.lathe([[r0, 0], [r1, h], ...(r1 > 0.001 ? [[0, h]] : [])], seg, col, mat, aux, opt),
    );
  }
  ball(x, y, z, r, col, mat = 0, aux = 0, seg = 10, squash = 1) {
    const rows = Math.max(3, seg >> 1),
      v = (i, j) => {
        const a = (i / seg) * TAU,
          b = (j / rows) * Math.PI;
        return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
      };
    return this.at(x, y, z, () => {
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < seg; i++) {
          const n = [v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)];
          this.quad(...n.map((q) => [q[0] * r, q[1] * r * squash, q[2] * r]), col, mat, aux, n);
        }
    });
  }
  gem(x, y, z, r, col, mat = 0, aux = 0) {
    // the cheapest thing that still reads as a bulb
    const e = [
      [r, 0, 0],
      [0, 0, r],
      [-r, 0, 0],
      [0, 0, -r],
    ];
    return this.at(x, y, z, () =>
      e.forEach((a, i) => {
        const b = e[(i + 1) % 4];
        this.tri(a, b, [0, r, 0], col, mat, aux);
        this.tri(a, b, [0, -r, 0], col, mat, aux);
      }),
    );
  }
  star(x, y, z, r, col, mat = 0, aux = 0, ry = 0) {
    return this.at(
      x,
      y,
      z,
      () => {
        const p = [...Array(10)].map((_, i) => {
          const a = (i / 10) * TAU + Math.PI / 2,
            q = i % 2 ? r * 0.45 : r;
          return [Math.cos(a) * q, Math.sin(a) * q, 0];
        });
        p.forEach((a, i) => {
          const b = p[(i + 1) % 10];
          this.tri(a, b, [0, 0, r * 0.28], col, mat, aux);
          this.tri(a, b, [0, 0, -r * 0.28], col, mat, aux);
        });
      },
      { ry },
    );
  }
  // A pillow of snow over a four-cornered patch. The shader lifts it by how much snow has settled.
  snow(a, b, c, d, thick, { puff = 0.35, g = 5 } = {}) {
    const N = unit(cross(sub(b, a), sub(d, a))),
      up = N[1] < 0 ? N.map((v) => -v) : N;
    const eU = unit(sub(b, a)),
      eV = unit(sub(d, a));
    const at = (i, j) => {
      const u = i / g,
        v = j / g,
        p = lerp3(lerp3(a, b, u), lerp3(d, c, u), v);
      const e = (t) => 1 - Math.abs(2 * t - 1) ** 5;
      const lift = thick * (0.25 + 0.75 * e(u) * e(v)) * (i % g && j % g ? 1 : 0.55);
      const lean = (t) => Math.sign(2 * t - 1) * Math.abs(2 * t - 1) ** 4 * puff * 2;
      const n = unit([0, 1, 2].map((k) => up[k] + eU[k] * lean(u) + eV[k] * lean(v)));
      return { p: [p[0], p[1] - 0.012, p[2]], n, lift };
    };
    for (let i = 0; i < g; i++)
      for (let j = 0; j < g; j++) {
        const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.quad(
          ...q.map((v) => v.p),
          '#ffffff',
          MAT.cap,
          q.map((v) => v.lift),
          q.map((v) => v.n),
        );
      }
    // the edge, so the pillow has a side
    const rim = [];
    for (let i = 0; i < g; i++)
      rim.push(
        [at(i, 0), at(i + 1, 0)],
        [at(g, i), at(g, i + 1)],
        [at(g - i, g), at(g - i - 1, g)],
        [at(0, g - i), at(0, g - i - 1)],
      );
    for (const [s, t] of rim)
      this.quad(
        s.p,
        t.p,
        t.p,
        s.p,
        '#ffffff',
        MAT.cap,
        [0, 0, t.lift, s.lift],
        [s.n, t.n, t.n, s.n],
      );
    return this;
  }
  get data() {
    return new Float32Array(this.d);
  }
}

export function trs(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) {
  const [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s];
  const cy = Math.cos(ry),
    sn = Math.sin(ry),
    cx = Math.cos(rx),
    sX = Math.sin(rx),
    cz = Math.cos(rz),
    sZ = Math.sin(rz);
  // R = Ry * Rx * Rz, columns
  return [
    (cy * cz + sn * sX * sZ) * sx,
    cx * sZ * sx,
    (-sn * cz + cy * sX * sZ) * sx,
    (-cy * sZ + sn * sX * cz) * sy,
    cx * cz * sy,
    (sn * sZ + cy * sX * cz) * sy,
    sn * cx * sz,
    -sX * sz,
    cy * cx * sz,
    x,
    y,
    z,
  ];
}
export function mul(a, b) {
  const o = new Array(12);
  for (let c = 0; c < 4; c++) {
    const [x, y, z] = [b[c * 3], b[c * 3 + 1], b[c * 3 + 2]];
    for (let r = 0; r < 3; r++)
      o[c * 3 + r] = a[r] * x + a[r + 3] * y + a[r + 6] * z + (c === 3 ? a[r + 9] : 0);
  }
  return o;
}
