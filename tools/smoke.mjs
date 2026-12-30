// Opens the game in headless Chrome, starts a battle with the mouse and lets it run to its end. Any console error or uncaught
// exception fails it.
import { check, click, page, site, step, titleShows, until } from './browser.mjs';

await check('smoke', async () => {
  await step('the title screen shows', 60, async () => {
    await page.goto(site);
    await titleShows();
  });
  await step('the squads can be placed', 60, async () => {
    await click('#s-sides button:nth-child(1)');
    await until('game.playing && !game.world.started');
  });
  await step('the battle starts', 60, async () => {
    await click('#b-start');
    await until('game.world.started');
  });
  await step('it runs for five seconds of play', 120, async () => {
    await until('game.playing && game.world.time >= 5');
  });
  await step('the picture stays lit when it is made coarser for a slow screen', 60, async () => {
    // What a player sees is what is on the canvas when a frame ends. Changing its size wipes it, so that has to come first.
    const [wide, narrow, light] = await page.eval(`(() => {
      const L = game.loop, c = game.canvas, small = document.createElement('canvas'), x = small.getContext('2d');
      small.width = small.height = 8;
      // These checks draw as few pixels as they can. Here it takes a few more, or there would be nothing to take away.
      const few = devicePixelRatio;
      Object.defineProperty(window, 'devicePixelRatio', { value: 0.5, configurable: true });
      L.scale = 1; L.size();
      const wide = c.width;
      L.slowness = 200; L.since = 10;
      let light = 255;
      for (let i = 0; i < 2; i++) {
        L.frame(.016, .2);
        x.drawImage(c, 0, 0, 8, 8);
        light = Math.min(light, x.getImageData(0, 0, 8, 8).data.reduce((n, v, k) => n + (k % 4 < 3 ? v : 0), 0) / 192);
      }
      const narrow = c.width;
      Object.defineProperty(window, 'devicePixelRatio', { value: few, configurable: true });
      return [wide, narrow, light];
    })()`);
    if (narrow >= wide) throw new Error(`it stayed ${wide} wide`);
    if (light < 20) throw new Error(`a black frame: ${light}`);
  });
  await step('it can be fought to its end', 120, async () => {
    // Playing it out would take minutes, so the clock is wound on, and everybody is sent forward.
    await page.eval(
      `(() => { const w = game.world, foes = w.foes(0); w.mine(0).forEach((s, i) => w.attack(s, foes[i].id)); })()`,
    );
    await until(
      `(() => { const t = performance.now(); while (!game.world.over && performance.now() - t < 100) { game.loop.tick(); const w = game.world; for (const s of w.mine(0)) if (s.mode === 'idle' && !s.order) { const f = w.foes(0).find((q) => q.mode !== 'rout'); if (f) w.attack(s, f.id); } } return !!game.world.over; })()`,
    );
    await until(`document.querySelector('#o-again').checkVisibility()`);
  });
  await step('and another one begins', 60, async () => {
    await click('#o-again');
    await until('game.playing && !game.world.started');
  });
});
