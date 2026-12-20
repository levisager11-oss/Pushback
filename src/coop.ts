// Co-op: shifts for two to four players who run one airport together.
//
// Every co-op shift is made for the number of players in the room. At Meridian International
// (the co-op airport) more players get a bigger airport: more gates, trucks and traffic. At the
// six campaign airports every gate is open, and more players bring more trucks, more room in
// the holding pattern and busier waves. Upgrades bought alone don't count here: everyone in the
// room plays with the same kit.

import { profileWave, seeded, type Traffic } from "./sim/gen";
import { AIRPORTS, AIRPORT_LIST, SLOTS, coopId, hubId, isHub } from "./sim/airport";
import { noMods, type Bonus, type Fleet, type FlightSpec, type Kit, type Mods, type ShiftDef, type VehicleType } from "./sim/types";
import { baseKit, waveScale } from "./modes";
export { waveScale };
import type { SimOpts } from "./sim/sim";

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const clampPlayers = (n: number) => Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(n) || MIN_PLAYERS));

/** "hub" stands for Meridian International in co-op setups, whatever its size. */
export const HUB = "hub";
export const realAirport = (airport: string, players: number) => (airport === HUB ? hubId(clampPlayers(players)) : coopId(airport));
/** The airports a room can play: Meridian first, then the campaign airports in order. */
export const COOP_AIRPORTS = [HUB, ...AIRPORT_LIST.map((a) => a.id)];
export const airportName = (airport: string) => AIRPORTS[airport === HUB ? hubId(2) : airport].name;

/** Room in the depots for one kind of vehicle (the second depot is always open in co-op). */
const room = (airport: string, type: VehicleType) => {
  const def = AIRPORTS[airport];
  return (def.depot[type]?.length ?? 0) + (def.depot2[type]?.length ?? 0);
};

/** What a co-op shift starts with. */
export function coopKit(airport: string, players: number): Kit {
  const def = AIRPORTS[airport];
  const n = clampPlayers(players);
  const gates = def.gates.length;
  const fleet: Fleet = {};
  if (isHub(airport)) {
    const per: Record<VehicleType, number> = { bags: 1.6, loader: 5, dolly: 5, fuel: 1.7, catering: 2.3, bus: 3, clean: 1.9, mech: 4, deice: 3, tug: 2.6, plough: 99 };
    for (const type of Object.keys(def.depot) as VehicleType[]) fleet[type] = Math.min(room(airport, type), Math.max(1, Math.ceil(gates / per[type])));
    return { gates, holdSlots: 2 + n, fleet };
  }
  const base = baseKit(airport.replace(/-co$/, "")).fleet;
  for (const type of Object.keys(def.depot) as VehicleType[]) {
    // One plough is enough for one runway, however many players there are.
    const extra = type === "plough" ? 0 : type === "mech" || type === "loader" ? Math.floor((n - 1) / 2) : n - 1;
    fleet[type] = Math.min(room(airport, type), Math.min(SLOTS, (base[type] ?? 1) + extra));
  }
  return { gates, holdSlots: 2 + n, fleet };
}

export function coopMods(): Mods {
  return { ...noMods(), depot2: true };
}

export const coopSimOpts = (players: number): SimOpts => ({ mods: coopMods(), coop: clampPlayers(players) });

/** Co-op waves are longer than waves alone, so their planes come a little further apart. */
export const COOP_SPREAD = 1.5;

function shell(id: string, airport: string, players: number, seed: number, name: string): ShiftDef {
  const p = AIRPORTS[airport].profile;
  return { id, airport, index: 0, name, kit: coopKit(airport, players), jobs: p.jobs, allow: p.allow, patience: 42, flights: [], airlines: p.airlines, star2: 0, star3: 0, bonus: { k: "nolate" }, coach: "", seed };
}

/** Waves one after the other, each starting a little after the last plane of the one before. */
function waves(airport: string, players: number, seed: number, count: number, first: number, traffic: Traffic, jobs: string[] | null, spread = COOP_SPREAD): FlightSpec[] {
  const def = AIRPORTS[airport];
  // A tiny airport's few stands fill up fast: its planes come further apart.
  if (def.gates.length <= 3) spread *= 1.6;
  const rnd = seeded(seed);
  const scale = waveScale(airport, players);
  let start = 3;
  const out: FlightSpec[] = [];
  for (let w = 0; w < count; w++) {
    const wave = profileWave(rnd, def, first + w, start, def.gates.length, jobs, traffic, scale, spread).map((f) => ({ ...f, wave: w }));
    out.push(...wave);
    start = Math.max(...wave.map((f) => f.at)) + 34;
  }
  return out.sort((a, b) => a.at - b.at);
}

// ----- Endless ------------------------------------------------------------------------------------

/** The co-op endless shift. The main co-op high-score list is Meridian International. */
export function coopEndlessShift(airport: string, players: number, seed: number): ShiftDef {
  const ap = realAirport(airport, players);
  return shell(`coop-endless-${airport}`, ap, players, seed, "Endless");
}

// ----- Free play -------------------------------------------------------------------------------------

export interface CoopFree {
  airport: string;
  traffic: Traffic;
  waves: number;
  canLose: boolean;
}

export function coopFreeShift(setup: CoopFree, players: number, seed: number): ShiftDef {
  const ap = realAirport(setup.airport, players);
  const shift = shell(`coop-free-${setup.airport}`, ap, players, seed, "Free play");
  shift.flights = waves(ap, players, seed, setup.waves, 1, setup.traffic, null);
  shift.star2 = Math.round(shift.flights.length * 0.7);
  shift.star3 = shift.flights.length;
  if (!setup.canLose) {
    shift.kit.holdSlots = 99;
    shift.patience = 9999;
  }
  return shift;
}

