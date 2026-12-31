# The line battle: design decisions

What the game is, as agreed so far. It is built. Where building it changed a number, the number here is the one in the code. Three kinds of entries:

- **Locked**: the owner said so. Change it only when the owner does.
- **Assumed**: proposed to the owner without an objection. Build it this way, and expect to adjust it.
- **Open**: still to be decided.

## The game in one line

A Total War: Warhammer battle with toys, on a phone: two armies are laid out, there is one battle, and positions and nerve decide it.

## Locked

### What it is

- One big battle. No base building, no economy, no training, no reserves, and little or no progression.
- It replaces the old game. The story, castles, villages and sugar are removed.
- Old boards and story progress stop working once this is merged. `main` keeps the old version until then. Old links still open the game, and saves keep the volume and the side.
- It is built on the current branch, in pull request 20. No separate issue.

### Armies

- 12 squads a side, all on the table from the start.
- A standard battle: a front line, shooters, cavalry, artillery, and a wild card or two such as a hero.
- No hidden units, ambush, stalking or snipers for now. No spells.

### Squads, not figures

- Total War works out most things figure by figure. Here everything counts by squad and by hex. The figures only show what is going on.

### Winning

- Destroy or rout the enemy's squads. Every squad has health and morale, and breaking morale is how a battle tips.

### Health

- One number for the whole squad. How many figures still stand shows how much is left.
- It comes back slowly once the squad is out of a fight, up to a **healing cap**.
- The cap starts at 100%. When health drops below 80% the cap becomes 80%, below 50% it becomes 50%, and below 30% it becomes 30%. It never goes up again during a battle.
- The cap also sets how well the squad performs, and its morale.

### Morale

- It works like health but is more elastic: quickly lost, quickly recovered. Every kind of squad has its own maximum, and can't go above it.
- Bad things put a debuff on it and good things a buff. Each has a size (such as +5 or -5) and a time (such as 10 seconds, 30 seconds, or for good).
- At 0 the squad breaks. It runs away from the enemy to a nearby edge of the map, and is lost if it gets there.
- It runs for at least 10 seconds, so that it doesn't break and recover in a flash. After that, if its morale is above 0 and nobody has struck or shot at it for 4 seconds, it calms down and takes orders again.
- A squad that runs can be hunted: order an attack on it. Every blow and every shot frightens it again, as if from behind (-20 for 10 seconds). Riders catch infantry, infantry doesn't: it is as fast as those who run. The hunters strike while they ride. They go on until their prey is dead or gone. A squad that was sent against somebody who still stood stops when that one breaks, so that nobody is drawn away from the line without being told.
- Shooters shoot at those who run by themselves too, but only if nobody else is in reach.
- How often it can break is a hidden number of each squad, 2 for all of them now. The second time, it can't be recovered.

### Map

- Symmetrical, so that it is fair.
- Not an open field. Terrain blocks parts of it and divides it into zones.
- Big enough for fights in several places at once, and for some distance between the armies: 49 by 49 hexes for now. The owner allowed about 50 by 50 to begin with; the right size is still to be found by playing.
- Small hexes, and only one kind.
- This layout. `^` cliffs, `f` woods, `h` hills; each line is two rows of hexes. The mice start at the top, the toys at the bottom.

```
.........................ff......................
.................ff......................ff......
fff....^........fff.........^^...hhh..........^^.
fff........hh.................................^^^
..........hhh.......................fff..........
.................................................
..ffff..hhh..................ffff...........hh...
..fffff......^^^....ff...........^^^...^^..hhh...
..fffff.....^^^^^..ff......^^...^^^^^........h...
...ffff......^^^^^.............^^^^^.............
..............^^^......hhh......^^^...........ff.
..hh............ff....hhhhh..................fff.
.hhhh........fffff...hhhhhhh..hhhh...^^......fff.
..hh............ff....hhhhh..................fff.
..............^^^......hhh......^^^...........ff.
...ffff......^^^^^.............^^^^^.............
..fffff.....^^^^^..ff......^^...^^^^^........h...
..fffff......^^^....ff...........^^^...^^..hhh...
..ffff..hhh..................ffff...........hh...
.................................................
..........hhh.......................fff..........
fff........hh.................................^^^
fff....^........fff.........^^...hhh..........^^.
.................ff......................ff......
.........................ff......................
```

