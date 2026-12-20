import type { Pt } from "./geom";

export type Size = "S" | "M" | "L";
/**
 * Jobs at the stand. "uld" is bringing and loading the outgoing containers of a freighter (after the
 * loader has unloaded it); "bus" replaces "pax" at a remote stand, where passengers ride a bus.
 */
export type JobType = "bags" | "cargo" | "uld" | "fuel" | "catering" | "pax" | "bus" | "clean" | "repair" | "deice" | "pushback";
/** "dolly" is the container train, "plough" clears snow off the runway (it has no job at a stand). */
export type VehicleType = "bags" | "loader" | "dolly" | "fuel" | "catering" | "bus" | "clean" | "mech" | "deice" | "tug" | "plough";

/** The order jobs are shown in. Pushback always comes last. */
export const JOB_ORDER: JobType[] = ["bags", "cargo", "uld", "fuel", "catering", "pax", "bus", "clean", "repair", "deice", "pushback"];
export const VEHICLE_TYPES: VehicleType[] = ["bags", "loader", "dolly", "fuel", "catering", "bus", "clean", "mech", "deice", "tug", "plough"];
/** Which vehicle does a job. Passengers need none: they walk. */
export const VEHICLE_FOR: Record<JobType, VehicleType | null> = {
  bags: "bags",
  cargo: "loader",
  uld: "dolly",
  fuel: "fuel",
  catering: "catering",
  pax: null,
  bus: "bus",
  clean: "clean",
  repair: "mech",
  deice: "deice",
  pushback: "tug",
};
/** Letters used in shift lists: which jobs a flight needs. ("bus" is never listed: a remote stand turns "pax" into it.) */
export const JOB_LETTER: Record<string, JobType> = { b: "bags", g: "cargo", k: "uld", f: "fuel", c: "catering", p: "pax", l: "clean", r: "repair", d: "deice" };

export type JobState = "todo" | "queued" | "enroute" | "ready" | "working" | "done";

export interface Job {
  type: JobType;
  st: JobState;
  /** Seconds of work done so far. */
  t: number;
  dur: number;
  /** How much of a truck's load the job uses. */
  units: number;
  veh: number;
  /** Passengers: 0 while they get off, 1 for boarding. */
  phase: number;
  /** A fault that is only found once the plane is parked. */
  hidden: boolean;
  doneAt: number;
}

export type FlightState =
  | "scheduled" // not on the board yet
  | "inbound" // announced, on its way
  | "holding" // circling, waiting for a gate
  | "cleared" // has a gate, waiting for the runway
  | "landing"
  | "taxiIn"
  | "atGate"
  | "pushing"
  | "taxiOut"
  | "holdShort" // waiting for the runway to take off
  | "takeoff"
  | "gone"
  | "diverted";

export type Special = "" | "vip" | "med";

export interface Flight {
  id: number;
  call: string;
  airline: string;
  size: Size;
  announceAt: number;
  /** Arrival time shown on the board. */
  eta: number;
  /** When it really arrives (differs from eta when early or delayed). */
  arriveAt: number;
  /** Scheduled departure: the tug has to start pushing by then. */
  std: number;
  st: FlightState;
  gate: number;
  /** Distance along the current path. */
  s: number;
  v: number;
  jobs: Job[];
  holdSince: number;
  atGateAt: number;
  readyAt: number;
  offBlockAt: number;
  quick: boolean;
  special: Special;
  cargo: boolean;
  /** Points and pay are multiplied by this (premium airlines, special flights). */
  mult: number;
  /** Seconds it will circle before it diverts. */
  patience: number;
  /** "early" or "late" once the board knows the arrival time changed. */
  retimed: "" | "early" | "late";
  result: "" | "ontime" | "late" | "diverted";
  pts: number;
  wave: number;
}

export type VehicleState = "idle" | "toJob" | "waiting" | "working" | "pushing" | "toDepot" | "refill";

export interface Vehicle {
  id: number;
  type: VehicleType;
  /** Which parking slot at the depot is its own. */
  slot: number;
  st: VehicleState;
  x: number;
  y: number;
  a: number;
  pts: Pt[];
  /** Road node of each point in pts (-1 for a point off the road network). */
  nodes: number[];
  s: number;
  load: number;
  flight: number;
  job: JobType | "";
  t: number;
}

export interface Order {
  flight: number;
  job: JobType;
}

export type Bonus =
  | { k: "early"; n: number; sec: number }
  | { k: "streak"; n: number }
  | { k: "hold"; sec: number }
  | { k: "score"; n: number }
  | { k: "nolate" };

export interface FlightSpec {
  at: number;
  size?: Size;
  airline?: string;
  /** Letters, see JOB_LETTER. Left out: every job of the shift. */
  jobs?: string;
  /** Seconds from scheduled arrival to scheduled departure. */
  allow?: number;
  /** Seconds the plane arrives early (negative) or late (positive). */
  shift?: number;
  quick?: boolean;
  special?: Special;
  cargo?: boolean;
  wave?: number;
}

