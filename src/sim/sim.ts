// The rules of a shift. No drawing and no browser here: the same code runs in the game and in the tests.

import { AIRPORTS, PLANE, fits, inPushZone, roadDist, route, type AirportDef } from "./airport";
import { clamp, dist, makePath, pathAt, rngNext, segAt, type Path, type Pt } from "./geom";
import {
  SERVICE_JOBS,
  VEHICLE_FOR,
  VEHICLE_TYPES,
  type Ev,
  type Flight,
  type Job,
  type JobType,
  type ShiftDef,
  type Size,
  type State,
  type Vehicle,
  type VehicleType,
} from "./types";

export const JOB_DUR: Record<JobType, Record<Size, number>> = {
  bags: { S: 7, M: 10, L: 14 },
  fuel: { S: 8, M: 12, L: 17 },
  catering: { S: 6, M: 9, L: 12 },
  // Hooking the tug up. The push itself follows.
  pushback: { S: 1, M: 1.2, L: 1.5 },
};

export const VEH: Record<VehicleType, { speed: number; cap: number; refill: number; len: number }> = {
  bags: { speed: 150, cap: 1, refill: 2.5, len: 46 },
  fuel: { speed: 130, cap: 3, refill: 4, len: 40 },
  catering: { speed: 140, cap: 2, refill: 3, len: 38 },
  tug: { speed: 125, cap: 99, refill: 0, len: 26 },
};

/** How many seconds ahead a flight shows on the board. */
export const LEAD = 16;
const TAXI = 120;
const PUSH = 58;
const APPROACH = 300;
const JOB_LETTER: Record<string, JobType> = { b: "bags", f: "fuel", c: "catering" };

export const AIRLINES: Record<string, { name: string; code: string; color: string; accent: string }> = {
  solmar: { name: "Solmar Air", code: "SOL", color: "#ff6b4a", accent: "#ffd166" },
  kiteline: { name: "Kiteline", code: "KTL", color: "#1fa3a3", accent: "#c8f2ee" },
  brightwater: { name: "Brightwater", code: "BRW", color: "#3b6fe0", accent: "#bcd3ff" },
  aldera: { name: "Aldera Airways", code: "ALD", color: "#7a4fd6", accent: "#e2d5ff" },
};

export function createSim(shift: ShiftDef): State {
  const def = AIRPORTS[shift.airport];
  const state: State = {
    v: 1,
    airport: shift.airport,
    shift: shift.id,
    rng: shift.seed | 0,
    t: 0,
    flights: [],
    vehicles: [],
    queues: { bags: [], fuel: [], catering: [], tug: [] },
    holding: [],
    gates: def.gates.map((g) => ({ open: g.id < shift.kit.gates, flight: -1 })),
    runway: -1,
    holdSlots: shift.kit.holdSlots,
    patience: shift.patience,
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
    over: "",
  };

  const used = new Set<string>();
  shift.flights.forEach((spec, id) => {
    const airline = spec.airline ?? shift.airlines[Math.floor(rngNext(state) * shift.airlines.length)];
    let call = "";
    do call = `${AIRLINES[airline].code} ${100 + Math.floor(rngNext(state) * 800)}`;
    while (used.has(call));
    used.add(call);
    const size = spec.size ?? "S";
    const letters = spec.jobs ?? shift.jobs;
    const jobs: Job[] = SERVICE_JOBS.filter((j) => [...letters].some((l) => JOB_LETTER[l] === j)).map((type) => newJob(type, size));
    jobs.push(newJob("pushback", size));
    state.flights.push({
      id,
      call,
      airline,
      size,
      announceAt: Math.max(0, spec.at - LEAD),
      eta: spec.at,
      arriveAt: spec.at + (spec.shift ?? 0),
      std: spec.at + (spec.allow ?? shift.allow),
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
      retimed: "",
      result: "",
      pts: 0,
    });
  });

  let vid = 0;
  for (const type of VEHICLE_TYPES) {
    for (let i = 0; i < shift.kit.fleet[type]; i++) {
      const p = def.graph.nodes[def.depot[type][i]];
      state.vehicles.push({ id: vid++, type, slot: i, st: "idle", x: p.x, y: p.y, a: Math.PI / 2, pts: [], nodes: [], s: 0, load: VEH[type].cap, flight: -1, job: "", t: 0 });
    }
  }
  return state;
}

