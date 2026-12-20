// Airport layouts: where gates, roads, depots and the runway are, and the paths planes follow.

import { fillet, makePath, pathAt, spline, type Path, type Pt } from "./geom";
import type { JobType, Size, VehicleType } from "./types";

export const PLANE: Record<Size, { len: number; span: number; units: number; fee: number; pts: number }> = {
  S: { len: 100, span: 96, units: 1, fee: 400, pts: 100 },
  M: { len: 150, span: 140, units: 2, fee: 700, pts: 160 },
  L: { len: 210, span: 200, units: 3, fee: 1200, pts: 260 },
};
const SIZE_RANK: Record<Size, number> = { S: 0, M: 1, L: 2 };
export const fits = (plane: Size, gate: Size) => SIZE_RANK[plane] <= SIZE_RANK[gate];
/** Half the room a stand of each size takes along the terminal. */
const HALF_PITCH: Record<Size, number> = { S: 100, M: 125, L: 160 };

export type Theme = "island" | "country" | "winter" | "city" | "night" | "coast" | "desert" | "rock" | "peak" | "freight" | "mega";

export interface GateDef {
  id: number;
  label: string;
  x: number;
  /** Where the nose stops. Planes point up the screen, towards the terminal. */
  noseY: number;
  size: Size;
  /** An airline that likes this gate (a small bonus for parking its planes here). */
  airline: string;
  /** A remote stand away from the terminal: passengers go by bus. */
  remote?: boolean;
}

export interface Graph {
  nodes: Pt[];
  adj: { to: number; w: number }[][];
}

export type Decor =
  | { k: "terminal"; x: number; y: number; w: number; h: number }
  | { k: "building"; x: number; y: number; w: number; h: number; roof: string }
  | { k: "tank"; x: number; y: number; r: number }
  | { k: "tower"; x: number; y: number }
  | { k: "palm"; x: number; y: number; r: number }
  | { k: "tree"; x: number; y: number; r: number }
  | { k: "pine"; x: number; y: number; r: number }
  | { k: "field"; x: number; y: number; w: number; h: number; a: number; c: string }
  | { k: "lake"; x: number; y: number; rx: number; ry: number }
  | { k: "boat"; x: number; y: number; a: number }
  | { k: "dune"; x: number; y: number; w: number; h: number; c: string }
  | { k: "rock"; x: number; y: number; r: number }
  | { k: "peak"; x: number; y: number; w: number; h: number }
  | { k: "stack"; x: number; y: number; cols: number; rows: number; a: number }
  | { k: "crane"; x: number; y: number }
  | { k: "pier"; x: number; y: number; len: number };

/** What kind of traffic an airport gets, for endless shifts and free play. */
export interface Profile {
  /** Jobs every flight needs. */
  jobs: string;
  /** Jobs only some flights need, with their share. */
  some: Record<string, number>;
  /** One letter per plane in the mix, e.g. "SSM" is two small ones for each medium one. */
  sizes: string;
  airlines: string[];
  /** Turnaround of a small plane with every job. */
  allow: number;
  /** Share of cargo flights. */
  cargo: number;
  /** Jobs a cargo flight needs (if not just loading). */
  cargoJobs?: string;
  specials: boolean;
}

/** The island's fuel comes by ferry: the tank holds this many truck loads, a ferry brings more. */
export interface Ferry {
  tank: number;
  brings: number;
  every: number;
  first: number;
}

/** Gusts of wind close the runway for `len` seconds, every `min` to `max` seconds. */
export interface Gusts {
  min: number;
  max: number;
  len: number;
}

export interface AirportDef {
  id: string;
  name: string;
  code: string;
  theme: Theme;
  world: { w: number; h: number };
  gates: GateDef[];
  /** The order in which gates open. */
  open: number[];
  runway: { x1: number; x2: number; y: number; w: number };
  /**
   * Co-op airports have a second runway further out, for take-offs only. Planes leaving cross the
   * landing runway on the way to it.
   */
  depRunway?: { x1: number; x2: number; y: number; w: number };
  laneY: number;
  roadY: number;
  roadX1: number;
  roadX2: number;
  /** Taxiway from the runway's end up to the apron, and from the apron down to its start. */
  exitX: number;
  entryX: number;
  hold: { cx: number; cy: number; rx: number; ry: number };
  graph: Graph;
  /** Parking slots of each kind of vehicle (road nodes). */
  depot: Partial<Record<VehicleType, number[]>>;
  /** Slots at the second depot, on the other side of the terminal. */
  depot2: Partial<Record<VehicleType, number[]>>;
  /** Outline of the land, for islands. */
  land: Pt[];
  decor: Decor[];
  profile: Profile;
  /** The jobs that exist at this airport. */
  jobs: JobType[];
  ferry?: Ferry;
  gusts?: Gusts;
  /** Seconds snow takes to close the runway (airports with a snow plough). */
  snow?: number;
  /** Seconds de-icing holds here (HOLDOVER if not set). */
  holdover?: number;
  /** The day ends during a shift: it gets dark. */
  dusk?: boolean;
  /** Where the ferry ties up, and where the snow plough parks and starts sweeping. */
  dock?: Pt;
  plough?: { home: Pt; start: Pt; end: Pt; back: Pt[] };
  /** Road node where a vehicle stands to do a job at a gate. */
  spot(gate: number, size: Size, job: JobType): number;
  arrive(gate: number, size: Size): ArrivePath;
  push(gate: number, size: Size): Path;
  taxiOut(gate: number, size: Size): TaxiOutPath;
  /** Where a parked plane's middle is. */
  stand(gate: number, size: Size): Pt;
}

