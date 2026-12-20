// The campaign's shifts. Times are seconds from the start of the shift.

import { genWave, seeded, type WaveOpts } from "./gen";
import type { Bonus, FlightSpec, Fleet, ShiftDef } from "./types";

const at = (t: number, o: Omit<FlightSpec, "at"> = {}): FlightSpec => ({ at: t, ...o });

const ISLAND_SHIFTS: ShiftDef[] = [
  {
    id: "island-1",
    airport: "island",
    index: 0,
    name: "First light",
    kit: { gates: 2, holdSlots: 3, fleet: { bags: 1, tug: 1 } },
    jobs: "b",
    allow: 62,
    patience: 60,
    flights: [at(3), at(34), at(52), at(78)],
    airlines: ["solmar"],
    star2: 3,
    star3: 4,
    bonus: { k: "early", n: 1, sec: 25 },
    coach: "basics",
    seed: 11,
  },
  {
    id: "island-2",
    airport: "island",
    index: 1,
    name: "Fill her up",
    kit: { gates: 2, holdSlots: 3, fleet: { bags: 1, fuel: 1, tug: 1 } },
    jobs: "bf",
    allow: 58,
    patience: 50,
    flights: [at(3), at(30), at(46), at(74), at(88), at(116), at(128)],
    airlines: ["solmar", "kiteline"],
    star2: 5,
    star3: 7,
    bonus: { k: "streak", n: 5 },
    coach: "fuel",
    seed: 22,
  },
  {
    id: "island-3",
    airport: "island",
    index: 2,
    name: "Lunch run",
    kit: { gates: 3, holdSlots: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 } },
    jobs: "bfc",
    allow: 56,
    patience: 45,
    flights: [at(3), at(26), at(40, { jobs: "bf" }), at(64), at(78), at(92, { jobs: "bc" }), at(120), at(132), at(146, { jobs: "bf" }), at(170)],
    airlines: ["solmar", "kiteline"],
    star2: 7,
    star3: 10,
    bonus: { k: "hold", sec: 6 },
    coach: "catering",
    seed: 33,
  },
  {
    id: "island-4",
    airport: "island",
    index: 3,
    name: "Morning wave",
    kit: { gates: 3, holdSlots: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 } },
    jobs: "bfc",
    allow: 44,
    patience: 45,
    flights: [
      at(3), at(15, { jobs: "bf" }), at(27),
      at(62, { jobs: "bc" }), at(74), at(86, { jobs: "bf" }),
      at(120), at(131), at(142, { jobs: "bc" }), at(156, { jobs: "bf" }),
      at(190), at(202, { jobs: "bf" }), at(214),
    ],
    airlines: ["solmar", "kiteline", "brightwater"],
    star2: 9,
    star3: 13,
    bonus: { k: "streak", n: 10 },
    coach: "queue",
    seed: 44,
  },
  {
    id: "island-5",
    airport: "island",
    index: 4,
    name: "Off schedule",
    kit: { gates: 4, holdSlots: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 } },
    jobs: "bfc",
    allow: 42,
    patience: 42,
    flights: [
      at(3), at(16, { jobs: "bf" }), at(30, { shift: -8 }),
      at(58, { jobs: "bc" }), at(70, { shift: 9 }), at(82, { jobs: "bf" }), at(96, { quick: true, allow: 37, jobs: "bf" }),
      at(130, { shift: -9 }), at(142), at(154, { jobs: "bc", shift: 8 }), at(168, { jobs: "bf" }),
      at(204, { quick: true, allow: 37, jobs: "bc" }), at(216), at(228, { shift: -7, jobs: "bf" }), at(244),
    ],
    airlines: ["solmar", "kiteline", "brightwater"],
    star2: 11,
    star3: 15,
    bonus: { k: "early", n: 6, sec: 12 },
    coach: "schedule",
    seed: 55,
  },
  {
    id: "island-6",
    airport: "island",
    index: 5,
    name: "Island rush hour",
    kit: { gates: 4, holdSlots: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 } },
    jobs: "bfc",
    allow: 40,
    patience: 40,
    flights: [
      at(3), at(14, { jobs: "bf" }), at(25), at(37, { jobs: "bc" }),
      at(68, { shift: -7 }), at(80, { jobs: "bf" }), at(91), at(103, { quick: true, allow: 37, jobs: "bf" }),
      at(132, { jobs: "bc" }), at(143), at(154, { jobs: "bf", shift: 8 }), at(165), at(177, { jobs: "bc" }),
      at(206, { quick: true, allow: 37, jobs: "bf" }), at(217), at(228, { jobs: "bf" }), at(239, { shift: -8, jobs: "bc" }), at(252),
    ],
    airlines: ["solmar", "kiteline", "brightwater", "aldera"],
    star2: 13,
    star3: 17,
    bonus: { k: "score", n: 5200 },
    coach: "",
    seed: 66,
  },
];

