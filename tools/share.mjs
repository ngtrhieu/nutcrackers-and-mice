// Opens links that were sent to people when the game had numbered boards. The boards are gone, but the links must still open the
// game, with the side they name. A save from that time must load too.
import { check, click, page, site, step, titleShows, until } from './browser.mjs';

/** Opens a link in a browser whose player has this save. */
async function open(link, save) {
  await page.goto('about:blank');
  await page.send('Storage.clearDataForOrigin', {
    origin: new URL(site).origin,
    storageTypes: 'all',
  });
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: save ? `localStorage.setItem('nutcrackers.save', '${JSON.stringify(save)}')` : '',
  });
  await page.goto(site + link);
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await titleShows();
}
const side = async (n) => {
  const got = await page.eval(
    `[...document.querySelectorAll('#s-sides button')].findIndex((b) => b.classList.contains('on'))`,
  );
  if (got !== n) throw new Error(`side ${n} should be marked, but it is ${got}`);
};

await check('share', async () => {
  await step('an old link opens the game, and names the mice', 90, async () => {
    await open('?board=1892&foe=2&side=1');
    await side(1);
  });
  await step('its battle can be started', 60, async () => {
    await click('#s-sides .on');
    await until('game.playing && game.you === 1');
  });
  await step('the link goes before the side played last', 90, async () => {
    await open('?board=27&foe=1&side=0', { chapter: 4, music: 0, sound: 0.5, foe: 2, side: 1 });
    await side(0);
  });
  await step('and an old save has been read', 30, async () => {
    const got = await page.eval('[game.save.music, game.save.sound, game.save.chapter].join()');
    if (got !== '0,0.5,4') throw new Error(`the save should say 0,0.5,4 but it is ${got}`);
  });
});