export interface ArrivePath extends Path {
  /** Distance at which the wheels touch the runway. */
  touchdown: number;
  /** Distance at which the plane starts turning off the runway. */
  exit: number;
  /** Distance at which the runway is free again. */
  clear: number;
  /** Distance at which the plane passes the taxiway that crosses the runway (two runways only). */
  cross: number;
}

export interface TaxiOutPath extends Path {
  holdShort: number;
  liftoff: number;
  /** Two runways: where the plane would roll onto the landing runway, and where it is across it. */
  cross: number;
  crossed: number;
}

const PUSH_R = 60;
/** Parking bays per kind of vehicle (a shift brings at most 3, upgrades add up to 2), and their width. */
export const SLOTS = 5;
const BAY = 32;
const NOSE_Y = 330;
const ROAD_Y = 268;

interface ApronSpec {
  id: string;
  name: string;
  code: string;
  theme: Theme;
  /** Gate sizes from left to right. */
  sizes: string;
  open: number[];
  pref?: Record<number, string>;
  vehicles: VehicleType[];
  jobs: JobType[];
  profile: Profile;
  land?: Pt[];
  decor?: Decor[];
  /** A second runway for take-offs (co-op airports). */
  twin?: boolean;
  /** Parking bays per kind of vehicle, if not SLOTS. */
  slots?: number;
  /** Remote stands after the terminal (sizes), reached by bus. */
  remote?: string;
  /** Two terminals: the first has this many gates (labelled A1.., the second B1..). */
  split?: number;
  ferry?: Ferry;
  gusts?: Gusts;
  snow?: number;
  holdover?: number;
  dusk?: boolean;
}

