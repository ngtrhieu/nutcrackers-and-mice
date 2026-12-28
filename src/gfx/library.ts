// Builds every mesh once and hands them to the renderer.
import { Builder } from './kit.ts';
import { FIGURES, MOTION } from './figures.ts';
import { SCENERY, tile, conifer, peak, table, clutter, print } from './scenery.ts';
import type { Renderer } from './renderer.ts';
import type { Kind } from '../sim/types.ts';
import { KINDS, hexNorm, smooth, rng } from '../sim/board.ts';

const make = (fn: (b: Builder) => unknown) => {
  const b = new Builder();
  fn(b);
  return b.data;
};
export const TREES = 5;
export function* stock(gfx: Renderer) {
  // a generator, so that the page can breathe while it works
  for (const [name, fn] of Object.entries(FIGURES)) {
    gfx.mesh(name, make(fn), { max: 420, ...MOTION[name] });
    yield name;
  }
  const many: Record<string, number> = {
      disc: 700,
      halo: 60,
      arrow: 200,
      flag: 24,
      pole: 12,
      house: 10,
      cork: 260,
      match: 260,
      ball: 40,
      chunk: 40,
      shard: 80,
      beam: 30,
      snowman: 12,
      rocks: 40,
      signpost: 20,
      parcel: 20,
      hole: 6,
      edge: 1400,
      bit: 900,
      dash: 1600,
      chevron: 700,
      hex: 60,
      ring: 60,
      front: 90,
      flank: 50,
    },
    see = [
      'disc',
      'halo',
      'arrow',
      'beam',
      'edge',
      'bit',
      'dash',
      'chevron',
      'hex',
      'ring',
      'front',
      'flank',
    ];
  for (const [name, fn] of Object.entries(SCENERY)) {
    gfx.mesh(name, make(fn), { max: many[name] ?? 8, clear: see.includes(name) });
    yield name;
  }
  const lift: Partial<Record<Kind, (x: number, z: number) => number>> = {
    hill: (x, z) => 1.05 * smooth(1, 0.22, hexNorm(x, z)),
    pond: (x, z) => -0.05 * smooth(0.95, 0.8, hexNorm(x, z)),
  };
  for (const kind of KINDS) {
    gfx.mesh(
      `tile-${kind}`,
      make((b) => tile(b, kind, lift[kind] ?? (() => 0))),
      { max: 64 },
    );
    yield kind;
  }
  for (let i = 0; i < TREES; i++) {
    const r = rng(i + 40);
    gfx.mesh(
      `tree${i}`,
      make((b) => conifer(b, r, [1.05, 1.35, 1.7, 2.0, 1.5][i], { lights: i === 4 })),
      { max: 200 },
    );
  }
  for (let i = 0; i < 3; i++)
    gfx.mesh(
      `peak${i}`,
      make((b) => peak(b, rng(i + 60))),
      { max: 20 },
    );
  yield 'trees';
  gfx.mesh('table', make(table));
  gfx.mesh('clutter', make(clutter));
  yield 'table';
  gfx.setPaper(print(document.createElement('canvas')) ?? null);
}
