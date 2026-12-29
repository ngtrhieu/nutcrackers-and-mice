// What each level teaches, in the order it is needed. One thing at a time, and nothing is on the table before it has been explained.
import type { Game } from '../app/game.ts';
import type { LessonKey, Spot, Squad, UnitKey, Village } from '../sim/types.ts';
import type { Mark, Step, Sum } from './coach.ts';

const touch = () => matchMedia('(pointer: coarse)').matches,
  far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

function eyes(g: Game) {
  // where things are on the screen
  const inside = (p: number[] | null) => {
    const W = innerWidth,
      H = innerHeight,
      x = Math.min(W - 44, Math.max(44, p?.[0] ?? W / 2)),
      y = Math.min(H - 150, Math.max(W < 760 && H > W ? 140 : 112, p?.[1] ?? 0)),
      q: Mark = [x, y];
    q.off = !p || Math.hypot(x - p[0], y - p[1]) > 40;
    q.edge = !p || p[0] < W * 0.2 || p[0] > W * 0.8 || p[1] < H * 0.28 || p[1] > H * 0.7;
    return q;
  };
  const spot = (x: number, z: number, up = 0.4) => {
      const q = inside(
        g.cam.screen(x, g.world.board.height(x, z) + up, z, innerWidth, innerHeight),
      );
      q.world = [x, z];
      return q;
    },
    thing = (o: Spot | undefined, up = 0.9) => o && spot(o.x, o.z, up);
  const el = (q: string, k = 0.2) => {
    const r = document.querySelector(q)?.getBoundingClientRect();
    return r?.width ? [r.left + r.width / 2, r.top + r.height * k] : null;
  };
  // First a squad has to be chosen that isn't on its way already: point at one, and only then at where to send it.
  const aim = (o: Spot | undefined, up?: number) => {
    if (!needed(g)) return thing(o, up);
    const l = g.world.mine(0).filter((s) => !sent(s));
    return thing(l.find((s) => !thing(s)?.off) ?? l[0] ?? g.world.mine(0)[0]); // rather one that is on the screen
  };
  // The cards are in the panel beside the castle, which has to be open first.
  const sign = () => {
      const { sites } = g.hud,
        home = g.world.castles[0];
      return (sites.seen(home) && el('.site', 0.5)) || thing(home, 3.6);
    },
    inPanel = (q: string, k?: number) => (g.hud.sites.out ? el(q, k) : sign());
  let was: [number, number] | null = null;
  const looked = () => {
    const c = g.cam.want;
    was ??= [c.x, c.z];
    return Math.hypot(c.x - was[0], c.z - was[1]) > 3;
  };
  return { spot, thing, el, aim, looked, inPanel };
}
/** What to say about the panel, or how to open it. */
const opened = (g: Game, text: string) =>
  g.hud.sites.out ? text : `${touch() ? 'Tap' : 'Click'} the sign above your castle.`;
const send = () => (touch() ? 'tap' : 'right-click'),
  Send = () => (touch() ? 'Tap' : 'Right-click'),
  // On its way somewhere, or in no state to go.
  sent = (s: Squad) => !!s.order || s.mode === 'fight' || s.mode === 'rout',
  /** Somebody to choose, if the player holds nobody who is still waiting for an order. */
  needed = (g: Game) => {
    const held = g.controls.chosen(),
      l = g.world.mine(0);
    if (held.some((s) => !sent(s))) return undefined;
    return l.find((s) => !sent(s)) ?? (held.length ? undefined : l[0]);
  },
  first = (g: Game, text: string) =>
    needed(g)
      ? `${touch() ? 'Tap' : 'Click'} ${g.controls.sel.size ? 'the next' : 'a'} squad, to choose it.`
      : text;

