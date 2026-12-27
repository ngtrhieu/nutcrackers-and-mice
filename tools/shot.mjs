// Pictures for looking at. usage: node tools/shot.mjs page out-prefix '[{"name":"a","js":"..."}]' [WxH] (after `npm run build`)
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { launch, sleep } from './chrome.mjs';
const [, , path = '', prefix = 'a', spec = '[]', wh = '1600x900'] = process.argv,
  [width, height] = wh.split('x').map(Number),
  list = JSON.parse(existsSync(spec) ? readFileSync(spec, 'utf8') : spec),
  port = 4300 + Math.floor(Math.random() * 600);
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  env: { ...process.env, PORT: port },
  stdio: 'ignore',
});
mkdirSync('.shots', { recursive: true });
await sleep(300);
const page = await launch({ width, height }),
  seen = new Set();
page.onlog = (t, s) => {
  const k = s.slice(0, 120);
  if (/favicon/.test(s) || seen.has(k)) return;
  seen.add(k);
  console.log(`[${t}]`, s.slice(0, 900));
};
try {
  await page.goto(`http://localhost:${port}/${path}`);
  if (!(await page.until('window.ready===true', 45000))) console.log('never became ready');
  for (const v of list) {
    const t0 = Date.now(),
      out = v.js ? await page.eval(`(async()=>{${v.js}})()`) : null;
    if (v.wait) await sleep(v.wait);
    if (v.name) writeFileSync(`.shots/${prefix}-${v.name}.jpg`, await page.shot('jpeg', 90));
    console.log(
      v.name ?? '-',
      Date.now() - t0,
      'ms',
      out === undefined || out === null ? '' : JSON.stringify(out),
    );
  }
} catch (e) {
  console.log('FAILED', e.message.slice(0, 1500));
}
await page.close();
server.kill();
process.exit(0);
