// Builds every mesh once and hands them to the renderer.
import { Builder } from './kit.ts';
import { FIGURES, MOTION } from './figures.ts';
import { SCENERY, conifer, crag, ground, table, clutter, print } from './scenery.ts';
import type { Renderer } from './renderer.ts';
import { rng } from '../sim/map.ts';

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
      halo: 60,
      arrow: 80,
      flag: 12,
      pole: 12,
      cork: 500,
      match: 500,
      ball: 40,
      chunk: 40,
      snowman: 40,
      rocks: 100,
      dash: 1600,
      chevron: 700,
      hex: 500,
    },
    see = ['halo', 'arrow', 'dash', 'chevron', 'hex'];
  for (const [name, fn] of Object.entries(SCENERY)) {
    gfx.mesh(name, make(fn), { max: many[name] ?? 8, clear: see.includes(name) });
    yield name;
  }
  gfx.mesh('ground', make(ground));
  yield 'ground';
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
      `crag${i}`,
      make((b) => crag(b, rng(i + 60))),
      { max: 100 },
    );
  yield 'trees';
  gfx.mesh('table', make(table));
  gfx.mesh('clutter', make(clutter));
  yield 'table';
  gfx.setPaper(print(document.createElement('canvas')) ?? null);
}
