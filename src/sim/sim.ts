// The rules of a shift. No drawing and no browser here: the same code runs in the game and in the tests.

import { AIRPORTS, PLANE, fits, inPushZone, roadDist, route, type AirportDef } from "./airport";
import { clamp, dist, makePath, pathAt, rngNext, segAt, type Path, type Pt } from "./geom";
import {
  JOB_LETTER,
  JOB_ORDER,
  VEHICLE_FOR,
  VEHICLE_TYPES,
  noMods,
  type Ev,
  type Fleet,
  type Flight,
  type FlightSpec,
  type Job,
  type JobType,
  type Mods,
  type ShiftDef,
  type Size,
  type State,
  type Vehicle,
  type VehicleType,
} from "./types";

export const JOB_DUR: Record<JobType, Record<Size, number>> = {
  bags: { S: 7, M: 10, L: 14 },
  cargo: { S: 8, M: 12, L: 17 },
  uld: { S: 6, M: 9, L: 12 },
  fuel: { S: 8, M: 12, L: 17 },
  catering: { S: 6, M: 9, L: 12 },
  // Passengers getting off. Boarding takes BOARD times as long.
  pax: { S: 5, M: 7, L: 10 },
  // Passengers riding the bus from a remote stand, and back out to it for boarding.
  bus: { S: 5, M: 7, L: 10 },
  clean: { S: 6, M: 8, L: 11 },
  repair: { S: 12, M: 14, L: 16 },
  deice: { S: 6, M: 8, L: 11 },
  // Hooking the tug up. The push itself follows.
  pushback: { S: 1, M: 1.2, L: 1.5 },
};
const BOARD = 1.4;
/** De-icing wears off if the tug isn't called within this many seconds. */
export const HOLDOVER = 30;
/** How long de-icing holds at this shift's airport. */
export const holdoverOf = (state: State) => AIRPORTS[state.airport].holdover ?? HOLDOVER;

export const VEH: Record<VehicleType, { speed: number; cap: number; refill: number; len: number }> = {
  bags: { speed: 150, cap: 1, refill: 2.5, len: 46 },
  loader: { speed: 125, cap: 1, refill: 3, len: 44 },
  // Container train: one plane's containers per trip, picked up at the cargo shed.
  dolly: { speed: 115, cap: 1, refill: 4, len: 58 },
  fuel: { speed: 130, cap: 4, refill: 4, len: 40 },
  catering: { speed: 140, cap: 2, refill: 3, len: 38 },
  // Apron bus: one plane's passengers per trip, let off (or picked up) at the terminal.
  bus: { speed: 140, cap: 1, refill: 2.5, len: 50 },
  clean: { speed: 160, cap: 99, refill: 0, len: 30 },
  mech: { speed: 165, cap: 99, refill: 0, len: 30 },
  deice: { speed: 125, cap: 4, refill: 4, len: 40 },
  tug: { speed: 125, cap: 99, refill: 0, len: 26 },
  plough: { speed: 150, cap: 99, refill: 0, len: 36 },
};
/** Seconds the plough takes to sweep the runway from end to end. */
export const SWEEP = 7;
/** No landing starts this many seconds before a gust (so nobody is on short final when it hits). */
const GUST_LEAD = 5;
/** Seconds of warning before a gust. */
export const GUST_WARN = 10;

/** How many seconds ahead a flight shows on the board. */
export const LEAD = 16;
const TAXI = 120;
const PUSH = 58;
const APPROACH = 300;
/** Two runways: seconds between two planes following each other on the approach. */
const TRAIL = 3;
/** Bigger planes get this much longer for their turnaround. */
export const SIZE_ALLOW: Record<Size, number> = { S: 0, M: 12, L: 28 };

export interface Airline {
  name: string;
  code: string;
  color: string;
  /** Pays this many times the normal rate. */
  mult?: number;
  /** Seconds added to (or taken off) its turnarounds. */
  allow?: number;
}

export const AIRLINES: Record<string, Airline> = {
  solmar: { name: "Solmar Air", code: "SOL", color: "#ff6b4a" },
  kiteline: { name: "Kiteline", code: "KTL", color: "#1fa3a3", allow: -4 },
  brightwater: { name: "Brightwater", code: "BRW", color: "#3b6fe0" },
  aldera: { name: "Aldera Airways", code: "ALD", color: "#7a4fd6", mult: 2 },
  fenwick: { name: "Fenwick Express", code: "FNW", color: "#4c9a3f" },
  norrvik: { name: "Norrvik Air", code: "NRV", color: "#3aa7d9" },
  corvane: { name: "Corvane Cargo", code: "CVN", color: "#e0a526" },
  tallis: { name: "Tallis Jet", code: "TLS", color: "#2b2f3a", mult: 3 },
  medic: { name: "Air Rescue", code: "RSQ", color: "#e5484d", mult: 2 },
  skerry: { name: "Skerry Hop", code: "SKH", color: "#ec4899" },
  summit: { name: "Summit Air", code: "SMT", color: "#0e7490" },
  ironline: { name: "Ironline Freight", code: "IRL", color: "#65a30d" },
  crown: { name: "Crown Atlantic", code: "CRA", color: "#1e3a8a", mult: 1.5 },
};

export interface SimOpts {
  mods?: Mods;
  /** Bought on top of what the shift brings. */
  extra?: { gates?: number; hold?: number; fleet?: Fleet };
  endless?: boolean;
  /** Co-op: the number of players the shift is set up for. */
  coop?: number;
}

