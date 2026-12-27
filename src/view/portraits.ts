// The pictures on the cards.
import { MOTION } from '../gfx/figures.ts';
import { lens, type Renderer } from '../gfx/renderer.ts';
import { ORDER } from '../sim/units.ts';
import { TINT, mood } from './stage.ts';

/** One for each kind of figure on each side, by the figure's name: `guard0`, `guard1`. */
export function portraits(gfx: Renderer, canvas: HTMLCanvasElement) {
  const faces: Record<string, HTMLCanvasElement> = {};
  // every card has its picture taken by the same camera that shows the battle
  const W = 240,
    H = 288,
    DIST = { guard: 2.35, pike: 2.75, shot: 2.35, rider: 3.5, gun: 3.4, hero: 3.1 },
    MID = { guard: 0.44, pike: 0.52, shot: 0.44, rider: 0.6, gun: 0.42, hero: 0.58 },
    L = mood(0);
  if (canvas.width < W || canvas.height < H) {
    canvas.width = 400;
    canvas.height = 400;
  }
  for (const side of [0, 1])
    for (const type of ORDER) {
      const key = type + side,
        M = MOTION[key];
      gfx.reset();
      gfx.put(
        key,
        0,
        0,
        0,
        1,
        0,
        Math.sin(0.27),
        0,
        Math.cos(0.27),
        M.carry ?? 0,
        0,
        0,
        0,
        ...TINT[side],
        1,
      );
      gfx.draw(
        {
          light: {
            ...L,
            sun: [0.5, 0.75, 0.6],
            sunCol: [1.5, 1.2, 0.95],
            ambS: [0.4, 0.42, 0.55],
            ambG: [0.32, 0.22, 0.2],
          },
          time: 0,
          portrait: side ? [0.13, 0.1, 0.24] : [0.09, 0.2, 0.17],
        },
        lens({
          x: 0,
          y: MID[type],
          z: 0,
          yaw: 0,
          pitch: 0.2,
          dist: DIST[type],
          aspect: W / H,
          fov: 26,
        }),
        { w: W, h: H },
      );
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d')!.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H);
      faces[key] = c;
    }
  gfx.reset();
  return faces;
}
