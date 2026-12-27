// Follows a shared link from one player to the next: finish a quick battle, copy its link, open it as somebody else, and
// check that it is the same battle. Then the same with a link from the past, whose battle is written down below.
import { check, click, deal, page, site, step, titleShows, typeBoard, until } from './browser.mjs';

// A link like the ones people have already been sent, and the battle it has always opened. If this no longer matches, the
// game has broken their links: mend the game, not this list.
// Tiles, row by row: . snow, f forest, h hill, o pond, ^ mountain, 1 and 2 villages by grade, T and M the toys' and mice's castles.
const OLD = {
  link: '?board=27&foe=1&side=0',
  battle: {
    board: 27,
    you: 'toys',
    foe: 'uncle',
    tiles: 'hff1f.h. h^1..hfM. .f..of.. ^1..2..1^ ..fo..f. .Tfh..1^h .h.f1ffh',
    turns: '45130021 231151241 01411203 132411524 03544143 405424105 45331421',
  },
};

// What makes a battle this battle and no other, read from the running game.
const battle = () =>
  page.eval(`(() => {
    const { world, minds, you } = game, { tiles, castles } = world.board,
      LETTERS = { field: '.', forest: 'f', hill: 'h', pond: 'o', peak: '^' },
      letter = (t) => t === castles[0] ? 'T' : t === castles[1] ? 'M' : t.kind === 'village' ? t.grade : (LETTERS[t.kind] ?? '?'),
      rows = (show) => {
        const out = [];
        for (const t of tiles) out[t.row] = (out[t.row] ?? '') + show(t);
        return out.join(' ');
      };
    return {
      board: world.seed,
      you: ['toys', 'mice'][you],
      foe: minds.length === 1 && minds[0].side === 1 - you ? minds[0].L.key : 'nobody across the table',
      tiles: rows(letter),
      turns: rows((t) => t.turn),
    };
  })()`);

const NAMES = {
  board: 'board number',
  you: 'side you play',
  foe: 'opponent',
  tiles: 'tiles on the board',
  turns: 'way the tiles are turned',
};
function same(got, want) {
  const wrong = Object.keys(want).filter((k) => got[k] !== want[k]);
  if (wrong.length)
    throw new Error(
      `this is not the same battle.${wrong.map((k) => `\n        The ${NAMES[k]} should be ${want[k]}\n        but the game has ${got[k]}`).join('')}`,
    );
}

// Opens a link in a browser that has never seen the game, or whose player last chose something else.
async function openLink(url, save = null) {
  await page.goto('about:blank');
  await page.send('Storage.clearDataForOrigin', {
    origin: new URL(site).origin,
    storageTypes: 'all',
  });
  const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: save ? `localStorage.setItem('nutcrackers.save', '${JSON.stringify(save)}')` : '',
  });
  await page.goto(url);
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  await titleShows('#s-play'); // a link goes straight to the battle setup
  await deal();
}

await check('share', async () => {
  let link, played;
  await step(
    'a quick battle starts: board 1892, as the mice, against Grandmother',
    180,
    async () => {
      await page.goto(site);
      await titleShows('#t-battle');
      await click('#t-battle');
      await until(`document.querySelector('#s-play').checkVisibility()`);
      // None of these is what a new player starts with, so a link that drops one can't pass by luck.
      await typeBoard(1892);
      await click('#s-sides button:nth-child(2)');
      await click('#s-foes button:nth-child(3)');
      await deal();
      played = await battle();
      same(played, { board: 1892, you: 'mice', foe: 'grandmother' });
    },
  );
  await step('the battle ends, and its link can be copied', 120, async () => {
    await page.send('Browser.grantPermissions', {
      origin: new URL(site).origin,
      permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
    });
    await page.eval('void (game.world.castles[0].hp = 0)'); // playing it out would take minutes
    await until(`document.querySelector('#o-link').checkVisibility()`);
    await click('#o-link');
    await until(`document.querySelector('#o-link').textContent !== 'Copy a link to this board'`);
    link = await page.eval('navigator.clipboard.readText()');
    const want = `${site}?board=1892&foe=2&side=1`;
    if (link !== want) throw new Error(`the link should be ${want}\n        but it is ${link}`);
  });
  await step('the link opens the same battle for somebody new', 180, async () => {
    await openLink(link);
    same(await battle(), played);
  });
  await step(`an old link, ${OLD.link}, still opens the battle it always did`, 180, async () => {
    // This player last chose the mice and Grandmother. The link must win.
    await openLink(site + OLD.link, { foe: 2, side: 1 });
    same(await battle(), OLD.battle);
  });
});
