// The machine against itself, for balance: `npm run duel -- 40`. It reports and never fails.
// Both sides are alike, so each should win about half the time. A battle should last about four to eight minutes.
import { advance, demoBattle } from '../src/sim/battle.ts';
import { ORDER } from '../src/sim/units.ts';

const many = Number(process.argv[2] ?? 30),
  wins = [0, 0],
  times = [],
  tally = Object.fromEntries(ORDER.map((k) => [k, { dead: 0, fled: 0, breaks: 0, calmed: 0 }]));
let open = 0,
  spent = 0,
  steps = 0;
for (let seed = 1; seed <= many; seed++) {
  const battle = demoBattle(seed),
    w = battle.world,
    began = performance.now();
  while (!w.over && w.time < 1200) {
    advance(battle);
    steps++;
    for (const e of w.events) {
      if (e.k === 'dead') tally[e.type].dead++;
      if (e.k === 'fled') tally[e.type].fled++;
      if (e.k === 'break') tally[e.type].breaks++;
      if (e.k === 'calm') tally[w.byId.get(e.id).type].calmed++;
    }
    w.events.length = 0;
  }
  spent += performance.now() - began;
  if (!w.over) {
    open++;
    continue;
  }
  wins[w.over.winner]++;
  times.push(w.time);
}
times.sort((a, b) => a - b);
const at = (k) => Math.round(times[Math.floor((times.length - 1) * k)] ?? 0);
console.log(
  `${many} battles: toys won ${wins[0]}, mice won ${wins[1]}, no end in 20 minutes ${open}`,
);
console.log(`length: shortest ${at(0)} s, middle ${at(0.5)} s, longest ${at(1)} s`);
console.log(`${(spent / steps).toFixed(3)} ms a step`);
console.table(tally);