// The later airports are written as waves: when a wave starts, how many planes and how far apart.
type W = Omit<WaveOpts, "jobs"> & { jobs?: string };

interface Sketch {
  name: string;
  gates: number;
  fleet: Fleet;
  jobs: string;
  some?: Record<string, number>;
  sizes?: string;
  allow: number;
  patience?: number;
  hold?: number;
  airlines: string[];
  waves: W[];
  bonus: Bonus;
  coach?: string;
  /** Freighters' jobs, at airports where container trains bring the next load. */
  cargoJobs?: string;
  calm?: boolean;
}

function build(airport: string, seed: number, sketches: Sketch[]): ShiftDef[] {
  return sketches.map((k, index) => {
    const rnd = seeded(seed + index * 101);
    const flights = k.waves.flatMap((w, i) => genWave(rnd, { sizes: k.sizes, some: k.some, cargoJobs: k.cargoJobs, ...w, jobs: w.jobs ?? k.jobs, wave: i }));
    flights.sort((a, b) => a.at - b.at);
    const n = flights.length;
    return {
      id: `${airport}-${index + 1}`,
      airport,
      index,
      name: k.name,
      kit: { gates: k.gates, holdSlots: k.hold ?? 3, fleet: k.fleet },
      jobs: k.jobs,
      allow: k.allow,
      patience: k.patience ?? 42,
      flights,
      airlines: k.airlines,
      star2: Math.round(n * 0.7),
      star3: n,
      bonus: k.bonus,
      coach: k.coach ?? "",
      seed: seed + index,
      ...(k.calm ? { calm: true } : {}),
    };
  });
}

const COUNTRY_SHIFTS = build("country", 2100, [
  {
    name: "Welcome aboard", gates: 2, fleet: { bags: 1, fuel: 1, tug: 1 }, jobs: "bp", some: { f: 0.6 }, allow: 62, patience: 50,
    airlines: ["brightwater", "fenwick"], coach: "pax",
    waves: [{ start: 3, n: 2, gap: 26 }, { start: 70, n: 2, gap: 22 }, { start: 130, n: 2, gap: 20 }],
    bonus: { k: "streak", n: 4 },
  },
  {
    name: "Clean sweep", gates: 2, fleet: { bags: 1, fuel: 1, clean: 1, tug: 1 }, jobs: "bpl", some: { f: 0.6 }, allow: 64, patience: 50,
    airlines: ["brightwater", "fenwick"], coach: "clean",
    waves: [{ start: 3, n: 2, gap: 24 }, { start: 72, n: 3, gap: 22 }, { start: 160, n: 3, gap: 20 }],
    bonus: { k: "early", n: 3, sec: 15 },
  },
  {
    name: "Full service", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.65 }, allow: 64,
    airlines: ["brightwater", "fenwick", "kiteline"], coach: "board",
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 85, n: 3, gap: 17 }, { start: 170, n: 4, gap: 16 }],
    bonus: { k: "hold", sec: 8 },
  },
  {
    name: "Bigger birds", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SSM", allow: 62,
    airlines: ["brightwater", "fenwick", "kiteline"], coach: "sizes",
    waves: [{ start: 3, n: 3, gap: 17 }, { start: 80, n: 4, gap: 16 }, { start: 175, n: 4, gap: 15 }],
    bonus: { k: "streak", n: 8 },
  },
  {
    name: "Frequent flyers", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SSM", allow: 66,
    airlines: ["brightwater", "aldera", "brightwater", "kiteline", "aldera"], coach: "airlines",
    waves: [{ start: 3, n: 4, gap: 16 }, { start: 90, n: 4, gap: 15 }, { start: 180, n: 4, gap: 15 }],
    bonus: { k: "score", n: 5800 },
  },
  {
    name: "Delays and dashes", gates: 5, fleet: { bags: 2, fuel: 1, catering: 1, clean: 2, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SSM", allow: 74,
    airlines: ["brightwater", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 4, gap: 15, trouble: 0.4 }, { start: 85, n: 4, gap: 15, trouble: 0.4, quick: 0.25 }, { start: 175, n: 5, gap: 14, trouble: 0.3, quick: 0.2 }],
    bonus: { k: "early", n: 6, sec: 12 },
  },
  {
    name: "Valley rush", gates: 5, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, tug: 1 }, jobs: "bpl", some: { f: 0.75, c: 0.6 }, sizes: "SMM", allow: 70,
    airlines: ["brightwater", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 5, gap: 14, trouble: 0.2 }, { start: 90, n: 5, gap: 14, trouble: 0.3, quick: 0.2 }, { start: 180, n: 6, gap: 13, trouble: 0.3, quick: 0.2 }],
    bonus: { k: "nolate" },
  },
]);

