// Minimal Chrome DevTools Protocol driver: enough to open a page, wait, evaluate and take screenshots.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROMES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

export async function launch({ width = 1600, height = 900, args = [] } = {}) {
  const exe = CHROMES.find((p) => p && existsSync(p));
  const dir = mkdtempSync(join(tmpdir(), 'mx-chrome-'));
  const proc = spawn(
    exe,
    [
      '--headless=new',
      '--mute-audio',
      `--user-data-dir=${dir}`,
      '--remote-debugging-port=0',
      '--no-first-run',
      '--force_high_performance_gpu',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-webgpu',
      '--disable-gpu-watchdog',
      '--force-device-scale-factor=1',
      '--hide-scrollbars',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      `--window-size=${width},${height}`,
      ...args,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !existsSync(portFile); i++) await sleep(100);
  await sleep(150);
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  let id = 0;
  const waiting = new Map();
  const logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled')
      log(m.params.type, m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    else if (m.method === 'Runtime.exceptionThrown')
      log(
        'EXCEPTION',
        m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text,
      );
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
      log('ERR', m.params.entry.text + ' ' + (m.params.entry.url ?? ''));
  };
  const log = (t, s) => {
    logs.push(`[${t}] ${s}`);
    if (page.onlog) page.onlog(t, s);
  };
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      const i = ++id;
      waiting.set(i, { ok, no });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const page = {
    logs,
    send,
    onlog: null,
    async goto(url) {
      await send('Page.navigate', { url });
    },
    async eval(expression) {
      const r = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.exceptionDetails)
        throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async until(expression, ms = 60000) {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        try {
          if (await page.eval(expression)) return true;
        } catch {
          /* not there yet */
        }
        await sleep(100);
      }
      return false;
    },
    async shot(format = 'png', quality) {
      return Buffer.from(
        (await send('Page.captureScreenshot', { format, quality })).data,
        'base64',
      );
    },
    async close() {
      try {
        // Sometimes it is gone before it answers.
        await Promise.race([send('Browser.close'), sleep(5000)]);
      } catch {
        /* already gone */
      }
      ws.close();
      await sleep(400);
      proc.kill();
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        /* still locked; it is only a temporary folder */
      }
    },
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  return page;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