- Three places to fight: a hill in the centre, woods on the left, open snow with a small hill on the right. A gap halfway along each row of cliffs joins them.
- Between the big places lie small ones, so that no way is just empty snow: groves, rocks and low hills on each way to the middle, in the gaps and along the edges. The ways past them stay at least two hexes wide. The zones of both armies have some too: hills and groves to stand on, and a few rocks. Where the squads stand at first is always snow, and so is most of the front row, so that a whole army still fits in one line.

### Deployment

- The armies start on opposite sides of the map, and place their squads without seeing the other's line.
- The zone they place them in is 39 hexes wide and 8 deep: room for the whole army in one front of lines, or in the usual three lines. At least 2 hexes stay empty between it and the edges of the map. On the board it is filled lightly in the colour of the army, with a bright border around it, and everything outside is a little darker. The border does most of the work: a strong shade was too much, and showing the zone on the small map too busy. It fades when the battle starts.
- 29 rows lie between the two zones.
- It takes some marching to reach the centre, and more to reach the far side.

### Formations

| | Compact | Line | Scattered |
| --- | --- | --- | --- |
| Hexes | 1 (the default) | 2 | 3 or 4 |
| Turning | Fast, but figures have to move | Slowest | Fastest, figures turn on the spot |
| Close fighting | The best, and survives longest | The compromise | Can't brace or hold a position |
| Front, flank and rear | Yes | Yes | None |
| Being shot at | Vulnerable | In between | The best, as there is space between figures |
| Ground covered | Little, so enemies easily get round to the back rank | More: enemies must fight its front or go the long way round | – |

- Changing formation takes time.
- **A squad that is locked in a fight can't turn.** The one exception: ordered to attack another enemy next to it, it turns there, and is struck from the side or from behind meanwhile.
- **Every squad fights for itself.** It strikes, waits, and strikes again, at whoever is in reach in front of it. What the other one is doing makes no difference: it may be fighting somebody else, turning, leaving or running. How it stands when the blow lands does, like everything else that counts for a blow.
- Scattered can be turned like the others, and turns fastest. It only has no front, flank or rear: being struck from any side is the same.
- Scattered pays for having no flanks: it lies on several hexes, so more enemies can reach it, it takes damage faster, and fewer of its figures fight back.

### Movement

- A squad blocks the hexes it stands on for the enemy. Enemies can slip through a gap, and risk being closed in on from both sides.
- Friends walk through each other, but can't stop on the same hex. A squad that would end on a taken hex looks for an empty one nearby.

### Charging

- The bonus builds up to a maximum while the squad runs. The impact puts a debuff on the enemy squad.
- Bracing against it takes about 2 seconds of standing still, facing the charge. Scattered can't brace.
- Riders leave a fight more cheaply than infantry, so that they can hit, pull out and hit again.
- That must not take many fingers: riders have an option to charge, pull back and charge again by themselves.

### Shooting

- Everything flies in an arc, over friends and enemies, like bows in Total War. Nothing shoots straight, so nobody needs a clear line.
- Range is counted in hexes.
- The range of the chosen squad is shown as the edge around the hexes it can really hit, not as a circle: from each of its own hexes, a hex further from a hill, and without the blind spot of a cannon (shooters have none). The bright edge is only ever the end of the range. The blind spot isn't marked at all. (A bright edge was taken for the end of the range, dark stripes didn't explain themselves, red signs on the snow and a sign on the enemy's flag were too much.) Aiming shows it instead, see the next point. While a squad is dragged or a formation is being chosen, it shows the range from there.
- **Aiming shows the shot.** Drag shooters or a cannon over an enemy, and a red arc shows how they will shoot at it. If they are too far away, a gold path leads to the hex they will shoot from, and the arc starts there. If the enemy is too near for a cannon, the path leads straight away from them: it turns round, rolls there, turns back and shoots. (At first it rolled backwards, which looked wrong and was no faster.) Letting go gives exactly that order. No arc means no shot, as in the middle of a fight. A move is gold and a shot is red; only those who fight by hand have a red path.
- The edge goes all around, whichever way the squad looks: it tells how far it reaches. (For a while only the part in front of the squad was bright. The owner took that back.) A squad does shoot only at what is in front of it, up to 80 degrees to each side, but it turns by itself.
- Who shoots at whom is shown by an arc in the air, as in Total War: from the squad that shoots, along the way its shots fly, to the one it shoots at, in the colour of the shooter's flag. All of them show, of both sides. Those from and to the chosen squad are strong, the others faint. Dragging shooters onto an enemy shows the arc they would shoot in, from where they would stand.
- A shot is aimed at a hex, not at a figure. Its damage is spread evenly over the enemies in that hex.
- When a squad or its target is on several hexes, each hex picks a hex to shoot at.
- Up to two thirds of the range a shot does its full damage. From there it falls off, to about 70% at the edge.
- Shooters aim ahead, at the hex where a moving target will be.
- Nobody should feel they have to dodge. The game never shows where a shot will land.
- Whoever can shoot always shoots when it can, and only fights by hand when it is forced to, because somebody strikes it. So there is no order or button to send shooters into a close fight: an order to attack means to shoot.
- Shooters fire at targets nearby by themselves. Friends in the way don't stop them, but some of the shots spill onto friends.
- Cannons and catapults reach far and hit several hexes at once. They are good against a clump that stands still, and poor against a fast or a lone squad. Their damage over time is low.