export const LESSONS: Record<LessonKey, (g: Game) => Step[]> = {
  // ---------- one: move, fight, take a village ----------
  steps(g) {
    const w = g.world,
      { spot, thing, aim } = eyes(g),
      v = w.villages[2],
      mice = () => w.foes(0).filter((s) => s.mode !== 'rout' && far(s, v) < 7),
      beaten = () => !mice().length,
      moved = (s: Sum) => s.march || s.attack || s.take || s.regroup;
    return [
      {
        say: () =>
          touch()
            ? 'Put a finger on this squad and drag it over here.'
            : 'Pick up this squad and drag it over here.',
        at: () => spot(-7, 7.3),
        from: () => thing(w.mine(0)[0], 0.5),
        move: 'carry',
        done: moved,
      },
      {
        say: () => first(g, `${Send()} the mice to attack.`),
        at: () => aim(mice()[0]),
        skip: true,
        done: (s) => s.attack || beaten() || mice()[0].mode === 'fight',
      },
      {
        say: () => first(g, `${Send()} the mice again, to send this one too.`),
        at: () => aim(mice()[0]),
        skip: true,
        done: () =>
          beaten() || w.mine(0).every((s) => s.order?.kind === 'attack' || s.mode === 'fight'),
      },
      { say: 'They know what to do. Watch!', at: () => thing(mice()[0]), skip: true, done: beaten },
      {
        say: () => first(g, `Well fought. Now ${send()} the village.`),
        at: () => aim(v, 1.2),
        skip: true,
        done: (s) => s.take || v.owner === 0 || (v.by === 0 && v.hold > 0),
      },
      {
        say: 'Stay there until the flag is yours.',
        at: () => thing(v, 2),
        skip: true,
        done: () => v.owner === 0,
      },
    ];
  },
  // ---------- two: sugar, and what it buys ----------
  sugar(g) {
    const w = g.world,
      S = w.sides[0],
      { thing, el, aim, looked, inPanel } = eyes(g),
      [a, , b] = w.villages,
      m = w.villages[6],
      ours = (v: Village) => v.owner === 0,
      card = (t: UnitKey) => `.card[data-type=${t}]`,
      going = (v: Village) => ours(v) || (v.by === 0 && v.hold > 0);
    return [
      {
        say: 'Villages earn sugar. Take this one!',
        at: () => thing(a, 1.2),
        done: () => going(a) || going(b),
      },
      {
        say: 'Stay there until the flag is yours.',
        at: () => thing(ours(b) || b.by === 0 ? b : a, 2),
        done: () => w.held(0) > 0,
      },
      {
        reveal: ['sugar'],
        say: 'Your sugar. It comes in by itself, and faster with every village.',
        at: () => el('#sugar', 0.9),
        last: 6.5,
      },
      {
        reveal: ['cards'],
        say: () =>
          S.sugar < 100
            ? 'Nearly enough sugar for this card…'
            : opened(g, `Sugar buys squads. ${touch() ? 'Tap' : 'Click'} this card!`),
        at: () => inPanel(card('guard')),
        done: (s) => s.train || S.trained > 0,
      },
      {
        say: 'The ring fills up, and a new squad walks out of your castle.',
        at: () => thing(w.castles[0], 1.6),
        done: () => S.trained > 0,
      },
      {
        say: () =>
          touch()
            ? 'Slide the snow with one finger to look around.'
            : 'Look around with W A S D, or click the map.',
        at: () => (touch() ? [innerWidth / 2, innerHeight * 0.45] : el('#map', 0.3)),
        done: looked,
      },
      {
        say: 'Now take this village too.',
        at: () => thing(ours(b) ? a : b, 1.2),
        skip: true,
        done: () => w.held(0) > 1 || (going(a) && going(b)),
      },
      {
        reveal: ['loop'],
        say: () =>
          opened(g, 'Press the loop, and your castle keeps making them. One kind at a time.'),
        at: () => inPanel('.loop', 0.5),
        done: () => !!w.castles[0].loop,
      },
      {
        reveal: ['second'],
        say: 'A new card! Tin Fusiliers shoot from far away. Keep them behind the others.',
        at: () => inPanel(card('shot')),
        last: 8,
        done: (s) => s.train,
      },
      {
        say: () =>
          w.mine(0).length < 5
            ? `Three mouse squads guard this one. Wait until you have 5 squads. You have ${w.mine(0).length}.`
            : first(g, `Now all together, one after the other. ${Send()} the village!`),
        at: () => (w.mine(0).length < 5 ? thing(m, 1.2) : aim(m, 1.2)),
        done: () => ours(m),
      },
    ];
  },
  // ---------- three: how to win ----------
  keep(g) {
    const w = g.world,
      { thing, el, aim, inPanel } = eyes(g),
      keep = w.castles[1],
      home = w.castles[0],
      raid = () => w.foes(0).filter((s) => s.raid),
      hurt = () =>
        w
          .mine(0)
          .filter((s) => s.mode !== 'rout' && s.figs.length < s.u.n * 0.7 && !s.mending)
          .sort((a, b) => a.figs.length - b.figs.length)[0];
    return [
      {
        reveal: ['castles'],
        say: 'This is their Keep. Knock it down and you win!',
        at: () => el('.castle.them', 0.95),
        last: 6,
      },
      {
        say: 'And this is yours. Lose it and you lose.',
        at: () => el('.castle.us', 0.95),
        last: 5,
      },
      {
        say: () =>
          raid().length
            ? 'They are coming! Fight beside your castle. It shoots too.'
            : home.loop
              ? `Now build up to 5 squads. You have ${w.mine(0).length}.`
              : opened(g, 'Set a loop going. You want 5 squads.'),
        at: () =>
          raid().length ? thing(raid()[0]) : home.loop ? thing(home, 1.6) : inPanel('.loop', 0.5),
        done: () => w.mine(0).length >= 5 && !raid().length && !w.waves.length,
      },
      {
        say: 'This squad is hurt. Bring it home, and the fallen are stood up again.',
        at: () => thing(hurt()),
        skip: true,
        done: () => !hurt(),
      },
      {
        say: () =>
          first(g, `Time to win. Send your squads to the Keep, one after the other. ${Send()} it!`),
        at: () => aim(keep, 1.6),
        done: () => w.mine(0).filter((s) => s.order?.castle).length > 1,
      },
      {
        say: 'It shoots back. If a squad breaks, bring it home to mend, then come again.',
        at: () => thing(keep, 1.6),
        last: 9,
      },
    ];
  },
  // ---------- later: one word about each new thing, until these have levels of their own ----------
  pikes(g) {
    const { inPanel } = eyes(g);
    return [
      {
        say: 'New cards! Pikes beat riders, three to one.',
        at: () => inPanel('.card[data-type=pike]'),
        last: 8,
      },
    ];
  },
  shops(g) {
    const w = g.world,
      { thing } = eyes(g),
      v = () => w.villages.find((o) => o.owner === 0 && !o.build && !o.making);
    return [
      {
        say: () => `${touch() ? 'Tap' : 'Click'} a village of yours to build something in it.`,
        at: () => thing(v(), 1.2),
        done: (s) => s.build,
      },
    ];
  },
};
