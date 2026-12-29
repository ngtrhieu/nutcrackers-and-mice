# Builder guide

Read this before changing anything. The [README](README.md) says what the game is; this says how to change it safely.

## What must never break

1. **A board number always deals the same board.** Links look like `?board=27&foe=1&side=0` and have already been sent to people. Links are written and read in `src/app/share.ts`. Dealing happens in `src/sim/board.ts`; one extra call to its random numbers changes every board. `npm test` can miss this and `npm run share` only looks at one old board, so if you touch that file, run this before and after. The two lines must match:

   ```
   node --input-type=module -e "import { Board } from './src/sim/board.ts'; import { createHash } from 'node:crypto'; const h = createHash('sha1'); for (let n = 1; n <= 300; n++) h.update(JSON.stringify(new Board(n).tiles)); console.log(h.digest('hex'))"
   ```

   Keep the meaning of `foe` (0 to 2) and `side` (0 toys, 1 mice) too. Battles on an old board may play out differently after a balance change; the board may not.
2. **Saves keep loading.** They sit in the browser under `nutcrackers.save`, read and written in `src/app/save.ts`. Don't rename the key or its fields, and give any new field a default. `chapter` counts the levels won, so adding or reordering levels moves players' stars.
3. **A newcomer can finish the story with one pair of hands**, about one order every eight seconds. `test/story.test.mjs` plays every level that way. If it fails, make the level easier; don't loosen the test.

## Where things go

| Folder | What belongs there |
| --- | --- |
| `src/sim` | The rules, the board, the opponent, the story levels, and how a battle is set up and stepped (`battle.ts`). No drawing, no browser, no clock, no `Math.random`: the same seed and orders must give the same battle. Imports nothing from the other folders. The shapes of everything in a battle are in `types.ts`. |
| `src/gfx` | Shapes and the WebGL 2 renderer. |
| `src/view` | Turns the state of the battle into things on the table. Never changes who wins. |
| `src/ui` | Controls, camera, cards, map, menus, lessons. `orders.ts` passes on what the player asks of the battle. |
| `src/audio` | Music and sounds. |
| `src/app` | What holds the rest together: loading (`load.ts`), starting and ending battles (`game.ts`), the clock (`loop.ts`), saves (`save.ts`), links (`share.ts`). |
| `src/main.ts` | Starts the game. Nothing else goes here; put new code in one of the folders above. |
| `test` | Fast checks without a browser. A new rule gets a test here. |
| `tools` | The build, the local server, the browser checks and the balance runs. |

The game has no libraries, and no image or sound files. Don't add any unless the issue asks for it. TypeScript, Prettier and ESLint are developer tools only; nothing in `src` may import a package.

## The prototype switches