// ----- Co-op shifts -------------------------------------------------------------------------------

export interface CoopShift {
  /** "coop-<airport>-<n>", the same whatever the number of players. */
  id: string;
  airport: string;
  index: number;
  name: string;
  waves: number;
  first: number;
  traffic: Traffic;
  spread: number;
  bonus: Bonus;
}

const PLAN: { name: string; waves: number; first: number; traffic: Traffic; spread: number; bonus: Bonus }[] = [
  { name: "Crew briefing", waves: 3, first: 1, traffic: "light", spread: COOP_SPREAD, bonus: { k: "streak", n: 8 } },
  { name: "Rush hour", waves: 3, first: 1, traffic: "normal", spread: COOP_SPREAD, bonus: { k: "hold", sec: 10 } },
  // More planes per wave, but a little further apart: the big airports' wide-bodies need the time.
  { name: "All hands", waves: 3, first: 2, traffic: "normal", spread: COOP_SPREAD * 1.12, bonus: { k: "nolate" } },
];

export const COOP_SHIFTS: CoopShift[] = COOP_AIRPORTS.flatMap((airport) => PLAN.map((p, index) => ({ id: `coop-${airport}-${index + 1}`, airport, index, ...p })));
export const COOP_BY_ID: Record<string, CoopShift> = Object.fromEntries(COOP_SHIFTS.map((s) => [s.id, s]));
export const coopShiftsOf = (airport: string) => COOP_SHIFTS.filter((s) => s.airport === airport);

/** A co-op shift, made for this many players. */
export function coopShiftDef(c: CoopShift, players: number): ShiftDef {
  const ap = realAirport(c.airport, players);
  const seed = 7000 + COOP_SHIFTS.indexOf(c) * 131 + clampPlayers(players);
  const shift = shell(c.id, ap, players, seed, c.name);
  shift.index = c.index;
  shift.flights = waves(ap, players, seed, c.waves, c.first, c.traffic, null, c.spread);
  const n = shift.flights.length;
  shift.star2 = Math.round(n * 0.7);
  // Co-op shifts are long: three stars allow one late plane in twenty.
  shift.star3 = n - Math.floor(n / 20);
  shift.bonus = c.bonus.k === "streak" ? { k: "streak", n: Math.round(n * 0.55) } : c.bonus;
  return shift;
}

// ----- What a room plays ----------------------------------------------------------------------

export type CoopMode = "endless" | "shift" | "free";

/** What the host has picked in the room. */
export interface Pick {
  mode: CoopMode;
  /** "hub" or a campaign airport id. */
  airport: string;
  /** A co-op shift id, for mode "shift". */
  shift: string;
  free: CoopFree;
}

/** A shift as the host started it: everyone builds the same ShiftDef from it. */
export interface Setup extends Pick {
  players: number;
  seed: number;
  /** Counts the shifts played in this room, so messages about an older one are ignored. */
  run: number;
}

export const defaultPick = (): Pick => ({ mode: "endless", airport: HUB, shift: `coop-${HUB}-1`, free: { airport: HUB, traffic: "normal", waves: 3, canLose: true } });

export function shiftFor(s: Setup): ShiftDef {
  if (s.mode === "shift" && COOP_BY_ID[s.shift]) return coopShiftDef(COOP_BY_ID[s.shift], s.players);
  if (s.mode === "free") return coopFreeShift({ ...s.free, airport: s.airport }, s.players, s.seed);
  return coopEndlessShift(s.airport, s.players, s.seed);
}

/** The game mode a co-op shift runs as. */
export const gameMode = (s: Pick) => (s.mode === "endless" ? "endless" : s.mode === "free" ? "free" : "campaign") as "endless" | "free" | "campaign";

const MODES: CoopMode[] = ["endless", "shift", "free"];
const TRAFFIC: Traffic[] = ["light", "normal", "heavy"];

/** A pick that came over the network, checked: anything odd falls back to the default. */
export function cleanPick(p: unknown): Pick {
  const d = defaultPick();
  if (!p || typeof p !== "object") return d;
  const q = p as Partial<Pick>;
  const airport = COOP_AIRPORTS.includes(q.airport as string) ? (q.airport as string) : d.airport;
  const mode = MODES.includes(q.mode as CoopMode) ? (q.mode as CoopMode) : d.mode;
  const shift = COOP_BY_ID[q.shift as string]?.airport === airport ? (q.shift as string) : `coop-${airport}-1`;
  const f = (q.free ?? {}) as Partial<CoopFree>;
  const free: CoopFree = {
    airport,
    traffic: TRAFFIC.includes(f.traffic as Traffic) ? (f.traffic as Traffic) : "normal",
    waves: [2, 3, 5].includes(f.waves as number) ? (f.waves as number) : 3,
    canLose: f.canLose !== false,
  };
  return { mode, airport, shift, free };
}

/** A setup from the host, checked the same way (null if it isn't one). */
export function cleanSetup(s: unknown): Setup | null {
  if (!s || typeof s !== "object") return null;
  const q = s as Partial<Setup>;
  if (typeof q.run !== "number" || typeof q.seed !== "number" || typeof q.players !== "number") return null;
  return { ...cleanPick(q), players: clampPlayers(q.players), seed: q.seed | 0, run: q.run | 0 };
}
