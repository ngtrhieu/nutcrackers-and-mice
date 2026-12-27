// Opens the game in headless Chrome, deals a quick battle with the mouse and lets it run. Any console error or uncaught exception fails it.
import { check, click, deal, page, site, step, titleShows, typeBoard, until } from './browser.mjs';

await check('smoke', async () => {
  await step('the title screen shows', 60, async () => {
    await page.goto(site);
    await titleShows('#t-battle');
  });
  await step('the battle setup opens', 60, async () => {
    await click('#t-battle');
    await until(`document.querySelector('#s-play').checkVisibility()`);
  });
  await step('a quick battle starts', 180, async () => {
    await typeBoard(27);
    await deal();
  });
  await step('the battle runs for five seconds of play', 180, async () => {
    const from = await page.eval('game.world.time');
    await until(`game.playing && game.world.time >= ${from + 5}`);
  });
});
