// What money buys. Vehicles, gates and build-out belong to one airport; skills and helpers to the company.

import type { IconName } from "./render/icons";
import type { Save } from "./save";
import { AIRPORTS, AIRPORT_LIST } from "./sim/airport";
import type { SimOpts } from "./sim/sim";
import { noMods, type Fleet, type JobType, type VehicleType } from "./sim/types";

export interface Upgrade {
  /** Key in the save, e.g. "island:veh.fuel" or "co:drive". */
  id: string;
  key: string;
  icon: IconName;
  max: number;
  /** Price of the next level. */
  price: (level: number) => number;
}

// In the order of AIRPORT_LIST: the six first airports, then Tern Rock, Kestrel Peak, Gantry Point and Twin Crowns.
const TIER = [1, 1.600, 2.200, 3, 3.600, 4.500, 1.400, 2.800, 4, 5.200];
const tierOf = (airport: string) => TIER[AIRPORT_LIST.findIndex((a) => a.id === airport)] ?? 1;
const round = (n: number) => Math.round(n / 50) * 50;

const VEH_ICON: Record<VehicleType, IconName> = { bags: "bags", loader: "cargo", dolly: "uld", fuel: "fuel", catering: "catering", bus: "bus", clean: "clean", mech: "repair", deice: "deice", tug: "pushback", plough: "plough" };
const BIG = ["city", "night", "coast", "freight", "mega"];

export function airportUpgrades(airport: string): Upgrade[] {
  const def = AIRPORTS[airport];
  const t = tierOf(airport);
  const list: Upgrade[] = [];
  for (const type of Object.keys(def.depot) as VehicleType[]) {
    // One plough per runway: there is nothing to buy.
    if (type === "plough") continue;
    list.push({ id: `${airport}:veh.${type}`, key: `veh.${type}`, icon: VEH_ICON[type], max: 2, price: (l) => round(1200 * t * (l + 1)) });
  }
  list.push({ id: `${airport}:gate`, key: "gate", icon: "plane", max: 2, price: (l) => round(3500 * t * (l + 1)) });
  list.push({ id: `${airport}:hold`, key: "hold", icon: "hold", max: 2, price: (l) => round(2000 * t * (l + 1)) });
  if (def.jobs.includes("pax")) list.push({ id: `${airport}:bridge`, key: "bridge", icon: "pax", max: 1, price: () => round(5000 * t) });
  if (BIG.includes(airport)) list.push({ id: `${airport}:depot2`, key: "depot2", icon: "upgrade", max: 1, price: () => round(6000 * t) });
  return list;
}

export const COMPANY_UPGRADES: Upgrade[] = [
  { id: "co:ramp", key: "ramp", icon: "bags", max: 3, price: (l) => [3000, 7000, 14000][l] },
  { id: "co:pumps", key: "pumps", icon: "fuel", max: 3, price: (l) => [3000, 7000, 14000][l] },
  { id: "co:cabin", key: "cabin", icon: "clean", max: 3, price: (l) => [3000, 7000, 14000][l] },
  { id: "co:drive", key: "drive", icon: "bolt", max: 3, price: (l) => [2500, 6000, 12000][l] },
  { id: "co:tanks", key: "tanks", icon: "catering", max: 2, price: (l) => [5000, 12000][l] },
  { id: "co:mech", key: "mech", icon: "repair", max: 1, price: () => 6000 },
  { id: "co:fluid", key: "fluid", icon: "deice", max: 1, price: () => 5000 },
  { id: "co:autogate", key: "autogate", icon: "plane", max: 1, price: () => 14000 },
  { id: "co:autotug", key: "autotug", icon: "pushback", max: 1, price: () => 18000 },
];

export const level = (save: Save, id: string) => save.up[id] ?? 0;

/** Buy the next level if there is one and the money is there. */
export function buy(save: Save, u: Upgrade): boolean {
  const l = level(save, u.id);
  if (l >= u.max) return false;
  const cost = u.price(l);
  if (save.money < cost) return false;
  save.money -= cost;
  save.up[u.id] = l + 1;
  save.stats.bought++;
  return true;
}

/** Everything the player's upgrades add to a shift at this airport. */
export function simOptsFor(save: Save, airport: string): SimOpts {
  const def = AIRPORTS[airport];
  const mods = noMods();
  const co = (k: string) => level(save, `co:${k}`);
  const ap = (k: string) => level(save, `${airport}:${k}`);
  const speed = (jobs: JobType[], k: string, per: number) => {
    for (const j of jobs) mods.work[j] = (mods.work[j] ?? 1) * (1 + per * co(k));
  };
  speed(["bags", "cargo", "uld"], "ramp", 0.12);
  speed(["fuel"], "pumps", 0.12);
  speed(["catering", "clean", "pax", "bus"], "cabin", 0.12);
  speed(["repair"], "mech", 0.4);
  speed(["deice"], "fluid", 0.25);
  if (ap("bridge")) mods.work.pax = (mods.work.pax ?? 1) * 1.4;
  mods.drive = 1 + 0.08 * co("drive");
  for (const t of ["fuel", "catering", "deice"] as VehicleType[]) mods.cap[t] = co("tanks");
  mods.autoGate = co("autogate") > 0;
  mods.autoTug = co("autotug") > 0;
  mods.depot2 = ap("depot2") > 0;
  const fleet: Fleet = {};
  for (const type of Object.keys(def.depot) as VehicleType[]) if (type !== "plough") fleet[type] = ap(`veh.${type}`);
  return { mods, extra: { gates: ap("gate"), hold: ap("hold"), fleet } };
}

export const ownedCount = (save: Save) => Object.values(save.up).reduce((a, b) => a + b, 0);
