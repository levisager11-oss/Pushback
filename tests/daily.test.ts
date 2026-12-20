import { describe, expect, it } from "vitest";
import { dailyShift, today } from "../src/modes";
import { AIRPORT_LIST } from "../src/sim/airport";
import { botStep, newBot } from "../src/sim/bot";
import { createSim, outcome, step, upgradeState } from "../src/sim/sim";
import { SHIFT_BY_ID } from "../src/sim/shifts";
import type { Ev, State } from "../src/sim/types";

describe("daily shift", () => {
  it("is the same for everyone on a day and changes at midnight UTC", () => {
    const day = today(Date.UTC(2026, 11, 20, 0, 0, 1));
    expect(today(Date.UTC(2026, 11, 20, 23, 59, 59))).toBe(day);
    expect(today(Date.UTC(2026, 11, 21, 0, 0, 1))).toBe(day + 1);
    expect(JSON.stringify(dailyShift(day))).toBe(JSON.stringify(dailyShift(day)));
    expect(JSON.stringify(dailyShift(day))).not.toBe(JSON.stringify(dailyShift(day + 1)));
  });

  it("visits every airport within ten days, and a quick player can win each", () => {
    const seen = new Set<string>();
    for (let d = 0; d < AIRPORT_LIST.length; d++) {
      const shift = dailyShift(20000 + d);
      seen.add(shift.airport);
      const state = createSim(shift);
      const bot = newBot(0);
      const ev: Ev[] = [];
      let guard = 0;
      while (!state.over && guard++ < 30 * 900) {
        botStep(state, bot);
        step(state, 1 / 30, ev);
      }
      expect(state.over, shift.airport).toBe("won");
      expect(outcome(state, shift).stars, shift.airport).toBeGreaterThanOrEqual(2);
    }
    expect(seen.size).toBe(AIRPORT_LIST.length);
  });
});

describe("saves from before version 2", () => {
  it("a shift closed in the middle by the old version plays on", () => {
    const shift = SHIFT_BY_ID["island-3"];
    const state = createSim(shift);
    const ev: Ev[] = [];
    for (let i = 0; i < 300; i++) step(state, 1 / 30, ev);
    // An old save has no queues for the new vehicles.
    const old = JSON.parse(JSON.stringify(state)) as State;
    for (const k of ["dolly", "bus", "plough"] as const) delete (old.queues as Record<string, unknown>)[k];
    const back = upgradeState(old);
    const bot = newBot(0);
    let guard = 0;
    while (!back.over && guard++ < 30 * 900) {
      botStep(back, bot);
      step(back, 1 / 30, ev);
    }
    expect(back.over).toBe("won");
  });
});
