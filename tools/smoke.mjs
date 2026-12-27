// Opens the game in headless Chrome, deals a quick battle with the mouse and lets it run. Any console error or uncaught exception fails it.
// Chrome draws in software here, so it needs no graphics card. It is slow, so nothing below depends on how fast the game runs.
import { spawn } from 'node:child_process';
import { launch, sleep } from './chrome.mjs';

const port = 4700 + Math.floor(Math.random() * 90),
  errors = [];
// The fonts come from Google. They are blocked, so that a bad day there can't fail this check; the game has fallbacks.
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
let page;

// Runs one step. It fails at the first error in the console, or when time is up, even if the page has stopped answering.
async function step(name, seconds, work) {
  console.log(`   ..   ${name}`);
  const start = Date.now();
  let over = false;
  const watch = async () => {
    while (!over) {
      if (errors.length) {
        await sleep(500);
        throw new Error('the browser reported an error');
      } // errors often come in groups
      if (Date.now() - start > seconds * 1000) throw new Error(`not done after ${seconds} seconds`);
      await sleep(100);
    }
  };
  try {
    await Promise.race([work(), watch()]);
    if (errors.length) throw new Error('the browser reported an error');
  } catch (e) {
    throw new Error(`${name}: ${e.message}`, { cause: e });
  } finally {
    over = true;
  }
  console.log(`  ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
}

const until = async (expression) => {
  while (!(await page.eval(expression))) await sleep(100);
};

// A real click, once the button is in view and nothing covers it.
async function click(selector) {
  await page.eval(`document.querySelector('${selector}').scrollIntoView({ block: 'nearest' })`);
  const spot = `(() => { const b = document.querySelector('${selector}'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return b.contains(document.elementFromPoint(x, y)) ? { x, y } : null; })()`;
  await until(`!!${spot}`);
  const at = await page.eval(spot);
  for (const [type, buttons] of [
    ['mousePressed', 1],
    ['mouseReleased', 0],
  ])
    await page.send('Input.dispatchMouseEvent', {
      type,
      ...at,
      button: 'left',
      buttons,
      clickCount: 1,
    });
}

const server = spawn(process.execPath, ['tools/serve.mjs'], {
  env: { ...process.env, PORT: port },
  stdio: 'ignore',
});
let failed = null;
try {
  await step('Chrome opens', 40, async () => {
    await sleep(300);
    page = await launch({
      width: 1280,
      height: 720,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    page.onlog = (type, text) => {
      if (
        /^(EXCEPTION|ERR|error|assert)$/.test(type) &&
        !FONTS.some((host) => text.includes(`https://${host}/`))
      )
        errors.push(`[${type}] ${text}`);
    };
    // A quarter of the pixels each way: the same layout, many times quicker to draw.
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1 / 4,
      mobile: false,
    });
    await page.send('Network.enable');
    await page.send('Network.setBlockedURLs', { urls: FONTS.map((host) => `*${host}*`) });
  });
  await step('the title screen shows', 60, async () => {
    await page.goto(`http://localhost:${port}/`);
    await until(
      `window.ready === true && document.body.dataset.state === 'title' && document.querySelector('#t-battle').checkVisibility()`,
    );
  });
  await step('the battle setup opens', 60, async () => {
    await click('#t-battle');
    await until(`document.querySelector('#s-play').checkVisibility()`);
  });
  await step('a quick battle starts', 180, async () => {
    await page.eval(
      `(() => { const s = document.querySelector('#s-seed'); s.value = 27; s.dispatchEvent(new Event('change')); })()`,
    );
    await click('#s-play');
    await until('game.stage.dealing');
    await click('#view'); // a click on the board hurries the dealing
    await until('game.playing && game.world.time > 0');
  });
  await step('the battle runs for five seconds of play', 180, async () => {
    const from = await page.eval('game.world.time');
    await until(`game.playing && game.world.time >= ${from + 5}`);
  });
} catch (e) {
  failed = e;
}

if (failed) {
  console.log(` FAIL   ${failed.message}`);
  for (const e of errors) console.log(`        ${e.replaceAll('\n', '\n        ')}`);
  if (!errors.length) console.log('        Nothing in the console.');
}
if (page) await Promise.race([page.close(), sleep(5000)]);
server.kill();
console.log(failed ? 'smoke test failed' : 'all right');
process.exit(failed ? 1 : 0);
