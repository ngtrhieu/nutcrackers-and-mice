// Plays with a real mouse, real keys and real fingers in a headless browser, and checks that each gesture did what it says.
// Few pixels are drawn and every step waits for its result, so it needs no graphics card.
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
const listen = (page) => {
  page.errors = [];
  page.onlog = (t, s) => {
    if (/EXCEPTION|error|ERR/i.test(t) && !/favicon|fonts/.test(s))
      page.errors.push(s.slice(0, 300));
  };
};
const chrome = (size) =>
  launch({ ...size, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// What the checks below ask the page. `mine(n)` is the player's squad number n, `flag(n)` where its flag is on the screen,
// `at(x, z)` where a place on the snow is.
const ASK = `
  var W = () => game.world, mine = (n) => W().mine(game.you)[n];
  var flag = (n) => { const b = game.hud.badges.get(mine(n).id); return [b[0], b[1]]; };
  var at = (x, z) => game.cam.screen(x, 0, z, innerWidth, innerHeight).slice(0, 2);
  var bare = () => {
    const room = (q) => Math.min(...[...game.hud.badges.values()].map((b) => Math.max(Math.abs(q[0] - b[0]), Math.abs(q[1] - b[1]))));
    return [[3, 18], [-3, 18], [6, 18], [3, 16], [-3, 16]].map(([x, z]) => at(x, z))
      .sort((a, b) => room(b) - room(a)).find((q) => q[1] > 70 && !game.controls.under(...q));
  };
  var card = (n) => { const r = document.querySelector('[data-squad="' + mine(n).id + '"]').getBoundingClientRect(); return [r.left + 12, innerHeight - 25]; };
  var on = (n) => game.controls.sel.size === 1 && game.controls.sel.has(mine(n).id);
  var calm = () => { game.controls.letGo(); for (const s of W().mine(game.you)) W().begin(s); };
  var middle = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  var look = () => game.cam.go({ x: 0, z: 22, dist: 27 }, true);
`;

/** A battle against somebody who gives no orders, before its start. */
async function open(size, touch) {
  const p = await chrome(size);
  listen(p);
  await p.send('Emulation.setDeviceMetricsOverride', {
    ...size,
    deviceScaleFactor: 1 / 4,
    mobile: touch,
  });
  if (touch)
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  // As it is inside the frame that turns it: \`sideways\` below checks the frame itself.
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `self.name='sideways'` });
  await p.goto(`http://localhost:${port}/`);
  if (!(await p.until('window.ready===true', 60000))) throw new Error('did not load');
  await p.eval(
    `${ASK} game.start({ side: 0, seed: 27 }); game.minds = []; game.gfx.dofOn = false; look();`,
  );
  await p.until(
    'game.playing && game.hud.badges.size > 5 && document.querySelector(".squad") && getComputedStyle(document.querySelector("#veil")).visibility === "hidden"',
  );
  const E = (s) => p.eval(s),
    who = touch ? 'finger:' : 'mouse:',
    M = (type, [x, y], o = {}) =>
      p.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: o.button ?? 'none',
        buttons: { left: 1, right: 2 }[o.button] ?? 0,
        clickCount: 1,
      }),
    T = (type, pts) =>
      p.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
      }),
    left = { button: 'left' },
    down = async (q) => {
      if (touch) return T('touchStart', [q]);
      await M('mouseMoved', q);
      await M('mousePressed', q, left);
    },
    to = (q) => (touch ? T('touchMove', [q]) : M('mouseMoved', q, left)),
    up = (q) => (touch ? T('touchEnd', []) : M('mouseReleased', q, left)),
    /** Through all these places, without letting go. */
    drag = async (...way) => {
      await down(way[0]);
      for (let i = 1; i < way.length; i++)
        for (let k = 1; k <= 6; k++)
          await to([0, 1].map((j) => way[i - 1][j] + ((way[i][j] - way[i - 1][j]) * k) / 6));
    };
  return {
    p,
    E,
    who,
    M,
    T,
    down,
    to,
    up,
    drag,
    tap: async (q) => {
      await down(q);
      await up(q);
    },
    is: async (name, expression) =>
      check(`${who} ${name}`, await p.until(expression, 12000), await E(expression)),
    done: async (shot) => {
      writeFileSync(`.shots/${shot}.jpg`, await p.shot('jpeg', 88));
      check(`${who} no errors in the console`, !p.errors.length, p.errors);
      await p.close();
    },
  };
}