const WINTER_SHIFTS = build("winter", 3100, [
  {
    name: "First frost", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, deice: 1, tug: 1 }, jobs: "bpld", some: { f: 0.6 }, sizes: "SM", allow: 74, patience: 50,
    airlines: ["norrvik", "fenwick"], coach: "deice",
    waves: [{ start: 3, n: 2, gap: 24 }, { start: 85, n: 2, gap: 22 }, { start: 165, n: 3, gap: 20 }],
    bonus: { k: "streak", n: 5 },
  },
  {
    name: "Holdover", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, deice: 1, tug: 1 }, jobs: "bpld", some: { f: 0.7 }, sizes: "SM", allow: 76,
    airlines: ["norrvik", "fenwick", "kiteline"], coach: "holdover",
    waves: [{ start: 3, n: 3, gap: 19 }, { start: 95, n: 3, gap: 18 }, { start: 190, n: 3, gap: 18 }],
    bonus: { k: "early", n: 4, sec: 12 },
  },
  {
    name: "Snow day", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, deice: 1, tug: 1 }, jobs: "bpld", some: { f: 0.7, c: 0.55 }, sizes: "SMM", allow: 70,
    airlines: ["norrvik", "fenwick", "kiteline"],
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 95, n: 4, gap: 17 }, { start: 195, n: 4, gap: 16 }],
    bonus: { k: "hold", sec: 8 },
  },
  {
    name: "Ice and dash", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 2, deice: 1, tug: 1 }, jobs: "bpld", some: { f: 0.7, c: 0.55 }, sizes: "SMM", allow: 78,
    airlines: ["norrvik", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 4, gap: 16, quick: 0.25 }, { start: 100, n: 4, gap: 16, quick: 0.25 }, { start: 200, n: 4, gap: 15, quick: 0.25 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Whiteout timetable", gates: 5, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, deice: 2, tug: 1 }, jobs: "bpld", some: { f: 0.7, c: 0.55 }, sizes: "SMM", allow: 78,
    airlines: ["norrvik", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 4, gap: 15, trouble: 0.4 }, { start: 95, n: 4, gap: 15, trouble: 0.4, quick: 0.2 }, { start: 190, n: 5, gap: 14, trouble: 0.4 }],
    bonus: { k: "early", n: 7, sec: 10 },
  },
  {
    name: "Blizzard rush", gates: 5, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, deice: 2, tug: 2 }, jobs: "bpld", some: { f: 0.75, c: 0.6 }, sizes: "SMM", allow: 74,
    airlines: ["norrvik", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 5, gap: 14, trouble: 0.2 }, { start: 95, n: 5, gap: 14, trouble: 0.3, quick: 0.2 }, { start: 190, n: 5, gap: 13, trouble: 0.3, quick: 0.2 }],
    bonus: { k: "nolate" },
  },
]);

const CITY_SHIFTS = build("city", 4100, [
  {
    name: "Bright lights", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 2, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SMM", allow: 68, patience: 48,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"], coach: "zoom",
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 90, n: 3, gap: 17 }, { start: 180, n: 4, gap: 16 }],
    bonus: { k: "streak", n: 7 },
  },
  {
    name: "Technical trouble", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 2, mech: 1, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SMM", allow: 74,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"], coach: "repair",
    waves: [{ start: 3, n: 3, gap: 18, fault: 0.4 }, { start: 95, n: 4, gap: 17, fault: 0.3 }, { start: 195, n: 4, gap: 16, fault: 0.3 }],
    bonus: { k: "early", n: 4, sec: 12 },
  },
  {
    name: "Very important", gates: 4, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, mech: 1, tug: 1 }, jobs: "bpl", some: { f: 0.7, c: 0.6 }, sizes: "SMM", allow: 78,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"], coach: "vip",
    waves: [{ start: 3, n: 4, gap: 17, specials: { 2: "vip" } }, { start: 100, n: 4, gap: 16, fault: 0.2, specials: { 1: "vip" } }, { start: 195, n: 4, gap: 16, fault: 0.2, specials: { 3: "vip" } }],
    bonus: { k: "score", n: 6900 },
  },
  {
    name: "Heavy metal", gates: 5, fleet: { bags: 2, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 1 }, jobs: "bpl", some: { f: 0.75, c: 0.65 }, sizes: "MMML", allow: 66,
    airlines: ["aldera", "kiteline", "fenwick", "solmar"], coach: "wide",
    waves: [{ start: 3, n: 4, gap: 17 }, { start: 105, n: 4, gap: 17, fault: 0.2 }, { start: 205, n: 4, gap: 16, fault: 0.2 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Mercy flights", gates: 5, fleet: { bags: 2, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.75, c: 0.65 }, sizes: "SMML", allow: 66,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"], coach: "med",
    waves: [{ start: 3, n: 4, gap: 16, specials: { 2: "med" } }, { start: 100, n: 5, gap: 15, fault: 0.2, specials: { 3: "med" } }, { start: 200, n: 4, gap: 15, specials: { 1: "med", 3: "vip" } }],
    bonus: { k: "hold", sec: 9 },
  },
  {
    name: "Runway rush", gates: 6, fleet: { bags: 3, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.75, c: 0.65 }, sizes: "SMML", allow: 66,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater", "solmar"],
    waves: [{ start: 3, n: 5, gap: 14, trouble: 0.3 }, { start: 100, n: 5, gap: 14, fault: 0.2, quick: 0.2 }, { start: 200, n: 5, gap: 13, trouble: 0.3, specials: { 2: "vip" } }],
    bonus: { k: "early", n: 8, sec: 10 },
  },
  {
    name: "The city never sleeps", gates: 6, fleet: { bags: 3, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.75, c: 0.65 }, sizes: "SMMML", allow: 64,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater", "solmar"],
    waves: [{ start: 3, n: 5, gap: 14, trouble: 0.2, specials: { 3: "med" } }, { start: 95, n: 6, gap: 13, fault: 0.2, quick: 0.2 }, { start: 195, n: 6, gap: 13, trouble: 0.3, fault: 0.15, specials: { 1: "vip" } }],
    bonus: { k: "nolate" },
  },
]);

