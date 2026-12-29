// Everything between opening the page and the title screen, while the veil shows how far along it is.
import { stock } from '../gfx/library.ts';
import { Coach } from '../ui/coach.ts';
import { Controls } from '../ui/controls.ts';
import { Hud } from '../ui/hud.ts';
import { Menus } from '../ui/menus.ts';
import { scrolling } from '../ui/scroll.ts';
import { $ } from '../ui/page.ts';
import { portraits } from '../view/portraits.ts';
import type { Game } from './game.ts';

export async function load(game: Game) {
  const bar = $('#veil b');
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('700 40px "Grenze Gotisch"'),
        document.fonts.load('500 20px Alegreya'),
      ]),
      new Promise((r) => setTimeout(r, 1800)),
    ]);
  } catch {
    /* the fallbacks will do */
  }
  let n = 0,
    t = performance.now();
  for (const _ of stock(game.gfx)) {
    n++;
    if (performance.now() - t > 40) {
      bar.style.width = `${Math.min(92, n * 1.7)}%`;
      await new Promise((r) => setTimeout(r));
      t = performance.now();
    }
  }
  game.loop.size();
  game.faces = portraits(game.gfx, game.canvas);
  bar.style.width = '100%';
  game.stage.landed = () => game.hearing.sound('tile', 0, 0, 0.8);
  game.hud = new Hud(game);
  game.controls = new Controls(game, game.canvas);
  game.coach = new Coach(game);
  game.menus = new Menus(game);
  scrolling();
  game.title();
  addEventListener('resize', () => game.loop.size());
  game.canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    location.reload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'play' && !game.paused) game.pause(true);
  });
  game.loop.run();
  setTimeout(() => {
    $('#veil').classList.add('gone');
    window.ready = true;
  }, 250);
}