/** Everything done to squads, by a mouse or by a finger. */
async function battle(touch) {
  const { p, E, who, M, T, down, to, up, drag, tap, is, done } = await open(
      touch ? { width: 708, height: 393 } : { width: 1440, height: 810 },
      touch,
    ),
    rest = async () => {
      await E('calm(); look()');
      await p.until(
        'Math.abs(game.cam.now.z - 22) < .1 && game.tempo.factor === 1 && W().mine(0).every((s) => s.into === null)',
      );
      await sleep(500); // so that no two taps make a double one
    };

  // Before the start.
  await is(
    'theirs is hidden',
    '[...game.hud.badges.keys()].every((id) => W().byId.get(id).side === 0)',
  );
  const from = await E('mine(2).cell');
  await drag(await E('flag(2)'), await E('at(-4, 24)'));
  await up(await E('at(-4, 24)'));
  await is('a squad can be placed', `mine(2).cell !== ${from} && !mine(2).order`);
  await tap(await E('flag(1)'));
  await is('a tap on a flag chooses that squad', 'on(1)');
  const button = (q) =>
    E(
      `(() => { const r = document.querySelector('${q}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
    );
  await p.until(`document.querySelector('#pad').checkVisibility()`);
  /** Holds a button at the right edge and swipes. */
  const swipe = async (q, dx, dy) => {
    const c = await button(q),
      end = [c[0] + dx, c[1] + dy];
    await drag(c, end);
    return end;
  };
  await up(await swipe('#p-form', -60, 0));
  await is(
    'it can be put in a line, at once',
    `mine(1).form === 'line' && mine(1).cells.length === 2`,
  );
  await tap(await button('#b-start'));
  await is('Start starts it', 'W().started && W().time > 0');
  await is('and theirs is in sight', 'game.stage.troops.by.size === 24');

  // Orders.
  await rest();
  await drag(await E('flag(3)'), await E('at(0, 17)'));
  await is('a dragged squad shows where it would go', 'game.stage.aim?.plan && on(3)');
  await is('its flag flies above the finger', `game.controls.carried.does === 'go'`);
  await is('and time runs slowly', 'game.tempo.slow && game.tempo.factor === .1');
  await up(await E('at(0, 17)'));
  await is('letting go sends it', `mine(3).order?.kind === 'go' && !mine(2).order`);
  await is('and time runs on', '!game.tempo.slow && game.tempo.factor === 1');
  await rest();
  const bend = [await E('flag(3)'), await E('at(0, 16)'), await E('at(6, 16)')];
  await drag(...bend);
  await up(bend[2]);
  await is(
    'the hook at the end of a drag turns it',
    'mine(3).order?.dir === 1 || mine(3).order?.dir === 2',
  );
  await rest();
  // One of theirs is put within reach.
  await E(
    '(() => { const w = W(), f = w.mine(1)[1]; w.place(f, w.spot(f, mine(3).cell - 49 * 4, 0), 0); })()',
  );
  await p.until(
    '(() => { const b = game.hud.badges.get(W().mine(1)[1].id); return b && b[1] > 60; })()',
  );
  const foe =
    '(() => { const b = game.hud.badges.get(W().mine(1)[1].id); return [b[0], b[1]]; })()';
  await drag(await E('flag(3)'), await E(foe));
  await is('over an enemy the flag turns red', `game.controls.carried.does === 'attack'`);
  await up(await E(foe));
  await is('and letting go attacks', `mine(3).order?.kind === 'attack'`);
  // The same one, too near for a cannon.
  await rest();
  await E(
    `var G = W().mine(0).findIndex((s) => s.u.shoots?.least), gun = mine(G), foe = W().mine(1)[1], stood = foe.cells;
    W().place(foe, W().spot(foe, gun.cell - 49 * 3, 0), 0); game.cam.go({ x: gun.x, z: gun.z }, true);`,
  );
  await p.until('Math.abs(game.hud.badges.get(foe.id)?.[0] - flag(G)[0]) < 120');
  await drag(await E('flag(G)'), await E(foe));
  await is('a cannon aims at an enemy too near for it', 'game.stage.aim?.target === foe.id');
  await up(await E(foe));
  await is(
    'and turns round to get away from it first',
    'gun.path.length > 0 && Math.abs(gun.want - 3) > 1',
  );
  // Back again, or it would start fights here and nobody could turn or change formation.
  await E(
    'W().begin(gun); W().place(foe, stood, 0); for (const s of W().squads) { s.foe = 0; s.by.clear(); }',
  );
  await rest();
  await tap(await E('flag(3)'));
  await is('a tap chooses', 'on(3)');
  await sleep(500);
  const there = await E('at(-3, 18)');
  if (touch) await tap(there);
  else {
    await M('mouseMoved', there);
    await M('mousePressed', there, { button: 'right' });
    await M('mouseReleased', there, { button: 'right' });
  }
  await is('then the snow sends it', `mine(3).order?.kind === 'go' && on(3)`);

  // The buttons at the right edge.
  await rest();
  await tap(await E('flag(2)'));
  await p.until(`on(2) && document.querySelector('#pad').checkVisibility()`);
  await sleep(500);
  const form = await E('mine(2).next'),
    // The arrow on the button points on the screen the way the squad will look.
    points = (way) =>
      `Math.abs(parseFloat(document.querySelector('#p-face').style.getPropertyValue('--turn')) - ${way}) < .8`;
  let end = await swipe('#p-face', -45, 0);
  await is('holding a button slows time', 'game.tempo.slow && game.tempo.factor === .1');
  await is('and says on the left what it is', `document.querySelector('#about').checkVisibility()`);
  await up(end);
  await is('a swipe to the left turns the squad that way', points(-Math.PI / 2));
  await is('and nothing stays open', `!document.querySelector('#about').checkVisibility()`);
  await up(await swipe('#p-face', 0, -45));
  await is('and one upwards away from you', points(0));
  end = await button('#p-form');
  await down(end);
  await is(
    'a held button opens three formations',
    `document.querySelectorAll('#choices .slice').length === 3`,
  );
  await up(end);
  await is(
    'letting go without a swipe changes nothing',
    `!game.hud.pad.held && mine(2).next === '${form}'`,
  );
  const gap = await E(
    `(() => { const r = document.querySelector('#p-form').getBoundingClientRect(); return [r.left - 4, r.bottom + 3]; })()`,
  );
  await tap(gap);
  await tap([gap[0], gap[1] - 60]);
  await sleep(300);
  check(
    `${who} a touch beside a button sends nobody`,
    !(await E('mine(2).order')) && (await E('on(2)')),
  );

  // The view.
  await rest();
  const x = await E('game.cam.want.x'),
    // Snow with no squad near it: where they have walked to by now depends on how fast this computer is.
    bare = await E('bare()');
  await drag(bare, [bare[0] - 120, bare[1]]);
  check(
    `${who} holding the snow doesn't slow time`,
    !(await E('game.tempo.slow')),
    await E('game.controls.press?.hit?.type ?? null'),
  );
  await up([bare[0] - 120, bare[1]]);
  await is('dragging the snow slides the view', `game.cam.want.x > ${x} + 1`);
  if (touch) {
    const [cx, cy] = [354, 150];
    await T('touchStart', [[cx - 40, cy]]);
    await T('touchStart', [
      [cx - 40, cy],
      [cx + 40, cy],
    ]);
    for (let k = 1; k <= 6; k++)
      await T('touchMove', [
        [cx - 40 - k * 10, cy - k],
        [cx + 40 + k * 10, cy + k],
      ]);
    await T('touchEnd', []);
    await is('two fingers zoom', 'game.cam.want.dist < 24');
    check('and don’t turn the view by accident', await E('!game.cam.want.own'));
    await T('touchStart', [[cx - 150, cy]]);
    await T('touchStart', [
      [cx - 150, cy],
      [cx + 150, cy],
    ]);
    for (let k = 1; k <= 6; k++)
      await T('touchMove', [
        [cx - 150 + k * 23, cy],
        [cx + 150 - k * 23, cy],
      ]);
    await T('touchEnd', []);
    await is('and out again, up to an end', 'game.cam.want.dist === game.cam.furthest');
    await is('from where the view is straight', 'Math.abs(game.cam.turn(game.cam.now)) < .02');
    await is('and time runs slowly', 'game.tempo.slow && game.tempo.factor === .1');
    await is('which the edges show as in a hold', 'game.loop.trance > .95');
    // A quarter of a turn, clockwise.
    const round = (k) =>
      [0, Math.PI].map((a) => [
        cx + 90 * Math.cos(a + (k * Math.PI) / 24),
        cy + 90 * Math.sin(a + (k * Math.PI) / 24),
      ]);
    await T('touchStart', [round(0)[0]]);
    await T('touchStart', round(0));
    for (let k = 1; k <= 12; k++) await T('touchMove', round(k));
    await T('touchEnd', []);
    await is(
      'two fingers turn the view',
      'Math.abs(game.cam.turn(game.cam.now) - Math.PI / 2 + .17) < .03',
    );
    check(`${who} at the same distance`, await E('game.cam.want.dist > game.cam.furthest * .98'));
    await tap(await E('middle("#north")'));
    await is(
      'and the needle turns it back',
      '!game.cam.want.own && Math.abs(game.cam.turn(game.cam.now)) < .02',
    );
    // Held, the needle is a joystick.
    const [nx, ny] = await E('middle("#north")'),
      flat = await E('game.cam.pitch(game.cam.now)');
    await down([nx, ny]);
    await to([nx + 40, ny + 3]);
    await is('pushed to the right it turns the view', 'game.cam.turn(game.cam.now) < -.4');
    check(`${who} and only that`, await E('game.cam.want.tilt === 0'));
    await to([nx, ny - 40]);
    await is('pushed up it tilts the view', `game.cam.pitch(game.cam.now) < ${flat} - .2`);
    await up([nx, ny - 40]);
    await is('let go it stops', '!game.hud.compass.hold');
    check(`${who} and nobody was sent`, !(await E('W().mine(0).some((s) => s.order)')));
    // Every way as fast as the opposite one, though the edge of the screen is near.
    const push = [];
    for (const [dx, dy] of [
      [-38, 0],
      [38, 0],
      [0, -38],
      [0, 38],
    ]) {
      await down([nx - 12, ny]);
      await to([nx - 12 + dx, ny + dy]);
      push.push(await E('Math.hypot(...game.hud.compass.hold.push).toFixed(2)'));
      await up([nx - 12 + dx, ny + dy]);
    }
    check(`${who} no way is slower than another: ${push}`, new Set(push).size === 1);
    await tap([nx, ny]);
    await is(
      'a tap puts everything back',
      `Math.abs(game.cam.turn(game.cam.now)) < .02 && Math.abs(game.cam.pitch(game.cam.now) - ${flat}) < .02`,
    );
    // The small map takes the view along, and time slows.
    const [mx, my] = await E('middle("#map")'),
      wide = await E('document.querySelector("#map").clientWidth'),
      far = (wide * 1.5) / 4;
    check(
      `${who} the compass listens as wide as a finger, and leaves the small map to itself`,
      await E(`(() => {
        const box = (q) => document.querySelector(q).getBoundingClientRect(),
          [r, n] = [box('#map'), box('#north')],
          hit = (x, y) => document.elementFromPoint(x, y)?.closest('#map, #north')?.id,
          [x, y] = [n.left + n.width / 2, n.top + n.height / 2],
          wide = (dx, dy) => {
            let k = 0;
            for (let d = -60; d <= 60; d++) if (hit(x + d * dx, y + d * dy) === 'north') k++;
            return k;
          };
        return wide(1, 0) >= 48 && wide(0, 1) >= 48 &&
          [0.04, 0.5, 0.7, 0.96].every((a) =>
            [0.04, 0.5, 0.7, 0.96].every((b) =>
              (a > 0.9 && b > 0.6) || (a > 0.6 && b > 0.9) || hit(r.left + r.width * a, r.top + r.height * b) === 'map'));
      })()`),
    );
    await E('look()');
    const was = await E('({ x: game.cam.want.x, z: game.cam.want.z })');
    await down([mx, my]);
    await is('the small map is held', 'game.hud.map.held');
    check(
      `${who} and the view stays where it was`,
      await E(`game.cam.want.x === ${was.x} && game.cam.want.z === ${was.z}`),
      [was, await E('({ x: game.cam.want.x, z: game.cam.want.z })')],
    );
    await to([mx + far, my]);
    await is(
      'and the view goes as far as the finger',
      `Math.abs((game.cam.want.x - ${was.x}) / 21 - 1) < .1 && Math.abs(game.cam.want.z - ${was.z}) < 2`,
    );
    await is(
      'and is bigger while it is held',
      `document.querySelector('#map').getBoundingClientRect().width > ${wide} * 1.45`,
    );
    await is('while time runs slowly', 'game.tempo.slow && game.tempo.factor === .1');
    await to([mx + far * 5, my]);
    await is('it ends at the edge of the board', 'game.cam.want.x > 41');
    await to([mx + far * 4, my]);
    await is('and comes back as soon as the finger does', 'Math.abs(game.cam.want.x - 21) < 3');
    await up([mx + far * 4, my]);
    await is('until it is let go', '!game.tempo.slow && !game.hud.map.held');
    await is(
      'and small again',
      `document.querySelector('#map').getBoundingClientRect().width < ${wide} * 1.02`,
    );
    // Quick, however slow the page is: both are sent before it answers.
    await Promise.all([down([mx, my]), up([mx, my])]);
    await is('a tap on it goes there', 'Math.hypot(game.cam.want.x, game.cam.want.z) < 2');
    await E('look()');
    check(`${who} and nobody was sent there`, !(await E('W().mine(0).some((s) => s.order)')));
    await E('look()');
  } else {
    await p.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: 700,
      y: 300,
      deltaX: 0,
      deltaY: -300,
    });
    await is('the wheel zooms', 'game.cam.want.dist < 24');
    const was = await E('game.cam.turn(game.cam.now)'),
      right = { button: 'right' };
    await M('mousePressed', bare, right);
    for (let k = 1; k <= 6; k++) await M('mouseMoved', [bare[0] + k * 30, bare[1]], right);
    await M('mouseReleased', [bare[0] + 180, bare[1]], right);
    await is('the right button turns the view', `game.cam.turn(game.cam.now) < ${was} - .3`);
    check(`${who} and sends nobody`, !(await E('W().mine(0).some((s) => s.order)')));
    await tap(await E('middle("#north")'));
    await is(
      'the needle turns it back',
      '!game.cam.want.own && Math.abs(game.cam.now.yaw) < .02 && game.cam.now.own < .02',
    );
  }

  // The cards.
  await rest();
  await tap(await E('card(5)'));
  await is('a tap on a card chooses the squad', 'on(5)');
  await sleep(500);
  const free = await E(
    `(() => { const r = document.querySelector('#roster').getBoundingClientRect(); return [r.right - 14, r.bottom - 25]; })()`,
  );
  await tap(free);
  await is('a tap beside them lets go', 'game.controls.sel.size === 0');
  check(`${who} without sending anybody`, !(await E('W().mine(0).some((s) => s.order)')));
  if (touch) {
    const [a, b] = [await E('card(1)'), await E('card(4)')];
    await down(a);
    await is('a finger that stays brings them up', 'game.hud.squads.focus === mine(1).id');
    await is('and time runs slowly', 'game.tempo.slow');
    await to(b);
    await is(
      'sliding magnifies another',
      'game.hud.squads.focus !== mine(1).id && game.hud.squads.focus',
    );
    await to([b[0], 100]);
    await is('sliding out puts them down', '!game.hud.squads.up');
    await to(b);
    await p.until('game.hud.squads.focus');
    const id = await E('game.hud.squads.focus');
    await up(b);
    await is('letting go chooses that one', `game.controls.sel.has(${id})`);
  } else {
    await M('mouseMoved', [700, 300]);
    await p.until('!game.hud.squads.up');
    await sleep(400); // they slide
    await M('mouseMoved', await E('card(1)'));
    await is('pointing brings them up', 'game.hud.squads.focus === mine(1).id');
    await M('mouseMoved', [700, 300]);
    await is('and pointing away puts them down', '!game.hud.squads.up');
  }

  // Formations and riders.
  await rest();
  await tap(await E('card(0)'));
  await is(
    'riders have a switch more',
    `on(0) && document.querySelector('#p-skill').checkVisibility()`,
  );
  await up(await swipe('#p-skill', -50, 30));
  await is('which turns off', 'mine(0).cycle === false');
  await up(await swipe('#p-form', -30, 45));
  await is(
    'changing formation takes a while',
    `mine(0).next === 'scattered' && mine(0).forming > W().time`,
  );
  await is('but it gets there', `mine(0).form === 'scattered' && mine(0).cells.length === 3`);

  if (!touch) await keys(p, E, is);
  await done(`h-${touch ? 'phone' : 'mouse'}`);
}