const NIGHT_SHIFTS = build("night", 5100, [
  {
    name: "Night shift", gates: 3, fleet: { loader: 2, fuel: 1, tug: 1 }, jobs: "g", some: { f: 0.7 }, sizes: "M", allow: 52, patience: 48,
    airlines: ["corvane", "fenwick"], coach: "cargo",
    waves: [{ start: 3, n: 2, gap: 20, cargo: 1 }, { start: 70, n: 3, gap: 18, cargo: 1 }, { start: 150, n: 3, gap: 17, cargo: 1 }],
    bonus: { k: "streak", n: 6 },
  },
  {
    name: "Heavy freight", gates: 3, fleet: { loader: 2, fuel: 2, tug: 1 }, jobs: "g", some: { f: 0.75 }, sizes: "MML", allow: 48,
    airlines: ["corvane", "fenwick"],
    waves: [{ start: 3, n: 3, gap: 17, cargo: 1 }, { start: 80, n: 3, gap: 17, cargo: 1 }, { start: 160, n: 4, gap: 16, cargo: 1 }],
    bonus: { k: "early", n: 4, sec: 12 },
  },
  {
    name: "Overnight express", gates: 3, fleet: { loader: 3, fuel: 2, tug: 1 }, jobs: "g", some: { f: 0.75 }, sizes: "MML", allow: 58,
    airlines: ["corvane", "fenwick"],
    waves: [{ start: 3, n: 4, gap: 15, cargo: 1, quick: 0.3 }, { start: 85, n: 4, gap: 15, cargo: 1, quick: 0.3 }, { start: 170, n: 4, gap: 14, cargo: 1, quick: 0.3 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Bumps in the night", gates: 4, fleet: { loader: 3, fuel: 2, mech: 1, tug: 1 }, jobs: "g", some: { f: 0.75 }, sizes: "MML", allow: 48,
    airlines: ["corvane", "fenwick"],
    waves: [{ start: 3, n: 4, gap: 15, cargo: 1, fault: 0.35 }, { start: 90, n: 4, gap: 15, cargo: 1, fault: 0.3 }, { start: 180, n: 4, gap: 14, cargo: 1, fault: 0.3, quick: 0.2 }],
    bonus: { k: "hold", sec: 8 },
  },
  {
    name: "Midnight wave", gates: 4, fleet: { loader: 3, fuel: 2, mech: 1, tug: 1 }, jobs: "g", some: { f: 0.8 }, sizes: "MLL", allow: 62,
    airlines: ["corvane", "fenwick"],
    waves: [{ start: 3, n: 5, gap: 13, cargo: 1, trouble: 0.3 }, { start: 90, n: 5, gap: 13, cargo: 1, fault: 0.2, trouble: 0.3 }, { start: 180, n: 5, gap: 12, cargo: 1, fault: 0.2, quick: 0.2 }],
    bonus: { k: "early", n: 8, sec: 8 },
  },
  {
    name: "Dawn deadline", gates: 5, fleet: { loader: 3, fuel: 3, mech: 1, tug: 2 }, jobs: "g", some: { f: 0.8 }, sizes: "MLL", allow: 56,
    airlines: ["corvane", "fenwick"],
    waves: [{ start: 3, n: 6, gap: 13, cargo: 1, trouble: 0.3 }, { start: 95, n: 6, gap: 13, cargo: 1, fault: 0.2, quick: 0.2 }, { start: 190, n: 6, gap: 12, cargo: 1, fault: 0.2, trouble: 0.3 }],
    bonus: { k: "nolate" },
  },
]);

const COAST_SHIFTS = build("coast", 6100, [
  {
    name: "Arrivals hall", gates: 4, fleet: { bags: 2, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 1 }, jobs: "bpl", some: { f: 0.75, c: 0.65 }, sizes: "MML", allow: 76, patience: 46,
    airlines: ["aldera", "kiteline", "fenwick", "norrvik"],
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 100, n: 4, gap: 17 }, { start: 205, n: 4, gap: 16 }],
    bonus: { k: "streak", n: 8 },
  },
  {
    name: "Long haul", gates: 4, fleet: { bags: 2, fuel: 3, catering: 2, clean: 2, mech: 1, tug: 1 }, jobs: "bpl", some: { f: 0.85, c: 0.75 }, sizes: "MLL", allow: 86,
    airlines: ["aldera", "kiteline", "fenwick", "norrvik"],
    waves: [{ start: 3, n: 4, gap: 18 }, { start: 110, n: 4, gap: 17, fault: 0.2 }, { start: 215, n: 4, gap: 17 }],
    bonus: { k: "early", n: 5, sec: 12 },
  },
  {
    name: "Red carpet", gates: 5, fleet: { bags: 3, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MML", allow: 70,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"],
    waves: [{ start: 3, n: 4, gap: 16, specials: { 1: "vip" } }, { start: 100, n: 5, gap: 15, specials: { 2: "med", 4: "vip" } }, { start: 205, n: 4, gap: 15, fault: 0.2, specials: { 0: "med" } }],
    bonus: { k: "score", n: 7700 },
  },
  {
    name: "Freight and fares", gates: 5, fleet: { bags: 3, loader: 1, fuel: 2, catering: 2, clean: 2, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MML", allow: 68,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater"], coach: "mixed",
    waves: [{ start: 3, n: 5, gap: 15, cargo: 0.3 }, { start: 105, n: 5, gap: 15, cargo: 0.3, fault: 0.15 }, { start: 210, n: 5, gap: 14, cargo: 0.3 }],
    bonus: { k: "streak", n: 10 },
  },
  {
    name: "Knock-on delays", gates: 5, fleet: { bags: 3, loader: 1, fuel: 3, catering: 2, clean: 3, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MMLL", allow: 72,
    airlines: ["aldera", "kiteline", "fenwick", "norrvik", "solmar"],
    waves: [{ start: 3, n: 5, gap: 15, trouble: 0.45 }, { start: 105, n: 5, gap: 14, trouble: 0.4, fault: 0.25, cargo: 0.2 }, { start: 205, n: 5, gap: 14, trouble: 0.4, quick: 0.2 }],
    bonus: { k: "streak", n: 12 },
  },
  {
    name: "Home advantage", gates: 6, fleet: { bags: 3, loader: 1, fuel: 3, catering: 3, clean: 3, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MMLL", allow: 76,
    airlines: ["aldera", "aldera", "kiteline", "fenwick", "brightwater"],
    waves: [{ start: 3, n: 5, gap: 14, cargo: 0.2 }, { start: 100, n: 6, gap: 14, fault: 0.2, specials: { 3: "vip" } }, { start: 205, n: 5, gap: 13, cargo: 0.2, quick: 0.2 }],
    bonus: { k: "score", n: 10700 },
  },
  {
    name: "Peak season", gates: 6, fleet: { bags: 3, loader: 1, fuel: 3, catering: 3, clean: 3, mech: 2, tug: 3 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MMMLL", allow: 80,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater", "norrvik", "solmar"],
    waves: [{ start: 3, n: 6, gap: 13, trouble: 0.25, cargo: 0.15 }, { start: 100, n: 6, gap: 13, fault: 0.2, specials: { 2: "med" } }, { start: 200, n: 6, gap: 12, trouble: 0.3, cargo: 0.15, specials: { 4: "vip" } }],
    bonus: { k: "early", n: 10, sec: 10 },
  },
  {
    name: "The big push", gates: 7, fleet: { bags: 3, loader: 2, fuel: 3, catering: 3, clean: 3, mech: 2, tug: 3 }, jobs: "bpl", some: { f: 0.8, c: 0.7 }, sizes: "MMMLL", allow: 76,
    airlines: ["aldera", "kiteline", "fenwick", "brightwater", "norrvik", "solmar"],
    waves: [{ start: 3, n: 7, gap: 13, trouble: 0.25, cargo: 0.15, specials: { 5: "vip" } }, { start: 110, n: 7, gap: 13, fault: 0.2, quick: 0.15, specials: { 2: "med" } }, { start: 215, n: 7, gap: 13, trouble: 0.3, cargo: 0.15, fault: 0.15, specials: { 4: "vip" } }],
    bonus: { k: "nolate" },
  },
]);

// ----- The four airports of version 2 -----------------------------------------------------------

/** Tern Rock: three small stands, fuel by ferry, and gusts that shut the runway now and then. */
const STRIP_SHIFTS = build("strip", 7100, [
  {
    name: "Supply run", gates: 2, fleet: { bags: 1, fuel: 1, tug: 1 }, jobs: "bf", allow: 48, patience: 55, calm: true,
    airlines: ["skerry", "solmar"], coach: "ferry",
    waves: [{ start: 3, n: 2, gap: 24 }, { start: 70, n: 2, gap: 22 }, { start: 135, n: 3, gap: 20 }],
    bonus: { k: "streak", n: 5 },
  },
  {
    name: "Crosswind", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 }, jobs: "b", some: { f: 0.85, c: 0.5 }, allow: 54, patience: 50,
    airlines: ["skerry", "solmar", "kiteline"], coach: "gust",
    waves: [{ start: 3, n: 3, gap: 20 }, { start: 85, n: 3, gap: 19 }, { start: 170, n: 3, gap: 18 }],
    bonus: { k: "early", n: 3, sec: 12 },
  },
  {
    name: "Ferry day", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 }, jobs: "bf", some: { c: 0.5 }, allow: 60, patience: 48,
    airlines: ["skerry", "solmar", "kiteline"],
    waves: [{ start: 3, n: 4, gap: 15 }, { start: 80, n: 4, gap: 14 }, { start: 165, n: 5, gap: 14 }],
    bonus: { k: "hold", sec: 8 },
  },
  {
    name: "Squalls", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, tug: 1 }, jobs: "b", some: { f: 0.9, c: 0.55 }, allow: 52,
    airlines: ["skerry", "solmar", "kiteline", "brightwater"],
    waves: [{ start: 3, n: 5, gap: 14, trouble: 0.3 }, { start: 90, n: 5, gap: 14, trouble: 0.3, quick: 0.2 }, { start: 180, n: 5, gap: 13, quick: 0.2 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Last boat out", gates: 3, fleet: { bags: 2, fuel: 2, catering: 1, tug: 2 }, jobs: "b", some: { f: 0.9, c: 0.6 }, allow: 44,
    airlines: ["skerry", "solmar", "kiteline", "brightwater"],
    waves: [{ start: 3, n: 6, gap: 13, trouble: 0.2 }, { start: 95, n: 6, gap: 13, trouble: 0.3, quick: 0.2 }, { start: 190, n: 6, gap: 12, quick: 0.2 }],
    bonus: { k: "nolate" },
  },
]);

/** Kestrel Peak: every plane de-iced, de-icing holds only 22 seconds, snow closes the runway, the day ends early. */
const PEAK_SHIFTS = build("peak", 8100, [
  {
    name: "Snow line", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, deice: 1, tug: 1, plough: 1 }, jobs: "bpld", some: { f: 0.6 }, sizes: "SM", allow: 72, patience: 55,
    airlines: ["summit", "norrvik"], coach: "plough",
    waves: [{ start: 3, n: 2, gap: 24 }, { start: 80, n: 2, gap: 22 }, { start: 160, n: 3, gap: 20 }],
    bonus: { k: "streak", n: 5 },
  },
  {
    name: "Thin air", gates: 3, fleet: { bags: 2, fuel: 1, catering: 1, clean: 1, deice: 1, tug: 1, plough: 1 }, jobs: "bpld", some: { f: 0.7 }, sizes: "SM", allow: 74,
    airlines: ["summit", "norrvik", "fenwick"], coach: "quickice",
    waves: [{ start: 3, n: 3, gap: 19 }, { start: 95, n: 3, gap: 18 }, { start: 190, n: 3, gap: 18 }],
    bonus: { k: "early", n: 4, sec: 10 },
  },
  {
    name: "Avalanche watch", gates: 4, fleet: { bags: 2, fuel: 1, catering: 1, clean: 2, deice: 2, tug: 1, plough: 1 }, jobs: "bpld", some: { f: 0.7, c: 0.5 }, sizes: "SMM", allow: 70,
    airlines: ["summit", "norrvik", "fenwick", "kiteline"],
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 95, n: 4, gap: 17 }, { start: 195, n: 4, gap: 16 }],
    bonus: { k: "hold", sec: 9 },
  },
  {
    name: "Ski season", gates: 4, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, deice: 2, tug: 1, plough: 1 }, jobs: "bpld", some: { f: 0.7, c: 0.6 }, sizes: "SMM", allow: 68,
    airlines: ["summit", "norrvik", "fenwick", "kiteline"],
    waves: [{ start: 3, n: 4, gap: 16, quick: 0.2 }, { start: 100, n: 4, gap: 16, trouble: 0.3 }, { start: 200, n: 4, gap: 15, quick: 0.2 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Last light", gates: 5, fleet: { bags: 2, fuel: 2, catering: 1, clean: 2, deice: 2, tug: 2, plough: 1 }, jobs: "bpld", some: { f: 0.75, c: 0.6 }, sizes: "SMM", allow: 72,
    airlines: ["summit", "norrvik", "fenwick", "kiteline", "aldera"],
    waves: [{ start: 3, n: 5, gap: 15, trouble: 0.2 }, { start: 100, n: 5, gap: 14, quick: 0.2 }, { start: 200, n: 5, gap: 14, trouble: 0.3 }],
    bonus: { k: "nolate" },
  },
]);

