# Nutcrackers & Mice

**[▶ Play it](https://ngtrhieu.github.io/nutcrackers-and-mice/)** (five to ten minutes a battle, sound on)

A real-time war game on a Christmas board. Fifty-nine snowy tiles are dealt onto the table, the toys climb out of the box, and the Mouse King's army comes up from behind the skirting board. Take villages for sugar, spend it on squads, and knock down the other castle.

It runs in the browser on a computer, a tablet or a phone. Nothing to install.

## How to play

1. **Drag a squad where it should go**, like any piece on a board. Drop it on an enemy to attack, or on a village to take it.
2. Or click a squad, or its card at the bottom, and **right-click**. You lead one squad at a time. The label at the pointer says what will happen, and who has the upper hand.
3. **While you hold a squad, time slows to a tenth**, for both sides. The lines on the snow show where every squad is going. Up to three squads fit on a tile.
4. **Tap your castle** to train squads. Its panel takes the place of the squad cards: tap a unit to train it, tap a squad in the queue to cancel it (five at most), and press the loop under a unit to keep making that kind. A village with a workshop has a queue and a loop of its own.
5. **Space** stops the clock. You can still look around and give orders.

The first three levels of the story teach the rest, one thing at a time, with a handwritten note and an arrow. `?` lists every key. On a touch screen: drag a squad, or tap it or its card and then the board; keep a finger on the cards to leaf through them; pinch and twist for the view.

## What is in the box

| | The Toys | The Mice | Good against |
| --- | --- | --- | --- |
| Line | Nutcrackers | Sword Mice | pikes |
| Pikes | Gingerbread Pikes | Fork Mice | riders, three to one |
| Shooters | Tin Fusiliers | Match Archers | anyone who has to walk to them |
| Riders | Rocking Lancers | Rat Riders | shooters and cannons |
| Siege | Sugar-Plum Cannon | Mousetrap Catapult | castles |
| Leader | The Nutcracker Prince | The Mouse King | everyone near him fights better |

- **Ground matters.** Hills add range and weight, forests hide you from shots and slow riders, ice is quick and bare, mountains are in the way.
- **So does nerve.** A squad that is losing, or hit from behind, breaks and runs. It comes back. Near home the fallen are stood up again, so pull out early.
- **Villages** can hold a bakery, a watchtower or a workshop.
- **A story** in seven levels after E. T. A. Hoffmann. Three teach, the fourth is a skill check with no help, and then the war starts.
- **Three opponents**: Little Sister, Uncle Drosselmeyer and Grandmother, who has not lost since 1892.
- **Every board has a number.** Send someone the link and they get the same one. There is a new one each day.

## How it is made

The game has no libraries, no image or sound files. It is all TypeScript modules, WebGL 2 and Web Audio. A small build turns the TypeScript into JavaScript, file for file; the result, in `dist`, is the whole site. Changing something? Read the [builder guide](AGENTS.md) first.

- `src/sim` is the battle: twenty steps a second, no drawing, and the same result every time from the same seed and orders. The computer player gives the same orders you can. Uncle earns slightly less sugar than you, Grandmother a fifth more.
- `src/gfx` builds every figure, tree and castle from code and draws them: soft shadows, a light map for the windows and candles, footprints that stay in the snow, and a shallow lens so it all looks small.
- `src/view` turns the battle into things on a table, `src/ui` is the controls, the cards, the map, the menus and the lessons, `src/app` holds it all together, and `src/audio` is a toy orchestra playing Tchaikovsky. The music follows the fighting.

You need Node 22.18 or newer. Run `npm install` once: it gets the developer tools (TypeScript, Prettier and ESLint), none of which end up in the game.

```
npm start          # builds the game and serves it at http://localhost:4242
npm run build      # only builds it, into dist; do this after a change, then reload the page
npm run typecheck  # finds wrong names and mismatched arguments, without building
npm test           # boards, battles, story and score
npm run smoke      # opens the game in headless Chrome and starts a battle
npm run share      # copies a link to a battle and checks that it opens the same one
npm run hands      # plays with a real mouse and real fingers in headless Chrome
npm run lessons    # plays the teaching levels doing only what the handwriting says
npm run duel       # the machine against itself, to check the balance
npm run chapters   # can the story be won?
npm run format     # rewrites the files in the shared style
npm run lint       # checks the style and looks for common mistakes
```

Changes arrive as pull requests. Each one runs `npm test`, `npm run smoke`, `npm run share`, `npm run typecheck` and `npm run lint`, and gets a Vercel preview to play. Merging to `main` runs the tests again, then builds the game and puts it on GitHub Pages (`.github/workflows/ci.yml`).

## Thanks

The music is from *The Nutcracker* and the *Album for the Young* by P. I. Tchaikovsky. The march was read from [Mutopia's CC0 engraving](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1806). The story is Hoffmann's, from 1816. MIT licence.