async function keys(p, E, is) {
  const press = async (code, key = '') => {
    const n = { Space: 32, Escape: 27, Tab: 9 }[code] ?? key.toUpperCase().charCodeAt(0);
    for (const type of ['rawKeyDown', 'keyUp'])
      await p.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: n });
  };
  await E('calm()');
  await press('Digit3', '3');
  await is('3 chooses the third', 'on(2)');
  await press('Tab', 'Tab');
  await is('Tab the next', 'on(3)');
  await press('Digit2', '2');
  await press('KeyZ', 'z');
  await is('Z puts it back together', `mine(1).next === 'compact'`);
  await press('Escape', 'Escape');
  await is('Escape lets go', 'game.controls.sel.size === 0');
  await press('Space', ' ');
  await is('Space stops the clock', 'game.paused');
  await press('Space', ' ');
  await is('and starts it', '!game.paused');
  await press('Escape', 'Escape');
  await is('Escape opens the menu', `game.open === 'menu'`);
  await press('Escape', 'Escape');
  await is('and closes it', '!game.open');
}

// A phone held upright, with the game on its side in a frame. The fingers are real, so this shows that they land where they should.
async function sideways() {
  const p = await chrome({ width: 393, height: 708 }),
    who = 'sideways:',
    I = 'frames[0].game',
    is = async (name, expression) => check(`${who} ${name}`, await p.until(expression, 12000));
  listen(p);
  const size = (width, height) =>
    p.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1 / 4,
      mobile: true,
    });
  await size(393, 708);
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.goto(`http://localhost:${port}/`);
  if (!(await p.until('window.frames[0]?.ready===true', 60000))) throw new Error('did not load');
  const T = (type, pts) =>
      p.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
      }),
    middle = (q) =>
      p.eval(
        `(() => { const r = frames[0].document.querySelector('${q}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
      );
  // What Safari's own bars leave of an iPhone, and of a small one.
  for (const [width, height] of [
    [393, 708],
    [340, 553],
  ]) {
    const phone = `${height} by ${width}:`,
      // From a place in the game to the place on the glass: a quarter turn clockwise.
      glass = ([x, y]) => [width - y, x],
      tap = async (q) => {
        await T('touchStart', [glass(q)]);
        await T('touchEnd', []);
      },
      drag = async (a, b) => {
        await T('touchStart', [glass(a)]);
        for (let i = 1; i <= 6; i++)
          await T('touchMove', [glass([0, 1].map((k) => a[k] + ((b[k] - a[k]) * i) / 6))]);
        await T('touchEnd', []);
      },
      tall = (q) =>
        p.eval(
          `(() => { const e = frames[0].document.querySelector('${q}'); return [e.scrollHeight, e.clientHeight]; })()`,
        );
    await size(width, height);
    await is(`${phone} the game is wider than high`, `frames[0].innerWidth===${height}`);
    await p.eval(`${I}.title()`);
    const [need, have] = await tall('#title');
    check(`${who} ${phone} the title fits`, need <= have, [need, have]);
    await tap(await middle('#s-sides button:nth-child(2)'));
    await is(`${phone} a tap on a side starts its battle`, `${I}.state==='play' && ${I}.you===1`);
    const still = `Math.abs(${I}.cam.now.z-${I}.cam.want.z)<.02 && Math.abs(${I}.cam.now.dist-${I}.cam.want.dist)<.02`;
    await p.until(`${I}.hud.badges.size>5 && ${still}`, 20000);
    // Nothing to tap may lie under something else.
    for (const q of ['#b-start', '#b-sound', '#b-menu'])
      await is(
        `${phone} ${q} can be reached`,
        `(()=>{const d=frames[0].document,b=d.querySelector('${q}'),r=b.getBoundingClientRect();return r.left>=0&&r.right<=${height}&&b.contains(d.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()`,
      );
    await tap(await middle('#b-start'));
    await is(`${phone} Start starts it`, `${I}.world.started`);
    await p.until(still, 20000); // the view glides to the squads, and their flags with it
    const flag = await p.eval(
      `(()=>{const g=${I},b=g.hud.badges.get(g.world.mine(1)[3].id);return [b[0],b[1]]})()`,
    );
    await tap(flag);
    await is(
      `${phone} a finger lands where it should`,
      `${I}.controls.sel.has(${I}.world.mine(1)[3].id)`,
    );
    // The end of a battle is taller than the smallest screen.
    await p.eval(`${I}.closeDialog(); ${I}.world.over={winner:1,why:'broken'}`);
    await is(`${phone} the end of a battle is shown`, `${I}.open==='over'`);
    const end = `(()=>{const e=frames[0].document.querySelector('#d-over');return e.scrollTop+e.clientHeight>=e.scrollHeight-2})()`;
    for (let i = 0; i < 8 && !(await p.eval(end)); i++) {
      await drag([height / 2, width - 60], [height / 2, 50]);
      await sleep(150);
    }
    await is(`${phone} all of it can be reached`, end);
    check(
      `${who} ${phone} and dragging it chooses nothing`,
      (await p.eval(`${I}.open`)) === 'over',
    );
    await tap(await middle('#o-again'));
    await is(`${phone} its button starts another`, `!${I}.world.over && !${I}.open`);
  }
  await size(708, 393);
  await is(
    'with the phone on its side, it fills the screen',
    `frames[0].innerWidth===708 && document.querySelector('iframe').style.transform==='none'`,
  );
  check(`${who} and the battle goes on`, await p.eval(`${I}.state==='play'`));
  check(`${who} no errors in the console`, !p.errors.length, p.errors);
  await p.close();
}

const ALL = { mouse: () => battle(false), fingers: () => battle(true), sideways },
  jobs = only ? [only] : Object.keys(ALL);
if (only && !ALL[only]) {
  console.error(`There is no '${only}'. Choose one of: ${Object.keys(ALL).join(', ')}.`);
  bad++;
} else
  for (const r of await Promise.allSettled(jobs.map((k) => ALL[k]())))
    if (r.status === 'rejected') {
      bad++;
      console.log('FAILED', String(r.reason?.stack ?? r.reason).slice(0, 900));
    }
server.kill();
console.log(bad ? `${bad} wrong` : 'all right');
process.exit(bad ? 1 : 0);