Ten ways to play that are being tried out ([issue 19](https://github.com/ngtrhieu/nutcrackers-and-mice/issues/19)). All are off unless the player turns them on, in the menu during a battle or with a link: `?try=slow,cards` turns on those and turns off the rest, `?try=all` is all of them but `stop`, and `?try=stop,all` is all of them but `slow`. It goes with a board: `?board=27&foe=0&side=0&try=all`. The links the game copies never carry it.

- **With all of them off, nothing may change**: not a pixel, not a battle. Everything a switch does sits behind a check of that switch.
- `src/app/prototype.ts` has the list, reads the link and keeps the switches in the browser under `nutcrackers.prototype`, apart from the save.
- With `add`, squads are chosen one by one: the All button, its keys and the double click for all of a kind are off.
- Slowing and stopping (`src/app/tempo.ts`) only decide how much time passes between two steps. They never reach the rules.
- Three switches do reach them, `hexes`, `facing` and `nospells`. `World` has a flag for each, and by default they change nothing; the hexes are the tiles of the board, up to three squads of a side to each (`ROOM`), in `src/sim/hexes.ts`.
- `wide` puts the game in a frame that lies on its side when a phone is held upright (`src/app/sideways.ts`). `window.game` is then in the frame. A battle can't be moved into the frame, so turning it on in the menu offers to open the page again. Once a switch is changed in the menu, `?try=` is taken out of the address: what the player chose wins.
- The cards are a hand along the bottom edge. Its whole strip listens, so that no touch in it reaches the board.
- The cards are in `src/ui/squadcards.ts`, what is drawn on the snow in `src/view/field.ts`, and the preview while aiming in `src/ui/plan.ts`.

## TypeScript and the build

- `src` is TypeScript, checked in `strict` mode. `npm run build` turns it into JavaScript in `dist`, one file for each, and copies `index.html`, `style.css` and `icon.svg` next to it. `dist` is the whole site: GitHub Pages, the Vercel previews and `npm start` all serve it. It isn't committed. A new file the page needs has to be added to `tools/build.mjs`.
- Import with the real file name, `./board.ts`. The build changes the ending.
- Use only types that can be erased: no `enum`, no `namespace`, no `private` in a constructor's parameters. Node runs `src` as it is for `npm test`, so the tests need no build. The type check fails on anything else.
- Don't silence the checker with `any` or `@ts-ignore`. `!` is for what the rules guarantee but the checker can't see.

## Run the checks

You need Node 22.18 or newer. Run `npm install` once; only `test`, `chapters` and `duel` work without it. Run these from the top of the repo:

| Command | What it checks | When |
| --- | --- | --- |
| `npm test` | Boards, battles, story, score, saves, links and the prototype switches. About a minute. | Always |
| `npm run smoke` | The game opens in a real browser and a quick battle runs, with no errors in the console. About a minute. | Always |
| `npm run share` | A copied link, and one from the past, open the same battle: board, opponent and side. About a minute. | Always |
| `npm run typecheck` | Wrong names, mismatched arguments and forgotten empty cases, in all of `src`. A few seconds. | Always |
| `npm run format` | Nothing; it rewrites the files in the shared style (not Markdown) | Before every commit |
| `npm run lint` | The style (Prettier) and common mistakes (ESLint) | Always |
| `npm run hands` | Mouse, keys and touch in a real browser | Anything a player sees or touches |
| `npm run lessons` | Levels 1 to 3, doing only what the notes say | Lessons, story, controls, cards |
| `npm run chapters` | How often simulated players win each level (a report, it doesn't fail) | Story or balance |
| `npm run duel` | The machine against itself (a report, it doesn't fail) | Balance |

`npm start` builds the game and serves it at http://localhost:4242. After a change, run `npm run build` and reload. `smoke`, `share`, `hands` and `lessons` build it first by themselves.

`hands` and `lessons` need Chrome with WebGL 2, and in practice a graphics card. If Chrome isn't found, put its path in `CHROME`. "did not load" often means there is no WebGL 2, as in most cloud containers. Chrome's software drawing (`--use-angle=swiftshader --enable-unsafe-swiftshader`, added in a small wrapper script that `CHROME` points to) gets the game open, but it is slow enough to fail checks that depend on timing. `npm run hands -- fingers` is the lightest one to try. `npm run hands -- cards` (squad cards, select one, then add, and slowing while a squad is held) and `npm run hands -- sideways` are the exceptions: they wait for things to happen and draw few pixels, so they pass without a graphics card too. Pictures land in `.shots/`. A run that fails can leave Chrome open; close it before trying again.

`smoke` and `share` need Chrome too, but no graphics card: they always use software drawing, and wait for things to happen instead of counting on speed. What they have in common is in `tools/browser.mjs`. When one fails, it names the step and prints what the console said.

CI (`.github/workflows/ci.yml`) runs `npm test`, `npm run smoke`, `npm run share`, `npm run typecheck` and `npm run lint`, on every pull request and again on `main`, where a pass of `npm test` builds the game and puts it live on GitHub Pages. The other checks are yours to run.

If a check can't run where you are, say so in the pull request. Never report it as passed.

## Pull requests

- One issue per pull request, with a link to it.
- Start with what a player will notice, in plain sentences. If they will notice nothing, say that.
- List the checks you ran and what each one said, and any you couldn't run and why.
- Add a picture, before and after, when something looks different.
- The owner merges.

If you add or change a check, a command or a folder, update this guide in the same pull request.
