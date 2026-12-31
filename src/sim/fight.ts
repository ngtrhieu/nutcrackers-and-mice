// Close fights: who strikes whom, charges, and getting out again.
import { FORM, angle } from './forms.ts';
import { GROUND, NEAR } from './map.ts';
import { EFFECT, FIT, affect } from './morale.ts';
import { ready, settled } from './ranks.ts';
import { BONUS } from './units.ts';
import { DT, type World } from './world.ts';
import type { Angle, Cell, Squad } from './types.ts';

const HARDER: Record<Angle, number> = { front: 1, any: 1, flank: 1.3, rear: 1.6 };
/** Seconds of standing still before a squad is braced, and hexes to run for a full charge. */
export const BRACED = 2,
  FULL = 5,
  /** Seconds until whoever a charge has knocked down is up again. */
  DOWN = 2,
  /** Seconds a charge can last, and seconds from its end until the squad can charge again. */
  LASTS = 8,
  AGAIN = 15;
const FADES = 8;

/** Do these two stand next to each other? */
export const joined = (a: Squad, b: Squad) =>
  a.cells.some((c) => NEAR[c].some((n) => n >= 0 && b.cells.includes(n)));
/** The enemies that are fighting this squad right now, also between two of their blows. */
export const struck = (w: World, s: Squad) => {
  const out: Squad[] = [];
  for (const [id, t] of s.by) {
    const q = w.byId.get(id);
    if (!q || w.time - t > 1) s.by.delete(id);
    else if (w.time - t < 0.2) out.push(q);
  }
  return out;
};
/** It is in a fight, and can't just walk away. */
export const locked = (w: World, s: Squad) =>
  w.time >= s.leaving && (!!s.foe || struck(w, s).some((q) => !s.slipped.has(q.id)));

/** How hard a squad strikes, before anything about the other one. */
function force(w: World, s: Squad) {
  const left = s.charge * Math.max(0, 1 - (w.time - s.chargeAt) / FADES);
  return s.u.strike * FIT[s.cap] * (1 + s.u.charge * left);
}
/** From where `s` stands to `t`. The worst of all the hexes where they touch. */
function from(s: Squad, t: Squad): Angle {
  if (t.mode === 'rout') return 'rear';
  let out: Angle = t.form === 'scattered' ? 'any' : 'rear';
  if (out === 'any') return out;
  for (const c of t.cells)
    NEAR[c].forEach((n, k) => {
      if (n < 0 || !s.cells.includes(n)) return;
      const a = angle(t.form, t.dir, k);
      if (a === 'front' || (a === 'flank' && out === 'rear')) out = a;
    });
  return out;
}
const armour = (t: Squad) => (t.mode === 'rout' ? 1 : FORM[t.form].hurt);

/** Every squad fights for itself: it strikes, waits, and strikes again, at whoever is in reach in front of it. What the other one is
 * doing, whether it fights back, turns, leaves or runs, makes no difference to that. Only how it stands does, when the blow lands. */
export function fights(w: World, s: Squad) {
  if (s.leaving && w.time >= s.leaving) s.leaving = 0;
  // Whoever hunts somebody who runs strikes on the way, as soon as it has caught up.
  const prey = s.order?.kind === 'attack' && s.order.hunts ? w.byId.get(s.order.target) : null;
  if (prey?.mode === 'rout' && !s.u.shoots && !s.leaving && !struck(w, s).length)
    if (w.apart(s, prey) <= 1) {
      s.foe = 0;
      if (s.rush) spend(w, s);
      strike(w, s, [{ q: prey, share: settled(s) }]);
      return;
    }
  if (s.mode === 'rout' || s.into !== null || s.leaving) {
    s.foe = 0;
    return;
  }
  // Whoever can shoot goes on shooting, even at somebody right next to it, until it is struck. Then it strikes back.
  if (s.u.shoots && !struck(w, s).length) {
    s.foe = 0;
    return;
  }
  const want = s.order?.kind === 'attack' ? s.order.target : 0;
  let main: Squad | null = null;
  const blows: Blow[] = [];
  for (const c of s.cells) {
    let best: Squad | null = null,
      there: Cell = c,
      worth = -1;
    // Of two that are as good, the two armies take mirrored ones.
    for (let i = 0; i < 6; i++) {
      const k = s.side ? (8 - i) % 6 : i,
        n = NEAR[c][k];
      if (n < 0) continue;
      const side = angle(s.form, s.dir, k);
      if (side !== 'front' && side !== 'any') continue;
      for (const q of w.on[n]) {
        if (q.side === s.side || !q.cells.includes(n)) continue;
        const v =
          (q.id === want ? 8 : 0) +
          (q.id === s.foe ? 4 : 0) +
          (q.mode === 'rout' ? 0 : 2) +
          1 -
          q.health / q.u.health;
        if (v > worth) {
          worth = v;
          best = q;
          there = n;
        }
      }
    }
    if (!best) continue;
    blows.push({ q: best, at: there, share: ready(s, c) });
    if (!main || (best as Squad).id === want) main = best;
  }
  if (!main) {
    s.foe = 0;
    return;
  }
  const t: Squad = main;
  // Striking at somebody who runs holds nobody up.
  if (t.mode === 'rout') {
    s.foe = 0;
    if (s.rush) spend(w, s);
  } else if (s.foe !== t.id) {
    if (!s.foe) s.met = w.time;
    s.foe = t.id;
    collide(w, s, t);
  }
  strike(w, s, blows);
}
/** Whom it strikes at, on which of their hexes, and with what share of the squad. */
export interface Blow {
  q: Squad;
  at?: Cell;
  share: number;
}
/** Wants to strike at these. Between two blows, and before enough of its figures are in their places, it still keeps them busy. */
function strike(w: World, s: Squad, blows: Blow[]) {
  for (const { q } of blows) q.by.set(s.id, w.time);
  if (w.time >= s.strikes && blows.some((b) => b.share)) w.strikers.push({ s, blows });
}
/** The share of a squad that is on its feet. */
export const standing = (w: World, s: Squad) => (w.time < s.down ? 1 - s.floored : 1);
/** Everybody whose time it is strikes. That comes after all charges of this step, so that it makes no difference who was asked first:
 * whoever has been knocked down can't strike until they are up again, and of a squad that is only partly down the others do. */
