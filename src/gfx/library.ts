// Builds every mesh once and hands them to the renderer.
import { Builder } from './kit.ts';
import { FIGURES, MOTION } from './figures.ts';
import { SCENERY, conifer, crag, ground, table, clutter, print } from './scenery.ts';
import type { Renderer } from './renderer.ts';
import { rng } from '../sim/map.ts';

const make = (fn: (b: Builder) => unknown, coarse = 0) => {
  const b = new Builder(coarse);
  fn(b);
  return b.data;
};
/** The smallest thing on a figure that is still worth drawing from far away. */
const SMALL = 0.075;
export const TREES = 5;
export function* stock(gfx: Renderer) {
  // a generator, so that the page can breathe while it works
  for (const [name, fn] of Object.entries(FIGURES)) {
    gfx.mesh(name, make(fn), { max: 420, ...MOTION[name], far: make(fn, SMALL) });
    yield name;
  }
  const many: Record<string, number> = {
      edge: 700,
      stripes: 300,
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
      arc: 1600,
      point: 40,
      streak: 300,
      hex: 500,
      floor: 2600,
      ahead: 40,
    },
    see = [
      'edge',
      'stripes',
      'arrow',
      'dash',
      'chevron',
      'hex',
      'floor',
      'ahead',
      'arc',
      'point',
      'streak',
    ];
  for (const [name, fn] of Object.entries(SCENERY)) {
    gfx.mesh(name, make(fn), {
      max: many[name] ?? 8,
      clear: see.includes(name),
      far: name === 'snowman' ? make(fn, SMALL) : undefined,
    });
    yield name;
  }
  gfx.mesh('ground', make(ground), { far: make(ground, SMALL), whole: true });
  yield 'ground';
  for (let i = 0; i < TREES; i++) {
    const tree = (b: Builder) =>
      conifer(b, rng(i + 40), [1.05, 1.35, 1.7, 2.0, 1.5][i], { lights: i === 4 });
    gfx.mesh(`tree${i}`, make(tree), { max: 200, far: make(tree, SMALL) });
  }
  for (let i = 0; i < 3; i++) {
    const rock = (b: Builder) => crag(b, rng(i + 60));
    gfx.mesh(`crag${i}`, make(rock), { max: 100, far: make(rock, SMALL) });
  }
  yield 'trees';
  gfx.mesh('table', make(table), { whole: true });
  gfx.mesh('clutter', make(clutter), { far: make(clutter, 0.3), whole: true });
  yield 'table';
  gfx.setPaper(print(document.createElement('canvas')) ?? null);
}