/** Gantry Point: freighters at night. The loader takes the cargo off, a container train brings the next load. */
const FREIGHT_SHIFTS = build("freight", 9100, [
  {
    name: "Container night", gates: 3, fleet: { loader: 2, dolly: 1, fuel: 1, tug: 1 }, jobs: "gk", cargoJobs: "gk", some: { f: 0.6 }, sizes: "M", allow: 70, patience: 50,
    airlines: ["ironline", "corvane"], coach: "uld",
    waves: [{ start: 3, n: 2, gap: 22, cargo: 1 }, { start: 75, n: 3, gap: 20, cargo: 1 }, { start: 150, n: 3, gap: 18, cargo: 1 }],
    bonus: { k: "streak", n: 6 },
  },
  {
    name: "Heavy lift", gates: 4, fleet: { loader: 2, dolly: 2, fuel: 2, tug: 1 }, jobs: "gk", cargoJobs: "gk", some: { f: 0.75 }, sizes: "MML", allow: 58,
    airlines: ["ironline", "corvane", "fenwick"],
    waves: [{ start: 3, n: 3, gap: 18, cargo: 1 }, { start: 85, n: 3, gap: 17, cargo: 1 }, { start: 165, n: 4, gap: 16, cargo: 1 }],
    bonus: { k: "early", n: 4, sec: 10 },
  },
  {
    name: "Night express", gates: 4, fleet: { loader: 3, dolly: 2, fuel: 2, tug: 1 }, jobs: "gk", cargoJobs: "gk", some: { f: 0.75 }, sizes: "MML", allow: 60,
    airlines: ["ironline", "corvane", "fenwick"],
    waves: [{ start: 3, n: 4, gap: 15, cargo: 1, quick: 0.3 }, { start: 90, n: 4, gap: 15, cargo: 1, quick: 0.3 }, { start: 175, n: 4, gap: 14, cargo: 1, quick: 0.3 }],
    bonus: { k: "streak", n: 9 },
  },
  {
    name: "Rust and bolts", gates: 5, fleet: { loader: 3, dolly: 2, fuel: 2, mech: 1, tug: 1 }, jobs: "gk", cargoJobs: "gk", some: { f: 0.8 }, sizes: "MLL", allow: 60,
    airlines: ["ironline", "corvane", "fenwick"],
    waves: [{ start: 3, n: 4, gap: 15, cargo: 1, fault: 0.35 }, { start: 95, n: 4, gap: 15, cargo: 1, fault: 0.3 }, { start: 185, n: 5, gap: 14, cargo: 1, fault: 0.3, trouble: 0.2 }],
    bonus: { k: "early", n: 6, sec: 10 },
  },
  {
    name: "Peak freight", gates: 6, fleet: { loader: 3, dolly: 3, fuel: 3, mech: 2, tug: 2 }, jobs: "gk", cargoJobs: "gk", some: { f: 0.8 }, sizes: "MLL", allow: 64, patience: 52,
    airlines: ["ironline", "corvane", "fenwick"],
    waves: [{ start: 3, n: 6, gap: 13, cargo: 1, trouble: 0.3 }, { start: 100, n: 6, gap: 13, cargo: 1, fault: 0.2, quick: 0.2 }, { start: 200, n: 6, gap: 12, cargo: 1, fault: 0.2, trouble: 0.3 }],
    bonus: { k: "nolate" },
  },
]);