/** A cheap repeatable random number, for scattering trees and houses. */
function mix(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An airport with one row of gates along a terminal, a taxi lane behind them and one runway. */
function linearApron(spec: ApronSpec): AirportDef {
  const remote = spec.remote?.length ?? 0;
  const sizes = [...spec.sizes, ...(spec.remote ?? "")] as Size[];
  const firstRemote = sizes.length - remote;
  const maxLen = Math.max(...sizes.map((s) => PLANE[s].len));
  const maxSpan = Math.max(...sizes.map((s) => PLANE[s].span));
  const gates: GateDef[] = [];
  // Wide planes waiting at the runway need more room beside the first gate.
  let x = 150 + (maxSpan - PLANE.S.span) / 2;
  sizes.forEach((size, id) => {
    // Room between the two terminals, and before the remote stands.
    if (spec.split && id === spec.split) x += 90;
    if (remote && id === firstRemote) x += 110;
    x += HALF_PITCH[size];
    const label = id >= firstRemote ? `R${id - firstRemote + 1}` : spec.split ? (id < spec.split ? `A${id + 1}` : `B${id - spec.split + 1}`) : String(id + 1);
    gates.push({ id, label, x, noseY: NOSE_Y, size, airline: spec.pref?.[id] ?? "", ...(id >= firstRemote ? { remote: true } : {}) });
    x += HALF_PITCH[size];
  });
  const roadX1 = 100;
  const roadX2 = x + 50;
  const W = roadX2 + 100;
  const laneY = NOSE_Y + maxLen + 118;
  // Room between the taxi lane and the runway for the biggest plane to wait clear of landing traffic.
  const ry = laneY + Math.max(158, maxSpan / 2 + maxLen / 2 + 54);
  // The take-off runway leaves room between the two for the biggest plane to wait clear of both.
  const dy = spec.twin ? ry + Math.max(220, maxSpan / 2 + maxLen + 76) : ry;
  const H = dy + 94;
  // Hand-placed land and decor below the runway move down with the second runway.
  const shiftY = <T extends { y: number }>(o: T): T => (spec.twin && o.y > ry ? { ...o, y: o.y + (dy - ry) } : o);
  const runway = { x1: 60, x2: W - 60, y: ry, w: 64 };
  const exitX = roadX2 - 40;
  const entryX = roadX1 + 40;
  const hold = { cx: 300, cy: 50, rx: 190, ry: 34 };

  const nodes: Pt[] = [];
  const adj: { to: number; w: number }[][] = [];
  const addNode = (nx: number, ny: number) => {
    nodes.push({ x: nx, y: ny });
    adj.push([]);
    return nodes.length - 1;
  };
  const link = (a: number, b: number) => {
    const w = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
    adj[a].push({ to: b, w });
    adj[b].push({ to: a, w });
  };

  // The service road: nodes are added wherever something joins it, then linked left to right.
  const roadNodes = new Map<number, number>();
  const road = (rx: number) => {
    const key = Math.round(rx);
    let n = roadNodes.get(key);
    if (n === undefined) {
      n = addNode(key, ROAD_Y);
      roadNodes.set(key, n);
    }
    return n;
  };
  road(roadX1);
  road(roadX2);

  // Depots: fuel (and de-icing) on the left, catering (and cargo loaders) on the right, the rest spread
  // along the terminal. The second depot mirrors the ones at the ends.
  const depot: Partial<Record<VehicleType, number[]>> = {};
  const depot2: Partial<Record<VehicleType, number[]>> = {};
  const park = (type: VehicleType, firstX: number, count: number, into = depot) => {
    into[type] = Array.from({ length: count }, (_, i) => {
      const px = firstX + i * BAY;
      const slot = addNode(px, ROAD_Y - 36);
      link(slot, road(px));
      return slot;
    });
  };
  const has = (t: VehicleType) => spec.vehicles.includes(t);
  const SL = spec.slots ?? SLOTS;
  let left = roadX1 + 12;
  let right = roadX2 - 12;
  for (const t of ["fuel", "deice"] as VehicleType[]) {
    if (!has(t)) continue;
    park(t, left, SL);
    left += SL * BAY + 22;
  }
  for (const t of ["catering", "loader", "dolly"] as VehicleType[]) {
    if (!has(t)) continue;
    park(t, right - (SL - 1) * BAY, SL);
    right -= SL * BAY + 22;
  }
  const middle = (["bags", "bus", "clean", "tug", "mech"] as VehicleType[]).filter(has);
  middle.forEach((t, i) => {
    const centre = left + ((right - left) * (i + 1)) / (middle.length + 1);
    park(t, centre - ((SL - 1) * BAY) / 2, SL);
  });
  // Second depot: two more bays of each end-of-terminal kind on the opposite side.
  for (const t of ["catering", "loader"] as VehicleType[]) {
    if (!has(t)) continue;
    park(t, left, 2, depot2);
    left += 2 * BAY + 22;
  }
  for (const t of ["fuel", "deice"] as VehicleType[]) {
    if (!has(t)) continue;
    park(t, right - BAY, 2, depot2);
    right -= 2 * BAY + 22;
  }

  const spots = new Map<string, number>();
  const stand = (gate: number, size: Size): Pt => ({ x: gates[gate].x, y: NOSE_Y + PLANE[size].len / 2 });
  for (const g of gates) {
    for (const size of ["S", "M", "L"] as Size[]) {
      if (!fits(size, g.size)) continue;
      const { len, span } = PLANE[size];
      const c = stand(g.id, size);
      const hs = span / 2;
      const set = (job: JobType, node: number) => spots.set(`${g.id}${size}${job}`, node);
      const spur = (sx: number, sy: number) => {
        const n = addNode(sx, sy);
        link(n, road(sx));
        return n;
      };
      // Fuel: beside the left wing tip.
      set("fuel", spur(g.x - hs - 10, c.y + 5));
      // Catering at the front door on the right, the mechanic next to it.
      set("catering", spur(g.x + 20, NOSE_Y + len * 0.15));
      set("repair", spur(g.x + 46, NOSE_Y + len * 0.1));
      // Cleaners at the front door on the left, the de-icer next to them.
      set("clean", spur(g.x - 20, NOSE_Y + len * 0.15));
      set("deice", spur(g.x - 46, NOSE_Y + len * 0.1));
      // Bags and cargo: round the right wing tip to the hold at the back.
      const turn = spur(g.x + hs + 14, c.y + len * 0.25);
      const hold2 = addNode(g.x + 36, c.y + len * 0.25);
      link(hold2, turn);
      set("bags", hold2);
      set("cargo", hold2);
      // The container train waits beside the wing tip for the loader to finish, then loads at the hold.
      set("uld", turn);
      // At a remote stand the bus pulls up at the front door on the left.
      if (g.remote) set("bus", spur(g.x - hs * 0.42, NOSE_Y + len * 0.3));
      // Tug: in front of the nose.
      set("pushback", spur(g.x, NOSE_Y - 23));
    }
  }
  const sorted = [...roadNodes.entries()].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i++) link(sorted[i - 1][1], sorted[i][1]);

  const cache = new Map<string, Path>();
  const memo = <T extends Path>(key: string, make: () => T): T => {
    let p = cache.get(key) as T | undefined;
    if (!p) {
      p = make();
      cache.set(key, p);
    }
    return p;
  };
  const findS = (p: Path, test: (q: Pt) => boolean): number => {
    for (let s = 0; s < p.total; s += 4) if (test(pathAt(p, s))) return s;
    return p.total;
  };

  // Buildings that belong to every airport of this kind (one terminal, or two, never over remote stands).
  const termOf = (a: number, b: number): Decor => {
    const tx1 = gates[a].x - HALF_PITCH[gates[a].size] + (a === 0 ? 150 : 40);
    const tx2 = gates[b].x + HALF_PITCH[gates[b].size] - (b === gates.length - 1 ? 130 : 40);
    return { k: "terminal", x: tx1, y: 128, w: tx2 - tx1, h: 84 };
  };
  const terminals = spec.split ? [termOf(0, spec.split - 1), termOf(spec.split, firstRemote - 1)] : [termOf(0, firstRemote - 1)];
  const lastT = terminals[terminals.length - 1] as { x: number; w: number };
  const towerX = spec.split ? (terminals[0] as { x: number; w: number }).x + (terminals[0] as { w: number }).w + 45 : lastT.x + lastT.w + 32;
  const decor: Decor[] = [
    ...terminals,
    { k: "tower", x: towerX, y: 168 },
    { k: "tank", x: roadX1 + 18, y: 170, r: 21 },
    { k: "tank", x: roadX1 + 68, y: 166, r: 17 },
    { k: "building", x: roadX2 - 98, y: 156, w: 108, h: 54, roof: "#7fc8a0" },
    ...(spec.decor?.map(shiftY) ?? scatter(spec.theme, W, H, laneY, dy, spec.id.length * 97 + W)),
  ];

  // The snow plough parks beside the start of the runway, sweeps it end to end and comes back along its edge.
  const plough = spec.snow
    ? {
        home: { x: runway.x1 + 34, y: ry - runway.w / 2 - 44 },
        start: { x: runway.x1 + 30, y: ry },
        end: { x: runway.x2 - 30, y: ry },
        back: [{ x: runway.x2 - 30, y: ry + runway.w / 2 + 12 }, { x: runway.x1 + 4, y: ry + runway.w / 2 + 12 }, { x: runway.x1 + 4, y: ry - runway.w / 2 - 44 }, { x: runway.x1 + 34, y: ry - runway.w / 2 - 44 }],
      }
    : undefined;
  if (plough) {
    // Its own parking bay, off the service roads (it never drives on them).
    const n = addNode(plough.home.x, plough.home.y);
    depot.plough = [n];
  }

  return {
    id: spec.id,
    name: spec.name,
    code: spec.code,
    theme: spec.theme,
    ...(spec.ferry ? { ferry: spec.ferry, dock: { x: roadX1 - 136, y: 196 } } : {}),
    ...(spec.gusts ? { gusts: spec.gusts } : {}),
    ...(spec.snow ? { snow: spec.snow, plough } : {}),
    ...(spec.holdover ? { holdover: spec.holdover } : {}),
    ...(spec.dusk ? { dusk: true } : {}),
    world: { w: W, h: H },
    gates,
    open: spec.open,
    runway,
    ...(spec.twin ? { depRunway: { x1: runway.x1, x2: runway.x2, y: dy, w: runway.w } } : {}),
    laneY,
    roadY: ROAD_Y,
    roadX1,
    roadX2,
    exitX,
    entryX,
    hold,
    graph: { nodes, adj },
    depot,
    depot2,
    land: (spec.land ?? []).map(shiftY),
    decor,
    profile: spec.profile,
    jobs: spec.jobs,
    stand,
    spot: (gate, size, job) => spots.get(`${gate}${size}${job}`)!,
    arrive: (gate, size) =>
      memo(`a${gate}${size}`, () => {
        const c = stand(gate, size);
        // Out of the holding pattern, round to the left and onto the runway.
        const approach = spline(
          [
            { x: hold.cx - hold.rx, y: hold.cy },
            { x: -40, y: hold.cy + 130 },
            { x: -120, y: ry - 350 },
            { x: -80, y: ry - 110 },
            { x: 20, y: ry - 12 },
            { x: runway.x1 + 70, y: ry },
          ],
          12,
        );
        const ground = fillet([{ x: runway.x1 + 70, y: ry }, { x: exitX, y: ry }, { x: exitX, y: laneY }, { x: c.x, y: laneY }, { x: c.x, y: c.y }], 50);
        const p = makePath([...approach, ...ground.slice(1)]) as ArrivePath;
        // On long runways planes touch down further along, so they are not on it for ages. With two
        // runways they touch down past the taxiway that crosses theirs, so a plane waiting to cross
        // is never in the way of one that has just landed.
        p.touchdown = findS(p, (q) => q.x >= Math.max(runway.x1 + 60, exitX - 800, spec.twin ? entryX + 90 : 0) && Math.abs(q.y - ry) < 2);
        p.exit = findS(p, (q) => q.x >= exitX - 55 && Math.abs(q.y - ry) < 2);
        p.clear = findS(p, (q) => q.x > exitX - 60 && q.y < ry - Math.max(runway.w, maxSpan) / 2 - PLANE[size].len / 2 - 6);
        p.cross = findS(p, (q) => q.x >= entryX && Math.abs(q.y - ry) < 2);
        return p;
      }),
    push: (gate, size) =>
      memo(`p${gate}${size}`, () => {
        const c = stand(gate, size);
        return makePath(fillet([c, { x: c.x, y: laneY }, { x: c.x + PUSH_R + 1, y: laneY }], PUSH_R, 12));
      }),
    taxiOut: (gate, size) =>
      memo(`t${gate}${size}`, () => {
        const c = stand(gate, size);
        const p = makePath(fillet([{ x: c.x + PUSH_R + 1, y: laneY }, { x: entryX, y: laneY }, { x: entryX, y: dy }, { x: runway.x2 + 260, y: dy }], 45)) as TaxiOutPath;
        p.holdShort = findS(p, (q) => Math.abs(q.x - entryX) < 2 && q.y >= dy - Math.max(runway.w, maxSpan) / 2 - PLANE[size].len / 2 - 14);
        p.liftoff = findS(p, (q) => Math.abs(q.y - dy) < 2 && q.x >= entryX + Math.min((runway.x2 - entryX) * 0.55, 520));
        p.cross = spec.twin ? findS(p, (q) => Math.abs(q.x - entryX) < 2 && q.y >= ry - runway.w / 2 - PLANE[size].len / 2 - 10) : p.total;
        p.crossed = spec.twin ? findS(p, (q) => Math.abs(q.x - entryX) < 2 && q.y >= ry + runway.w / 2 + PLANE[size].len / 2 + 6) : p.total;
        return p;
      }),
  };
}

