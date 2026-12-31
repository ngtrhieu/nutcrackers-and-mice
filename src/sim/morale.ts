// Morale: what frightens a squad, and what gives it heart. Everything that changes it is in this one list.
import type { Squad } from './types.ts';

export type Cause =
  | 'worn'
  | 'losses'
  | 'losing'
  | 'flanked'
  | 'charged'
  | 'shelled'
  | 'leaving'
  | 'panic'
  | 'general'
  | 'leaderless'
  | 'forming'
  | 'company'
  | 'hero'
  | 'cheer'
  | 'calm';
export const GOOD = Infinity;
/** How much, and for how many seconds. */
export const EFFECT = {
  flank: [-10, 10],
  rear: [-20, 10],
  chargedFront: [-8, 10],
  chargedFlank: [-15, 10],
  chargedRear: [-25, 10],
  /** Hit by a cannon. */
  shelled: [-10, 10],
  leave: [-15, 10],
  /** Riders. */
  slipAway: [-5, 5],
  /** Its health is well below that of whoever it fights. */
  losing: [-5, 4],
  /** A friend breaks nearby. */
  panic: [-8, 15],
  /** The hero falls, for a while and then for good. */
  general: [-15, 30],
  leaderless: [-8, GOOD],
  forming: [-5, 3],
  company: [5, 2],
  hero: [10, 2],
  /** An enemy breaks nearby. */
  cheer: [5, 15],
  calm: [15, 20],
} satisfies Record<string, [by: number, secs: number]>;
/** With a healing cap of 100, 80, 50 and 30%. */
export const WORN: Record<number, number> = { 1: 0, 0.8: -5, 0.5: -15, 0.3: -35 };
/** How well a squad strikes and shoots, by its healing cap. */
export const FIT: Record<number, number> = { 1: 1, 0.8: 0.9, 0.5: 0.7, 0.3: 0.5 };
/** Below this share of its maximum a squad is shaken. */
export const SHAKEN = 0.4;
/** Seconds it runs at the least, and how often it may break. */
export const RUNS = 10,
  BREAKS = 2,
  /** And seconds without a blow or a shot before it can calm down. */
  PEACE = 4;

/** The same cause doesn't add up: it starts its time again, and the worst of it counts. */
export function affect(s: Squad, cause: Cause, [by, secs]: readonly [number, number], now: number) {
  const old = s.causes.get(cause);
  if (old && old.until > now && Math.abs(old.by) > Math.abs(by)) by = old.by;
  s.causes.set(cause, { by, until: now + secs });
}
/** What is left of its nerve, at most its maximum. It can be below zero. */
export function feel(s: Squad, now: number) {
  let sum = s.u.nerve;
  for (const [cause, e] of s.causes)
    if (e.until <= now) s.causes.delete(cause);
    else sum += e.by;
  return (s.morale = Math.min(s.u.nerve, sum));
}
export const shaken = (s: Squad) => s.morale < s.u.nerve * SHAKEN;
