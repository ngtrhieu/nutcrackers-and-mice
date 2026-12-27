// What a browser remembers between visits.
import type { Side } from '../sim/types.ts';

/** Every field here is in somebody's save: see AGENTS.md. */
export interface Save {
  chapter: number;
  music: number;
  sound: number;
  foe: number;
  side: Side;
}

const SAVE = 'nutcrackers.save';

export function readSave(): Save {
  const save: Save = { chapter: 0, music: 0.7, sound: 0.8, foe: 0, side: 0 };
  try {
    Object.assign(save, JSON.parse(localStorage.getItem(SAVE) ?? '{}'));
  } catch {
    /* fresh start */
  }
  return save;
}
export function writeSave(save: Save) {
  try {
    localStorage.setItem(SAVE, JSON.stringify(save));
  } catch {
    /* private window */
  }
}
