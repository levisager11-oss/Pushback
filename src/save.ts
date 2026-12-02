// Progress is kept in localStorage. On Toki, the site's save script carries it to the player's account.

import type { State } from "./sim/types";

export interface Save {
  v: 1;
  stars: Record<string, number>;
  best: Record<string, number>;
  bonus: Record<string, boolean>;
  money: number;
  sound: boolean;
  /** Coach hints the player has already seen. */
  seen: Record<string, boolean>;
}

const KEY = "pushback.save";
const SHIFT_KEY = "pushback.shift";

const fresh = (): Save => ({ v: 1, stars: {}, best: {}, bonus: {}, money: 0, sound: true, seen: {} });

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Partial<Save>) };
  } catch {
    // No storage (private mode) or a broken save: start fresh.
  }
  return fresh();
}

export function storeSave(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Playing without storage still works; progress just isn't kept.
  }
}

export interface ShiftSave {
  state: State;
}

export function loadShift(): ShiftSave | null {
  try {
    const raw = localStorage.getItem(SHIFT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as ShiftSave;
    return s?.state?.v === 2 && !s.state.over ? s : null;
  } catch {
    return null;
  }
}

export function storeShift(s: ShiftSave | null): void {
  try {
    if (s) localStorage.setItem(SHIFT_KEY, JSON.stringify(s));
    else localStorage.removeItem(SHIFT_KEY);
  } catch {
    // See storeSave.
  }
}