/** Trees, fields and lakes around an airport, kept off the apron and the runway. */
function scatter(theme: Theme, W: number, H: number, laneY: number, ry: number, seed: number): Decor[] {
  const rnd = mix(seed);
  const out: Decor[] = [];
  const core = (x: number, y: number, pad: number) => x > 60 - pad && x < W - 40 + pad && y > 96 - pad && y < ry + 46 + pad;
  const infield = (x: number, y: number) => x > 190 && x < W - 190 && y > laneY + 44 && y < ry - 52;
  const kind = theme === "winter" || theme === "peak" ? "pine" : theme === "desert" ? "palm" : "tree";
  if (theme === "peak") {
    // Snowy mountains all round the valley, biggest at the back.
    for (let i = 0; i < 9; i++) {
      const x = -420 + (i / 8) * (W + 840) + (rnd() - 0.5) * 120;
      out.push({ k: "peak", x, y: -170 - rnd() * 60, w: 300 + rnd() * 200, h: 230 + rnd() * 90 });
    }
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const x = side < 0 ? -260 - rnd() * 120 : W + 260 + rnd() * 120;
        out.push({ k: "peak", x, y: 80 + i * ((H + 200) / 4), w: 260 + rnd() * 140, h: 200 + rnd() * 80 });
      }
  }
  if (theme === "freight") {
    // Container yards and cranes round the cargo port.
    for (let i = 0; i < 16; i++) {
      const x = -360 + rnd() * (W + 720);
      const y = -240 + rnd() * (H + 480);
      if (core(x, y, 150)) continue;
      out.push({ k: "stack", x, y, cols: 2 + Math.floor(rnd() * 4), rows: 2 + Math.floor(rnd() * 3), a: rnd() < 0.5 ? 0 : Math.PI / 2 });
    }
    for (let i = 0; i < 5; i++) out.push({ k: "crane", x: -300 + rnd() * (W + 600), y: -200 + rnd() * 120 });
  }
  if (theme === "country" || theme === "coast") {
    const cols = ["#c9dc8f", "#e3d98a", "#9fcf86", "#d7c979", "#b5d68c"];
    for (let i = 0; i < 16; i++) {
      const x = -380 + rnd() * (W + 760);
      const y = theme === "coast" ? -260 + rnd() * 330 : -260 + rnd() * (H + 520);
      if (core(x, y, 240)) continue;
      out.push({ k: "field", x, y, w: 120 + rnd() * 160, h: 80 + rnd() * 110, a: (rnd() - 0.5) * 0.5, c: cols[Math.floor(rnd() * cols.length)] });
    }
  }
  if (theme === "winter") {
    for (let i = 0; i < 5; i++) {
      const x = -300 + rnd() * (W + 600);
      const y = -220 + rnd() * (H + 440);
      if (core(x, y, 170)) continue;
      out.push({ k: "lake", x, y, rx: 70 + rnd() * 90, ry: 40 + rnd() * 50 });
    }
  }
  if (theme === "desert") {
    // Low dunes in the sand around the field.
    const cols = ["#e8cf98", "#efd9a6", "#e2c58a"];
    for (let i = 0; i < 18; i++) {
      const x = -380 + rnd() * (W + 760);
      const y = -260 + rnd() * (H + 520);
      if (core(x, y, 220)) continue;
      out.push({ k: "dune", x, y, w: 160 + rnd() * 200, h: 46 + rnd() * 40, c: cols[Math.floor(rnd() * cols.length)] });
    }
  }
  if (theme === "city" || theme === "night" || theme === "coast" || theme === "desert" || theme === "freight" || theme === "mega") {
    const roofs = theme === "night" || theme === "freight" ? ["#3b4a5e", "#46566c", "#334155", "#4b5d74"] : ["#e8dccb", "#d9c7b2", "#cbd5df", "#e6b8a2", "#bcc7d1"];
    for (let i = 0; i < (theme === "desert" || theme === "freight" ? 22 : theme === "mega" ? 60 : 44); i++) {
      const x = -380 + rnd() * (W + 760);
      const y = theme === "coast" ? -260 + rnd() * 330 : -260 + rnd() * (H + 520);
      const w = 50 + rnd() * 90;
      const h = 40 + rnd() * 70;
      if (core(x + w / 2, y + h / 2, 110)) continue;
      out.push({ k: "building", x, y, w, h, roof: roofs[Math.floor(rnd() * roofs.length)] });
    }
  }
  const trees = theme === "city" || theme === "night" || theme === "freight" || theme === "mega" ? 26 : theme === "desert" ? 40 : theme === "peak" ? 90 : 70;
  for (let i = 0; i < trees; i++) {
    const x = -380 + rnd() * (W + 760);
    const y = -260 + rnd() * (H + 520);
    const r = 9 + rnd() * 6;
    if ((core(x, y, 16) && !infield(x, y)) || (theme === "coast" && y > ry + 50)) continue;
    out.push({ k: kind, x, y, r });
  }
  return out;
}