export function createSim(shift: ShiftDef, opts: SimOpts = {}): State {
  const def = AIRPORTS[shift.airport];
  const mods = opts.mods ?? noMods();
  const open = new Set(def.open.slice(0, shift.kit.gates + (opts.extra?.gates ?? 0)));
  const state: State = {
    v: 2,
    airport: shift.airport,
    shift: shift.id,
    rng: shift.seed | 0,
    t: 0,
    flights: [],
    vehicles: [],
    queues: emptyQueues(),
    holding: [],
    gates: def.gates.map((g) => ({ open: open.has(g.id), flight: -1 })),
    runway: -1,
    ...(def.depRunway ? { runway2: -1 } : {}),
    holdSlots: shift.kit.holdSlots + (opts.extra?.hold ?? 0),
    patience: shift.patience,
    mods,
    defJobs: shift.jobs,
    defAllow: shift.allow,
    airlines: shift.airlines,
    endless: !!opts.endless,
    ...(opts.coop ? { coop: opts.coop } : {}),
    wave: 0,
    offer: [],
    score: 0,
    money: 0,
    streak: 0,
    bestStreak: 0,
    onTime: 0,
    late: 0,
    diverted: 0,
    maxHold: 0,
    earlies: [],
    pausedFor: 0,
    tally: {},
    ...(def.ferry || def.gusts || def.snow ? { ops: {} } : {}),
    over: "",
  };
  if (def.ferry) Object.assign(state.ops!, { fuel: def.ferry.tank, ferry: def.ferry.first });
  if (def.snow) Object.assign(state.ops!, { snow: 0, plough: false });
  addFlights(state, shift.flights);
  if (def.gusts && !shift.calm) scheduleGust(state, -def.gusts.min * 0.25);
  for (const type of VEHICLE_TYPES) {
    const n = (shift.kit.fleet[type] ?? 0) + (opts.extra?.fleet?.[type] ?? 0);
    for (let i = 0; i < n; i++) addVehicle(state, type);
  }
  return state;
}

const emptyQueues = (): State["queues"] => Object.fromEntries(VEHICLE_TYPES.map((t) => [t, []])) as unknown as State["queues"];

/**
 * A state kept by an older version (a shift closed in the middle, before an update): add what it
 * lacks, so it plays on.
 */
export function upgradeState(state: State): State {
  for (const t of VEHICLE_TYPES) state.queues[t] ??= [];
  return state;
}

/** The next gust starts between min and max seconds after `from`. */
function scheduleGust(state: State, from: number): void {
  const g = AIRPORTS[state.airport].gusts!;
  const at = Math.round(from + g.min + rngNext(state) * (g.max - g.min));
  state.ops!.gustAt = at;
  state.ops!.gustEnd = at + g.len;
}

/** Is the runway closed for planes that want to start a landing (or a take-off) now? */
export function runwayShut(state: State, landing: boolean): boolean {
  const o = state.ops;
  if (!o) return false;
  if ((o.snow ?? 0) >= 1 || ploughOut(state)) return true;
  if (o.gustAt !== undefined && state.t < o.gustEnd! && state.t >= o.gustAt - (landing ? GUST_LEAD : 0)) return true;
  return false;
}

/** The plough is on its way onto the runway or sweeping it. */
export const ploughOut = (state: State) => state.vehicles.some((v) => v.type === "plough" && (v.st === "toJob" || v.st === "working"));

/** Is a gust blowing right now? */
export const gusting = (state: State) => !!state.ops && state.ops.gustAt !== undefined && state.t >= state.ops.gustAt && state.t < state.ops.gustEnd!;

/** Can the snow plough be called now? */
export const canPlough = (state: State) => {
  const o = state.ops;
  return !!o && o.snow !== undefined && !o.plough && !ploughOut(state) && state.vehicles.some((v) => v.type === "plough");
};

/** Call the snow plough (it goes as soon as the runway is free). */
export function orderPlough(state: State): boolean {
  if (!canPlough(state)) return false;
  state.ops!.plough = true;
  return true;
}

/** Where a vehicle parks: its slot counts through the first depot, then the second. */
function homeNode(def: AirportDef, v: { type: VehicleType; slot: number }): number {
  const a = def.depot[v.type] ?? [];
  const b = def.depot2[v.type] ?? [];
  return v.slot < a.length ? a[v.slot] : b[v.slot - a.length];
}

/** Put one more vehicle on the apron. Returns false when its depot is full. */
export function addVehicle(state: State, type: VehicleType): boolean {
  const def = AIRPORTS[state.airport];
  const a = def.depot[type] ?? [];
  const b = state.mods.depot2 ? (def.depot2[type] ?? []) : [];
  const taken = new Set(state.vehicles.filter((v) => v.type === type).map((v) => v.slot));
  // With a second depot, park alternately so both sides are covered.
  const order: number[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) order.push(i);
    if (i < b.length) order.push(a.length + i);
  }
  const slot = order.find((s) => !taken.has(s));
  if (slot === undefined) return false;
  const p = def.graph.nodes[homeNode(def, { type, slot })];
  const cap = VEH[type].cap + (state.mods.cap[type] ?? 0);
  // On the island, fuel trucks fill up from the ferry's tank first.
  const load = type === "fuel" && def.ferry ? 0 : cap;
  state.vehicles.push({ id: state.vehicles.length, type, slot, st: "idle", x: p.x, y: p.y, a: Math.PI / 2, pts: [], nodes: [], s: 0, load, flight: -1, job: "", t: 0 });
  return true;
}

export const vehicleRoom = (state: State, type: VehicleType): number => {
  const def = AIRPORTS[state.airport];
  const slots = (def.depot[type]?.length ?? 0) + (state.mods.depot2 ? (def.depot2[type]?.length ?? 0) : 0);
  return slots - state.vehicles.filter((v) => v.type === type).length;
};

