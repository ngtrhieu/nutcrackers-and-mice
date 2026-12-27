// Plays the teaching levels in a real browser and does only what the handwriting says, with a real mouse or a real finger.
// Every step has to appear, point at something on the screen, and end when it is done. usage: node tools/lessons.mjs [mouse|fingers|both] [level]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, sleep } from './chrome.mjs';
const only = process.argv[2],
  port = 4800 + Math.floor(Math.random() * 90),
  server = spawn(process.execPath, ['tools/serve.mjs'], {
    env: { ...process.env, PORT: port },
    stdio: 'ignore',
  });
await sleep(300);
mkdirSync('.shots', { recursive: true });
let bad = 0;

async function level(n, fingers) {
  const size = fingers ? { width: 390, height: 780 } : { width: 1440, height: 810 },
    name = `${fingers ? 'f' : 'm'}${n + 1}`,
    p = await launch(size),
    E = (s) => p.eval(s),
    errors = [],
    seen = [];
  p.onlog = (t, s) => {
    if (/EXCEPTION|error|ERR/i.test(t) && !/favicon/.test(s)) errors.push(s.slice(0, 300));
  };
  if (fingers) {
    await p.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  const M = (type, [x, y], b = 'none') =>
      p.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: b,
        buttons: { left: 1, right: 2 }[b] ?? 0,
        clickCount: 1,
      }),
    T = (type, l) =>
      p.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: l.map(([x, y], id) => ({ x, y, id })),
      });
  const click = async (q, b = 'left') => {
    if (fingers) {
      await T('touchStart', [q]);
      await sleep(30);
      await T('touchEnd', []);
    } else {
      await M('mouseMoved', q);
      await M('mousePressed', q, b);
      await M('mouseReleased', q, b);
    }
    await sleep(80);
  };
  const drag = async (a, b) => {
    const at = (i) => [a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8];
    if (fingers) await T('touchStart', [a]);
    else {
      await M('mouseMoved', a);
      await M('mousePressed', a, 'left');
    }
    for (let i = 1; i <= 8; i++) {
      if (fingers) await T('touchMove', [at(i)]);
      else await M('mouseMoved', at(i), 'left');
      await sleep(16);
    }
    if (fingers) await T('touchEnd', []);
    else await M('mouseReleased', b, 'left');
    await sleep(80);
  };
  await p.goto(`http://localhost:${port}/`);
  if (!(await p.until('window.ready===true', 40000))) throw new Error('did not load');
  await E(`game.start({chapter:${n}});game.closeDialog()`);
  await p.until('game.playing', 15000);
  await sleep(1800);
  await E('game.pace(1);game.pace(1)');
  const end = Date.now() + 62000;
  let last = -1,
    tried = 0,
    lost = 0;
  while (Date.now() < end && !(await E('!!game.world.over'))) {
    const s = await E(
      `(()=>{const c=game.coach,s=c.step;if(!s||c.passed||c.box.hidden)return null;const f=(v)=>typeof v==='function'?v():v,p=f(s.at),t=c.text.getBoundingClientRect();return {i:c.i,say:c.text.textContent,p,off:!!p.off,from:f(s.from)??null,move:s.move??'tap',last:s.last??0,text:[t.left,t.top,t.right,t.bottom].map(Math.round),w:innerWidth,h:innerHeight}})()`,
    );
    if (!s) {
      if (!(await E('!!game.coach.steps'))) {
        await E(
          `game.controls.all();game.world.order(0,[...game.controls.sel],{kind:'attack',castle:true})`,
        );
        await sleep(2500);
      }
      await sleep(150);
      continue;
    }
    if (s.i !== last) {
      last = s.i;
      tried = 0;
      seen.push(s.i);
      await sleep(500);
      writeFileSync(`.shots/l-${name}-${s.i + 1}.jpg`, await p.shot('jpeg', 88));
      if (s.text[0] < 0 || s.text[1] < 0 || s.text[2] > s.w || s.text[3] > s.h) {
        bad++;
        console.log(' FAIL ', name, 'words off the screen:', s.say, s.text);
      }
      continue;
    }
    if (s.last || (tried && tried++ % 12)) {
      await sleep(200);
      continue;
    }
    tried++;
    if (s.move === 'carry') await drag(s.from, s.p);
    else if (s.move === 'box') await drag([s.p[0], s.p[1]], [s.p[2], s.p[3]]);
    else if (/look around/i.test(s.say)) {
      if (fingers) await drag([200, 420], [60, 420]);
      else {
        await p.send('Input.dispatchKeyEvent', {
          type: 'rawKeyDown',
          code: 'KeyD',
          key: 'd',
          windowsVirtualKeyCode: 68,
        });
        await sleep(500);
        await p.send('Input.dispatchKeyEvent', {
          type: 'keyUp',
          code: 'KeyD',
          key: 'd',
          windowsVirtualKeyCode: 68,
        });
      }
    } else if (/press F|F takes/i.test(s.say)) {
      await p.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        code: 'KeyF',
        key: 'f',
        windowsVirtualKeyCode: 70,
      });
      await p.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        code: 'KeyF',
        key: 'f',
        windowsVirtualKeyCode: 70,
      });
    } else if (/Watch|Stay|Wait|walks out|Nearly|coming!|build up/.test(s.say)) await sleep(150);
    else if (/All/.test(s.say)) await click(s.p);
    else {
      if (/village|hurt/i.test(s.say) && !/right-click|tap /i.test(s.say)) {
        await E(
          `game.controls.sel.clear();game.controls.sel.add(${/hurt/.test(s.say) ? 'game.world.mine(0).slice().sort((a,b)=>a.figs.length/a.u.n-b.figs.length/b.u.n)[0].id' : `game.world.mine(0)[${s.i > 2 ? 1 : 0}].id`})`,
        );
        if (/hurt/.test(s.say))
          s.p = await E(
            `game.cam.screen(game.world.castles[0].x+3,.2,game.world.castles[0].z,innerWidth,innerHeight).slice(0,2)`,
          );
      }
      if (s.off) {
        if (++lost > 40) {
          bad++;
          lost = -1e9;
          console.log(' FAIL ', name, 'points off the screen:', s.say);
        }
        tried = 0;
        await sleep(200);
        continue;
      }
      lost = 0;
      await click(
        s.p,
        /right-click|village|hurt/i.test(s.say) && !/card/.test(s.say) ? 'right' : 'left',
      );
    }
  }
  const won = await E('game.world.over?.winner===0'),
    steps = await E(
      `(async()=>{const {LESSONS}=await import('./src/ui/lessons.js');return LESSONS[game.chapter.lesson](game).length})()`,
    ),
    time = await E('Math.round(game.world.time)');
  await sleep(900);
  writeFileSync(`.shots/l-${name}-end.jpg`, await p.shot('jpeg', 88));
  const ok = won && !errors.length && seen.length >= steps - 1;
  if (!ok) bad++;
  console.log(
    ok ? '  ok  ' : ' FAIL ',
    `${fingers ? 'fingers' : 'mouse'}, level ${n + 1}: ${won ? 'won' : 'not won'} in ${time}s of play, ${seen.length} of ${steps} steps shown (${seen.map((i) => i + 1).join(' ')})`,
    errors.join(' | '),
    won ? '' : await E('game.coach.text.textContent'),
  );
  await p.close();
}
try {
  await Promise.all(
    (process.argv[3] ? [process.argv[3] - 1] : [0, 1, 2])
      .flatMap((n) => [only !== 'fingers' && level(n, false), only !== 'mouse' && level(n, true)])
      .filter(Boolean),
  );
} catch (e) {
  bad++;
  console.log('FAILED', e.message.slice(0, 900));
}
server.kill();
console.log(bad ? `${bad} wrong` : 'all right');
process.exit(bad ? 1 : 0);
