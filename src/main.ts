// Starts the game.
import { Game } from './app/game.ts';
import { load } from './app/load.ts';
import { sideways } from './app/sideways.ts';
import { $ } from './ui/page.ts';

declare global {
  interface Window {
    game: Game;
    /** The title screen can be used. The browser checks wait for it. */
    ready?: boolean;
  }
}

if (!sideways()) start();

function start() {
  try {
    const game = (window.game = new Game());
    load(game).catch((e) => {
      console.error(e);
      $('#veil p').textContent = 'Something in the box is broken. Reloading may help.';
    });
  } catch (e) {
    console.error(e);
    $('#veil p').textContent = 'This game needs WebGL 2, which this browser does not offer.';
  }
}
