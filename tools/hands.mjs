// Plays with a real mouse, real keys and real fingers in a headless browser, and checks that each gesture did what it says.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, sleep } from './chrome.mjs';
const only = process.argv[2],
  port = 4900 + Math.floor(Math.random() * 90),
  server = spawn(process.execPath, ['tools/serve.mjs'], {
    env: { ...process.env, PORT: port },
    stdio: 'ignore',
  });
await sleep(300);
mkdirSync('.shots', { recursive: true });
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad++;
  console.log(ok ? '  ok  ' : ' FAIL ', name, ok ? '' : JSON.stringify(more));
};

// A touch screen is lower, and the cards take the bottom of it: look a little further down there, so both squads are in sight.
const look = (touch) => `game.cam.go({x:-10,z:${touch ? 7 : 4},yaw:0,dist:26},true)`;

async function open(size, touch, scale = 0) {
  const page = await launch(size);
  // Far fewer pixels, in the same places: many times quicker without a graphics card.
  if (scale)
    await page.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      deviceScaleFactor: scale,
      mobile: false,
    });
  if (touch) {
    await page.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      deviceScaleFactor: scale || 1,
      mobile: true,
    });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
  }
  page.errors = [];
  page.onlog = (t, s) => {
    if (/EXCEPTION|error|ERR/i.test(t) && !/favicon/.test(s)) page.errors.push(s.slice(0, 300));
  };
  // As it is inside the frame that turns it: `sideways` below checks the frame itself.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `self.name='sideways'` });
  await page.goto(`http://localhost:${port}/`);
  if (!(await page.until('window.ready===true', 40000))) throw new Error('did not load');
  await page.eval(
    `game.start({seed:27,foe:0,side:0}); game.minds=[]; game.stage.hurry(); window.W=()=>game.world; window.mine=()=>W().mine(0); window.at=(x,z,y=0.2)=>{const p=game.cam.screen(x,y+W().board.height(x,z),z,innerWidth,innerHeight);return [p[0],p[1]]}; window.same=(a,b)=>W().board.tileAt(a.x,a.z)===W().board.tileAt(b.x,b.z); window.fig=(i)=>{const f=mine()[i].figs[5];return at(f.x,f.z,.35)}; ${look(touch)}; clearTimeout(game.arriving);`,
  );
  await page.until('game.playing', 15000);
  await page.eval(
    `new Promise((ok) => { let n = 0; const f = () => (++n > 20 ? ok() : requestAnimationFrame(f)); f(); })`,
  );
  await sleep(200);
  await page.eval(look(touch));
  await sleep(400);
  const M = (type, [x, y], o = {}) =>
    page.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: o.button ?? 'none',
      buttons: { left: 1, right: 2, middle: 4 }[o.button] ?? 0,
      clickCount: o.count ?? 1,
      modifiers: o.shift ? 8 : 0,
    });
  page.hover = async (p) => {
    await M('mouseMoved', p);
    await sleep(60);
  };
  page.click = async (p, button = 'left', o = {}) => {
    await M('mouseMoved', p);
    await M('mousePressed', p, { button, ...o });
    await M('mouseReleased', p, { button, ...o });
    await sleep(60);
  };
  page.drag = async (a, b, button = 'left', o = {}) => {
    await M('mouseMoved', a);
    await M('mousePressed', a, { button, ...o });
    for (let i = 1; i <= 8; i++) {
      await M('mouseMoved', [a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8], {
        button,
        ...o,
      });
      await sleep(16);
    }
    if (o.shot) {
      await sleep(120);
      writeFileSync(`.shots/${o.shot}.jpg`, await page.shot('jpeg', 88));
    }
    await M('mouseReleased', b, { button, ...o });
    await sleep(60);
  };
  page.press = async (code, key = '', mods = 0) => {
    const v = { Space: 32, Escape: 27, Tab: 9, Enter: 13 }[code] ?? key.toUpperCase().charCodeAt(0);
    await page.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      code,
      key,
      modifiers: mods,
      windowsVirtualKeyCode: v,
    });
    await sleep(40);
    await page.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      code,
      key,
      modifiers: mods,
      windowsVirtualKeyCode: v,
    });
    await sleep(40);
  };
  page.touch = (type, pts) =>
    page.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  return page;
}
const fresh = `for (const s of mine()) { s.order=null; s.path=null; s.next=[]; s.mode='idle'; } game.controls.sel.clear();`;

