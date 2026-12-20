// Badges players earn. The same ids are listed in toki.json, where Toki shows them.

import { coopShiftsOf, HUB } from "./coop";
import type { Save } from "./save";
import { AIRPORT_LIST } from "./sim/airport";
import { shiftsOf, SHIFTS } from "./sim/shifts";
import type { State } from "./sim/types";
import { DE } from "./strings-de";
import { T } from "./strings";
import { ownedCount } from "./upgrades";

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  /** Has the player earned it? Looked at after every shift (state is that shift, if one just ended). */
  got: (save: Save, state: State | null) => boolean;
}

const passed = (save: Save, airport: string) => shiftsOf(airport).every((s) => (save.stars[s.id] ?? 0) >= 1);
const stars = (save: Save) => SHIFTS.reduce((a, s) => a + (save.stars[s.id] ?? 0), 0);
const threes = (save: Save) => SHIFTS.filter((s) => save.stars[s.id] === 3).length;
const bonuses = (save: Save) => Object.values(save.bonus).filter(Boolean).length;
const tally = (save: Save, k: string) => save.stats.tally[k] ?? 0;

const DONE: [string, string, string][] = [
  ["island", "Island hopper", "🏝️"],
  ["country", "Country roads", "🌳"],
  ["winter", "Snow patrol", "❄️"],
  ["city", "Big city nights", "🏙️"],
  ["night", "Night owl", "🌙"],
  ["coast", "Chief of the ramp", "🏆"],
];

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-pushback", name: "First pushback", description: "Send your first plane off on time.", icon: "🛫", got: (s) => s.stats.onTime >= 1 },
  { id: "three-stars", name: "Spotless shift", description: "Earn three stars in a shift.", icon: "⭐", got: (s) => threes(s) >= 1 },
  { id: "ten-perfect", name: "Perfectionist", description: "Earn three stars in ten shifts.", icon: "🌟", got: (s) => threes(s) >= 10 },
  { id: "all-stars", name: "Every star", description: `Earn all ${SHIFTS.length * 3} stars of the campaign.`, icon: "💫", got: (s) => stars(s) >= SHIFTS.length * 3 },
  { id: "streak-10", name: "On a roll", description: "10 on-time departures in a row.", icon: "🔥", got: (s) => s.stats.bestStreak >= 10 },
  { id: "streak-20", name: "Clockwork", description: "20 on-time departures in a row.", icon: "⏱️", got: (s) => s.stats.bestStreak >= 20 },
  { id: "early-bird", name: "Early bird", description: "Send a plane off 25 seconds early.", icon: "🐦", got: (_s, st) => !!st && st.earlies.some((e) => e >= 25) },
  { id: "no-pause", name: "Live ops", description: "Pass a shift of 12 or more flights without pausing.", icon: "🎧", got: (_s, st) => !!st && st.over === "won" && !st.endless && st.flights.length >= 12 && st.pausedFor < 0.5 && st.onTime * 2 >= st.flights.length },
  { id: "bonus-5", name: "Extra mile", description: "Reach 5 bonus goals.", icon: "⚡", got: (s) => bonuses(s) >= 5 },
  { id: "bonus-20", name: "Overachiever", description: "Reach 20 bonus goals.", icon: "🎯", got: (s) => bonuses(s) >= 20 },
  ...DONE.map(([airport, name, icon]): Achievement => {
    const a = AIRPORT_LIST.find((x) => x.id === airport)!;
    return { id: `${airport}-done`, name, description: `Pass every shift at ${a.name}.`, icon, got: (s) => passed(s, airport) };
  }),
  { id: "vip-5", name: "Red carpet", description: "Send 5 private jets off on time.", icon: "🎩", got: (s) => tally(s, "vip") >= 5 },
  { id: "rescue-5", name: "Every second counts", description: "Send 5 rescue flights off on time.", icon: "🚑", got: (s) => tally(s, "med") >= 5 },
  { id: "wide-10", name: "Heavy metal", description: "Send 10 wide-body planes off on time.", icon: "🛬", got: (s) => tally(s, "wide") >= 10 },
  { id: "cargo-25", name: "Special delivery", description: "Send 25 cargo flights off on time.", icon: "📦", got: (s) => tally(s, "cargo") >= 25 },
  { id: "deice-10", name: "Ice breaker", description: "Send 10 de-iced planes off on time.", icon: "🧊", got: (s) => tally(s, "deice") >= 10 },
  { id: "repair-10", name: "Good as new", description: "Have 10 faults repaired.", icon: "🔧", got: (s) => tally(s, "repair") >= 10 },
  { id: "home-10", name: "Home advantage", description: "Park 10 planes at their airline's own gate and send them off on time.", icon: "🏠", got: (s) => tally(s, "home") >= 10 },
  { id: "endless-5", name: "Still standing", description: "Reach wave 5 of an endless shift.", icon: "🌊", got: (s) => s.stats.bestWave >= 5 },
  { id: "endless-10", name: "Unbreakable", description: "Reach wave 10 of an endless shift.", icon: "🗿", got: (s) => s.stats.bestWave >= 10 },
  { id: "endless-10k", name: "High flyer", description: "Score 10,000 points in an endless shift.", icon: "🚀", got: (s) => Math.max(s.endless.std, s.endless.own) >= 10000 },
  { id: "upgrades-10", name: "Investor", description: "Buy 10 upgrades.", icon: "💰", got: (s) => ownedCount(s) >= 10 },
  { id: "flights-500", name: "Frequent handler", description: "Handle 500 flights.", icon: "✈️", got: (s) => s.stats.onTime + s.stats.late >= 500 },
  { id: "team-player", name: "Team player", description: "Earn a star in a co-op shift with friends.", icon: "🤝", got: (s) => Object.values(s.coopStars ?? {}).some((v) => v > 0) },
  { id: "meridian-crew", name: "Meridian crew", description: "Earn three stars in every co-op shift at Meridian International.", icon: "🏜️", got: (s) => coopShiftsOf(HUB).every((c) => (s.coopStars ?? {})[c.id] === 3) },
];

/** A badge's German name and description (for Toki's page). */
export function badgeDe(a: Achievement): [string, string] {
  const [name, desc] = DE.badges[a.id] ?? [a.name, a.description];
  return [name, a.id === "all-stars" ? `Hol alle ${SHIFTS.length * 3} Sterne der Kampagne.` : desc];
}

/** A badge's name and description in the player's language. */
export const badgeText = (a: Achievement): [string, string] => (T.badges[a.id] ? badgeDe(a) : [a.name, a.description]);

/** The ids newly earned, already marked in the save. */
export function newlyEarned(save: Save, state: State | null): string[] {
  const out: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!save.ach[a.id] && a.got(save, state)) {
      save.ach[a.id] = true;
      out.push(a.id);
    }
  }
  return out;
}
