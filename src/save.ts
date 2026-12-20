// Progress is kept in localStorage. On Toki, the site's save script carries it to the player's account.

import type { State } from "./sim/types";

export interface Settings {
  music: number;
  sfx: number;
  voice: number;
  /** Show what the radio says as text. */
  subs: boolean;
  /** 1 = normal, 0.75 = relaxed (no high scores). */
  speed: number;
  lefty: boolean;
}

export interface Stats {
  flights: number;
  onTime: number;
  late: number;
  diverted: number;
  bestStreak: number;
  shifts: number;
  earned: number;
  bestWave: number;
  bought: number;
  /** Lifetime counts of special things: vip, med, wide, cargo, deice, repair, home. */
  tally: Record<string, number>;
}

export interface Save {
  v: 1;
  stars: Record<string, number>;
  best: Record<string, number>;
  bonus: Record<string, boolean>;
  money: number;
  sound: boolean;
  /** Coach hints the player has already seen. */
  seen: Record<string, boolean>;
  /** Upgrade levels, e.g. "island:veh.fuel" or "co:drive". */
  up: Record<string, number>;
  /** Best endless scores: standard kit, and own airport. */
  endless: { std: number; own: number };
  stats: Stats;
  set: Settings;
  ach: Record<string, boolean>;
  /** Co-op: best stars per co-op shift, best endless score per airport, and the name shown in rooms. */
  coopStars: Record<string, number>;
  coopBest: Record<string, number>;
  name: string;
  /** The daily shift: the day of the last one played, its best score that day, plays that day, and days played in all. */
  daily: { day: number; best: number; plays: number; days: number };
}

const KEY = "pushback.save";
const SHIFT_KEY = "pushback.shift";

const fresh = (): Save => ({
  v: 1,
  stars: {},
  best: {},
  bonus: {},
  money: 0,
  sound: true,
  seen: {},
  up: {},
  endless: { std: 0, own: 0 },
  stats: { flights: 0, onTime: 0, late: 0, diverted: 0, bestStreak: 0, shifts: 0, earned: 0, bestWave: 0, bought: 0, tally: {} },
  set: { music: 0.6, sfx: 0.8, voice: 0.8, subs: true, speed: 1, lefty: false },
  ach: {},
  coopStars: {},
  coopBest: {},
  name: "",
  daily: { day: 0, best: 0, plays: 0, days: 0 },
});

export function loadSave(): Save {
  const base = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const old = JSON.parse(raw) as Partial<Save>;
      // Saves from earlier versions lack the newer parts: fill them in.
      return { ...base, ...old, endless: { ...base.endless, ...old.endless }, stats: { ...base.stats, ...old.stats }, set: { ...base.set, ...old.set }, daily: { ...base.daily, ...old.daily } };
    }
  } catch {
    // No storage (private mode) or a broken save: start fresh.
  }
  return base;
}

export function storeSave(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Playing without storage still works; progress just isn't kept.
  }
}

export type Mode = "campaign" | "endless" | "endlessOwn" | "free" | "daily";

/** A shift that was closed in the middle. */
export interface ShiftSave {
  state: State;
  mode: Mode;
  /** Free play: what the player set up. */
  free?: unknown;
  /** Started at relaxed speed: stays off the high-score lists however it is finished. */
  relaxed?: boolean;
}

export function loadShift(): ShiftSave | null {
  try {
    const raw = localStorage.getItem(SHIFT_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as ShiftSave;
    return s?.state?.v === 2 && !s.state.over && s.mode ? s : null;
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