/** Is this spot on the taxi lane where a plane pushed back from the gate would end up? */
export function inPushZone(def: AirportDef, gate: number, size: Size, p: Pt, other: Size): boolean {
  const g = def.gates[gate];
  const half = PLANE[size].len / 2;
  // A wide plane nearby reaches further with its wings.
  const pad = (PLANE[other].span - PLANE.S.span) / 2;
  return Math.abs(p.y - def.laneY) < half + 68 + pad && p.x > g.x - half - 45 - pad && p.x < g.x + PUSH_R + half + 100 + pad;
}

// ---------------------------------------------------------------------------------------------

/** The specs of the campaign airports, so co-op can build its own two-runway versions of them. */
const SPECS: Record<string, ApronSpec> = {};
function make(spec: ApronSpec): AirportDef {
  SPECS[spec.id] = spec;
  return linearApron(spec);
}

const islandPalms: Decor[] = [
  [42, 300, 11], [46, 392, 12], [40, 480, 10], [44, 580, 11], [1058, 300, 11], [1062, 400, 12],
  [1056, 500, 10], [1060, 600, 11], [236, 142, 10], [262, 176, 9], [870, 124, 9], [470, 112, 9], [650, 108, 9],
  [200, 768, 10], [420, 772, 11], [640, 774, 10], [860, 770, 11], [330, 618, 10], [560, 622, 11], [790, 618, 10],
].map(([x, y, r]) => ({ k: "palm" as const, x, y, r }));

