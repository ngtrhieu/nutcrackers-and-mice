# Nutcrackers & Mice

**[▶ Play it](https://ngtrhieu.github.io/nutcrackers-and-mice/)** (five to ten minutes a battle, sound on)

One battle on a Christmas table. Twelve squads of toys on one side, twelve squads of mice on the other, cliffs and a hill between them. Place your line, start, and break their nerve before they break yours.

It runs in the browser on a phone, a tablet or a computer. Nothing to install.

## How to play

1. **Drag your squads into place**, then press Start. You see their line only then.
2. **Drag a squad where it should go**, like any piece on a board, or drop it on an enemy to attack. Hook the end of the drag round to say which way it should face. Or tap a squad, its flag or its card, and then the snow.
3. **While you hold a squad, time slows to a tenth**, for both sides. The lines on the snow show where every squad is going.
4. Squads fight and shoot by themselves at whoever is near. **To pull one out of a fight, send it somewhere else.** Away from the enemy it recovers, but never all the way.
5. The chosen squad has **three ways to stand**. Compact is best in a close fight and easy to go around. Line has a wide front and turns slowly. Scattered is hard to shoot and weak in a close fight.

Two fingers slide, zoom and turn the view. The compass at the top left is a joystick: hold it and push to turn and tilt the view, tap it to put it back. With a mouse, the right button sends the chosen squad, and dragging with it turns and tilts the view. Keys: `Space` stops the clock, `1` to `0` and `Tab` choose a squad, `Z` `X` `C` are the formations, `Q` and `E` turn the squad, `V` tells riders to charge again and again or stay in, `W` `A` `S` `D` slide the view, `,` and `.` turn it, `Home` puts it back.

## What is in the box

| | The Toys | The Mice | Good for |
| --- | --- | --- | --- |
| Swords | Nutcrackers | Sword Mice | holding the front, and beating pikes |
| Pikes | Gingerbread Pikes | Fork Mice | stopping riders, best standing still and facing them |
| Shooters | Tin Fusiliers | Match Archers | those who have to walk to them |
| Riders | Rocking Lancers | Rat Riders | shooters and cannons, and anybody's back |
| Artillery | Sugar-Plum Cannon | Mousetrap Catapult | a crowd that stands still |
| Leader | The Nutcracker Prince | The Mouse King | keeping everyone near him steady |

- **Nerve decides it.** Losses, a charge, and blows from the side or from behind frighten a squad. Its flag droops, then turns white, and it runs. It may calm down and come back, once.
- **Ground matters.** A hill adds a hex of range, woods hide you from shots and slow riders, cliffs are in the way.
- When two thirds of an army is gone, the rest runs too.

## How it is made

The game has no libraries, no image or sound files. It is all TypeScript modules, WebGL 2 and Web Audio. A small build turns the TypeScript into JavaScript, file for file; the result, in `dist`, is the whole site. Changing something? Read the [builder guide](AGENTS.md) first.

- `src/sim` is the battle: twenty steps a second, no drawing, and the same result every time from the same seed and orders. It counts in squads and hexes; the figures only show it. The computer player gives the same orders you can.
- `src/gfx` builds every figure, tree and cliff from code and draws them: soft shadows, a light map for the candles, footprints that stay in the snow, and a shallow lens so it all looks small.
- `src/view` turns the battle into things on a table, `src/ui` is the controls, the cards, the flags and the menus, `src/app` holds it all together, and `src/audio` is a toy orchestra playing Tchaikovsky. The music follows the fighting.

You need Node 22.18 or newer. Run `npm install` once: it gets the developer tools (TypeScript, Prettier and ESLint), none of which end up in the game.

```
npm start          # builds the game and serves it at http://localhost:4242
npm run build      # only builds it, into dist; do this after a change, then reload the page
npm run typecheck  # finds wrong names and mismatched arguments, without building
npm test           # the rules, whole battles, saves and old links
npm run smoke      # opens the game in headless Chrome and fights a battle
npm run share      # checks that old links and saves still work
npm run hands      # plays with a real mouse and real fingers in headless Chrome
npm run duel       # the machine against itself, to check the balance
npm run format     # rewrites the files in the shared style
npm run lint       # checks the style and looks for common mistakes
```

Changes arrive as pull requests. Each one runs `npm test`, `npm run smoke`, `npm run share`, `npm run typecheck` and `npm run lint`, and gets a Vercel preview to play. Merging to `main` runs the tests again, then builds the game and puts it on GitHub Pages (`.github/workflows/ci.yml`).

## Thanks

The music is from *The Nutcracker* and the *Album for the Young* by P. I. Tchaikovsky. The march was read from [Mutopia's CC0 engraving](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1806). The story is Hoffmann's, from 1816. MIT licence.