export type Fleet = Partial<Record<VehicleType, number>>;

export interface Kit {
  gates: number;
  holdSlots: number;
  fleet: Fleet;
}

/** What upgrades and bonuses change. */
export interface Mods {
  /** Work speed per job (1 = normal). */
  work: Partial<Record<JobType, number>>;
  /** Driving speed of all vehicles. */
  drive: number;
  /** Extra load per kind of truck. */
  cap: Partial<Record<VehicleType, number>>;
  /** The tug is sent by itself when a plane is ready. */
  autoTug: boolean;
  /** Arrivals get a gate by themselves after a few seconds. */
  autoGate: boolean;
  /** Half of the trucks park at the second depot. */
  depot2: boolean;
  /** Extra seconds on every turnaround. */
  allow: number;
}

export const noMods = (): Mods => ({ work: {}, drive: 1, cap: {}, autoTug: false, autoGate: false, depot2: false, allow: 0 });

export interface ShiftDef {
  id: string;
  airport: string;
  index: number;
  name: string;
  kit: Kit;
  /** Letters of the jobs flights need by default. */
  jobs: string;
  /** Turnaround of a small plane; bigger ones get more. */
  allow: number;
  patience: number;
  flights: FlightSpec[];
  airlines: string[];
  star2: number;
  star3: number;
  bonus: Bonus;
  /** Which hints the coach gives in this shift. */
  coach: string;
  seed: number;
  /** No gusts in this shift (at an airport that has them). */
  calm?: boolean;
}

/** A bonus offered between the waves of an endless shift. */
export type Card = { k: "veh"; type: VehicleType } | { k: "gate" } | { k: "hold" } | { k: "crews" } | { k: "drive" } | { k: "tanks" } | { k: "time" };

/**
 * What an airport's weather and supplies are doing (only at airports that have them): the island
 * fuel tank and its ferry, gusts of wind that close the runway, and snow on the runway.
 */
export interface Ops {
  /** Fuel in the island's tank, in truck loads, and when the next ferry docks. */
  fuel?: number;
  ferry?: number;
  /** Next gust: when it starts and ends. */
  gustAt?: number;
  gustEnd?: number;
  /** Snow on the runway, 0 to 1. At 1 the runway is closed until the plough has been. */
  snow?: number;
  /** The plough has been called and hasn't started sweeping yet. */
  plough?: boolean;
}

export interface State {
  v: 2;
  airport: string;
  shift: string;
  rng: number;
  t: number;
  flights: Flight[];
  vehicles: Vehicle[];
  queues: Record<VehicleType, Order[]>;
  holding: number[];
  gates: { open: boolean; flight: number }[];
  /** Flight that has the runway, or -1. */
  runway: number;
  /** Two runways: the flight taking off from the outer one, or -1. */
  runway2?: number;
  holdSlots: number;
  patience: number;
  mods: Mods;
  /** Defaults for flights added later (endless waves). */
  defJobs: string;
  defAllow: number;
  airlines: string[];
  /** An endless shift never ends by itself. */
  endless: boolean;
  /** Co-op: how many players the shift was set up for (left out when playing alone). */
  coop?: number;
  wave: number;
  /** The bonus cards on offer right now (kept here so reloading the page can't reroll them). */
  offer: Card[];
  score: number;
  money: number;
  streak: number;
  bestStreak: number;
  onTime: number;
  late: number;
  diverted: number;
  /** Longest wait in the holding pattern, in seconds. */
  maxHold: number;
  /** How early each on-time flight left, in seconds. */
  earlies: number[];
  pausedFor: number;
  /** Things that happened, for achievements: special flights sent on time, faults fixed, and so on. */
  tally: Record<string, number>;
  /** Weather and supplies (airports with a ferry, gusts or snow). */
  ops?: Ops;
  over: "" | "won" | "lost";
}

export type Ev =
  | { k: "announce"; id: number }
  | { k: "retimed"; id: number }
  | { k: "arrive"; id: number }
  | { k: "assigned"; id: number }
  | { k: "landed"; id: number }
  | { k: "atGate"; id: number }
  | { k: "ordered"; id: number; job: JobType }
  | { k: "jobStart"; id: number; job: JobType }
  | { k: "jobDone"; id: number; job: JobType }
  | { k: "paxOff"; id: number }
  | { k: "fault"; id: number }
  | { k: "deiceExpired"; id: number }
  | { k: "ferry" }
  | { k: "gustSoon" }
  | { k: "gust" }
  | { k: "snowed" }
  | { k: "sweep" }
  | { k: "ploughed" }
  | { k: "ready"; id: number }
  | { k: "offBlock"; id: number; early: number; pts: number; mult: number }
  | { k: "takeoff"; id: number }
  | { k: "gone"; id: number }
  | { k: "diverted"; id: number }
  | { k: "over"; won: boolean };