export const ISLAND = make({
  id: "island",
  name: "Sola Cay",
  code: "SCY",
  theme: "island",
  sizes: "SSSS",
  open: [0, 1, 2, 3],
  vehicles: ["bags", "fuel", "catering", "tug"],
  jobs: ["bags", "fuel", "catering", "pushback"],
  profile: { jobs: "b", some: { f: 0.75, c: 0.55 }, sizes: "S", airlines: ["solmar", "kiteline", "brightwater"], allow: 50, cargo: 0, specials: false },
  land: [
    { x: 30, y: 215 }, { x: 96, y: 130 }, { x: 300, y: 104 }, { x: 600, y: 96 }, { x: 880, y: 104 }, { x: 1036, y: 138 },
    { x: 1082, y: 290 }, { x: 1088, y: 520 }, { x: 1074, y: 700 }, { x: 1000, y: 776 }, { x: 800, y: 792 },
    { x: 520, y: 796 }, { x: 250, y: 790 }, { x: 84, y: 764 }, { x: 22, y: 660 }, { x: 12, y: 430 },
  ],
  decor: [{ k: "boat", x: 1010, y: 52, a: 0.4 }, { k: "boat", x: 660, y: 36, a: -0.2 }, ...islandPalms],
});

export const COUNTRY = make({
  id: "country",
  name: "Elm Valley",
  code: "ELV",
  theme: "country",
  sizes: "SSMMM",
  open: [1, 2, 0, 3, 4],
  pref: { 2: "brightwater", 3: "brightwater" },
  vehicles: ["bags", "fuel", "catering", "clean", "tug"],
  jobs: ["bags", "fuel", "catering", "pax", "clean", "pushback"],
  profile: { jobs: "bpl", some: { f: 0.75, c: 0.6 }, sizes: "SSM", airlines: ["brightwater", "kiteline", "fenwick", "aldera"], allow: 62, cargo: 0, specials: false },
});

export const WINTER = make({
  id: "winter",
  name: "Norrvik",
  code: "NRV",
  theme: "winter",
  sizes: "SMMMM",
  open: [1, 2, 3, 0, 4],
  pref: { 1: "norrvik", 2: "norrvik" },
  vehicles: ["bags", "fuel", "catering", "clean", "deice", "tug"],
  jobs: ["bags", "fuel", "catering", "pax", "clean", "deice", "pushback"],
  profile: { jobs: "bpld", some: { f: 0.75, c: 0.55 }, sizes: "SMM", airlines: ["norrvik", "kiteline", "fenwick", "aldera"], allow: 76, cargo: 0, specials: false },
});

export const CITY = make({
  id: "city",
  name: "Aldera City",
  code: "ALC",
  theme: "city",
  sizes: "MMMMLL",
  open: [1, 2, 3, 4, 0, 5],
  pref: { 4: "aldera", 5: "aldera" },
  vehicles: ["bags", "fuel", "catering", "clean", "mech", "tug"],
  jobs: ["bags", "fuel", "catering", "pax", "clean", "repair", "pushback"],
  profile: { jobs: "bpl", some: { f: 0.8, c: 0.65 }, sizes: "SMMML", airlines: ["aldera", "kiteline", "fenwick", "brightwater", "solmar"], allow: 66, cargo: 0, specials: true },
});

export const NIGHT = make({
  id: "night",
  name: "Port Corvane",
  code: "PCV",
  theme: "night",
  sizes: "MMLLL",
  open: [1, 2, 3, 0, 4],
  vehicles: ["loader", "fuel", "mech", "tug"],
  jobs: ["cargo", "fuel", "repair", "pushback"],
  profile: { jobs: "g", some: { f: 0.8 }, sizes: "MML", airlines: ["corvane", "fenwick"], allow: 54, cargo: 1, specials: false },
});

