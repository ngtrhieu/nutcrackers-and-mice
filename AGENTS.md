# Builder guide

Read this before changing anything. The [README](README.md) says what the game is; this says how to change it safely.

The game is one battle between two lines of toys. What was decided about it, and by whom, is in [docs/battle.md](docs/battle.md). Read that before you change a rule, a number or the screen, and keep it up to date.

## What must never break

1. **Old links open the game.** People were sent links like `?board=27&foe=1&side=0` when the game had numbered boards. The boards are gone, but the page must still open, with the side marked that the link names (0 toys, 1 mice). `src/app/share.ts` reads them.
2. **Saves keep loading.** They sit in the browser under `nutcrackers.save`, read and written in `src/app/save.ts`. Don't rename the key or its fields, and give any new field a default. `chapter` and `foe` are from the old game and are only kept.
3. **A newcomer can win with one pair of hands**: about one order every eight seconds, for one squad. `test/player.test.mjs` plays that way. If it fails, make the enemy easier; don't loosen the test.
4. **The map is a mirror, and so is every choice made on it.** Where two hexes are equally good, the rules must take the mirrored one for the other side (`within`, `way` and `straight` in `src/sim/map.ts` do, and `looking` in `src/sim/march.ts` for a direction right between two facings, which happens all the time), or one army wins more often. The same goes for who is asked first: the machines take turns at thinking (`advance` in `src/sim/battle.ts`), and squads at moving. Tests in `test/battle.test.mjs` play fights and whole battles against their mirror images, and `npm run duel` shows it: about half of the battles for each side.

## Where things go

| Folder | What belongs there |
| --- | --- |
| `src/sim` | The rules, the map, the enemy, and how a battle is set up and stepped (`battle.ts`). No drawing, no browser, no clock, no `Math.random`: the same seed and orders must give the same battle. Imports nothing from the other folders. The shapes of everything in a battle are in `types.ts`. |
| `src/gfx` | Shapes and the WebGL 2 renderer. |
| `src/view` | Turns the state of the battle into things on the table. Figures live only here (`troops.ts`): the rules know squads. Never changes who wins. |
| `src/ui` | Controls, camera, cards, flags, menus. |
| `src/audio` | Music and sounds. |
| `src/app` | What holds the rest together: loading (`load.ts`), starting and ending battles (`game.ts`), the clock (`loop.ts`), saves (`save.ts`), old links (`share.ts`). |
| `src/main.ts` | Starts the game. Nothing else goes here; put new code in one of the folders above. |
| `test` | Fast checks without a browser. A new rule gets a test here. |
| `tools` | The build, the local server, the browser checks and the balance runs. |

The game has no libraries, and no image or sound files. Don't add any unless the issue asks for it. TypeScript, Prettier and ESLint are developer tools only; nothing in `src` may import a package.

## How the rules are split

- `map.ts`: the size of the map, the zones the armies start in, the terrain (drawn as letters at the top), directions, height and finding a way.
- If the size of the map changes, also look at the posts in `machine.ts` (rows from the middle, columns from the left), `FIELD` in `src/gfx/renderer.ts` (it has to cover the map and the candles), and the places in `tools/hands.mjs`. The tests of the rules flatten the ground first (`test/help.mjs`).
- `units.ts`: every number of every kind of squad, and the army. `forms.ts`: the three formations. `morale.ts`: what frightens and what steadies.
- `world.ts`: the state, what a player can ask for (`plan`, `go`, `attack`, `change`) and one step of the battle. `march.ts`, `fight.ts` and `volley.ts` do the parts of a step.
- `ranks.ts`: who of a squad is on which hex, in whole figures (`men`), and how many of them are in their places (`posts`, counted from `men`). Ask `ready` for who can strike or shoot from a hex and `share` for who can be hit there, never `1 / cells.length`. While a squad regroups, some are still on hexes that aren't in `cells`; `held` has them all. How long each kind takes (`sorts` in `units.ts`) has to match what the figures do: `test/ranks.test.mjs` compares them.
- `machine.ts`: the enemy. It is simple on purpose, and gives the same orders a player can.

## How the player leads the squads

