import { describe, expect, it } from "vitest";
import { COOP_SHIFTS, MAX_PLAYERS, MIN_PLAYERS, coopEndlessShift, coopFreeShift, coopKit, coopShiftDef, coopSimOpts, realAirport } from "../src/coop";
import { applyCard, drawCards, nextWave, waveDone } from "../src/modes";
import { AIRPORTS, PLANE, SLOTS, hubId } from "../src/sim/airport";
import { botStep, newBot } from "../src/sim/bot";
import { dist } from "../src/sim/geom";
import { createSim, flightPose, outcome, step } from "../src/sim/sim";
import type { Ev, ShiftDef, State } from "../src/sim/types";

const DT = 1 / 30;

/** A team of players is played as one test player that acts every `per / players` seconds. */
function run(shift: ShiftDef, players: number, per: number | null, check?: (s: State) => void) {
  const state = createSim(shift, coopSimOpts(players));
  const bot = newBot(per === null ? 0 : per / players);
  const ev: Ev[] = [];
  let guard = 0;
  while (!state.over && guard++ < 30 * 1200) {
    if (per !== null) botStep(state, bot);
    step(state, DT, ev);
    check?.(state);
  }
  return { state, out: outcome(state, shift) };
}

describe("co-op shifts", () => {
  for (const c of COOP_SHIFTS) {
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
      it(`${c.id} for ${n}: a quick team gets three stars, a slow team passes, nobody fails`, () => {
        const shift = coopShiftDef(c, n);
        const quick = Math.max(run(shift, n, 0).out.stars, run(shift, n, 1).out.stars);
        expect(quick).toBe(3);
        const slow = run(shift, n, 2.5);
        expect(slow.state.over).toBe("won");
        expect(slow.out.stars).toBeGreaterThanOrEqual(2);
        expect(run(shift, n, null).out.stars).toBe(0);
      });
    }
  }

  it("is the same every time for the same number of players, and different for another", () => {
    const c = COOP_SHIFTS[4];
    expect(JSON.stringify(coopShiftDef(c, 3))).toBe(JSON.stringify(coopShiftDef(c, 3)));
    expect(coopShiftDef(c, 2).flights.length).toBeLessThan(coopShiftDef(c, 4).flights.length);
  });

  it("planes on the ground never overlap, crossing the landing runway included", () => {
    for (const c of [COOP_SHIFTS[2], COOP_SHIFTS[5], COOP_SHIFTS[17]]) {
      const shift = coopShiftDef(c, 4);
      const def = AIRPORTS[shift.airport];
      let worst = Infinity;
      run(shift, 4, 0.5, (s) => {
        const poses = s.flights.map((f) => ({ f, p: flightPose(def, f) })).filter((x) => x.p && x.p.alt === 0);
        for (let i = 0; i < poses.length; i++)
          for (let j = i + 1; j < poses.length; j++) worst = Math.min(worst, dist(poses[i].p!, poses[j].p!) - (PLANE[poses[i].f.size].len + PLANE[poses[j].f.size].len) / 2);
      });
      expect(worst).toBeGreaterThan(-12);
    }
  });
});

describe("co-op airports", () => {
  it("Meridian grows with the number of players", () => {
    const gates = [2, 3, 4].map((n) => AIRPORTS[realAirport("hub", n)].gates.length);
    expect(gates[0]).toBeLessThan(gates[1]);
    expect(gates[1]).toBeLessThan(gates[2]);
    expect(realAirport("hub", 9)).toBe(hubId(4));
    expect(realAirport("hub", 1)).toBe(hubId(2));
  });

  it("every co-op airport has two runways and room for its trucks", () => {
    for (const ap of ["hub", "island", "country", "winter", "city", "night", "coast"])
      for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
        const id = realAirport(ap, n);
        const def = AIRPORTS[id];
        expect(def.depRunway).toBeTruthy();
        const kit = coopKit(id, n);
        expect(kit.gates).toBe(def.gates.length);
        const state = createSim(coopShiftDef(COOP_SHIFTS.find((c) => c.airport === ap)!, n), coopSimOpts(n));
        for (const [type, count] of Object.entries(kit.fleet)) expect(state.vehicles.filter((v) => v.type === type).length).toBe(count);
        expect(Math.max(...Object.values(kit.fleet))).toBeLessThanOrEqual(def.gates.length > 7 ? 9 : SLOTS + 2);
      }
  });

  it("the campaign airports alone still have one runway", () => {
    for (const id of ["island", "country", "winter", "city", "night", "coast"]) expect(AIRPORTS[id].depRunway).toBeUndefined();
  });
});

describe("co-op endless and free play", () => {
  for (const n of [2, 4]) {
    it(`endless at Meridian for ${n}: a good team lasts several waves, an idle one doesn't`, () => {
      const play = (per: number | null) => {
        const state = createSim(coopEndlessShift("hub", n, 3), { ...coopSimOpts(n), endless: true });
        nextWave(state, 4);
        const bot = newBot(per === null ? 0 : per / n);
        const ev: Ev[] = [];
        let guard = 0;
        while (!state.over && guard++ < 30 * 1200) {
          if (per !== null) botStep(state, bot);
          step(state, DT, ev);
          if (waveDone(state)) {
            applyCard(state, drawCards(state)[0]);
            state.wave++;
            nextWave(state);
          }
        }
        return state;
      };
      expect(play(1).wave).toBeGreaterThanOrEqual(3);
      expect(play(null).wave).toBe(0);
    });
  }

  it("free play makes a shift for the room", () => {
    const shift = coopFreeShift({ airport: "city", traffic: "heavy", waves: 2, canLose: false }, 3, 9);
    expect(shift.airport).toBe("city-co");
    expect(shift.kit.holdSlots).toBe(99);
    const { state } = run(shift, 3, 1);
    expect(state.over).toBe("won");
  });
});