export const COAST = make({
  id: "coast",
  name: "Halden International",
  code: "HDI",
  theme: "coast",
  sizes: "MMMLLLL",
  open: [2, 3, 4, 1, 5, 0, 6],
  pref: { 3: "aldera", 4: "aldera", 6: "corvane" },
  vehicles: ["bags", "loader", "fuel", "catering", "clean", "mech", "tug"],
  jobs: ["bags", "cargo", "fuel", "catering", "pax", "clean", "repair", "pushback"],
  profile: { jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MMMLL", airlines: ["aldera", "kiteline", "fenwick", "brightwater", "norrvik", "solmar"], allow: 68, cargo: 0.15, specials: true },
});

// ----- The four airports of version 2 -----------------------------------------------------------

const ternRocks: Decor[] = [
  [34, 330, 17], [20, 520, 14], [30, 610, 12], [884, 380, 15], [872, 610, 13], [130, 784, 12], [770, 788, 14], [862, 170, 12], [300, 92, 11], [620, 90, 12],
].map(([x, y, r]) => ({ k: "rock" as const, x, y, r }));
const ternBushes: Decor[] = [
  [120, 300, 9], [118, 420, 10], [780, 300, 9], [790, 430, 10], [250, 630, 9], [480, 640, 10], [680, 628, 9], [200, 140, 8], [740, 130, 8],
].map(([x, y, r]) => ({ k: "tree" as const, x, y, r }));

/** Tern Rock: a tiny island strip. Three small stands, fuel by ferry, and gusts that shut the runway. */
export const STRIP = make({
  id: "strip",
  name: "Tern Rock",
  code: "TRK",
  theme: "rock",
  sizes: "SSS",
  open: [1, 0, 2],
  pref: { 0: "skerry" },
  vehicles: ["bags", "fuel", "catering", "tug"],
  jobs: ["bags", "fuel", "catering", "pushback"],
  profile: { jobs: "b", some: { f: 0.85, c: 0.5 }, sizes: "S", airlines: ["skerry", "solmar", "kiteline"], allow: 56, cargo: 0, specials: false },
  ferry: { tank: 4, brings: 3, every: 50, first: 40 },
  gusts: { min: 46, max: 70, len: 9 },
  land: [
    { x: 28, y: 210 }, { x: 90, y: 128 }, { x: 260, y: 100 }, { x: 480, y: 94 }, { x: 700, y: 102 }, { x: 840, y: 134 },
    { x: 884, y: 290 }, { x: 890, y: 520 }, { x: 876, y: 700 }, { x: 810, y: 774 }, { x: 640, y: 790 },
    { x: 420, y: 794 }, { x: 210, y: 788 }, { x: 70, y: 762 }, { x: 18, y: 660 }, { x: 10, y: 430 },
  ],
  decor: [{ k: "pier", x: 34, y: 196, len: 110 }, { k: "boat", x: 760, y: 40, a: -0.3 }, ...ternRocks, ...ternBushes],
});

/** Kestrel Peak: a mountain airport in deep snow. Every plane is de-iced, the plough keeps the runway open, and the day is short. */
export const PEAK = make({
  id: "peak",
  name: "Kestrel Peak",
  code: "KPK",
  theme: "peak",
  sizes: "SSMMM",
  open: [2, 3, 1, 4, 0],
  pref: { 2: "summit", 3: "summit" },
  vehicles: ["bags", "fuel", "catering", "clean", "deice", "tug", "plough"],
  jobs: ["bags", "fuel", "catering", "pax", "clean", "deice", "pushback"],
  profile: { jobs: "bpld", some: { f: 0.7, c: 0.5 }, sizes: "SSM", airlines: ["summit", "norrvik", "fenwick", "kiteline"], allow: 80, cargo: 0, specials: false },
  snow: 70,
  holdover: 22,
  dusk: true,
});

/** Gantry Point: a freight port at night. Loaders take the cargo off, container trains bring the next load. */
export const FREIGHT = make({
  id: "freight",
  name: "Gantry Point",
  code: "GTP",
  theme: "freight",
  sizes: "MMLLLL",
  open: [3, 1, 4, 2, 5, 0],
  pref: { 3: "ironline", 4: "ironline" },
  vehicles: ["loader", "dolly", "fuel", "mech", "tug"],
  jobs: ["cargo", "uld", "fuel", "repair", "pushback"],
  profile: { jobs: "gk", some: { f: 0.8 }, sizes: "MLL", airlines: ["ironline", "corvane", "fenwick"], allow: 76, cargo: 1, cargoJobs: "gk", specials: false },
});

/** Twin Crowns International: the mega hub. Two terminals, remote stands served by buses, and rush waves of long-haul jets. */
export const MEGA = make({
  id: "mega",
  name: "Twin Crowns International",
  code: "TCX",
  theme: "mega",
  sizes: "MMLLMLLL",
  split: 4,
  remote: "LL",
  open: [1, 2, 8, 5, 6, 0, 3, 9, 4, 7],
  pref: { 2: "crown", 3: "crown", 6: "aldera", 7: "aldera" },
  vehicles: ["bags", "fuel", "catering", "bus", "clean", "mech", "tug"],
  jobs: ["bags", "fuel", "catering", "pax", "bus", "clean", "repair", "pushback"],
  profile: { jobs: "bpl", some: { f: 0.85, c: 0.75 }, sizes: "MMLL", airlines: ["crown", "aldera", "kiteline", "fenwick", "brightwater", "norrvik"], allow: 84, cargo: 0, specials: true },
});

/** Every campaign airport. The four of version 2 come last, so older lists keep their order. */
export const AIRPORT_LIST: AirportDef[] = [ISLAND, COUNTRY, WINTER, CITY, NIGHT, COAST, STRIP, PEAK, FREIGHT, MEGA];
/** The six airports of the first version: each has its own high-score list on Toki. */
export const FIRST_SIX = ["island", "country", "winter", "city", "night", "coast"];
/** The order the airports are shown in: each new one next to the airport that opens it. */
export const AIRPORT_ORDER = ["island", "strip", "country", "winter", "peak", "city", "night", "freight", "coast", "mega"];
/** What opens an airport: enough stars at another one. */
export const UNLOCK: Record<string, { after: string; stars: number }> = {
  country: { after: "island", stars: 10 },
  winter: { after: "country", stars: 12 },
  city: { after: "winter", stars: 10 },
  night: { after: "city", stars: 12 },
  coast: { after: "night", stars: 10 },
  strip: { after: "island", stars: 12 },
  peak: { after: "winter", stars: 12 },
  freight: { after: "night", stars: 12 },
  mega: { after: "coast", stars: 15 },
};
/** The airport a player usually goes on to from this one. */
export const NEXT_AIRPORT: Record<string, string> = { island: "country", strip: "country", country: "winter", winter: "city", peak: "city", city: "night", night: "coast", freight: "coast", coast: "mega" };

/**
 * Meridian International, the co-op airport: it is built with more gates the more players share
 * it (2, 3 or 4). Each size is its own layout, "hub2" to "hub4".
 */
export const HUB_SIZES: Record<number, string> = { 2: "MMSMLLL", 3: "MMMSMLLLL", 4: "MMMMSMLLLLL" };
export const hubId = (players: number) => `hub${Math.min(4, Math.max(2, Math.round(players)))}`;
export const isHub = (airport: string) => /^hub\d$/.test(airport);
export const HUBS: AirportDef[] = [2, 3, 4].map((n) => {
  const sizes = HUB_SIZES[n];
  const mid = (sizes.length - 1) / 2;
  // Gates open from the middle outwards (all are open in co-op; the order matters for the camera).
  const open = [...sizes].map((_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  return linearApron({
    id: `hub${n}`,
    name: "Meridian International",
    code: "MRD",
    theme: "desert",
    sizes,
    open,
    pref: { [sizes.indexOf("L")]: "aldera", [sizes.indexOf("L") + 1]: "aldera", 2: "kiteline" },
    vehicles: ["bags", "loader", "fuel", "catering", "clean", "mech", "tug"],
    jobs: ["bags", "cargo", "fuel", "catering", "pax", "clean", "repair", "pushback"],
    profile: { jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "SMMML", airlines: ["aldera", "kiteline", "fenwick", "brightwater", "solmar", "norrvik"], allow: 70 + 4 * (n - 2), cargo: 0.12, specials: true },
    twin: true,
    slots: 7,
  });
});
/** Co-op versions of the campaign airports ("island-co" and so on): the same, with a take-off runway added. */
export const coopId = (airport: string) => `${airport}-co`;
export const COOP_VERSIONS: AirportDef[] = AIRPORT_LIST.map((a) => linearApron({ ...SPECS[a.id], id: coopId(a.id), twin: true }));
export const AIRPORTS: Record<string, AirportDef> = Object.fromEntries([...AIRPORT_LIST, ...HUBS, ...COOP_VERSIONS].map((a) => [a.id, a]));

// ---------------------------------------------------------------------------------------------
// Shortest ways along the service roads.

const distCache = new WeakMap<Graph, Map<number, { d: number[]; prev: number[] }>>();

function dijkstra(g: Graph, from: number) {
  let per = distCache.get(g);
  if (!per) distCache.set(g, (per = new Map()));
  let r = per.get(from);
  if (r) return r;
  const n = g.nodes.length;
  const d = new Array<number>(n).fill(Infinity);
  const prev = new Array<number>(n).fill(-1);
  const done = new Array<boolean>(n).fill(false);
  d[from] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || d[i] < d[u])) u = i;
    if (u < 0 || d[u] === Infinity) break;
    done[u] = true;
    for (const e of g.adj[u]) {
      if (d[u] + e.w < d[e.to]) {
        d[e.to] = d[u] + e.w;
        prev[e.to] = u;
      }
    }
  }
  r = { d, prev };
  per.set(from, r);
  return r;
}

export function roadDist(g: Graph, from: number, to: number): number {
  return dijkstra(g, from).d[to];
}

/** Road nodes from one node to another, both included. */
export function route(g: Graph, from: number, to: number): number[] {
  const { prev } = dijkstra(g, from);
  const out = [to];
  let u = to;
  while (u !== from && prev[u] >= 0) {
    u = prev[u];
    out.push(u);
  }
  return out.reverse();
}
