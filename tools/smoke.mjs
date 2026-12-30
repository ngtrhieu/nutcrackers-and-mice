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
