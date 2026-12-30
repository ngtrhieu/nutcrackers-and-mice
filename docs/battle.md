# The line battle: design decisions

What the next version of the game is, as agreed so far. Nothing here is built yet. Three kinds of entries:

- **Locked**: the owner said so. Change it only when the owner does.
- **Assumed**: proposed to the owner without an objection. Build it this way, and expect to adjust it.
- **Open**: still to be decided.

## The game in one line

A Total War: Warhammer battle with toys, on a phone: two armies are laid out, there is one battle, and positions and nerve decide it.

## Locked

### What it is

- One big battle. No base building, no economy, no training, no reserves, and little or no progression.
- It replaces the old game. The story, castles, villages and sugar are removed.
- Old board links and story progress stop working once this is merged. `main` keeps the old version until then.
- It is built on the current branch, in pull request 20. No separate issue.

### Armies

- 12 squads a side, all on the table from the start.
- A standard battle: a front line, shooters, cavalry, artillery, and a wild card or two such as a hero.
- No hidden units, ambush, stalking or snipers for now. No spells.

### Winning

- Destroy or rout the enemy's squads.
- Every squad has health and morale. Breaking morale is how a battle tips.

### Map

- Symmetrical, so that it is fair.
- Not an open field. Terrain blocks parts of it and divides it into zones.
- Big enough for fights in several places at once: about 31 hexes wide and 26 deep.
- Small hexes, and only one kind.
- This layout. `^` cliffs, `f` woods, `h` hills; each line is two rows of hexes.

```
   M  M  M  M  M  M  M  M  M
...............................
.fff.......................hh..
.ffff...^^^.........^^^........
..fff...^^^^.......^^^^........
.........^^...hhh...^^.........
.............hhhhh.............
.........^^...hhh...^^.........
..fff...^^^^.......^^^^........
.ffff...^^^.........^^^........
.fff.......................hh..
...............................
   T  T  T  T  T  T  T  T  T
```

- Three places to fight: a hill in the centre, woods on the left, open snow with a small hill on the right. A gap halfway along each row of cliffs joins them.

### Deployment

- Both sides place their army without seeing the other's line.

### Formations

| | Compact | Line | Scattered |
| --- | --- | --- | --- |
| Hexes | 1 (the default) | 2 | 3 or 4 |
| Turning | Fast, but figures have to move | Slowest | Fastest, figures turn on the spot |
| Close fighting | The best, and survives longest | The compromise | Can't brace or hold a position |
| Being shot at | Vulnerable | In between | The best, as there is space between figures |
| Ground covered | Little, so enemies easily get round to the back rank | More: enemies must fight its front or go the long way round | – |

- Changing formation takes time.
- **A squad that is locked in a fight can't turn.**

### Control

- Real time. Time slows to a tenth while a squad or its card is held, shown by the effect at the edges of the picture and not by a sign.
- One squad at a time. No groups, no "all", no order to hold.
- Every squad has a flag that can be tapped, and a card in the fan along the bottom, with its portrait and its icon.
- Orders go to hexes. Every squad's path is drawn.
- The camera zooms and pans as it does now. It doesn't rotate.
- Always sideways on a phone. Every screen fits, or scrolls. No phone keyboard.
- A finger hides much of the screen, so nothing that matters is shown only under it, and nothing has to be read during a hold.

### The enemy

- Simple. At the start it splits into three groups, which walk to the hill, the woods and the open side. There they hold and fight by themselves.

## Assumed

### Armies

- Each side: 4 front squads (2 with swords, 2 with pikes), 3 shooters, 2 riders, 2 cannons, 1 hero. The size of the army is one number in the code.
- Both armies are much alike at first. Real differences between toys and mice come later.

### Formations

- Scattered takes 3 hexes. The hero always takes 1.
- Changing takes about 3 seconds. Meanwhile the squad can't attack and is easily shaken. It can't change in a fight, or where there is no room.
- Turning right around takes about 2.5 seconds in compact, 6 in line and under 1 in scattered.
- Squads turn towards a threat by themselves. One that is pulled back keeps facing the enemy.
- Scattered has no flanks: it is equally weak from every side.
- Head-on, compact beats a line of the same squad, but slowly. A line stands up to a charge from the front, not from the side or behind.
- In compact only the front ranks shoot. In line and scattered everybody does, scattered less accurately.

### Movement and shooting

- A squad blocks only the hexes it stands on, so a gap you can see is a real gap. It gets free hits on enemies that slip past beside it.
- Shots are blocked only by a friend in the hex directly in front.
- Marching is about a quarter slower than now. A battle lasts about 4 to 8 minutes.
- Charges, pikes against riders, height and woods work as they do now. Cliffs can't be crossed.

### Breaking

- Hits from the side cost more morale, and from behind most of all.
- When about two thirds of an army is dead, gone or running, the rest breaks and the battle is over. Nobody hunts for the last squad.
- Morale shows on the flag: it droops when shaken and turns white when running.

### The enemy

- An enemy squad that is shot at and can't hit back goes for whoever is shooting.

### Screen

- The minimap, sugar and building panels go, and the cards get the full width.
- Three formation buttons appear when a squad is chosen.
- While a squad is dragged, its hexes are outlined brightly and its flag floats above the finger, coloured by what it would do there.

## Open

### Ideas from Total War: Warhammer, waiting for a yes or no

1. Friends on both sides steady a squad.
2. Bracing takes a moment of standing still, and only works towards the front.
3. A charge fades after some seconds, and riders leave a fight more cheaply than infantry, so that they hit, pull out and hit again.
4. Losing the general lowers morale for the rest of the battle.
5. A squad can rally once. If it breaks again it is gone for good.
6. One balance bar at the top instead of two bars.

### Later, if the battle is fun

- Ammunition, tiredness, monsters that cause fear, choosing an army, points for holding zones.

### To find out by playing

- Is 12 the right number of squads for one pair of hands?
- Are three formations worth their buttons?
- Is slowing time enough, or should orders be given in rounds?
