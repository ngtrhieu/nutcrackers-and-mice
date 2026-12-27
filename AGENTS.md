# Builder guide

Read this before changing anything. The [README](README.md) says what the game is; this says how to change it safely.

## What must never break

1. **A board number always deals the same board.** Links look like `?board=27&foe=1&side=0` and have already been sent to people. Dealing happens in `src/sim/board.js`; one extra call to its random numbers changes every board. `npm test` can miss this and `npm run share` only looks at one old board, so if you touch that file, run this before and after. The two lines must match:

   ```
   node --input-type=module -e "import { Board } from './src/sim/board.js'; import { createHash } from 'node:crypto'; const h = createHash('sha1'); for (let n = 1; n <= 300; n++) h.update(JSON.stringify(new Board(n).tiles)); console.log(h.digest('hex'))"
   ```

   Keep the meaning of `foe` (0 to 2) and `side` (0 toys, 1 mice) too. Battles on an old board may play out differently after a balance change; the board may not.
2. **Saves keep loading.** They sit in the browser under `nutcrackers.save`, read and written in `src/main.js`. Don't rename the key or its fields, and give any new field a default. `chapter` counts the levels won, so adding or reordering levels moves players' stars.
3. **A newcomer can finish the story with one pair of hands**, about one order every eight seconds. `test/story.test.mjs` plays every level that way. If it fails, make the level easier; don't loosen the test.

## Where things go

| Folder | What belongs there |
| --- | --- |
| `src/sim` | The rules, the board, the opponent, the story levels. No drawing, no browser, no clock, no `Math.random`: the same seed and orders must give the same battle. Imports nothing from the other folders. |
| `src/gfx` | Shapes and the WebGL 2 renderer. |
| `src/view` | Turns the state of the battle into things on the table. Never changes who wins. |
| `src/ui` | Controls, camera, cards, map, lessons. |
| `src/audio` | Music and sounds. |
| `src/main.js` | Starts the game and wires the rest together: menus, sharing, saves. Put new code in one of the folders above when it fits. |
| `test` | Fast checks without a browser. A new rule gets a test here. |
| `tools` | The local server, the browser checks and the balance runs. |

The game has no libraries, no build step, and no image or sound files. Don't add any unless the issue asks for it. Prettier and ESLint are developer tools only; nothing in `src` may import a package.

## Run the checks

You need Node 22 or newer. Only `format` and `lint` need anything installed: run `npm install` once. Run these from the top of the repo:

| Command | What it checks | When |
| --- | --- | --- |
| `npm test` | Boards, battles, story, score. About a minute. | Always |
| `npm run smoke` | The game opens in a real browser and a quick battle runs, with no errors in the console. About a minute. | Always |
| `npm run share` | A copied link, and one from the past, open the same battle: board, opponent and side. About a minute. | Always |
| `npm run format` | Nothing; it rewrites the files in the shared style (not Markdown) | Before every commit |
| `npm run lint` | The style (Prettier) and common mistakes (ESLint) | Always |
| `npm run hands` | Mouse, keys and touch in a real browser | Anything a player sees or touches |
| `npm run lessons` | Levels 1 to 3, doing only what the notes say | Lessons, story, controls, cards |
| `npm run chapters` | How often simulated players win each level (a report, it doesn't fail) | Story or balance |
| `npm run duel` | The machine against itself (a report, it doesn't fail) | Balance |

`npm start` serves the game at http://localhost:4242.

`hands` and `lessons` need Chrome with WebGL 2, and in practice a graphics card. If Chrome isn't found, put its path in `CHROME`. "did not load" often means there is no WebGL 2, as in most cloud containers. Chrome's software drawing (`--use-angle=swiftshader --enable-unsafe-swiftshader`, added in a small wrapper script that `CHROME` points to) gets the game open, but it is slow enough to fail checks that depend on timing. `npm run hands -- fingers` is the lightest one to try. Pictures land in `.shots/`. A run that fails can leave Chrome open; close it before trying again.

`smoke` and `share` need Chrome too, but no graphics card: they always use software drawing, and wait for things to happen instead of counting on speed. What they have in common is in `tools/browser.mjs`. When one fails, it names the step and prints what the console said.

CI (`.github/workflows/ci.yml`) runs `npm test`, `npm run smoke`, `npm run share` and `npm run lint`, on every pull request and again on `main`, where a pass of `npm test` puts the game live on GitHub Pages. The other checks are yours to run.

If a check can't run where you are, say so in the pull request. Never report it as passed.

## Pull requests

- One issue per pull request, with a link to it.
- Start with what a player will notice, in plain sentences. If they will notice nothing, say that.
- List the checks you ran and what each one said, and any you couldn't run and why.
- Add a picture, before and after, when something looks different.
- The owner merges.

If you add or change a check, a command or a folder, update this guide in the same pull request.
