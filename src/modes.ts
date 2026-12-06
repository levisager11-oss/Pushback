// Endless shifts and free play: shifts that are put together while playing instead of written by hand.

import { AIRPORTS, isHub } from "./sim/airport";
import { profileWave, seeded, type Traffic } from "./sim/gen";
import { shiftsOf } from "./sim/shifts";
import { addFlights, addVehicle, openGate, vehicleRoom } from "./sim/sim";
import type { Card, FlightSpec, JobType, Kit, ShiftDef, State, VehicleType } from "./sim/types";
import { JOB_LETTER } from "./sim/types";
import { rngNext } from "./sim/geom";

/**
 * What an airport starts with outside the campaign: the kit of its third shift, plus one of every
 * kind of vehicle the airport has. Without that, a flight could ask for a job nobody can do.
 */
export const baseKit = (airport: string): Kit => {
  const s = shiftsOf(airport)[2];
  const fleet = { ...s.kit.fleet };
  for (const type of Object.keys(AIRPORTS[airport].depot) as VehicleType[]) fleet[type] = Math.max(fleet[type] ?? 0, 1);
  return { gates: s.kit.gates, holdSlots: s.kit.holdSlots, fleet };
};

/** The kit everyone gets in the endless shift on the main high-score list. */
const STANDARD: Kit = { gates: 2, holdSlots: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 } };
export const STANDARD_AIRPORT = "island";

function shell(id: string, airport: string, kit: Kit, seed: number, name: string): ShiftDef {
  const p = AIRPORTS[airport].profile;
  return { id, airport, index: 0, name, kit, jobs: p.jobs, allow: p.allow, patience: 42, flights: [], airlines: p.airlines, star2: 0, star3: 0, bonus: { k: "nolate" }, coach: "", seed };
}

export function endlessShift(own: boolean, airport: string, seed: number): ShiftDef {
  return own ? shell(`endless-own-${airport}`, airport, baseKit(airport), seed, "Endless") : shell("endless", STANDARD_AIRPORT, STANDARD, seed, "Endless");
}

const openGates = (state: State) => state.gates.filter((g) => g.open).length;

/** Co-op: how many times as many planes a wave has as a wave played alone. */
export function waveScale(airport: string, players: number): number {
  const n = Math.min(4, Math.max(2, Math.round(players)));
  if (isHub(airport)) return AIRPORTS[airport].gates.length / (4.6 + 0.08 * AIRPORTS[airport].gates.length);
  return 1 + 0.25 * (n - 1);
}

/** Put the next wave on the board. */
export function nextWave(state: State, startIn = 14): void {
  const def = AIRPORTS[state.airport];
  const rnd = () => rngNext(state);
  const scale = state.coop ? waveScale(state.airport, state.coop) : 1;
  addFlights(state, profileWave(rnd, def, state.wave, state.t + startIn, openGates(state), null, "normal", scale));
}

/** Is everything of the current wave on its way out (or gone elsewhere)? */
export const waveDone = (state: State) => state.flights.length > 0 && state.flights.every((f) => f.result !== "");

// ----- The cards offered between waves --------------------------------------------------------

export type { Card } from "./sim/types";

export function drawCards(state: State): Card[] {
  const def = AIRPORTS[state.airport];
  const pool: Card[] = [];
  for (const type of Object.keys(def.depot) as VehicleType[]) if (vehicleRoom(state, type) > 0) pool.push({ k: "veh", type });
  if (state.gates.some((g) => !g.open)) pool.push({ k: "gate" }, { k: "gate" });
  if (state.holdSlots < 6) pool.push({ k: "hold" });
  pool.push({ k: "crews" }, { k: "drive" }, { k: "time" });
  if ((state.mods.cap.fuel ?? 0) < 3) pool.push({ k: "tanks" });
  const out: Card[] = [];
  while (out.length < 3 && pool.length) {
    const c = pool.splice(Math.floor(rngNext(state) * pool.length), 1)[0];
    if (!out.some((o) => o.k === c.k && (o.k !== "veh" || (c.k === "veh" && o.type === c.type)))) out.push(c);
  }
  return out;
}

export function applyCard(state: State, c: Card): void {
  const m = state.mods;
  if (c.k === "veh") addVehicle(state, c.type);
  else if (c.k === "gate") openGate(state);
  else if (c.k === "hold") state.holdSlots++;
  else if (c.k === "crews") for (const j of Object.values(JOB_LETTER) as JobType[]) m.work[j] = (m.work[j] ?? 1) * 1.12;
  else if (c.k === "drive") m.drive *= 1.1;
  else if (c.k === "tanks") for (const t of ["fuel", "catering", "deice"] as VehicleType[]) m.cap[t] = (m.cap[t] ?? 0) + 1;
  else m.allow += 5;
}

// ----- Free play --------------------------------------------------------------------------------

export interface FreeSetup {
  airport: string;
  traffic: Traffic;
  /** Number of waves. */
  waves: number;
  /** Job letters that are switched on (of the airport's optional ones). */
  jobs: string[];
  canLose: boolean;
  seed: number;
}

export function freeShift(setup: FreeSetup): ShiftDef {
  const def = AIRPORTS[setup.airport];
  const kit = baseKit(setup.airport);
  const shift = shell(`free-${setup.airport}`, setup.airport, kit, setup.seed, "Free play");
  const rnd = seeded(setup.seed);
  const letters = [...new Set([...def.profile.jobs, ...setup.jobs])];
  let start = 3;
  const flights: FlightSpec[] = [];
  for (let w = 0; w < setup.waves; w++) {
    const wave = profileWave(rnd, def, w + 1, start, kit.gates, letters, setup.traffic);
    flights.push(...wave);
    start = Math.max(...wave.map((f) => f.at)) + 38;
  }
  shift.flights = flights;
  shift.jobs = [...def.profile.jobs].filter((l) => letters.includes(l)).join("") || "b";
  shift.star2 = Math.round(flights.length * 0.7);
  shift.star3 = flights.length;
  if (!setup.canLose) {
    shift.kit.holdSlots = 99;
    shift.patience = 9999;
  }
  return shift;
}

/** The job letters a player can switch off in free play at an airport. */
export const optionalJobs = (airport: string): string[] => {
  const def = AIRPORTS[airport];
  const out = Object.keys(def.profile.some);
  if (def.jobs.includes("repair")) out.push("r");
  return out;
};
