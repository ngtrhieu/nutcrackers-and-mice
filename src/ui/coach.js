// Shows one thing at a time, when it is useful, and never again once you have done it.
const KEY = 'nutcrackers.learnt', touch = () => matchMedia('(pointer: coarse)').matches;
const STEPS = [
  { key: 'move', say: () => (touch() ? 'Put a finger on one of your squads and drag it where it should go.' : 'Pick up one of your squads with the mouse and drag it where it should go, like any piece on a board.'), when: () => true, on: ['march', 'take', 'attack', 'regroup'] },
  { key: 'select', say: () => (touch() ? 'Or tap a squad, then tap the snow. Hold a finger still and drag to choose several.' : 'Or click a squad and then right-click the snow. Drag a box around several to choose them all.'), when: (g) => g.world.time > 6, on: ['march', 'take', 'attack', 'regroup'] },
  { key: 'take', say: () => 'Villages pay for everything. Stand a squad in the nearest one and wait for the flag.', when: (g) => g.world.held(g.you) === 0, on: ['taken'] },
  { key: 'train', say: () => 'The cards below are new squads, and sugar buys them. Pick one.', when: (g) => g.world.held(g.you) > 0 && g.world.sides[g.you].sugar > 100, on: ['train'] },
  { key: 'repeat', say: () => 'Too much to do at once? Press the loop above a card and the castle keeps making that squad by itself.', when: (g) => g.world.sides[g.you].trained > 0 || g.world.time > 40, on: ['repeat'], most: 30 },
  { key: 'line', say: () => 'Hold the right button and drag to draw a line: that is exactly how they will stand.', when: (g) => !touch() && g.world.time > 45, on: ['line'], most: 25 },
  { key: 'pause', say: () => (touch() ? 'The pause button stops the clock. You can still give orders while it is stopped.' : 'Space stops the clock. You can still look around and give orders while it is stopped.'), when: (g) => g.world.time > 70, on: ['pause'], most: 14 },
  { key: 'build', say: () => (touch() ? 'Tap' : 'Click') + ' a village you hold to build a bakery, a watchtower or a workshop there.', when: (g) => g.world.time > 85 && g.world.sides[g.you].sugar > 150 && g.world.held(g.you) > 0, on: ['build'], most: 20 },
  { key: 'cast', say: () => 'You have candles to burn. The round tokens are magic: pick one, then a place.', when: (g) => g.world.sides[g.you].candles > 45 && g.world.squads.some((s) => s.side === g.you && s.mode === 'fight'), on: ['cast'], most: 20 },
];
export class Coach {
  constructor(game) { this.g = game; this.el = document.querySelector('#coach'); this.now = null; try { this.done = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { this.done = new Set(); } this.el.querySelector('button').addEventListener('click', () => { for (const s of STEPS) this.done.add(s.key); this.hide(); this.keep(); }); }
  keep() { try { localStorage.setItem(KEY, JSON.stringify([...this.done])); } catch { /* private window */ } }
  again() { this.done.clear(); this.keep(); }
  hide() { this.now = null; this.el.hidden = true; this.rest = 1.2; }
  did(what) { if (this.now?.on.includes(what)) { this.done.add(this.now.key); this.keep(); this.hide(); } else for (const s of STEPS) if (s.on.length === 1 && s.on[0] === what && !this.done.has(s.key)) { this.done.add(s.key); this.keep(); } }
  update(dt) {
    if ((this.rest = (this.rest ?? 1) - dt) > 0) return; if (this.now) { this.age += dt; if (this.now.most && this.age > this.now.most) { this.done.add(this.now.key); this.keep(); this.hide(); } return; }
    const s = STEPS.find((q) => !this.done.has(q.key)); if (!s || !s.when(this.g)) return; this.now = s; this.age = 0; this.el.querySelector('p').textContent = s.say(); this.el.hidden = false;
  }
}
