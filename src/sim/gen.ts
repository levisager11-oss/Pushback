// Makes flight lists from a few numbers: for the campaign's waves, endless shifts and free play.

import type { AirportDef } from "./airport";
import type { FlightSpec, Size, Special } from "./types";

export interface WaveOpts {
  start: number;
  n: number;
  gap: number;
  /** One letter per plane in the mix, e.g. "SSM". */
  sizes?: string;
  /** Jobs every flight needs, and jobs only some need (letter: share). */
  jobs: string;
  some?: Record<string, number>;
  /** Share of flights that arrive early or late. */
  trouble?: number;
  /** Share of quick turns. */
  quick?: number;
  /** Share of flights with a fault the mechanic has to fix. */
  fault?: number;
  /** Share of cargo flights (they need loading and fuel only). */
  cargo?: number;
  /** Jobs of a cargo flight ("g" if not set; "gk" where container trains bring the next load). */
  cargoJobs?: string;
  /** Special flights, placed at these positions in the wave. */
  specials?: Record<number, Special>;
  wave?: number;
}

/** A small repeatable random number generator. */
export function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function genWave(rnd: () => number, o: WaveOpts): FlightSpec[] {
  const out: FlightSpec[] = [];
  const sizes = o.sizes ?? "S";
  for (let i = 0; i < o.n; i++) {
    const at = Math.round(o.start + i * o.gap + (rnd() - 0.5) * o.gap * 0.25);
    const special = o.specials?.[i] ?? "";
    const spec: FlightSpec = { at, wave: o.wave };
    if (special === "vip") {
      // A private jet: small, in a hurry, pays three times.
      Object.assign(spec, { special, size: "S" as Size, jobs: "fcp", quick: true });
    } else if (special === "med") {
      // A rescue flight: can't circle for long and leaves again at once.
      Object.assign(spec, { special, size: "S" as Size, jobs: "f", quick: true });
    } else {
      spec.size = sizes[Math.floor(rnd() * sizes.length)] as Size;
      const cargo = rnd() < (o.cargo ?? 0);
      let jobs = cargo ? (o.cargoJobs ?? "g") : o.jobs;
      for (const [letter, share] of Object.entries(o.some ?? {})) {
        if (cargo && letter !== "f") continue;
        if (rnd() < share) jobs += letter;
      }
      if (rnd() < (o.fault ?? 0)) jobs += "r";
      spec.jobs = jobs;
      if (cargo) spec.cargo = true;
      if (rnd() < (o.quick ?? 0)) spec.quick = true;
      if (rnd() < (o.trouble ?? 0)) spec.shift = Math.round((rnd() < 0.5 ? -1 : 1) * (6 + rnd() * 4));
    }
    out.push(spec);
  }
  return out;
}

export type Traffic = "light" | "normal" | "heavy";

/** One wave of an endless shift or of free play, in the airport's own mix. Later waves are bigger and denser. */
export function profileWave(
  rnd: () => number,
  def: AirportDef,
  wave: number,
  start: number,
  openGates: number,
  jobs: string[] | null,
  traffic: Traffic = "normal",
  /** Co-op: waves have this many times as many planes (for big airports shared by several players). */
  scale = 1,
  /** Co-op: planes this many times further apart. */
  spread = 1,
): FlightSpec[] {
  const p = def.profile;
  const pace = traffic === "light" ? 1.35 : traffic === "heavy" ? 0.8 : 1;
  const n = Math.round(Math.min(4 + wave, 16) * scale);
  // Roughly: a gate turns a plane round in about the allowed time; later waves squeeze that.
  const gap = Math.max(5, ((p.allow * 0.62) / Math.max(openGates, 1)) * pace * spread * Math.max(0.55, 1 - wave * 0.045));
  const keep = (letters: string) => (jobs ? [...letters].filter((l) => jobs.includes(l)).join("") : letters);
  const some: Record<string, number> = {};
  for (const [l, share] of Object.entries(p.some)) if (!jobs || jobs.includes(l)) some[l] = share;
  const specials: Record<number, Special> = {};
  if (p.specials && wave >= 2) {
    if (rnd() < 0.5) specials[Math.floor(rnd() * n)] = "vip";
    if (rnd() < 0.4) specials[Math.floor(rnd() * n)] = "med";
  }
  return genWave(rnd, {
    start,
    n,
    gap,
    sizes: p.sizes,
    jobs: keep(p.jobs) || "b",
    some,
    trouble: wave >= 2 ? 0.2 : 0,
    quick: wave >= 3 ? 0.15 : 0,
    fault: def.jobs.includes("repair") && (!jobs || jobs.includes("r")) && wave >= 1 ? 0.12 : 0,
    cargo: p.cargo,
    cargoJobs: p.cargoJobs,
    specials,
    wave,
  });
}