export function trade(w: World) {
  for (const { s, blows } of w.strikers) {
    const up = standing(w, s);
    if (up < 0.01) continue;
    s.strikes = w.time + s.u.every;
    w.say({ k: 'strike', side: s.side, x: s.x, z: s.z, id: s.id });
    for (const b of blows) if (b.share) blow(w, s, b, up);
  }
  w.strikers = [];
}
/** A charge knocks this much of a squad down. */
function floor(w: World, s: Squad, share: number) {
  s.floored = Math.max(share, w.time < s.down ? s.floored : 0);
  s.down = w.time + DOWN;
}
function blow(w: World, s: Squad, { q, at, share }: Blow, up: number) {
  const high = (o: Squad) => (GROUND[o.cell] === 'hill' ? 1 : 0),
    a = from(s, q),
    slope = 1 + 0.12 * (high(s) - high(q)),
    woods = s.type === 'rider' && GROUND[q.cell] === 'woods' ? 0.7 : 1,
    good = BONUS[s.type][q.type] ?? 1;
  w.hit(q, force(w, s) * s.u.every * share * up * HARDER[a] * slope * woods * armour(q) * good, at);
  if (a === 'flank' || a === 'rear') affect(q, 'flanked', EFFECT[a], w.time);
  w.say({ k: 'hurt', side: q.side, x: q.x, z: q.z, id: q.id, shot: false });
}
/** How strong the charge is that a squad is running now, 0 to 1. It counts from a few hexes before the enemy on. */
export function charging(w: World, s: Squad): number {
  if (s.into === null || !s.u.impact || !rushes(w, s)) return 0;
  return Math.min(1, (s.run + s.step) / FULL);
}
/** Is this squad charging? It begins on the last hexes before whoever it attacks, and goes on until it is over. */
export function rushes(w: World, s: Squad) {
  if (s.order?.kind !== 'attack' || s.u.shoots || s.phase !== 'in' || s.mode === 'rout')
    return false;
  if (w.time < s.ready) return false;
  const t = w.byId.get(s.order.target),
    d = t ? w.apart(s, t) : 0;
  return !!t && (s.rush > 0 || (d > 1 && d <= 4));
}
/** A charge has begun or goes on. It is over when it has caught somebody, has lasted long enough, or is called off. */
export function rush(w: World, s: Squad) {
  if (!rushes(w, s)) {
    if (s.rush) spend(w, s);
  } else if (s.rush || s.into !== null) {
    s.rush += DT;
    if (s.rush >= LASTS) spend(w, s);
  }
}
/** However it ended, the next one has to wait. Until then the squad walks, and its run counts for nothing. */
function spend(w: World, s: Squad) {
  s.rush = s.run = 0;
  s.ready = w.time + AGAIN;
}
/** The moment two squads meet, if one of them was running. */
function collide(w: World, s: Squad, t: Squad) {
  const power = Math.min(1, s.run / FULL),
    hits = power >= 0.35 && s.u.impact > 0;
  s.run = 0;
  if (hits || s.rush) spend(w, s);
  if (!hits) return;
  const a = from(s, t),
    braced =
      a === 'front' &&
      FORM[t.form].braces &&
      t.still > 0 &&
      w.time - t.still >= BRACED &&
      !t.leaving;
  s.charge = braced ? power * (t.type === 'pike' ? 0 : 0.4) : power;
  s.chargeAt = w.time;
  // Pikes that stand ready turn a charge against the riders.
  if (braced && t.type === 'pike' && s.type === 'rider') w.hit(s, s.u.impact * power);
  w.hit(t, s.u.impact * s.charge * HARDER[a]);
  // Whoever got the worst of it goes down: those who were charged, or those who ran into pikes.
  if (s.charge) floor(w, t, s.charge);
  else floor(w, s, power);
  const heavy = s.type === 'rider' ? 1 : 0.5,
    e = EFFECT[a === 'rear' ? 'chargedRear' : a === 'flank' ? 'chargedFlank' : 'chargedFront'];
  if (s.charge) affect(t, 'charged', [e[0] * heavy * (braced ? 0.5 : 1), e[1]], w.time);
  w.say({
    k: 'impact',
    side: s.side,
    x: (s.x + t.x) / 2,
    z: (s.z + t.z) / 2,
    id: s.id,
    target: t.id,
    strength: power,
    landed: s.charge,
  });
}
/** It turns and gets away. Whoever was fighting it goes on striking until it is out of reach. */
export function leave(w: World, s: Squad) {
  for (const q of w.squads) if (q.foe === s.id || s.by.has(q.id)) s.slipped.add(q.id);
  s.leaving = w.time + (s.u.leave ?? 0);
  s.foe = 0;
  s.run = 0;
  affect(s, 'leaving', s.type === 'rider' ? EFFECT.slipAway : EFFECT.leave, w.time);
  w.say({ k: 'leave', side: s.side, x: s.x, z: s.z, id: s.id });
}