/** Open the next closed gate. Returns false when all are open. */
export function openGate(state: State): boolean {
  const def = AIRPORTS[state.airport];
  const next = def.open.find((g) => !state.gates[g].open);
  if (next === undefined) return false;
  state.gates[next].open = true;
  return true;
}

/** How much of a truck's load a job takes. Carts and loaders do one plane per trip. */
const UNITS: Partial<Record<JobType, Record<Size, number>>> = {
  bags: { S: 1, M: 1, L: 1 },
  cargo: { S: 1, M: 1, L: 1 },
  uld: { S: 1, M: 1, L: 1 },
  bus: { S: 1, M: 1, L: 1 },
  fuel: { S: 1, M: 2, L: 3 },
  catering: { S: 1, M: 1, L: 2 },
  deice: { S: 1, M: 2, L: 3 },
};

function newJob(type: JobType, size: Size): Job {
  return { type, st: "todo", t: 0, dur: JOB_DUR[type][size], units: UNITS[type]?.[size] ?? 0, veh: -1, phase: 0, hidden: type === "repair", doneAt: 0 };
}

/** Add flights to the board (the whole shift at the start, or one more wave of an endless shift). */
export function addFlights(state: State, specs: FlightSpec[]): void {
  const used = new Set(state.flights.filter((f) => f.st !== "gone" && f.st !== "diverted").map((f) => f.call));
  for (const spec of specs) {
    const id = state.flights.length;
    const special = spec.special ?? "";
    const cargoLine = state.airlines.includes("ironline") ? "ironline" : "corvane";
    const airline = special === "vip" ? "tallis" : special === "med" ? "medic" : spec.cargo && !spec.airline ? cargoLine : (spec.airline ?? state.airlines[Math.floor(rngNext(state) * state.airlines.length)]);
    const line = AIRLINES[airline];
    let call = "";
    do call = `${line.code} ${100 + Math.floor(rngNext(state) * 800)}`;
    while (used.has(call));
    used.add(call);
    const size = spec.size ?? "S";
    const letters = spec.jobs ?? state.defJobs;
    const wanted = new Set([...letters].map((l) => JOB_LETTER[l]));
    const jobs: Job[] = JOB_ORDER.filter((j) => wanted.has(j)).map((type) => newJob(type, size));
    jobs.push(newJob("pushback", size));
    const allow = spec.allow ?? state.defAllow + SIZE_ALLOW[size] + (line.allow ?? 0) + (spec.quick ? -12 : 0);
    state.flights.push({
      id,
      call,
      airline,
      size,
      announceAt: Math.max(0, spec.at - LEAD),
      eta: spec.at,
      arriveAt: spec.at + (spec.shift ?? 0),
      std: spec.at + allow + state.mods.allow,
      st: "scheduled",
      gate: -1,
      s: 0,
      v: 0,
      jobs,
      holdSince: 0,
      atGateAt: 0,
      readyAt: 0,
      offBlockAt: 0,
      quick: !!spec.quick,
      special,
      cargo: !!spec.cargo,
      mult: line.mult ?? 1,
      // Rescue flights can't circle for long (unless the shift can't be lost at all).
      patience: special === "med" && state.patience < 1000 ? Math.min(20, state.patience) : state.patience,
      retimed: "",
      result: "",
      pts: 0,
      wave: spec.wave ?? state.wave,
    });
  }
}

// ---------------------------------------------------------------------------------------------
// What the player can ask for.

export const jobOf = (f: Flight, type: JobType) => f.jobs.find((j) => j.type === type);
export const serviceDone = (f: Flight) => f.jobs.every((j) => j.type === "pushback" || j.st === "done");
const done = (f: Flight, type: JobType) => {
  const j = jobOf(f, type);
  return !j || j.st === "done";
};
const HAS_GATE: Flight["st"][] = ["cleared", "landing", "taxiIn", "atGate"];

/** Has everything happened that this job has to wait for? */
/** The passengers' job: walking ("pax"), or by bus at a remote stand ("bus"). */
export const paxJob = (f: Flight) => jobOf(f, "pax") ?? jobOf(f, "bus");

export function prereqOk(f: Flight, type: JobType): boolean {
  if (type === "clean") {
    const pax = paxJob(f);
    return !pax || pax.phase >= 1;
  }
  if (type === "pax") return done(f, "clean") && done(f, "catering");
  // The bus takes passengers off at any time, and brings the next ones once the cabin is ready.
  if (type === "bus") return jobOf(f, "bus")!.phase === 0 || (done(f, "clean") && done(f, "catering"));
  // Containers go on once the loader has taken the incoming cargo off.
  if (type === "uld") return done(f, "cargo");
  if (type === "deice") return f.jobs.every((j) => j.type === "deice" || j.type === "pushback" || j.st === "done");
  if (type === "pushback") return serviceDone(f);
  return true;
}

export function canAssign(state: State, f: Flight, gate: number): boolean {
  const def = AIRPORTS[state.airport];
  const g = state.gates[gate];
  return f.st === "holding" && !!g && g.open && g.flight < 0 && fits(f.size, def.gates[gate].size);
}

export function assignGate(state: State, flightId: number, gate: number, ev?: Ev[]): boolean {
  const f = state.flights[flightId];
  if (!f || !canAssign(state, f, gate)) return false;
  const def = AIRPORTS[state.airport];
  f.gate = gate;
  f.st = "cleared";
  // At a remote stand passengers can't walk: a bus takes them to and from the terminal.
  const pax = jobOf(f, "pax");
  if (def.gates[gate].remote && pax) {
    pax.type = "bus";
    pax.units = UNITS.bus![f.size];
  }
  state.gates[gate].flight = f.id;
  state.maxHold = Math.max(state.maxHold, state.t - f.holdSince);
  ev?.push({ k: "assigned", id: f.id });
  return true;
}