- **One squad at a time.** Nothing selects several: no box, no groups, no key or button for all. No order to hold ground either.
- **Time runs at a tenth of the speed while a squad, its card or the small map is held, and in the overview** (`src/app/tempo.ts`). That only decides how much time passes between two steps. It never reaches the rules. No sign says so: the edges of the picture darken a little and waver like hot air (`trance` in `src/app/loop.ts`, drawn by the last shader in `src/gfx/renderer.ts`). The middle isn't bent, so that everything stays where it is touched.
- **A finger on the screen hides much of it.** A held finger, and the hand behind it, cover what is under and below them, and nobody reads while aiming. So whatever a hold has to tell goes above the finger or around the edges, as light, colour or movement. No signs, no sentences, and nothing that matters only under the finger. The one exception is the explanation on the left while a button is held. That is why the flag of a dragged squad flies above it. Look at a new hold or drag on a real phone, not only in a screenshot, which has no hand in it.
- **The buttons of the chosen squad are at the right edge** (`src/ui/pad.ts`). They all take the same gesture: hold, swipe, let go. A new ability becomes a choice there, not a button of another kind. The choices open as a pie around the button (`pie`, `dial`), so that they don't look like more buttons. The buttons lie on a tray, which listens a little around itself too, so that a touch that misses a button isn't an order. What a choice is stands on the left, away from the hand, after half a second (`#about`). If the squad is under any of it, the view slides (`clear`).
- **A picture may be late.** On a slow phone one frame brings many moves of a finger, or a quick drag ends before its first move is heard of. `src/ui/controls.ts` reads them all (`getCoalescedEvents`). Don't count on a move for every few pixels.
- **The view slides, zooms and turns.** Two fingers do all three at once, and what they took hold of on the snow stays under them (`hold` in `src/ui/camera.ts`). A twist only counts from 10 degrees on (`TWIST` in `controls.ts`), as nobody pinches quite straight. Until the player turns it, it turns by itself with the distance (`turn` and `pitch`): near, it is low and stands where the half past four is on a clock; furthest away it is high and at six. Once turned (`own`), it keeps its direction near and far. In the top left corner are the small map (`src/ui/minimap.ts`), which grows while it is held and moves the view as far as the finger moves, never to the finger, and on the corner of its frame the compass (`src/ui/compass.ts`), which is a joystick while it is held, turns and tilts, and puts both back with a tap. A fingertip covers 45 pixels, so nothing that is held or aimed at in a fight may listen on less than that, though it may look smaller. A stick needs about 40 pixels to every side of the finger, so never put one in a corner. So nothing may count on where the camera stands: ask `cam.turn(cam.now)`. At most two thirds of the width of the board can be seen. The mice's player sits on the other side of the table.
- **Zoomed out it is an overview** (`overview` in the camera, 0 to 1). The grain of the snow, the lines between the hexes and the real shadows fade, and round shadows take their place, so that nothing has to be drawn again for the shadows. Whatever changes with the distance has to fade: nobody should see it happen. Time runs slowly there too (`high`).
- **What is far away is drawn with fewer corners, what is out of sight isn't drawn.** `put` in the renderer sees to both. The simpler shape of a figure is made by the same code as the full one, with `coarse` set in the `Builder` (`src/gfx/kit.ts`), which leaves out small things. A new shape gets one with `far` in `src/gfx/library.ts`. Look at it: something made of many small pieces, like a striped cane, would be gone.
- **Figures know their places before they set off** (`arrange` in `src/view/troops.ts`). When a standing squad changes formation or turns, the hexes and places it will have in the end are worked out at once (`takes` in `world.ts`) and each figure gets the nearest one. Into a new formation everybody goes straight there; in a turn all move together until the rules are done. Nothing may jump when they are. A squad on the last three hexes of its way does the same (`arriving` in `src/sim/march.ts`): it takes up its new front while it walks, and each figure goes straight to its own place. So nobody marches past it and wheels back. On the march the shape is stiff and turns as a whole: round a corner the inner figures wait and the outer ones hurry. It turns no faster than the outermost can keep up with (`wide`). Where a figure should be is worked out there; how it gets there is up to `src/view/steer.ts`, with its own speed and direction. Never set the place of a walking figure by hand, and don't let a place dart: a horse can't follow it. Don't tie walking figures to the hexes under them: they would dart from one to the next.
- **Every squad fights for itself** (`fights` in `src/sim/fight.ts`): it strikes, waits `every` seconds and strikes again, whatever the other one is doing. The figures swing when the rules say `strike`, not by themselves, so that what is seen is what hurts.
- **Ways are straight lines** (`course` and `lay` in `src/sim/march.ts`): only cliffs and enemies in the way bend them. A squad walks on the line itself, so while it is on its way it isn't in the middle of its hex: ask `place`, not `MIDDLE`. Set a way with `follow`, which lays the line, never `path` alone.
- **Nobody walks sideways or flies.** A squad with somewhere to go turns first (`turning` in `src/sim/march.ts`), and one that gets an order for a sharp turn in the middle of a step stops and turns there (`about`), and `settle` never moves the place where it is drawn much faster than it runs. If a new rule makes a squad change its mind, that holds by itself; don't work around it.
- **Nobody walks through a mountain.** `settle` in `src/sim/march.ts` takes the middle of a squad round the rocks (`aside`; `ROUND` and `LOOSE` say how wide), and `src/view/rocks.ts` keeps the figures out: `squeeze` finds places beside the rocks, `round` the way for whoever is cut off, `out` is the last resort. To them a hex full of rocks is a circle (`CLEAR`), which has to fit the shape of `crag` in `src/gfx/scenery.ts`.
- **The enemy is hidden until the start** (`seen` in `src/view/stage.ts`). Whatever draws or names squads has to ask it first.
- **The picture gets coarser when a screen can't keep up**, most likely when zoomed out. Only `size` in `src/app/loop.ts` changes the canvas, right before a frame is drawn: a new size wipes it, and after drawing that would show as a black flash.
- **Always sideways on a phone.** `src/app/sideways.ts` puts the game in a frame that lies on its side when the phone is held upright. `window.game` is then in the frame. A browser check that wants the game itself on a touch screen sets `self.name='sideways'` before the page loads.
- **Every screen has to fit a low one.** Safari's bars leave a phone about 708 by 393 pixels, a small one 553 by 340. Lay things out again in the style sheet's landscape blocks first. What still doesn't fit is dragged by `src/ui/scroll.ts`, as a browser may not scroll in a turned frame.
- **No keyboard on a phone.** It would come up across a turned game, so the game has no field to type in.
- The cards are a hand along the bottom edge. Its whole strip listens, so that no touch in it reaches the board. They are in `src/ui/squadcards.ts`; the flags and buttons in `src/ui/hud.ts`; the marks on the snow in `src/view/field.ts`.

