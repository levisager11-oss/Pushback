import type { Pt } from "./geom";

export type Size = "S" | "M" | "L";
export type JobType = "bags" | "fuel" | "catering" | "pushback";
export type VehicleType = "bags" | "fuel" | "catering" | "tug";

/** The jobs done at the stand, in the order they are shown. Pushback always comes last. */
export const SERVICE_JOBS: JobType[] = ["bags", "fuel", "catering"];
export const VEHICLE_TYPES: VehicleType[] = ["bags", "fuel", "catering", "tug"];
export const VEHICLE_FOR: Record<JobType, VehicleType> = { bags: "bags", fuel: "fuel", catering: "catering", pushback: "tug" };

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
  /** "early" or "late" once the board knows the arrival time changed. */
  retimed: "" | "early" | "late";
  result: "" | "ontime" | "late" | "diverted";
  pts: number;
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
  /** Letters: b bags, f fuel, c catering. Left out: every job of the shift. */
  jobs?: string;
  /** Seconds from scheduled arrival to scheduled departure. */
  allow?: number;
  /** Seconds the plane arrives early (negative) or late (positive). */
  shift?: number;
  quick?: boolean;
}

export interface Kit {
  gates: number;
  holdSlots: number;
  fleet: Record<VehicleType, number>;
}

export interface ShiftDef {
  id: string;
  airport: string;
  index: number;
  name: string;
  kit: Kit;
  /** Letters of the jobs flights need by default. */
  jobs: string;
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
}

export interface State {
  v: 1;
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
  holdSlots: number;
  patience: number;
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
  | { k: "ready"; id: number }
  | { k: "offBlock"; id: number; early: number; pts: number; mult: number }
  | { k: "takeoff"; id: number }
  | { k: "gone"; id: number }
  | { k: "diverted"; id: number }
  | { k: "over"; won: boolean };
