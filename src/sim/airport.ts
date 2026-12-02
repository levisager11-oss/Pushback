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

export interface GateDef {
  id: number;
  label: string;
  x: number;
  /** Where the nose stops. Planes point up the screen, towards the terminal. */
  noseY: number;
  size: Size;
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
  | { k: "boat"; x: number; y: number; a: number };

export interface AirportDef {
  id: string;
  name: string;
  code: string;
  theme: "island";
  world: { w: number; h: number };
  gates: GateDef[];
  runway: { x1: number; x2: number; y: number; w: number };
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
  depot: Record<VehicleType, number[]>;
  /** Outline of the land, for drawing. */
  land: Pt[];
  decor: Decor[];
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
}

export interface TaxiOutPath extends Path {
  holdShort: number;
  liftoff: number;
}

const PUSH_R = 60;

interface ApronSpec {
  id: string;
  name: string;
  code: string;
  theme: "island";
  world: { w: number; h: number };
  gates: GateDef[];
  runway: { x1: number; x2: number; y: number; w: number };
  laneY: number;
  roadY: number;
  roadX1: number;
  roadX2: number;
  exitX: number;
  entryX: number;
  hold: { cx: number; cy: number; rx: number; ry: number };
  /** Parking slots: x positions along the road, parked just above it. */
  depotX: Record<VehicleType, number[]>;
  land: Pt[];
  decor: Decor[];
}

/** An airport with one row of gates along a terminal, a taxi lane behind them and one runway. */
function linearApron(spec: ApronSpec): AirportDef {
  const nodes: Pt[] = [];
  const adj: { to: number; w: number }[][] = [];
  const addNode = (x: number, y: number) => {
    nodes.push({ x, y });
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
  const road = (x: number) => {
    const key = Math.round(x);
    let n = roadNodes.get(key);
    if (n === undefined) {
      n = addNode(key, spec.roadY);
      roadNodes.set(key, n);
    }
    return n;
  };
  road(spec.roadX1);
  road(spec.roadX2);

  const depot = {} as Record<VehicleType, number[]>;
  for (const type of Object.keys(spec.depotX) as VehicleType[]) {
    depot[type] = spec.depotX[type].map((x) => {
      const slot = addNode(x, spec.roadY - 36);
      link(slot, road(x));
      return slot;
    });
  }

  const spots = new Map<string, number>();
  const sizes: Size[] = ["S", "M", "L"];
  const stand = (gate: number, size: Size): Pt => {
    const g = spec.gates[gate];
    return { x: g.x, y: g.noseY + PLANE[size].len / 2 };
  };
  for (const g of spec.gates) {
    for (const size of sizes) {
      if (!fits(size, g.size)) continue;
      const { len, span } = PLANE[size];
      const c = stand(g.id, size);
      const hs = span / 2;
      // Fuel: beside the left wing tip.
      const fuel = addNode(g.x - hs - 10, c.y + 5);
      link(fuel, road(g.x - hs - 10));
      // Catering: at the front door on the right.
      const cat = addNode(g.x + 20, g.noseY + len * 0.15);
      link(cat, road(g.x + 20));
      // Bags: round the right wing tip to the hold at the back.
      const bagTurn = addNode(g.x + hs + 14, c.y + len * 0.25);
      link(bagTurn, road(g.x + hs + 14));
      const bags = addNode(g.x + 36, c.y + len * 0.25);
      link(bags, bagTurn);
      // Tug: in front of the nose.
      const tug = addNode(g.x, g.noseY - 23);
      link(tug, road(g.x));
      spots.set(`${g.id}${size}fuel`, fuel);
      spots.set(`${g.id}${size}catering`, cat);
      spots.set(`${g.id}${size}bags`, bags);
      spots.set(`${g.id}${size}pushback`, tug);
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
  const ry = spec.runway.y;
  const findS = (p: Path, test: (q: Pt) => boolean): number => {
    for (let s = 0; s < p.total; s += 4) if (test(pathAt(p, s))) return s;
    return p.total;
  };

  return {
    ...spec,
    graph: { nodes, adj },
    depot,
    stand,
    spot: (gate, size, job) => spots.get(`${gate}${size}${job}`)!,
    arrive: (gate, size) =>
      memo(`a${gate}${size}`, () => {
        const c = stand(gate, size);
        const h = spec.hold;
        // Out of the holding pattern, round to the left and onto the runway.
        const approach = spline(
          [
            { x: h.cx - h.rx, y: h.cy },
            { x: -40, y: h.cy + 130 },
            { x: -120, y: ry - 350 },
            { x: -80, y: ry - 110 },
            { x: 20, y: ry - 12 },
            { x: spec.runway.x1 + 70, y: ry },
          ],
          12,
        );
        const ground = fillet(
          [
            { x: spec.runway.x1 + 70, y: ry },
            { x: spec.exitX, y: ry },
            { x: spec.exitX, y: spec.laneY },
            { x: c.x, y: spec.laneY },
            { x: c.x, y: c.y },
          ],
          50,
        );
        const p = makePath([...approach, ...ground.slice(1)]) as ArrivePath;
        p.touchdown = findS(p, (q) => q.x >= spec.runway.x1 + 60 && Math.abs(q.y - ry) < 2);
        p.exit = findS(p, (q) => q.x >= spec.exitX - 55 && Math.abs(q.y - ry) < 2);
        p.clear = findS(p, (q) => q.x > spec.exitX - 60 && q.y < ry - spec.runway.w / 2 - PLANE[size].len / 2 - 6);
        return p;
      }),
    push: (gate, size) =>
      memo(`p${gate}${size}`, () => {
        const c = stand(gate, size);
        return makePath(fillet([c, { x: c.x, y: spec.laneY }, { x: c.x + PUSH_R + 1, y: spec.laneY }], PUSH_R, 12));
      }),
    taxiOut: (gate, size) =>
      memo(`t${gate}${size}`, () => {
        const c = stand(gate, size);
        const p = makePath(
          fillet(
            [
              { x: c.x + PUSH_R + 1, y: spec.laneY },
              { x: spec.entryX, y: spec.laneY },
              { x: spec.entryX, y: ry },
              { x: spec.runway.x2 + 260, y: ry },
            ],
            45,
          ),
        ) as TaxiOutPath;
        p.holdShort = findS(p, (q) => Math.abs(q.x - spec.entryX) < 2 && q.y >= ry - spec.runway.w / 2 - PLANE[size].len / 2 - 14);
        p.liftoff = findS(p, (q) => Math.abs(q.y - ry) < 2 && q.x >= spec.entryX + (spec.runway.x2 - spec.entryX) * 0.55);
        return p;
      }),
  };
}

/** Is this spot on the taxi lane where a plane pushed back from the gate would end up? */
export function inPushZone(def: AirportDef, gate: number, p: Pt): boolean {
  const g = def.gates[gate];
  return Math.abs(p.y - def.laneY) < 118 && p.x > g.x - 95 && p.x < g.x + PUSH_R + 150;
}

// ---------------------------------------------------------------------------------------------

const islandGates: GateDef[] = [0, 1, 2, 3].map((i) => ({ id: i, label: String(i + 1), x: 250 + i * 200, noseY: 330, size: "S" as Size }));

const palms: Decor[] = [
  [42, 300, 11], [46, 392, 12], [40, 480, 10], [44, 580, 11], [1058, 300, 11], [1062, 400, 12],
  [1056, 500, 10], [1060, 600, 11], [236, 142, 10], [262, 176, 9], [870, 124, 9], [470, 112, 9], [650, 108, 9],
  [200, 768, 10], [420, 772, 11], [640, 774, 10], [860, 770, 11], [330, 618, 10], [560, 622, 11], [790, 618, 10],
].map(([x, y, r]) => ({ k: "palm" as const, x, y, r }));

export const ISLAND = linearApron({
  id: "island",
  name: "Sola Cay",
  code: "SCY",
  theme: "island",
  world: { w: 1100, h: 800 },
  gates: islandGates,
  runway: { x1: 60, x2: 1040, y: 706, w: 64 },
  laneY: 548,
  roadY: 268,
  roadX1: 100,
  roadX2: 1000,
  exitX: 960,
  entryX: 140,
  hold: { cx: 300, cy: 50, rx: 190, ry: 34 },
  depotX: {
    fuel: [112, 148, 184],
    bags: [396, 432, 468, 504],
    tug: [604, 640, 676],
    catering: [916, 952, 988],
  },
  land: [
    { x: 30, y: 215 }, { x: 96, y: 130 }, { x: 300, y: 104 }, { x: 600, y: 96 }, { x: 880, y: 104 }, { x: 1036, y: 138 },
    { x: 1082, y: 290 }, { x: 1088, y: 520 }, { x: 1074, y: 700 }, { x: 1000, y: 776 }, { x: 800, y: 792 },
    { x: 520, y: 796 }, { x: 250, y: 790 }, { x: 84, y: 764 }, { x: 22, y: 660 }, { x: 12, y: 430 },
  ],
  decor: [
    { k: "terminal", x: 300, y: 128, w: 520, h: 84 },
    { k: "tower", x: 852, y: 168 },
    { k: "tank", x: 118, y: 170, r: 21 },
    { k: "tank", x: 168, y: 166, r: 17 },
    { k: "building", x: 902, y: 156, w: 108, h: 54, roof: "#7fc8a0" },
    { k: "boat", x: 1010, y: 52, a: 0.4 },
    { k: "boat", x: 660, y: 36, a: -0.2 },
    ...palms,
  ],
});

export const AIRPORTS: Record<string, AirportDef> = { island: ISLAND };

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