export type Block = "" | "nogate" | "notready" | "taken" | "gettingOff" | "afterCabin" | "notParked";

/** Why a job can't be ordered right now ("" when it can). */
export function jobBlock(f: Flight, type: JobType): Block {
  const job = jobOf(f, type);
  if (!job || job.hidden || job.st !== "todo") return "taken";
  if (!HAS_GATE.includes(f.st)) return "nogate";
  if (type === "pushback") return f.st === "atGate" && serviceDone(f) ? "" : "notready";
  if (type === "pax") {
    if (f.st !== "atGate") return "notParked";
    if (job.phase === 0) return "gettingOff";
    return prereqOk(f, "pax") ? "" : "afterCabin";
  }
  if (type === "bus" && job.phase === 1 && !prereqOk(f, "bus")) return "afterCabin";
  return "";
}

export function orderJob(state: State, flightId: number, type: JobType, ev?: Ev[]): boolean {
  const f = state.flights[flightId];
  if (!f || jobBlock(f, type)) return false;
  const job = jobOf(f, type)!;
  const veh = VEHICLE_FOR[type];
  if (veh) {
    job.st = "queued";
    state.queues[veh].push({ flight: f.id, job: type });
  } else {
    // Boarding: the passengers walk out by themselves.
    job.st = "working";
    job.t = 0;
  }
  ev?.push({ k: "ordered", id: f.id, job: type });
  return true;
}

/** Move a waiting order to the front of the line. */
export function rushJob(state: State, flightId: number, type: JobType): boolean {
  const veh = VEHICLE_FOR[type];
  if (!veh) return false;
  const q = state.queues[veh];
  const i = q.findIndex((o) => o.flight === flightId && o.job === type);
  if (i <= 0) return false;
  q.unshift(q.splice(i, 1)[0]);
  return true;
}

/** Place of a waiting order in its line (1 = next), or 0. */
export function queuePlace(state: State, flightId: number, type: JobType): number {
  const veh = VEHICLE_FOR[type];
  return veh ? state.queues[veh].findIndex((o) => o.flight === flightId && o.job === type) + 1 : 0;
}

/** The free gate that suits a waiting plane best: one its airline likes, else the smallest that fits, close to the runway exit. */
export function bestGate(state: State, f: Flight): number {
  const def = AIRPORTS[state.airport];
  const free = def.gates.filter((g) => canAssign(state, f, g.id));
  if (!free.length) return -1;
  const rank = (g: (typeof free)[number]) =>
    (g.airline === f.airline ? -1000 : 0) + (g.remote && jobOf(f, "pax") ? 400 : 0) + (PLANE[g.size].len - PLANE[f.size].len) * 10 + def.arrive(g.id, f.size).total / 100;
  return free.reduce((a, b) => (rank(b) < rank(a) ? b : a)).id;
}

// ---------------------------------------------------------------------------------------------
// Where things are.

export interface Pose {
  x: number;
  y: number;
  a: number;
  /** 0 on the ground, up to 1 in the air. */
  alt: number;
}

export function flightPath(def: AirportDef, f: Flight): Path | null {
  switch (f.st) {
    case "landing":
    case "taxiIn":
      return def.arrive(f.gate, f.size);
    case "pushing":
      return def.push(f.gate, f.size);
    case "taxiOut":
    case "holdShort":
    case "takeoff":
      return def.taxiOut(f.gate, f.size);
    default:
      return null;
  }
}

export function flightPose(def: AirportDef, f: Flight): Pose | null {
  if (f.st === "atGate") {
    const c = def.stand(f.gate, f.size);
    return { x: c.x, y: c.y, a: -Math.PI / 2, alt: 0 };
  }
  const path = flightPath(def, f);
  if (!path) return null;
  const p = pathAt(path, f.s);
  if (f.st === "pushing") return { x: p.x, y: p.y, a: p.a + Math.PI, alt: 0 };
  let alt = 0;
  if (f.st === "landing") alt = clamp((def.arrive(f.gate, f.size).touchdown - f.s) / 700, 0, 1);
  if (f.st === "takeoff") alt = clamp((f.s - def.taxiOut(f.gate, f.size).liftoff) / 420, 0, 1);
  return { x: p.x, y: p.y, a: p.a, alt };
}

const ON_GROUND: Flight["st"][] = ["landing", "taxiIn", "pushing", "taxiOut", "holdShort", "takeoff"];

/** Would moving to distance s2 run into another plane on the taxiways? */
function blocked(def: AirportDef, moving: Flight[], f: Flight, path: Path, s2: number): boolean {
  const here = pathAt(path, f.s);
  const next = pathAt(path, s2);
  for (const g of moving) {
    if (g === f) continue;
    const q = flightPose(def, g);
    // A plane that took off earlier in this tick is no longer in the way.
    if (!q || q.alt > 0) continue;
    const sep = (PLANE[f.size].len + PLANE[g.size].len) / 2 + 12;
    const probe = pathAt(path, s2 + sep * 0.6);
    // A plane being pushed back also counts where it will end up on the taxi lane.
    const spots: Pt[] = [q];
    if (g.st === "pushing") {
      const push = def.push(g.gate, g.size);
      spots.push(push.pts[push.pts.length - 1]);
    }
    for (const o of spots) {
      const dNow = dist(here, o);
      if ((dist(next, o) < sep && dist(next, o) < dNow) || (dist(probe, o) < sep * 0.62 && dist(probe, o) < dNow)) return true;
    }
  }
  return false;
}