function newJob(type: JobType, size: Size): Job {
  return { type, st: "todo", t: 0, dur: JOB_DUR[type][size], units: type === "pushback" ? 0 : PLANE[size].units, veh: -1 };
}

// ---------------------------------------------------------------------------------------------
// What the player can ask for.

export const jobOf = (f: Flight, type: JobType) => f.jobs.find((j) => j.type === type);
export const serviceDone = (f: Flight) => f.jobs.every((j) => j.type === "pushback" || j.st === "done");
const HAS_GATE: Flight["st"][] = ["cleared", "landing", "taxiIn", "atGate"];

export function canAssign(state: State, f: Flight, gate: number): boolean {
  const def = AIRPORTS[state.airport];
  const g = state.gates[gate];
  return f.st === "holding" && !!g && g.open && g.flight < 0 && fits(f.size, def.gates[gate].size);
}

export function assignGate(state: State, flightId: number, gate: number, ev?: Ev[]): boolean {
  const f = state.flights[flightId];
  if (!f || !canAssign(state, f, gate)) return false;
  f.gate = gate;
  f.st = "cleared";
  state.gates[gate].flight = f.id;
  state.maxHold = Math.max(state.maxHold, state.t - f.holdSince);
  ev?.push({ k: "assigned", id: f.id });
  return true;
}

/** Why a job can't be ordered right now ("" when it can). */
export function jobBlock(f: Flight, type: JobType): "" | "nogate" | "notready" | "taken" {
  const job = jobOf(f, type);
  if (!job || job.st !== "todo") return "taken";
  if (!HAS_GATE.includes(f.st)) return "nogate";
  if (type === "pushback" && !(f.st === "atGate" && serviceDone(f))) return "notready";
  return "";
}

export function orderJob(state: State, flightId: number, type: JobType, ev?: Ev[]): boolean {
  const f = state.flights[flightId];
  if (!f || jobBlock(f, type)) return false;
  jobOf(f, type)!.st = "queued";
  state.queues[VEHICLE_FOR[type]].push({ flight: f.id, job: type });
  ev?.push({ k: "ordered", id: f.id, job: type });
  return true;
}

/** Move a waiting order to the front of the line. */
export function rushJob(state: State, flightId: number, type: JobType): boolean {
  const q = state.queues[VEHICLE_FOR[type]];
  const i = q.findIndex((o) => o.flight === flightId && o.job === type);
  if (i <= 0) return false;
  q.unshift(q.splice(i, 1)[0]);
  return true;
}

export function cancelJob(state: State, flightId: number, type: JobType): boolean {
  const q = state.queues[VEHICLE_FOR[type]];
  const i = q.findIndex((o) => o.flight === flightId && o.job === type);
  if (i < 0) return false;
  q.splice(i, 1);
  jobOf(state.flights[flightId], type)!.st = "todo";
  return true;
}

/** Place of a waiting order in its line (1 = next), or 0. */
export function queuePlace(state: State, flightId: number, type: JobType): number {
  return state.queues[VEHICLE_FOR[type]].findIndex((o) => o.flight === flightId && o.job === type) + 1;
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
  if (f.st === "landing") alt = clamp((def.arrive(f.gate, f.size).touchdown - f.s) / 520, 0, 1);
  if (f.st === "takeoff") alt = clamp((f.s - def.taxiOut(f.gate, f.size).liftoff) / 420, 0, 1);
  return { x: p.x, y: p.y, a: p.a, alt };
}