async function mouse() {
  const p = await open({ width: 1440, height: 810 }),
    E = (s) => p.eval(s);
  console.log('mouse and keys');
  await p.click(await E('fig(0)'));
  check(
    'click selects one squad',
    (await E('[...game.controls.sel].join()')) === (await E('String(mine()[0].id)')),
  );
  await p.click(await E('fig(1)'), 'left', { shift: true });
  check(
    'a second one takes its place',
    await E('[...game.controls.sel].join()===String(mine()[1].id)'),
  );
  const bare = await E('at(-5,7)');
  await p.click(bare);
  check('click on the snow lets go', (await E('game.controls.sel.size')) === 0);
  const to = await E('at(-6,8)');
  await p.drag(await E('fig(0)'), to, 'left', { shot: 'h-drag' });
  let o = await E('mine()[0].order');
  check(
    'dragging a squad moves it there',
    o?.kind === 'go' && (await E(`same(mine()[0].order,{x:-6,z:8})`)),
    o,
  );
  check('and leaves the other alone', !(await E('mine()[1].order')));
  await E(fresh);
  const x0 = await E('game.cam.want.x');
  await p.drag([700, 200], [600, 200]);
  check('dragging the ground slides the view', (await E('game.cam.want.x')) > x0);
  check('and selects nobody', (await E('game.controls.sel.size')) === 0);
  await E(look());
  await sleep(300);
  await p.click(await E('fig(0)'));
  await p.hover(to);
  check(
    'the pointer says march',
    /March|^$/.test(
      await E(
        `document.querySelector('#tip').hidden?'':document.querySelector('#tip').textContent`,
      ),
    ),
  );
  await p.click(to, 'right');
  check(
    'right click sends it, and only it',
    await E(`mine()[0].order?.kind==='go' && !mine()[1].order`),
  );
  await sleep(400);
  // Both clicks at once: waiting for the page to answer the first can take longer than a double click may.
  await Promise.all(
    [1, 2].flatMap(() =>
      ['mousePressed', 'mouseReleased'].map((type) =>
        p.send('Input.dispatchMouseEvent', {
          type,
          x: to[0],
          y: to[1],
          button: 'right',
          clickCount: 1,
        }),
      ),
    ),
  );
  await sleep(100);
  check('twice makes it run', await E(`mine()[0].order?.run`));
  await sleep(500);
  await p.click(await E('at(-4,4)'), 'right', { shift: true });
  check('shift adds a stop', await E(`mine()[0].next.length===1`));
  const v = await E(
    `(()=>{const v=W().villages.map(v=>[v,at(v.x,v.z,.5)]).filter(([v,q])=>q[0]>260&&q[0]<1150&&q[1]>110&&q[1]<620)[0];return v&&[v[0].id,v[1]]})()`,
  );
  if (v) {
    await p.hover(v[1]);
    await sleep(120);
    check(
      'the pointer offers the village',
      /Take this village/.test(await E(`document.querySelector('#tip').textContent`)),
      await E(`document.querySelector('#tip').textContent`),
    );
    await p.click(v[1], 'right');
    check(
      'right click goes to the village',
      await E(
        `(()=>{const v=W().villages[${v[0]}],o=mine()[0].order;return Math.hypot(o.x-v.x,o.z-v.z)<4})()`,
      ),
    );
  }
  await E(`void W().spawn(1,'rider',-6,7,0)`);
  await sleep(150);
  const foe = () =>
    E(`(()=>{const f=W().foes(0).find(s=>s.type==='rider').figs[1];return at(f.x,f.z,.5)})()`);
  await p.hover(await foe());
  await sleep(120);
  check(
    'the pointer offers to attack',
    /Attack Rat Riders/.test(await E(`document.querySelector('#tip').textContent`)),
    await E(`document.querySelector('#tip').textContent`),
  );
  writeFileSync('.shots/h-attack.jpg', await p.shot('jpeg', 88));
  await p.click(await foe(), 'right');
  check(
    'right click attacks',
    await E(`mine()[0].order?.kind==='attack'`),
    await E(`mine().map(s=>s.order)`),
  );
  await p.press('Space', ' ');
  check('space stops the clock', await E('game.paused'));
  const t = await E('W().time');
  await sleep(200);
  check('and it stays stopped', (await E('W().time')) === t);
  await E(fresh);
  await p.drag(await E('fig(0)'), await E('at(-7,2)'));
  check('orders work while stopped', !!(await E('mine()[0].order')));
  await p.press('Space', ' ');
  const s0 = await E('W().sides[0].sugar');
  await p.press('KeyZ', 'z');
  check(
    'Z trains a squad',
    (await E('W().castles[0].queue.length')) === 1 && (await E('W().sides[0].sugar')) < s0,
  );
  const mid = (q) =>
    E(
      `(()=>{const r=document.querySelector('${q}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
    );
  const panel = () => E(`document.querySelector('#hand').offsetWidth>0`),
    squads = () => E(`document.querySelector('#roster').offsetWidth>0`);
  check('the squad cards are along the bottom', !(await panel()) && (await squads()));
  await p.click(await mid('.dial'));
  check('the sign above the castle puts its panel there', (await panel()) && !(await squads()));
  await p.press('KeyX', 'x');
  check(
    'the sign says how many more wait, and the panel shows five places',
    await E(
      `document.querySelector('.site .more').textContent==='+1' && document.querySelectorAll('.job').length===5 && document.querySelectorAll('.job:not(:disabled)').length===2`,
    ),
  );
  await p.click(await mid('.job:nth-child(2)'));
  check(
    'a click on a squad in the queue takes out that one, and the sugar comes back',
    await E(
      `W().castles[0].queue.map(q=>q.type).join()==='guard' && W().sides[0].sugar>=${s0}-101`,
    ),
  );
  const card = await E(
    `(()=>{const r=document.querySelector('[data-type=guard]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
  );
  await p.click(card, 'right');
  check('right click on the card puts it back', (await E('W().castles[0].queue.length')) === 0);
  const loop = await E(
    `(()=>{const r=document.querySelector('.loop').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
  );
  await p.click(loop);
  check('the loop keeps the castle making them', (await E('W().castles[0].loop')) === 'guard');
  await p.hover([720, 300]);
  await sleep(200);
  writeFileSync('.shots/h-loop.jpg', await p.shot('jpeg', 88));
  await p.press('KeyZ', 'Z', 8);
  check('shift Z stops it', (await E('W().castles[0].loop')) === null);
  await E('W().castles[0].queue.length=0');
  await p.click(await mid('.loop'));
  await E('W().step();game.hud.refresh()');
  await p.click(await mid('.job'));
  check(
    'taking out what the loop makes stops the loop',
    await E('!W().castles[0].loop && !W().castles[0].queue.length'),
  );
  await p.click(await mid('.close'));
  check('the cross brings the squad cards back', !(await panel()) && (await squads()));
  const c = await E('at(W().castles[0].x,W().castles[0].z,.8)');
  await p.click(c);
  await p.click(await E('at(-8,5)'), 'right');
  check('castle, then right click, sets the gathering place', !!(await E('W().castles[0].rally')));
  // A second place to train squads, with a queue and a loop of its own.
  await E(
    `Object.assign(W().villages[0],{owner:0,by:0,hold:1,build:'workshop'});W().sides[0].sugar=900;game.hud.refresh()`,
  );
  await E('game.cam.go({x:W().villages[0].x,z:W().villages[0].z})');
  await sleep(1200);
  const middle = (q) =>
    E(
      `(()=>{const r=document.querySelector('${q}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
    );
  check(
    'each place has its sign above it',
    await E(
      `(()=>{const b=[...document.querySelectorAll('.site')].map((e)=>e.getBoundingClientRect()),v=W().villages[0],q=at(v.x,v.z,1);return b.length===2&&Math.abs(b[1].left+b[1].width/2-q[0])<40&&b[1].bottom<q[1]})()`,
    ),
  );
  await p.click(await middle('.site:nth-child(2)'));
  await p.press('KeyX', 'x');
  check(
    'and the cards train there',
    await E(`W().villages[0].queue.length===1 && !W().castles[0].queue.length`),
  );
  await p.click(await middle('.slot:nth-child(2) .loop'));
  await p.press('Digit1', '1');
  await p.click(await middle('.slot:nth-child(1) .loop'));
  check(
    '1 goes back to the castle, and each has its own loop',
    await E(`W().villages[0].loop==='pike' && W().castles[0].loop==='guard'`),
  );
  await p.hover([720, 300]);
  await E('game.hud.refresh()');
  await sleep(150);
  writeFileSync('.shots/h-sites.jpg', await p.shot('jpeg', 88));
  await p.click(await middle('.slot:nth-child(3) .loop'));
  check('another kind takes the place of the first', await E(`W().castles[0].loop==='shot'`));
  await E(
    `W().castles[0].loop=null;W().castles[0].queue=[];W().empty(W().villages[0]);game.hud.refresh()`,
  );
  check(
    'when the workshop is lost, its sign goes, and the castle keeps its own',
    await E(`document.querySelectorAll('.site').length===1 && !!game.hud.site().castle`),
  );
  const z = await E('game.cam.want.dist');
  await p.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 700,
    y: 400,
    deltaX: 0,
    deltaY: -240,
  });
  await sleep(80);
  check('the wheel zooms in', (await E('game.cam.want.dist')) < z);
  const y = await E('game.cam.want.yaw');
  await p.drag([700, 400], [850, 400], 'middle');
  check('middle drag turns the table', (await E('game.cam.want.yaw')) !== y);
  const x = await E('game.cam.want.x');
  await p.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    code: 'KeyD',
    key: 'd',
    windowsVirtualKeyCode: 68,
  });
  await sleep(250);
  await p.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    code: 'KeyD',
    key: 'd',
    windowsVirtualKeyCode: 68,
  });
  check('D slides the view', (await E('game.cam.want.x')) !== x);
  const m = await E(
    `(()=>{const r=document.querySelector('#map').getBoundingClientRect();return [r.left+r.width*.8,r.top+r.height*.3]})()`,
  );
  await p.click(m);
  check('the map jumps there', (await E('game.cam.want.x')) > 6, await E('game.cam.want'));
  await E(
    `W().villages[0].owner=0;W().villages[0].hold=1;W().sides[0].sugar=500;game.cam.go({x:W().villages[0].x,z:W().villages[0].z,yaw:0,dist:20},true)`,
  );
  await sleep(300);
  await p.click(await E('at(W().villages[0].x,W().villages[0].z,.6)'));
  check('your village opens its shop', await E(`!document.querySelector('#town').hidden`));
  await sleep(150);
  writeFileSync('.shots/h-town.jpg', await p.shot('jpeg', 88));
  const b = await E(
    `(()=>{const r=document.querySelector('#town .pick').getBoundingClientRect();return [r.left+60,r.top+20]})()`,
  );
  await p.click(b);
  check('and builds the bakery', (await E('W().villages[0].making')) === 'bakery');
  await p.press('Escape', 'Escape');
  await p.press('Escape', 'Escape');
  if (!(await E('game.open'))) await p.press('Escape', 'Escape');
  check('escape ends up at the menu', (await E('game.open')) === 'menu');
  await p.press('Escape', 'Escape');
  check('and back out again', !(await E('game.open')));
  await E(`game.title();game.menus.panel('setup');document.querySelector('#s-seed').value=''`);
  await sleep(200);
  const seed = await E(
    `(()=>{const r=document.querySelector('#s-seed').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
  );
  await p.click(seed);
  await p.send('Input.insertText', { text: '42' });
  await p.press('Enter', 'Enter');
  await p.press('Tab', 'Tab');
  check(
    'the board number is typed straight into its field',
    await E(`document.querySelector('#s-seed').value==='42' && !game.open`),
    await E(`[document.querySelector('#s-seed').value, game.open]`),
  );
  check('no errors in the console', !p.errors.length, p.errors);
  await p.close();
}
async function fingers() {
  const p = await open({ width: 844, height: 390 }, true),
    E = (s) => p.eval(s),
    tap = async (q) => {
      await p.touch('touchStart', [q]);
      await sleep(30);
      await p.touch('touchEnd', []);
      await sleep(80);
    };
  console.log('fingers');
  await tap(await E('fig(0)'));
  check(
    'tap selects',
    (await E('game.controls.sel.size')) === 1,
    await E('[game.playing, fig(0)]'),
  );
  await tap(await E('at(-6,6)'));
  let o = await E('mine()[0].order');
  check(
    'tap on the board sends it to that hex',
    o?.kind === 'go' && (await E(`same(mine()[0].order,{x:-6,z:6})`)),
    o,
  );
  const slide = async (a, b) => {
    await p.touch('touchStart', [a]);
    for (let i = 1; i <= 6; i++) {
      await p.touch('touchMove', [
        [a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6],
      ]);
      await sleep(16);
    }
    await p.touch('touchEnd', []);
    await sleep(80);
  };
  await E(fresh);
  await slide(await E('fig(1)'), await E('at(-7,3)'));
  check('dragging a squad moves it', !!(await E('mine()[1].order')));
  await E(fresh);
  const x = await E('game.cam.want.x');
  await slide([500, 120], [380, 120]);
  check('dragging the board slides it', (await E('game.cam.want.x')) > x);
  const d = await E('game.cam.want.dist');
  await p.touch('touchStart', [
    [380, 150],
    [460, 150],
  ]);
  for (let i = 1; i <= 6; i++) {
    await p.touch('touchMove', [
      [380 - i * 12, 150],
      [460 + i * 12, 150],
    ]);
    await sleep(16);
  }
  await p.touch('touchEnd', []);
  await sleep(60);
  check('two fingers zoom', (await E('game.cam.want.dist')) < d);
  await E(look(true));
  await sleep(200);
  await E(fresh);
  writeFileSync('.shots/h-phone.jpg', await p.shot('jpeg', 88));
  check('no errors in the console', !p.errors.length, p.errors);
  await p.close();
}
// Squad cards, one squad at a time, and time that slows while one is held. It waits for things to happen
// instead of counting on speed, so it can run without a graphics card.
async function cards(fingers) {
  const p = await open(
      fingers ? { width: 844, height: 390 } : { width: 1440, height: 810 },
      fingers,
      1 / 4,
    ),
    E = (s) => p.eval(s),
    who = fingers ? 'cards, fingers:' : 'cards, mouse:',
    is = async (name, expression) => {
      const ok = await p.until(expression, 6000);
      check(
        `${who} ${name}`,
        ok,
        ok ? '' : await E(`[[...game.controls.sel], mine().map(s=>s.order)]`),
      );
    },
    tap = async (q) => {
      if (!fingers) return p.click(q);
      // Both at once: waiting for the page to answer can take longer than a tap may.
      await Promise.all([p.touch('touchStart', [q]), p.touch('touchEnd', [])]);
      await sleep(60);
    },
    slide = async (a, b) => {
      if (!fingers) return p.drag(a, b);
      await p.touch('touchStart', [a]);
      for (let i = 1; i <= 6; i++)
        await p.touch('touchMove', [
          [a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6],
        ]);
      await p.touch('touchEnd', []);
      await sleep(60);
    },
    // Where the card lies in the hand, near the bottom edge of the screen.
    card = async (i) => {
      await p.until(
        `[...document.querySelectorAll('.squad')].every(c=>!c.getAnimations().length)`,
        5000,
      );
      return E(
        `(()=>{const r=document.querySelector('[data-squad="'+mine()[${i}].id+'"]').getBoundingClientRect();return [r.left+r.width/2,innerHeight-20]})()`,
      );
    },
    // The other way to choose, only for fingers: stay on it until the cards are up; a mouse clicks.
    hold = async (i) => {
      const q = await card(i);
      await p.touch('touchStart', [q]);
      await p.until('game.hud.squads.up', 3000);
      await sleep(250);
      await p.touch('touchEnd', []);
      await sleep(60);
    },
    pick = async (i) => tap(await card(i)),
    // In the hand, but beside the cards.
    beside = () =>
      E(
        `(()=>{const r=document.querySelector('#roster').getBoundingClientRect();return [r.right-20,innerHeight-20]})()`,
      ),
    sel = (...l) =>
      `[...game.controls.sel].sort().join()===[${l.map((i) => `mine()[${i}].id`)}].join()`,
    // Longer than a double tap, so that the next tap is a tap of its own.
    apart = () => sleep(450);
  await is('one for each squad', `document.querySelectorAll('.squad').length===mine().length`);
  await pick(0);
  await is('a tap on a card selects that squad', sel(0));
  await p.press('KeyF', 'f');
  await is('no key takes them all', sel(0));
  await is('and its card is lit', `document.querySelectorAll('.squad.on').length===1`);
  await apart();
  await pick(1);
  await is('a second card takes its place', sel(1));
  await apart();
  await pick(1);
  await is('a tap on a lit card lets go', 'game.controls.sel.size===0');
  await apart();
  await pick(1);
  const x = await E('game.cam.want.x');
  await slide([600, 150], [480, 150]);
  await is('dragging the ground slides the view', `game.cam.want.x>${x}+1`);
  await is('and changes nothing about who is selected', sel(1));
  check(`${who} nor does it send anybody`, !(await E('mine().some(s=>s.order)')));
  await E(look(fingers));
  await p.until(`Math.abs(game.cam.now.x+10)<.01`, 5000);
  await sleep(400);
  await tap(await E('fig(0)'));
  await is('a tap on a squad on the board takes its place too', sel(0));
  await apart();
  const to = await E('at(-6,4)');
  fingers ? await tap(to) : await p.click(to, 'right');
  await is(
    'then the ground sends it, and only it',
    `mine()[0].order?.kind==='go' && !mine()[1].order`,
  );
  await is('and it stays selected', sel(0));
  check(`${who} to that hex`, await E(`same(mine()[0].order,{x:-6,z:4})`));
  await apart();
  await E(fresh);
  await pick(0);
  await apart();
  await tap(await beside());
  await is('a tap in the hand lets go', 'game.controls.sel.size===0');
  check(`${who} without sending anybody`, !(await E('mine().some(s=>s.order)')));
  if (fingers) {
    await hold(0);
    await is('holding a card and letting go selects it too', sel(0));
    await tap(
      await E(
        `(()=>{const r=document.querySelector('#clear').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
      ),
    );
    await is('the cross at the end lets go', 'game.controls.sel.size===0');
    // Twelve squads: the cards lie on top of each other, and a tap still gets the one that shows.
    await E(
      `void (window.extra=[...'0123456789'].map((_, i) => W().spawn(0,'shot',-12+i,-3,1).id))`,
    );
    await is('twelve cards', `document.querySelectorAll('.squad').length===12`);
    await card(5); // waits until they lie still
    const [l, r] = await E(
      `(()=>{const at=(i)=>document.querySelector('[data-squad="'+mine()[i].id+'"]').getBoundingClientRect().left;return [at(5),at(6)]})()`,
    );
    for (const x of [l + 4, r - 4]) {
      await tap([x, 370]);
      await is(`a tap ${x === r - 4 ? 'near the end' : 'at the start'} of what shows`, sel(5));
      await tap(await beside());
      await is('and beside them there is still room to let go', 'game.controls.sel.size===0');
      await apart();
    }
    await E(
      `W().squads=W().squads.filter(s=>!extra.includes(s.id));extra.forEach(i=>W().byId.delete(i))`,
    );
    await is('two again', `document.querySelectorAll('.squad').length===2`);
    const [a, b] = [await card(0), await card(1)];
    await p.touch('touchStart', [a]);
    await is('a finger down brings the cards up', 'game.hud.squads.focus===mine()[0].id');
    await p.touch('touchMove', [b]);
    await is('sliding magnifies the next one', 'game.hud.squads.focus===mine()[1].id');
    await p.touch('touchMove', [[b[0], 120]]);
    await is('sliding out puts them down', '!game.hud.squads.up && !game.hud.squads.focus');
    await p.touch('touchEnd', []);
    await sleep(100);
    check(`${who} and chooses nobody`, (await E('game.controls.sel.size')) === 0);
    await p.touch('touchStart', [a]);
    await p.touch('touchMove', [[b[0], 120]]);
    await p.touch('touchMove', [b]);
    await is('back in, they come up again', 'game.hud.squads.focus===mine()[1].id');
    await p.touch('touchEnd', []);
    await is('letting go chooses that one', sel(1));
    await is('and the cards go down', '!game.hud.squads.up');
    await tap(await beside());
  } else {
    await p.hover(await card(1));
    await is('pointing brings the cards up', 'game.hud.squads.focus===mine()[1].id');
    await p.hover([700, 300]);
    await is('and pointing away puts them down', '!game.hud.squads.up');
  }
  await slide([600, 150], [420, 150]);
  await apart();
  {
    const q = await card(0);
    await E(`void (game.cam.want.x = 8)`);
    // Both taps at once: waiting for the page to answer the first can take longer than a double tap may.
    await Promise.all(
      [1, 2].flatMap((clickCount) =>
        fingers
          ? [p.touch('touchStart', [q]), p.touch('touchEnd', [])]
          : ['mousePressed', 'mouseReleased'].map((type) =>
              p.send('Input.dispatchMouseEvent', {
                type,
                x: q[0],
                y: q[1],
                button: 'left',
                clickCount,
              }),
            ),
      ),
    );
    await is('a double tap on a card goes there', `Math.abs(game.cam.want.x-mine()[0].x)<1.5`);
    await is('and selects it', sel(0));
  }
  await E(`game.controls.sel.clear();${look(fingers)}`);
  await sleep(500);
  // Slow only while a squad is held.
  await E(`void game.controls.sel.add(mine()[0].id)`);
  await sleep(500);
  check(`${who} a selected squad doesn't slow time`, (await E('game.tempo.factor')) === 1);
  const down = (q) =>
      fingers
        ? p.touch('touchStart', [q])
        : p.send('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: q[0],
            y: q[1],
            button: 'left',
            buttons: 1,
            clickCount: 1,
          }),
    up = (q) =>
      fingers
        ? p.touch('touchEnd', [])
        : p.send('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: q[0],
            y: q[1],
            button: 'left',
            clickCount: 1,
          });
  for (const [what, q] of [
    ['a squad', await E('fig(1)')],
    ['its card', await card(1)],
  ]) {
    await down(q);
    await is(`holding ${what} slows time`, `game.tempo.slow && game.tempo.factor===.1`);
    await up(q);
    await is('and letting go brings it back', `!game.tempo.slow && game.tempo.factor===1`);
    await apart();
  }
  const bare = [600, 150];
  await down(bare);
  await sleep(700);
  check(`${who} holding the ground doesn't`, !(await E('game.tempo.slow')));
  await up(bare);
  await E(fresh);
  await apart();
  await slide(await E('fig(1)'), await E('at(-7,3)'));
  await is(
    'dragging your own squad still moves it',
    `mine()[1].order?.kind==='go' && !mine()[0].order`,
  );
  writeFileSync(`.shots/h-cards-${fingers ? 'phone' : 'mouse'}.jpg`, await p.shot('jpeg', 88));
  check(`${who} no errors in the console`, !p.errors.length, p.errors);
  await p.close();
}
// A phone held upright, with the game on its side in a frame. The fingers are real, so this shows that they land where they should.
async function sideways() {
  const size = { width: 390, height: 844 },
    p = await launch(size),
    who = 'sideways:',
    I = 'frames[0].game',
    is = async (name, expression) => check(`${who} ${name}`, await p.until(expression, 8000));
  p.errors = [];
  p.onlog = (t, s) => {
    if (/EXCEPTION|error|ERR/i.test(t) && !/favicon|fonts/.test(s)) p.errors.push(s.slice(0, 300));
  };
  await p.send('Emulation.setDeviceMetricsOverride', {
    ...size,
    deviceScaleFactor: 1 / 4,
    mobile: true,
  });
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.goto(`http://localhost:${port}/`);
  if (!(await p.until('window.frames[0]?.ready===true', 40000))) throw new Error('did not load');
  await is(
    'the game is wider than high',
    'frames[0].innerWidth===844 && frames[0].innerHeight===390',
  );
  await p.eval(`${I}.start({seed:27,foe:0,side:0}); ${I}.minds=[]; ${I}.stage.hurry();`);
  await p.until(`${I}.playing`, 15000);
  await p.eval(`clearTimeout(${I}.arriving); ${I}.cam.go({x:-10,z:4,yaw:0,dist:26},true)`);
  await sleep(500);
  // From a place in the game to the place on the glass: a quarter turn clockwise.
  const glass = ([x, y]) => [390 - y, x],
    tap = async (q) => {
      await p.touch('touchStart', [glass(q)]);
      await p.touch('touchEnd', []);
      await sleep(500);
    };
  p.touch = (type, pts) =>
    p.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
    });
  const fig = await p.eval(
    `(()=>{const g=${I},f=g.world.mine(0)[0].figs[5];return g.cam.screen(f.x,.35+g.world.board.height(f.x,f.z),f.z,844,390).slice(0,2)})()`,
  );
  await p.eval(
    `frames[0].addEventListener('pointerdown', (e) => (window.landed = [e.clientX, e.clientY]), true)`,
  );
  await tap(fig);
  await is(
    'a finger lands where it should',
    `Math.hypot(landed[0]-${fig[0]},landed[1]-${fig[1]})<1`,
  );
  // Two squads stand close together here, so it may be either.
  await is('a tap on a squad selects it', `${I}.controls.sel.size===1`);
  const x = await p.eval(`${I}.cam.want.x`);
  await p.touch('touchStart', [glass([600, 150])]);
  for (let i = 1; i <= 6; i++) await p.touch('touchMove', [glass([600 - i * 20, 150])]);
  await p.touch('touchEnd', []);
  await is('dragging along the game slides it that way', `${I}.cam.want.x>${x}+1`);
  check(
    `${who} no spells on the table`,
    !(await p.eval(`frames[0].document.querySelector('#spells').checkVisibility()`)),
  );
  // What Safari's own bars leave of an iPhone, and of a small one.
  for (const [width, height] of [
    [393, 708],
    [340, 553],
  ]) {
    const phone = `${height} by ${width}`,
      show = async (what, js) => {
        await p.eval(js);
        await sleep(200);
        const [need, have] = await p.eval(
          `(()=>{const d=frames[0].document,e=[...d.querySelectorAll('.sheet')].find(e=>e.checkVisibility())??d.querySelector('#title');return [e.scrollHeight,e.clientHeight]})()`,
        );
        return [what, need, have];
      };
    await p.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1 / 4,
      mobile: true,
    });
    await is(`${phone}: the game takes that size`, `frames[0].innerWidth===${height}`);
    await show('', `${I}.title()`);
    for (const panel of ['home', 'setup']) {
      const [, need, have] = await show(panel, `${I}.menus.panel('${panel}')`);
      check(`${who} ${phone}: ${panel} fits`, need <= have, [need, have]);
    }
    // The board number, without the phone's own keyboard.
    const press = async (q) => {
      const [x, y] = await p.eval(
        `(()=>{const r=frames[0].document.querySelector('${q}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`,
      );
      await p.touch('touchStart', [[width - y, x]]);
      await p.touch('touchEnd', []);
      await sleep(150);
    };
    await press('#s-seed');
    await is(`${phone}: the board number opens the number pad`, `${I}.open==='pad'`);
    const [, tall, room] = await show('pad', 'null');
    check(`${who} ${phone}: which fits`, tall <= room, [tall, room]);
    check(
      `${who} ${phone}: and no keyboard comes up`,
      await p.eval(
        `(()=>{const d=frames[0].document;return d.querySelector('#s-seed').readOnly&&d.activeElement?.tagName!=='INPUT'})()`,
      ),
    );
    for (const n of [4, 2]) await press(`.digits button:nth-child(${n})`);
    await press('#d-pad .main');
    await is(
      `${phone}: and takes the number`,
      `!${I}.open && frames[0].document.querySelector('#s-seed').value==='42'`,
    );
    // The same with real keys, which some tablets have. Nothing has the keyboard but the frame.
    const key = async (key, code, n) => {
      for (const type of ['rawKeyDown', ...(key.length > 1 ? [] : ['char']), 'keyUp'])
        await p.send('Input.dispatchKeyEvent', {
          type,
          key,
          code,
          windowsVirtualKeyCode: n,
          ...(type === 'char' ? { text: key } : {}),
        });
    };
    await press('#s-seed');
    await press('.digits button:nth-child(9)');
    await key('Backspace', 'Backspace', 8);
    await key('2', 'Digit2', 50);
    await key('7', 'Digit7', 55);
    await key('Enter', 'Enter', 13);
    await is(
      `${phone}: a real keyboard works on the pad`,
      `!${I}.open && frames[0].document.querySelector('#s-seed').value==='27'`,
    );
    const [, need, have] = await show('help', `${I}.menus.dialog('help')`),
      drag = async (from, to) => {
        const at = (y) => [[width - y, height / 2]];
        await p.touch('touchStart', at(from));
        for (let i = 1; i <= 6; i++) await p.touch('touchMove', at(from + ((to - from) * i) / 6));
        await p.touch('touchEnd', []);
        await sleep(100);
      },
      end = `(()=>{const e=frames[0].document.querySelector('#d-help');return e.scrollTop+e.clientHeight>=e.scrollHeight-2})()`;
    check(`${who} ${phone}: the help is taller than the screen`, need > have, [need, have]);
    for (let i = 0; i < 6 && !(await p.eval(end)); i++) await drag(width - 60, 60);
    await is(`${phone}: a finger drags it to its end`, end);
    check(`${who} ${phone}: which closes nothing`, (await p.eval(`${I}.open`)) === 'help');
    await p.eval(`${I}.closeDialog()`);
  }
  await p.eval(`${I}.start({seed:27,foe:0,side:0}); ${I}.minds=[]; ${I}.stage.hurry();`);
  await p.until(`${I}.playing`, 15000);
  await p.eval(
    `(()=>{const g=${I},v=g.world.villages[0];v.owner=0;v.hold=1;g.cam.go({x:v.x,z:v.z,yaw:0,dist:22},true);g.hud.openTown(v)})()`,
  );
  await is(
    'every button of the shop can be tapped on the small one',
    `(()=>{const d=frames[0].document,l=[...d.querySelectorAll('#town .pick')];return l.length>2&&l.every(b=>{const r=b.getBoundingClientRect();return b.contains(d.elementFromPoint(r.left+r.width/2,r.bottom-4))})})()`,
  );
  await p.send('Emulation.setDeviceMetricsOverride', {
    width: 844,
    height: 390,
    deviceScaleFactor: 1 / 4,
    mobile: true,
  });
  await is(
    'with the phone on its side, it fills the screen',
    `frames[0].innerWidth===844 && document.querySelector('iframe').style.transform==='none'`,
  );
  check(`${who} and the battle goes on`, await p.eval(`${I}.state==='play'`));
  check(`${who} no errors in the console`, !p.errors.length, p.errors);
  await p.close();
}
const wants = (name) => !only || only === name;
try {
  await Promise.all([
    wants('mouse') && mouse(),
    wants('fingers') && fingers(),
    wants('cards') && cards(false),
    wants('cards') && cards(true),
    wants('sideways') && sideways(),
  ]);
} catch (e) {
  bad++;
  console.log('FAILED', e.message.slice(0, 900));
}
server.kill();
console.log(bad ? `${bad} wrong` : 'all right');
process.exit(bad ? 1 : 0);