## TypeScript and the build

- `src` is TypeScript, checked in `strict` mode. `npm run build` turns it into JavaScript in `dist`, one file for each, and copies `index.html`, `style.css` and `icon.svg` next to it. `dist` is the whole site: GitHub Pages, the Vercel previews and `npm start` all serve it. It isn't committed. A new file the page needs has to be added to `tools/build.mjs`.
- Import with the real file name, `./board.ts`. The build changes the ending.
- Use only types that can be erased: no `enum`, no `namespace`, no `private` in a constructor's parameters. Node runs `src` as it is for `npm test`, so the tests need no build. The type check fails on anything else.
- Don't silence the checker with `any` or `@ts-ignore`. `!` is for what the rules guarantee but the checker can't see.

## Run the checks

You need Node 22.18 or newer. Run `npm install` once; only `test` and `duel` work without it. Run these from the top of the repo:

| Command | What it checks | When |
| --- | --- | --- |
| `npm test` | The map, marching, fighting, shooting, morale, whole battles, a newcomer's battle, saves and old links, the camera. A few seconds. | Always |
| `npm run smoke` | The game opens in a real browser, and a battle runs from placing the squads to its end, with no errors in the console and no black frame when the picture is made coarser. Under a minute. | Always |
| `npm run share` | An old link and an old save still work. Under a minute. | Always |
| `npm run typecheck` | Wrong names, mismatched arguments and forgotten empty cases, in all of `src`. A few seconds. | Always |
| `npm run format` | Nothing; it rewrites the files in the shared style (not Markdown) | Before every commit |
| `npm run lint` | The style (Prettier) and common mistakes (ESLint) | Always |
| `npm run hands` | Mouse, keys and touch in a real browser, and a phone held upright. A few minutes. | Anything a player sees or touches |
| `npm run duel -- 40` | The machine against itself (a report, it doesn't fail): who wins, and how long it takes | Rules and balance |

`npm start` builds the game and serves it at http://localhost:4242. After a change, run `npm run build` and reload. `smoke`, `share` and `hands` build it first by themselves.

`smoke`, `share` and `hands` need Chrome, but no graphics card: they always use software drawing, and wait for things to happen instead of counting on speed. If Chrome isn't found, put its path in `CHROME`. In a cloud container that runs as root, let `CHROME` point to a small script that adds `--no-sandbox`. When one fails, it names the step and prints what the console said. `npm run hands -- mouse`, `fingers` or `sideways` runs one part of it. Pictures land in `.shots/`. A run that is cut short can leave Chrome open; close it before trying again.

CI (`.github/workflows/ci.yml`) runs `npm test`, `npm run smoke`, `npm run share`, `npm run typecheck` and `npm run lint`, on every pull request and again on `main`, where a pass of `npm test` builds the game and puts it live on GitHub Pages. The other checks are yours to run.

If a check can't run where you are, say so in the pull request. Never report it as passed.

## Pull requests

- One issue per pull request, with a link to it.
- Start with what a player will notice, in plain sentences. If they will notice nothing, say that.
- List the checks you ran and what each one said, and any you couldn't run and why.
- Add a picture, before and after, when something looks different.
- The owner merges.

If you add or change a check, a command or a folder, update this guide in the same pull request.