/** Twin Crowns International: two terminals, remote stands served by buses, rush waves of long-haul jets. */
const MEGA_SHIFTS = build("mega", 10100, [
  {
    name: "Two terminals", gates: 4, fleet: { bags: 2, fuel: 2, catering: 1, bus: 1, clean: 2, tug: 1 }, jobs: "bpl", some: { f: 0.8, c: 0.6 }, sizes: "MML", allow: 98, patience: 50,
    airlines: ["crown", "aldera", "kiteline", "fenwick"], coach: "remote",
    waves: [{ start: 3, n: 3, gap: 18 }, { start: 95, n: 3, gap: 17 }, { start: 190, n: 4, gap: 16 }],
    bonus: { k: "streak", n: 7 },
  },
  {
    name: "Bus lanes", gates: 5, fleet: { bags: 2, fuel: 2, catering: 2, bus: 2, clean: 2, tug: 1 }, jobs: "bpl", some: { f: 0.8, c: 0.65 }, sizes: "MML", allow: 92,
    airlines: ["crown", "aldera", "kiteline", "fenwick"],
    waves: [{ start: 3, n: 4, gap: 16 }, { start: 100, n: 4, gap: 16 }, { start: 200, n: 4, gap: 15 }],
    bonus: { k: "early", n: 5, sec: 10 },
  },
  {
    name: "Long-haul rush", gates: 6, fleet: { bags: 3, fuel: 3, catering: 2, bus: 2, clean: 2, tug: 2 }, jobs: "bpl", some: { f: 0.9, c: 0.75 }, sizes: "LLM", allow: 88,
    airlines: ["crown", "aldera", "kiteline", "norrvik"], coach: "rush",
    waves: [{ start: 3, n: 5, gap: 11 }, { start: 125, n: 5, gap: 11 }, { start: 245, n: 3, gap: 14 }],
    bonus: { k: "hold", sec: 10 },
  },
  {
    name: "Trouble at the far stands", gates: 7, fleet: { bags: 3, fuel: 3, catering: 2, bus: 2, clean: 3, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.85, c: 0.7 }, sizes: "MMLL", allow: 92,
    airlines: ["crown", "aldera", "kiteline", "fenwick", "brightwater"],
    waves: [{ start: 3, n: 5, gap: 14, fault: 0.25 }, { start: 100, n: 5, gap: 14, fault: 0.25, trouble: 0.3 }, { start: 200, n: 5, gap: 13, fault: 0.2 }],
    bonus: { k: "streak", n: 11 },
  },
  {
    name: "Crown jewels", gates: 8, fleet: { bags: 3, fuel: 3, catering: 3, bus: 2, clean: 3, mech: 1, tug: 2 }, jobs: "bpl", some: { f: 0.85, c: 0.7 }, sizes: "MMLL", allow: 88,
    airlines: ["crown", "crown", "aldera", "kiteline", "fenwick", "brightwater"],
    waves: [{ start: 3, n: 6, gap: 13, specials: { 2: "vip" } }, { start: 100, n: 6, gap: 13, fault: 0.2, specials: { 4: "med" } }, { start: 200, n: 6, gap: 12, trouble: 0.3, specials: { 1: "vip" } }],
    bonus: { k: "score", n: 15000 },
  },
  {
    name: "The crowning rush", gates: 10, fleet: { bags: 3, fuel: 3, catering: 3, bus: 3, clean: 3, mech: 2, tug: 3 }, jobs: "bpl", some: { f: 0.85, c: 0.75 }, sizes: "MLLL", allow: 88,
    airlines: ["crown", "aldera", "kiteline", "fenwick", "brightwater", "norrvik"],
    waves: [{ start: 3, n: 8, gap: 11, trouble: 0.2, specials: { 5: "vip" } }, { start: 120, n: 8, gap: 11, fault: 0.2, quick: 0.15, specials: { 2: "med" } }, { start: 225, n: 5, gap: 12, trouble: 0.3, fault: 0.15 }],
    bonus: { k: "nolate" },
  },
]);

export const SHIFTS: ShiftDef[] = [...ISLAND_SHIFTS, ...COUNTRY_SHIFTS, ...WINTER_SHIFTS, ...CITY_SHIFTS, ...NIGHT_SHIFTS, ...COAST_SHIFTS, ...STRIP_SHIFTS, ...PEAK_SHIFTS, ...FREIGHT_SHIFTS, ...MEGA_SHIFTS];
/** The shifts of the six airports of the first version. */
export const FIRST_SHIFTS = SHIFTS.filter((s) => ["island", "country", "winter", "city", "night", "coast"].includes(s.airport));
export const SHIFT_BY_ID: Record<string, ShiftDef> = Object.fromEntries(SHIFTS.map((s) => [s.id, s]));
export const shiftsOf = (airport: string) => SHIFTS.filter((s) => s.airport === airport);
