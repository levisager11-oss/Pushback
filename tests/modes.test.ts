import { describe, expect, it } from "vitest";
import { applyCard, baseKit, drawCards, endlessShift, freeShift, nextWave, optionalJobs, waveDone } from "../src/modes";
import { AIRPORTS, AIRPORT_LIST, SLOTS } from "../src/sim/airport";
import { botStep, newBot } from "../src/sim/bot";
import { SHIFTS } from "../src/sim/shifts";
import { createSim, step } from "../src/sim/sim";
import { VEHICLE_FOR, type Ev, type State, type VehicleType } from "../src/sim/types";

const DT = 1 / 30;

/** Does every job of every flight have a vehicle that can do it? */
function uncovered(state: State): string[] {
  const have = new Set(state.vehicles.map((v) => v.type));
  const out: string[] = [];
  for (const f of state.flights) for (const j of f.jobs) if (VEHICLE_FOR[j.type] && !have.has(VEHICLE_FOR[j.type]!)) out.push(`${f.call}:${j.type}`);
  return out;
}

describe("kits", () => {
  it("every campaign shift brings a vehicle for every job its flights need, and leaves room for upgrades", () => {
    for (const shift of SHIFTS) {
      expect(uncovered(createSim(shift)), shift.id).toEqual([]);
      for (const n of Object.values(shift.kit.fleet)) expect(n! + 2, shift.id).toBeLessThanOrEqual(SLOTS);
    }
  });

  it("outside the campaign every airport has at least one of each of its vehicles", () => {
    for (const a of AIRPORT_LIST) {
      const kit = baseKit(a.id);
      for (const type of Object.keys(a.depot) as VehicleType[]) expect(kit.fleet[type], `${a.id} ${type}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("free play", () => {
  for (const a of AIRPORT_LIST) {
    it(`${a.id}: a shift that can't be lost still ends`, () => {
      for (const traffic of ["light", "heavy"] as const) {
        const shift = freeShift({ airport: a.id, traffic, waves: 3, jobs: optionalJobs(a.id), canLose: false, seed: 7 });
        const state = createSim(shift);
        expect(uncovered(state)).toEqual([]);
        const bot = newBot(1);
        const ev: Ev[] = [];
        let guard = 0;
        while (!state.over && guard++ < 30 * 1500) {
          botStep(state, bot);
          step(state, DT, ev);
        }
        expect(state.over, `${a.id} ${traffic}`).toBe("won");
        expect(state.diverted).toBe(0);
      }
    });
  }
});

describe("endless shift", () => {
  const cases: [boolean, string][] = [[false, "island"], ...AIRPORT_LIST.map((a): [boolean, string] => [true, a.id])];
  for (const [own, airport] of cases) {
    it(`${own ? "own airport" : "standard kit"} at ${airport}: waves keep coming and nothing gets stuck`, () => {
      const state = createSim(endlessShift(own, airport, 99), { endless: true });
      nextWave(state, 4);
      const bot = newBot(0.5);
      const ev: Ev[] = [];
      let guard = 0;
      let lastProgress = 0;
      while (!state.over && state.wave < 5 && guard++ < 30 * 2500) {
        botStep(state, bot);
        step(state, DT, ev);
        if (waveDone(state)) {
          const cards = drawCards(state);
          expect(cards.length).toBe(3);
          applyCard(state, cards[0]);
          state.wave++;
          nextWave(state);
          lastProgress = state.t;
        }
        // A wave has to finish in reasonable time: otherwise something is waiting for a truck that never comes.
        expect(state.t - lastProgress, `${airport} wave ${state.wave}`).toBeLessThan(600);
      }
      expect(uncovered(state)).toEqual([]);
      expect(state.over === "lost" || state.wave >= 5).toBe(true);
      expect(state.wave).toBeGreaterThanOrEqual(2);
      expect(AIRPORTS[airport]).toBeTruthy();
    });
  }
});