function laneClear(def: AirportDef, moving: Flight[], f: Flight): boolean {
  for (const g of moving) {
    if (g === f) continue;
    const q = flightPose(def, g);
    if (q && q.alt === 0 && inPushZone(def, f.gate, f.size, q, g.size)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// One tick.

const FINISHED: Flight["st"][] = ["gone", "diverted"];

export function step(state: State, dt: number, ev: Ev[]): void {
  if (state.over) return;
  const def = AIRPORTS[state.airport];
  state.t += dt;
  const t = state.t;
  const moving: Flight[] = [];
  let allDone = true;
  if (state.ops) tickOps(state, def, dt, ev);

  for (const f of state.flights) {
    if (FINISHED.includes(f.st)) continue;
    allDone = false;
    if (ON_GROUND.includes(f.st)) moving.push(f);
    if (f.st === "scheduled" && t >= f.announceAt) {
      f.st = "inbound";
      ev.push({ k: "announce", id: f.id });
    }
    if (f.st === "inbound") {
      if (!f.retimed && f.arriveAt !== f.eta && t >= Math.min(f.arriveAt, f.eta) - 9) {
        f.retimed = f.arriveAt < f.eta ? "early" : "late";
        ev.push({ k: "retimed", id: f.id });
      }
      if (t >= f.arriveAt) {
        if (state.holding.length >= state.holdSlots) {
          state.over = "lost";
          ev.push({ k: "over", won: false });
          return;
        }
        f.st = "holding";
        f.holdSince = t;
        state.holding.push(f.id);
        ev.push({ k: "arrive", id: f.id });
      }
    }
    if (f.st === "holding") {
      if (t - f.holdSince > f.patience) {
        f.st = "diverted";
        f.result = "diverted";
        state.holding.splice(state.holding.indexOf(f.id), 1);
        state.diverted++;
        state.streak = 0;
        state.money -= f.special ? 600 : 300;
        state.maxHold = Math.max(state.maxHold, f.patience);
        ev.push({ k: "diverted", id: f.id });
      } else if (state.mods.autoGate && t - f.holdSince > 4) {
        const g = bestGate(state, f);
        if (g >= 0) assignGate(state, f.id, g, ev);
      }
    }
    if (f.st === "atGate") tickGate(state, f, dt, ev);
  }

  // Gusts, snow or the plough can close the runway: nobody starts a landing or a take-off then.
  const shutDep = runwayShut(state, false);
  const shutArr = runwayShut(state, true);
  if (def.depRunway) {
    // Two runways: take-offs on the outer one, landings on the inner one, both at once.
    if ((state.runway2 ?? -1) < 0 && !shutDep) {
      const dep = moving.find((f) => f.st === "holdShort");
      if (dep) {
        state.runway2 = dep.id;
        dep.st = "takeoff";
        dep.v = 90;
        ev.push({ k: "takeoff", id: dep.id });
      }
    }
    if (state.runway < 0 && !shutArr) {
      const id = state.holding.find((h) => state.flights[h].st === "cleared");
      if (id !== undefined) {
        const f = state.flights[id];
        state.holding.splice(state.holding.indexOf(id), 1);
        state.runway = id;
        f.st = "landing";
        f.s = 0;
        moving.push(f);
      }
    }
  } else if (state.runway < 0) {
    // Departures get the runway first; then the plane that has waited longest for it.
    const dep = shutDep ? undefined : moving.find((f) => f.st === "holdShort");
    if (dep) {
      state.runway = dep.id;
      dep.st = "takeoff";
      dep.v = 90;
      ev.push({ k: "takeoff", id: dep.id });
    } else if (!shutArr) {
      const id = state.holding.find((h) => state.flights[h].st === "cleared");
      if (id !== undefined) {
        const f = state.flights[id];
        state.holding.splice(state.holding.indexOf(id), 1);
        state.runway = id;
        f.st = "landing";
        f.s = 0;
        moving.push(f);
      }
    }
  }

  for (const f of moving) moveFlight(state, def, moving, f, dt, ev);
  for (const type of VEHICLE_TYPES) if (state.queues[type].length) dispatch(state, def, type);
  for (const v of state.vehicles) moveVehicle(state, def, moving, v, dt, ev);

  if (allDone && !state.endless && state.flights.length) {
    state.over = "won";
    ev.push({ k: "over", won: true });
  }
}

/** The ferry, gusts and snow. */
function tickOps(state: State, def: AirportDef, dt: number, ev: Ev[]): void {
  const o = state.ops!;
  const t = state.t;
  if (def.ferry && o.ferry !== undefined && t >= o.ferry) {
    o.fuel = Math.min(def.ferry.tank, (o.fuel ?? 0) + def.ferry.brings);
    o.ferry += def.ferry.every;
    ev.push({ k: "ferry" });
  }
  if (def.gusts && o.gustAt !== undefined) {
    if (t >= o.gustAt - GUST_WARN && t - dt < o.gustAt - GUST_WARN) ev.push({ k: "gustSoon" });
    if (t >= o.gustAt && t - dt < o.gustAt) ev.push({ k: "gust" });
    if (t >= o.gustEnd!) scheduleGust(state, o.gustEnd!);
  }
  if (def.snow && o.snow !== undefined && o.snow < 1 && !ploughOut(state)) {
    o.snow = Math.min(1, o.snow + dt / def.snow);
    if (o.snow >= 1) ev.push({ k: "snowed" });
  }
}

/** What happens at the stand without a vehicle: passengers, faults, de-icing wearing off. */
function tickGate(state: State, f: Flight, dt: number, ev: Ev[]): void {
  for (const job of f.jobs) {
    if (job.type === "pax") {
      if (job.phase === 0) {
        job.st = "working";
        job.t += dt * (state.mods.work.pax ?? 1);
        if (job.t >= job.dur) {
          job.phase = 1;
          job.st = "todo";
          job.t = 0;
          job.dur *= BOARD;
          ev.push({ k: "paxOff", id: f.id });
        }
      } else if (job.st === "working") {
        job.t += dt * (state.mods.work.pax ?? 1);
        if (job.t >= job.dur) finishJob(state, f, job, ev);
      }
    } else if (job.type === "repair" && job.hidden) {
      job.hidden = false;
      ev.push({ k: "fault", id: f.id });
    } else if (job.type === "deice" && job.st === "done" && jobOf(f, "pushback")!.st === "todo" && state.t - job.doneAt > holdoverOf(state)) {
      job.st = "todo";
      job.t = 0;
      f.readyAt = 0;
      ev.push({ k: "deiceExpired", id: f.id });
    }
  }
  if (state.mods.autoTug && f.readyAt && jobOf(f, "pushback")!.st === "todo") orderJob(state, f.id, "pushback", ev);
}

function finishJob(state: State, f: Flight, job: Job, ev: Ev[]): void {
  job.st = "done";
  job.doneAt = state.t;
  if (job.type === "repair") state.tally.repair = (state.tally.repair ?? 0) + 1;
  ev.push({ k: "jobDone", id: f.id, job: job.type });
  if (serviceDone(f) && f.st === "atGate" && !f.readyAt) {
    f.readyAt = state.t;
    ev.push({ k: "ready", id: f.id });
  }
}

function moveFlight(state: State, def: AirportDef, moving: Flight[], f: Flight, dt: number, ev: Ev[]): void {
  switch (f.st) {
    case "landing": {
      const p = def.arrive(f.gate, f.size);
      const wasAir = f.s < p.touchdown;
      f.v = f.s < p.touchdown ? Math.max(APPROACH, p.touchdown / 5.5) : f.s < p.exit ? APPROACH - ((f.s - p.touchdown) / (p.exit - p.touchdown)) * (APPROACH - TAXI) : TAXI;
      // Once it turns off the runway it queues behind planes on the taxiway like everyone else.
      // With two runways planes land close behind each other, so they brake for the one ahead as soon as they are down.
      if (f.s < (def.depRunway ? p.touchdown : p.exit) || !blocked(def, moving, f, p, f.s + f.v * dt)) f.s += f.v * dt;
      if (wasAir && f.s >= p.touchdown) ev.push({ k: "landed", id: f.id });
      // Two runways: the next plane follows three seconds behind on the approach (or once this one is down).
      if (def.depRunway && state.runway === f.id && (f.s >= p.touchdown || f.s >= f.v * TRAIL) && !rollingAhead(def, moving, f)) state.runway = -1;
      if (f.s >= p.clear) {
        f.st = "taxiIn";
        if (state.runway === f.id) state.runway = -1;
      }
      break;
    }
    case "taxiIn": {
      const p = def.arrive(f.gate, f.size);
      const s2 = Math.min(p.total, f.s + TAXI * dt);
      if (!blocked(def, moving, f, p, s2)) f.s = s2;
      if (f.s >= p.total) {
        f.st = "atGate";
        f.atGateAt = state.t;
        ev.push({ k: "atGate", id: f.id });
        if (serviceDone(f)) {
          f.readyAt = state.t;
          ev.push({ k: "ready", id: f.id });
        }
      }
      break;
    }
    case "pushing": {
      const p = def.push(f.gate, f.size);
      f.s += PUSH * dt;
      if (f.s >= p.total) {
        f.st = "taxiOut";
        f.s = 0;
        state.gates[f.gate].flight = -1;
        const tug = state.vehicles.find((v) => v.st === "pushing" && v.flight === f.id);
        if (tug) {
          const spot = def.spot(f.gate, f.size, "pushback");
          sendHome(def, tug, [{ x: tug.x, y: tug.y }, def.graph.nodes[spot]], [-1, spot]);
        }
      }
      break;
    }
    case "taxiOut": {
      const p = def.taxiOut(f.gate, f.size);
      let s2 = Math.min(p.holdShort, f.s + TAXI * dt);
      // Two runways: wait before crossing the landing runway until it is safe to get across.
      if (def.depRunway && f.s <= p.cross && s2 > p.cross && (!canCross(def, moving, f) || ploughOut(state))) s2 = p.cross;
      if (!blocked(def, moving, f, p, s2)) f.s = s2;
      if (f.s >= p.holdShort) f.st = "holdShort";
      break;
    }
    case "takeoff": {
      const p = def.taxiOut(f.gate, f.size);
      f.v = Math.min(480, f.v + 140 * dt);
      f.s += f.v * dt;
      if (f.s >= p.liftoff && state.runway === f.id) state.runway = -1;
      if (f.s >= p.liftoff && state.runway2 === f.id) state.runway2 = -1;
      if (f.s >= p.total) {
        f.st = "gone";
        ev.push({ k: "gone", id: f.id });
      }
      break;
    }
  }
}

/** Is another landing plane still on the runway, ahead of this one? Then nobody else starts an approach yet. */
function rollingAhead(def: AirportDef, moving: Flight[], f: Flight): boolean {
  return moving.some((g) => g !== f && g.st === "landing" && g.s >= def.arrive(g.gate, g.size).touchdown && g.s < def.arrive(g.gate, g.size).exit);
}

/**
 * Can a departing plane cross the landing runway now? Not while a landing plane will reach the
 * crossing in the next few seconds, and not while another departure is already waiting between
 * the runways (there is room for one).
 */
function canCross(def: AirportDef, moving: Flight[], f: Flight): boolean {
  for (const g of moving) {
    if (g === f) continue;
    if (g.st === "landing") {
      const a = def.arrive(g.gate, g.size);
      const margin = (PLANE[g.size].len + PLANE[f.size].len) / 2 + 40;
      if (g.s < a.cross + margin && (a.cross - margin - g.s) / Math.max(g.v, 1) < 4.5) return false;
    } else if (g.st === "holdShort" || (g.st === "taxiOut" && g.s > def.taxiOut(g.gate, g.size).cross)) return false;
  }
  return true;
}

/** Hand the waiting orders of one kind to free vehicles, first come first served. */
function dispatch(state: State, def: AirportDef, type: VehicleType): void {
  const q = state.queues[type];
  while (q.length) {
    const order = q[0];
    const f = state.flights[order.flight];
    const job = jobOf(f, order.job)!;
    const target = def.spot(f.gate, f.size, order.job);
    let best: Vehicle | null = null;
    let bestD = Infinity;
    let bestPlan: { pts: Pt[]; nodes: number[] } | null = null;
    for (const v of state.vehicles) {
      if (v.type !== type || (v.st !== "idle" && v.st !== "toDepot") || v.load < job.units) continue;
      const plan = planRoute(def, v, target);
      if (plan.d < bestD) {
        best = v;
        bestD = plan.d;
        bestPlan = plan;
      }
    }
    if (!best || !bestPlan) return;
    q.shift();
    best.st = "toJob";
    best.flight = f.id;
    best.job = order.job;
    best.pts = bestPlan.pts;
    best.nodes = bestPlan.nodes;
    best.s = 0;
    job.st = "enroute";
    job.veh = best.id;
  }
}

/** The shortest way for a vehicle to a road node, from wherever it is right now. */
function planRoute(def: AirportDef, v: Vehicle, target: number): { pts: Pt[]; nodes: number[]; d: number } {
  const g = def.graph;
  const here = { x: v.x, y: v.y };
  const opts: { via: number; d: number }[] = [];
  if (v.st === "idle" || v.pts.length < 2) {
    const home = homeNode(def, v);
    opts.push({ via: home, d: roadDist(g, home, target) });
  } else {
    const i = segAt(makePath(v.pts), v.s);
    for (const k of [i, i + 1]) {
      const n = v.nodes[k];
      if (n >= 0) opts.push({ via: n, d: dist(here, v.pts[k]) + roadDist(g, n, target) });
    }
  }
  const best = opts.reduce((a, b) => (b.d < a.d ? b : a));
  const nodes = route(g, best.via, target);
  const startsHere = dist(here, g.nodes[best.via]) < 0.5;
  return {
    pts: startsHere ? nodes.map((n) => g.nodes[n]) : [here, ...nodes.map((n) => g.nodes[n])],
    nodes: startsHere ? nodes : [-1, ...nodes],
    d: best.d,
  };
}

function sendHome(def: AirportDef, v: Vehicle, prePts: Pt[] = [], preNodes: number[] = []): void {
  const home = homeNode(def, v);
  if (prePts.length) {
    const from = preNodes[preNodes.length - 1];
    const nodes = route(def.graph, from, home);
    v.pts = [...prePts, ...nodes.slice(1).map((n) => def.graph.nodes[n])];
    v.nodes = [...preNodes, ...nodes.slice(1)];
  } else {
    const from = v.nodes[v.nodes.length - 1];
    const nodes = route(def.graph, from, home);
    v.pts = nodes.map((n) => def.graph.nodes[n]);
    v.nodes = nodes;
  }
  v.st = "toDepot";
  v.s = 0;
  v.flight = -1;
  v.job = "";
}

/** The snow plough: waits for the runway to be free, sweeps it end to end, and drives back along its edge. */
function movePlough(state: State, def: AirportDef, moving: Flight[], v: Vehicle, dt: number, ev: Ev[]): void {
  const o = state.ops;
  const pl = def.plough;
  if (!o || !pl) return;
  if (v.st === "idle") {
    if (!o.plough || state.runway >= 0 || (state.runway2 ?? -1) >= 0 || moving.some((f) => f.st === "landing")) return;
    o.plough = false;
    v.st = "toJob";
    v.pts = [{ x: v.x, y: v.y }, pl.start];
    v.nodes = [-1, -1];
    v.s = 0;
    return;
  }
  const path = makePath(v.pts);
  const speed = v.st === "working" ? dist(pl.start, pl.end) / SWEEP : VEH.plough.speed * state.mods.drive;
  v.s = Math.min(path.total, v.s + speed * dt);
  const p = pathAt(path, v.s);
  v.x = p.x;
  v.y = p.y;
  v.a = p.a;
  if (v.s < path.total) return;
  if (v.st === "toJob") {
    v.st = "working";
    v.pts = [pl.start, pl.end];
    ev.push({ k: "sweep" });
  } else if (v.st === "working") {
    o.snow = 0;
    state.tally.plough = (state.tally.plough ?? 0) + 1;
    ev.push({ k: "ploughed" });
    v.st = "toDepot";
    v.pts = [pl.end, ...pl.back];
  } else {
    v.st = "idle";
    v.pts = [];
    v.a = Math.PI / 2;
  }
  v.nodes = v.pts.map(() => -1);
  v.s = 0;
}

function moveVehicle(state: State, def: AirportDef, moving: Flight[], v: Vehicle, dt: number, ev: Ev[]): void {
  if (v.type === "plough") return movePlough(state, def, moving, v, dt, ev);
  const spec = VEH[v.type];
  const cap = spec.cap + (state.mods.cap[v.type] ?? 0);
  // The island's fuel trucks fill up from the tank the ferry fills, as far as it holds anything.
  const ferry = v.type === "fuel" && !!def.ferry && !!state.ops;
  if (v.st === "idle") {
    if (ferry && v.load < cap && (state.ops!.fuel ?? 0) >= 1) {
      v.st = "refill";
      v.t = 0;
    }
    return;
  }
  if (v.st === "toJob" || v.st === "toDepot") {
    const path = makePath(v.pts);
    v.s = Math.min(path.total, v.s + spec.speed * state.mods.drive * dt);
    const p = pathAt(path, v.s);
    v.x = p.x;
    v.y = p.y;
    v.a = p.a;
    if (v.s < path.total) return;
    if (v.st === "toJob") {
      v.st = "waiting";
      jobOf(state.flights[v.flight], v.job as JobType)!.st = "ready";
    } else if (v.load < cap) {
      v.st = "refill";
      v.t = 0;
    } else {
      v.st = "idle";
    }
    return;
  }
  if (v.st === "refill") {
    if (ferry && (state.ops!.fuel ?? 0) < 1) {
      // The tank is dry: carry on with what is left, or wait for the ferry.
      if (v.load > 0) v.st = "idle";
      return;
    }
    v.t += dt;
    if (v.t >= spec.refill) {
      if (ferry) {
        const k = Math.min(cap - v.load, Math.floor(state.ops!.fuel!));
        v.load += k;
        state.ops!.fuel! -= k;
      } else v.load = cap;
      v.st = "idle";
    }
    return;
  }
  const f = state.flights[v.flight];
  if (v.st === "waiting") {
    if (f.st !== "atGate" || !prereqOk(f, v.job as JobType)) return;
    v.st = "working";
    jobOf(f, v.job as JobType)!.st = "working";
    ev.push({ k: "jobStart", id: f.id, job: v.job as JobType });
    return;
  }
  if (v.st === "working") {
    const job = jobOf(f, v.job as JobType)!;
    job.t = Math.min(job.dur, job.t + dt * (state.mods.work[job.type] ?? 1));
    if (job.t < job.dur) return;
    if (job.type === "pushback") {
      // Hooked up: go as soon as the taxi lane behind the plane is free.
      if (!laneClear(def, moving, f)) return;
      job.st = "done";
      v.st = "pushing";
      f.st = "pushing";
      f.s = 0;
      f.offBlockAt = state.t;
      moving.push(f);
      scoreDeparture(state, def, f, ev);
      return;
    }
    v.load -= job.units;
    if (job.type === "bus" && job.phase === 0) {
      // Everyone is on the bus: off to the terminal. The bus comes back for boarding when called.
      job.phase = 1;
      job.st = "todo";
      job.t = 0;
      job.dur *= BOARD;
      job.veh = -1;
      ev.push({ k: "paxOff", id: f.id });
    } else finishJob(state, f, job, ev);
    sendHome(def, v);
    return;
  }
  if (v.st === "pushing") {
    const pose = flightPose(def, f);
    if (!pose) return;
    const reach = PLANE[f.size].len / 2 + 23;
    v.x = pose.x + Math.cos(pose.a) * reach;
    v.y = pose.y + Math.sin(pose.a) * reach;
    v.a = pose.a + Math.PI;
  }
}

export const multiplier = (streak: number) => 1 + 0.25 * Math.min(streak, 8);

function scoreDeparture(state: State, def: AirportDef, f: Flight, ev: Ev[]): void {
  const early = f.std - state.t;
  const home = def.gates[f.gate].airline === f.airline ? 1.25 : 1;
  const base = PLANE[f.size].pts * f.mult * home;
  const fee = PLANE[f.size].fee * f.mult * home;
  let mult = 1;
  if (early >= 0) {
    mult = multiplier(state.streak);
    f.pts = Math.round((base + 2 * Math.min(early, 30)) * mult);
    f.result = "ontime";
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.onTime++;
    state.earlies.push(early);
    state.money += Math.round(fee * 1.25);
    if (f.special) state.tally[f.special] = (state.tally[f.special] ?? 0) + 1;
    if (f.size === "L") state.tally.wide = (state.tally.wide ?? 0) + 1;
    if (f.cargo) state.tally.cargo = (state.tally.cargo ?? 0) + 1;
    if (home > 1) state.tally.home = (state.tally.home ?? 0) + 1;
    if (jobOf(f, "deice")) state.tally.deice = (state.tally.deice ?? 0) + 1;
  } else {
    f.pts = Math.max(10, Math.round(PLANE[f.size].pts * 0.4 + 2 * early));
    f.result = "late";
    state.streak = 0;
    state.late++;
    state.money += Math.round(PLANE[f.size].fee * Math.max(0.5, 1 + 0.02 * early)) - (f.special === "vip" ? 400 : 0);
  }
  state.score += f.pts;
  ev.push({ k: "offBlock", id: f.id, early, pts: f.pts, mult });
}

// ---------------------------------------------------------------------------------------------
// How a shift went.

export interface Outcome {
  stars: number;
  bonus: boolean;
  handled: number;
  total: number;
}

export function outcome(state: State, shift: ShiftDef): Outcome {
  const total = state.flights.length;
  const handled = state.onTime + state.late;
  let stars = 0;
  if (state.over === "won" && handled * 2 >= total) {
    stars = 1;
    if (state.onTime >= shift.star2) stars = 2;
    if (state.onTime >= shift.star3 && state.diverted === 0) stars = 3;
  }
  const b = shift.bonus;
  let bonus = false;
  if (state.over === "won") {
    if (b.k === "early") bonus = state.earlies.filter((e) => e >= b.sec).length >= b.n;
    else if (b.k === "streak") bonus = state.bestStreak >= b.n;
    else if (b.k === "hold") bonus = state.diverted === 0 && state.maxHold <= b.sec;
    else if (b.k === "score") bonus = state.score >= b.n;
    else bonus = state.late === 0 && state.diverted === 0;
  }
  return { stars, bonus, handled, total };
}

export const BONUS_MONEY = 500;