### Control

- Real time. Time slows to a tenth while a squad or its card is held, and while the view is zoomed out for an overview, shown by the effect at the edges of the picture and not by a sign.
- What a squad can do is at the right edge, under the thumb: its ability, its formation, the way it faces. One gesture for all: hold a button, which slows time, swipe towards what you want, let go. Letting go without a swipe does nothing. The buttons lie on a tray, and a touch on it never reaches the board. The choices are slices of a pie around the button, so that they don't look like more buttons.
- Held for half a second, the left side explains what is being chosen. It is on the side where no hand is.
- One squad at a time. No groups, no "all", no order to hold.
- Every squad has a flag that can be tapped, and a card in the fan along the bottom, with its portrait and its icon.
- Orders go to hexes. Every squad's path is drawn.
- The camera pans, zooms and rotates, all with two fingers at once, like a map. (At first it didn't rotate; after playing, it turned out to be needed.) With a mouse, drag with the right button.
- A pinch that is a little crooked doesn't rotate it. Once rotated, it keeps its direction at every distance.
- **What moves the camera is in the top left corner**, as the owner wants it: a small map, and the compass as a button on the corner of its frame, so that they are one thing. Fingers on the board can still do all of it, and zooming is only there. (There were buttons for closer and further as well, half as wide as a fingertip.)
- **The compass is small to look at and big to touch.** It is 34 pixels wide on a phone, less than half of the map, as a bigger one looked wrong beside it. But it listens around itself, away from the map, over 56 pixels, as a fingertip covers 45. It covers only the lower right corner of the map, where hardly anybody goes, and makes way while the map is held. It is in from the edge, so that a finger has as much room to every side. Tried before: side by side on one tray (too close), 40 pixels apart (too far), and a bigger one hanging under the map (out of proportion).
- The small map shows the ground, the squads and what is on the screen now. The player's own side is always at the bottom. The enemy isn't on it before the start.
- **The map is small until it is held.** At rest it is 84 pixels wide on a phone, 72 on a small one, just enough to see where everybody is. Held, it grows to one and a half times that, so that the finger can be more exact, and time slows, as with a squad in hand. (A copy of the map beside the thumb was too much: the board itself shows where the view is.) Other games for phones do the same: a small map in the corner, which opens when it is held or tapped (Call of Duty: Mobile, Civilization VI).
- **A finger on the map never makes the view jump.** Wherever it comes down, that counts as the place where the view is now, and from there the view goes as far as the finger does, like on the pad of a laptop. At the edge of the board the view waits, and comes back as soon as the finger does. It used to go straight to the finger, which threw it across the board at the first touch. Only a quick tap still goes to its spot.
- The compass shows where the enemy's side is. Held, it is a joystick: to the sides it rotates the view, up and down it tilts it, from almost level to almost straight down. A tap puts both back. It is in from the edge: when it was in the corner a finger had no room to push it left or up, and those ways were slower. If there is still too little room on one side, less of a push is needed there.
- Until the player rotates it, it turns by itself. Close up it looks from where the half past four is on a clock, low, like in a film. Zooming out, it slowly goes back to six and higher up, but never looks straight down. At most about two thirds of the board can be seen.
- Zoomed out it is an overview: no lines between the hexes on flat snow, no grain, simpler figures, round shadows. It has to be cheap to draw, and the change hard to notice.
- Always sideways on a phone. Every screen fits, or scrolls. No phone keyboard.
- Nothing on the screen says who is winning, and there is no help screen for now. The game itself comes first.
- A finger hides much of the screen, so nothing that matters is shown only under it, and nothing has to be read during a hold. The explanation on the left is there for who wants it.

### The enemy

- Simple. At the start it splits into three groups, which walk to the hill, the woods and the open side. There they hold and fight by themselves.

## Assumed

### Armies

- Each side: 4 front squads (2 with swords, 2 with pikes), 3 shooters, 2 riders, 2 cannons, 1 hero. The size of the army is one number in the code.
- Both armies are much alike at first. Real differences between toys and mice come later.

### Hexes and formations

- Scattered takes 3 hexes. The hero always takes 1.
- **One rule for squads on several hexes:** a squad knows how many of its figures are on which of its hexes, and how many of those are in their places (the owner's wish; `src/sim/ranks.ts`). At rest it is divided evenly. Each hex strikes and shoots with those who are in place there, so the damage is smaller while others are still on their way. A hex waits until half of its figures are ready, or a handful would use up everybody's blow. Whoever shoots loads for himself: of two cannons that spread out, the first shoots as soon as it is in place, and the other one when it is there too. After that they go on in turns.
- What lands on a hex hits the figures there, all alike. So a volley on one hex of a scattered squad does a third of the damage it would do to a compact one, and a hex nobody has reached yet can't be hit. Afterwards there are fewer on that hex, and others close up. The rules count whole figures: on which hex each of them has its place, when it is there, and when it has loaded. Where on the hex it stands is up to the picture.
- A squad faces a corner of its hex, which leaves clear sides. These are the hexes an enemy can stand on next to it:

| | Front | Flank | Rear | In all |
| --- | --- | --- | --- | --- |
| Compact | 2 | 2 | 2 | 6 |
| Line | 3 | 2 | 3 | 8 |
| Scattered | – | – | – | 9 |

- From one blow to the next it takes 1.2 seconds (hero), 1.4 (riders), 1.6 (swords), 1.8 (pikes) or 2 (shooters and cannon crews): `every` in `src/sim/units.ts`. Two squads that fight each other keep each other busy between the blows too.
- A squad only strikes enemies in front of it. Scattered strikes in every direction, a third at a time.
- Compact takes less damage in a close fight than line, so that it wins head-on, but slowly.
- Changing formation takes about 3 seconds. Each figure gets the nearest free place in the new formation. All set off at once, each goes straight there at its own speed, and whoever has arrived can strike or shoot. Those on foot are there after about a second, horses after two or three. Cannons have to turn, roll and turn back: the first can shoot after about four, both after five or six. The new formation protects them, or not, once the 3 seconds are over. A squad that turns on the spot wheels in one smooth movement. On the hexes it is going to, no friend can stop. It can't change in a fight, or where there is no room.
- Turning right around takes about 2.5 seconds in compact, 6 in line and under 1 in scattered. Squads turn towards a threat by themselves. One that is pulled back keeps facing the enemy.

### Movement

- About 20 seconds of marching from the start to the centre for infantry, twice that to the far side, and half of it for riders. That is slower than now.
- Squads with nothing to do attack an enemy that comes next to them. So infantry that walks through a gap gets caught, and riders may get through.
- Cliffs can't be crossed. Woods slow riders down and protect from shots. Height adds a hex of range. A battle lasts about 4 to 8 minutes.

### Leaving a fight

- There is no button for it: order a locked squad to go somewhere else, and it leaves.
- It needs an empty hex next to it to step to. **A squad with no way out can't leave**, so surrounding one traps it.
- It turns its back to go, and can't strike until it is out. Its enemies go on striking as before until it is out of their reach, first at its front, then at its side and its back as it turns. (There used to be one last blow all at once, and then they stood and watched. That looked wrong.) On arrival it turns to the enemy again.
- Enemies that are left behind stay where they are, unless they are ordered to follow.

| | Infantry, shooters, hero | Riders |
| --- | --- | --- |
| Time to get away | 2 s | 0.5 s |
| Morale | -15 for 10 s | -5 for 5 s |

- Cannons can't leave a fight.

### Charging

- The bonus is full after a run of 5 hexes, and fades within 8 seconds of the impact.
- **A charge is a short burst that has to be earned again.** From 4 hexes before the enemy on, a squad is a quarter faster. That is meant for catching somebody who flees and is as fast as they are, so whoever flees does so at a walk. (They used to run just as fast as a charge, and nobody ever caught them.)
- A charge is over when it has caught somebody, after 8 seconds (`LASTS` in `src/sim/fight.ts`), or when the player calls it off. **However it ended, the next one has to wait 15 seconds** (`AGAIN`). Until then the squad walks, and its run counts for nothing. The owner's words: waiting is the price of charging, not a punishment for missing.
- Whoever has caught somebody who flees keeps up with them, and goes on striking.
- The flag of your own squad shows the wait: it is dark after a charge, and its colour comes back from the bottom up.
- A few thin streaks of wind trail behind a squad that charges, and get longer as the charge gets stronger. They are gone when the charge is over. There used to be up to 20 all around it, which was too busy.
- A charge that lands knocks figures of the enemy down: all of them after a full run, fewer after a shorter one, and four in ten if they were braced. Pikes that are braced stay up: whoever charged them goes down instead.
- **Whoever is knocked down can't strike or shoot until they are up again**, after 2 seconds (`DOWN` in `src/sim/fight.ts`). The owner said so. Of a squad that is only partly down, the others strike. It can still be ordered around, and still runs if it breaks. In 1,240 battles of the machine against itself this changed neither who wins nor how riders fare.

### Charging again and again

- An attack order to riders is a cycle: charge, fight until the bonus has faded, pull back in a straight line, turn, and charge the same squad again. They go back 5 hexes, or 4 or 3 if there is no room for more. It goes on until the target breaks or the player orders something else.
- A switch next to the formation buttons, for riders only, turns this off, and then they stay in. It is on at the start.
- They stop and wait at the far end of the cycle until they can charge again, and when they are shaken. Without 3 free hexes in a line behind them they stay and fight.

### Shooting

| | Shooters | Cannons, catapults |
| --- | --- | --- |
| Range | 1 to 6 hexes | 5 to 16 hexes |
| A volley | Every 4 s | Every 8 s |
| Flies | 10 hexes a second | 5 hexes a second |
| Hits | 1 hex | 7: the one aimed at, and half as hard the 6 around it |
| Damage to a compact squad | 1.1 of its 70 to 140 health | The same in the middle, half of it around it |
| Aims by itself at | The nearest enemy | The hex with the most enemies in and around it |
| Aims ahead | Yes | No, so squads on the move walk out of it |

- Damage is about a third of what was first planned, in close fights too. With the first numbers a battle was over in under two minutes; now the machine against itself takes about 4½, and one pair of hands about 7. The army of the machine has a fifth less nerve against a player (`TIMID` in `src/sim/battle.ts`), so that one pair of hands is done within ten minutes; it needs about eight.
- The ranges keep the proportions of Total War: Warhammer, where handgunners reach 145, crossbows 160, mortars 380 and great cannons 450 (from player wikis): artillery reaches about two and a half times as far as shooters.
- A volley of shooters hits its target if that is still within a hex of where it was aimed, so in practice it can't be dodged.
- So a cannon does at best half of what shooters do to a lone squad, but it can hit seven squads at once, and it shakes them all.
- **Spilling.** A quarter of a volley's damage also goes to the hex just before the target and the hex just behind it, on the line of the shot, if a friend stands there. Shooting over your own front line costs it a little; shooting from the side doesn't. Friends around the place where a cannonball lands take a quarter of the damage too.
- Being hit by friends doesn't cost morale, as shooters fire by themselves and the player may not have wanted it.
- Between two targets that are about as near, shooters take the one where nothing spills. An order to attack a squad goes before all of this.
- Shooters have no smallest distance: they shoot at an enemy right next to them for as long as it lets them, because it is busy with somebody else, looks away or is a shooter too.
- Everybody can fight by hand. Shooters and the crews of cannons don't start it, but strike back as soon as somebody strikes them, and don't shoot until that is over. Theirs are the weakest blows.
- Shooters step back by themselves when an enemy is on its way to them, within 2 hexes, and there is room. From one that stands there or is busy they don't.

### Health

- A squad strikes and shoots at 100%, 90%, 70% and 50% with a cap of 100%, 80%, 50% and 30%. In between nothing changes.
- Healing starts 8 seconds after the last blow, at about 1% a second.

### Morale: numbers to start with

Morale is the squad's maximum plus everything that works on it, and never more than the maximum. The same cause doesn't add up; it starts its time again.

Maximum: hero 100, swords 60, pikes 55, riders 50, shooters 40, cannons 35.

| Cause | Morale | For |
| --- | --- | --- |
| Health cap at 80% / 50% / 30% | -5 / -15 / -35 | good |
| Clearly worse off than the enemy it fights, or struck by more squads than it has hexes | -5 | while it lasts |
| Lost 10% / 20% of its health within 10 seconds | -10 / -20 | 10 s |
| Attacked from the flank / from behind | -10 / -20 | while it lasts, and 10 s more |
| Charged from the front / flank / behind | -8 / -15 / -25 | 10 s |
| Hit by a cannon | -10 | 10 s |
| A friend breaks within 3 hexes | -8 | 15 s |
| The general falls | -15, then -8 | 30 s, then good |
| Changing formation | -5 | until it is done |
| Friends on both sides | +5 | while it lasts |
| The hero within 4 hexes | +10 | while it lasts |
| An enemy squad breaks within 3 hexes | +5 | 15 s |
| It has just calmed down | +15 | 20 s |

- When about two thirds of an army is dead, gone or running, the rest breaks and the battle is over. Nobody hunts for the last squad.
- Morale shows on the flag: it droops when shaken and turns white when running.

### The enemy

- It never comes for you: if nobody attacks, the battle doesn't end.
- An enemy squad that is shot at and can't hit back goes for whoever is shooting.

### Screen

- Before the start the player drags squads around their zone. A button at the top starts the battle.
- To choose which way a squad faces, hold the button with the arrow and swipe that way. Its six slices are equally wide, like a map from above, so that a thumb finds each of them; the big arrow on the snow shows the way as it is seen on the board. The hexes in front of the squad show too: open, orange, with arrows in them, so that nobody takes them for the filled gold ones it stands on. A squad on its way will look there when it arrives. Hooking the end of a drag round works too. Without a hook it faces the nearest enemy there, or the way it went.
- The minimap, sugar and building panels go, and the cards get the full width.
- Three formation buttons appear when a squad is chosen.
- The way to an attack by hand is red, any other way is gold. For shooters and cannons it is a move like any other, to where they reach, and the red arc of their shots goes on from there to the target.
- **Moves and charges are straight lines.** The owner's words: it is up to the player to find the angle. Woods, slopes and enemies close by don't bend the way. Only what nobody can walk through does, cliffs and enemies in the way, and it is straight in between. The figures walk on that line too, not from the middle of one hex to the next. (Riders used to go round to a flank by themselves, and looked lost.)
- **Every figure walks by itself.** The formation says who stands where, and each figure makes for its place with a speed and a direction of its own. It only goes the way it looks, and the faster it goes, the harder it is to turn. Those on foot are at full speed at once and turn as they run. Horses need a moment for both and ride a bend. A cannon hardly steers while it rolls: it stops, turns and rolls on. The squad has the same limits, more roughly, so that its figures can keep up: seconds to its full speed, how fast it turns, and how sharp a bend it takes without stopping (`moves` in `src/sim/units.ts`; those of a figure are in `src/view/steer.ts`).
- A cannon takes aim for a moment after it has turned, and whoever shoots looks at their target, so that no shot leaves a barrel that points elsewhere.
- Squads turn before they set off, so that nobody walks sideways. Only a squad on foot that is pulled back a step or two from the enemy walks backwards. (A squad that gets out of a fight or runs doesn't wait.)
- **A new order counts at once.** A squad that is between two hexes when it is sent back, or sharply to one side, stops there, turns once and goes straight on. It turns quickly then, as a scattered one always does. Before, it finished the step first, stopped, and only then turned: riders looked as if they couldn't make up their minds.
- Round a corner a squad keeps its shape: the figures inside the bend wait, those outside hurry.
- **Nobody walks through a mountain.** A squad goes round it in a wide bend, so that all of it has room. Where there isn't enough, its figures close up beside the rocks and spread out again behind them, scattered ones most, as they are the widest. Whoever is cut off by a rock walks round it and catches up. The rules only know that nobody can stand on those hexes.
- On the last three hexes a squad takes up the front it is to have there, and every figure walks straight to its own place. It doesn't arrive first and wheel around then. A move of up to three hexes needs no turning before it either. Cannons do turn first, and once more when they are there.
- A squad looks at every hex whether the place it is going to is still free, and otherwise goes to another one from there. A figure is never drawn moving much faster than it can run.
- While a squad is dragged, its hexes are outlined brightly and its flag floats above the finger, coloured by what it would do there.

## Open

### Later, if the battle is fun

- Ammunition, tiredness, monsters that cause fear, choosing an army, points for holding zones.

### To find out by playing

- Is the enemy too easy? One order every eight seconds, always at the nearest enemy, beats it nearly every time.
- How big should the map be, and how long the march? The size, the zone and the terrain are at the top of `src/sim/map.ts`; the zone doesn't change with the map.
- Is 12 the right number of squads for one pair of hands?
- Are three formations worth their buttons?
- Is slowing time enough, or should orders be given in rounds?