const ON_GROUND: Flight["st"][] = ["landing", "taxiIn", "pushing", "taxiOut", "holdShort", "takeoff"];

/** Would moving to distance s2 run into another plane on the taxiways? */
function blocked(state: State, def: AirportDef, f: Flight, path: Path, s2: number): boolean {
  const here = pathAt(path, f.s);
  const next = pathAt(path, s2);
  for (const g of state.flights) {
    if (g === f || !ON_GROUND.includes(g.st)) continue;
    const q = flightPose(def, g)!;
    if (q.alt > 0) continue;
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

function laneClear(state: State, def: AirportDef, f: Flight): boolean {
  for (const g of state.flights) {
    if (g === f || !ON_GROUND.includes(g.st)) continue;
    const q = flightPose(def, g)!;
    if (q.alt === 0 && inPushZone(def, f.gate, q)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// One tick.

export function step(state: State, dt: number, ev: Ev[]): void {
  if (state.over) return;
  const def = AIRPORTS[state.airport];
  state.t += dt;
  const t = state.t;

  for (const f of state.flights) {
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
    if (f.st === "holding" && t - f.holdSince > state.patience) {
      f.st = "diverted";
      f.result = "diverted";
      state.holding.splice(state.holding.indexOf(f.id), 1);
      state.diverted++;
      state.streak = 0;
      state.money -= 300;
      state.maxHold = Math.max(state.maxHold, state.patience);
      ev.push({ k: "diverted", id: f.id });
    }
  }

  // Departures get the runway first; then the plane that has waited longest for it.
  if (state.runway < 0) {
    const dep = state.flights.find((f) => f.st === "holdShort");
    if (dep) {
      state.runway = dep.id;
      dep.st = "takeoff";
      dep.v = 90;
      ev.push({ k: "takeoff", id: dep.id });
    } else {
      const id = state.holding.find((h) => state.flights[h].st === "cleared");
      if (id !== undefined) {
        const f = state.flights[id];
        state.holding.splice(state.holding.indexOf(id), 1);
        state.runway = id;
        f.st = "landing";
        f.s = 0;
      }
    }
  }

  for (const f of state.flights) moveFlight(state, def, f, dt, ev);
  for (const type of VEHICLE_TYPES) dispatch(state, def, type);
  for (const v of state.vehicles) moveVehicle(state, def, v, dt, ev);

  if (state.flights.every((f) => f.st === "gone" || f.st === "diverted")) {
    state.over = "won";
    ev.push({ k: "over", won: true });
  }
}

function moveFlight(state: State, def: AirportDef, f: Flight, dt: number, ev: Ev[]): void {
  switch (f.st) {
    case "landing": {
      const p = def.arrive(f.gate, f.size);
      const wasAir = f.s < p.touchdown;
      f.v = f.s < p.touchdown ? APPROACH : f.s < p.exit ? APPROACH - ((f.s - p.touchdown) / (p.exit - p.touchdown)) * (APPROACH - TAXI) : TAXI;
      // Once it turns off the runway it queues behind planes on the taxiway like everyone else.
      if (f.s < p.exit || !blocked(state, def, f, p, f.s + f.v * dt)) f.s += f.v * dt;
      if (wasAir && f.s >= p.touchdown) ev.push({ k: "landed", id: f.id });
      if (f.s >= p.clear) {
        f.st = "taxiIn";
        if (state.runway === f.id) state.runway = -1;
      }
      break;
    }
    case "taxiIn": {
      const p = def.arrive(f.gate, f.size);
      const s2 = Math.min(p.total, f.s + TAXI * dt);
      if (!blocked(state, def, f, p, s2)) f.s = s2;
      if (f.s >= p.total) {
        f.st = "atGate";
        f.atGateAt = state.t;
        ev.push({ k: "atGate", id: f.id });
        if (serviceDone(f)) markReady(state, f, ev);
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
      const s2 = Math.min(p.holdShort, f.s + TAXI * dt);
      if (!blocked(state, def, f, p, s2)) f.s = s2;
      if (f.s >= p.holdShort) f.st = "holdShort";
      break;
    }
    case "takeoff": {
      const p = def.taxiOut(f.gate, f.size);
      f.v = Math.min(480, f.v + 140 * dt);
      f.s += f.v * dt;
      if (f.s >= p.liftoff && state.runway === f.id) state.runway = -1;
      if (f.s >= p.total) {
        f.st = "gone";
        ev.push({ k: "gone", id: f.id });
      }
      break;
    }
  }
}

function markReady(state: State, f: Flight, ev: Ev[]): void {
  if (f.readyAt) return;
  f.readyAt = state.t;
  ev.push({ k: "ready", id: f.id });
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
    const home = def.depot[v.type][v.slot];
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
  const home = def.depot[v.type][v.slot];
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

function moveVehicle(state: State, def: AirportDef, v: Vehicle, dt: number, ev: Ev[]): void {
  const spec = VEH[v.type];
  if (v.st === "toJob" || v.st === "toDepot") {
    const path = makePath(v.pts);
    v.s = Math.min(path.total, v.s + spec.speed * dt);
    const p = pathAt(path, v.s);
    v.x = p.x;
    v.y = p.y;
    v.a = p.a;
    if (v.s < path.total) return;
    if (v.st === "toJob") {
      v.st = "waiting";
      jobOf(state.flights[v.flight], v.job as JobType)!.st = "ready";
    } else if (v.load < spec.cap) {
      v.st = "refill";
      v.t = 0;
    } else {
      v.st = "idle";
    }
    return;
  }
  if (v.st === "refill") {
    v.t += dt;
    if (v.t >= spec.refill) {
      v.load = spec.cap;
      v.st = "idle";
    }
    return;
  }
  if (v.st === "waiting") {
    const f = state.flights[v.flight];
    if (f.st !== "atGate") return;
    v.st = "working";
    jobOf(f, v.job as JobType)!.st = "working";
    ev.push({ k: "jobStart", id: f.id, job: v.job as JobType });
    return;
  }
  if (v.st === "working") {
    const f = state.flights[v.flight];
    const job = jobOf(f, v.job as JobType)!;
    job.t = Math.min(job.dur, job.t + dt);
    if (job.t < job.dur) return;
    if (job.type === "pushback") {
      // Hooked up: go as soon as the taxi lane behind the plane is free.
      if (!laneClear(state, def, f)) return;
      job.st = "done";
      v.st = "pushing";
      f.st = "pushing";
      f.s = 0;
      f.offBlockAt = state.t;
      scoreDeparture(state, f, ev);
      return;
    }
    job.st = "done";
    v.load -= job.units;
    ev.push({ k: "jobDone", id: f.id, job: job.type });
    if (serviceDone(f)) markReady(state, f, ev);
    sendHome(def, v);
    return;
  }
  if (v.st === "pushing") {
    const f = state.flights[v.flight];
    const pose = flightPose(def, f);
    if (!pose) return;
    const reach = PLANE[f.size].len / 2 + 23;
    v.x = pose.x + Math.cos(pose.a) * reach;
    v.y = pose.y + Math.sin(pose.a) * reach;
    v.a = pose.a + Math.PI;
  }
}

export const multiplier = (streak: number) => 1 + 0.25 * Math.min(streak, 8);

function scoreDeparture(state: State, f: Flight, ev: Ev[]): void {
  const early = f.std - state.t;
  const base = PLANE[f.size].pts;
  const fee = PLANE[f.size].fee;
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
  } else {
    f.pts = Math.max(10, Math.round(base * 0.4 + 2 * early));
    f.result = "late";
    state.streak = 0;
    state.late++;
    state.money += Math.round(fee * Math.max(0.5, 1 + 0.02 * early));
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
