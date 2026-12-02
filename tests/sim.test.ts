import { describe, expect, it } from "vitest";
import { AIRPORTS, PLANE } from "../src/sim/airport";
import { botStep, newBot } from "../src/sim/bot";
import { dist } from "../src/sim/geom";
import { SHIFTS } from "../src/sim/shifts";
import { createSim, flightPose, outcome, step } from "../src/sim/sim";
import type { Ev, ShiftDef, State } from "../src/sim/types";

const DT = 1 / 30;

function run(shift: ShiftDef, react: number | null, opts: { state?: State; until?: number; check?: (s: State) => void } = {}) {
  const state = opts.state ?? createSim(shift);
  const bot = newBot(react ?? 0);
  const ev: Ev[] = [];
  let guard = 0;
  while (!state.over && guard++ < 30 * 900 && state.t < (opts.until ?? Infinity)) {
    if (react !== null) botStep(state, bot);
    step(state, DT, ev);
    opts.check?.(state);
  }
  return { state, ev, out: outcome(state, shift) };
}

describe("every shift", () => {
  for (const shift of SHIFTS) {
    it(`${shift.id}: a quick player gets three stars and the bonus`, () => {
      const { state, out } = run(shift, 0);
      expect(state.over).toBe("won");
      expect(state.late).toBe(0);
      expect(out.stars).toBe(3);
      expect(out.bonus).toBe(true);
    });

    it(`${shift.id}: a slow player (one tap every 2 seconds) still passes`, () => {
      const { state, out } = run(shift, 2);
      expect(state.over).toBe("won");
      expect(out.stars).toBeGreaterThanOrEqual(1);
    });

    it(`${shift.id}: doing nothing does not pass`, () => {
      const { out } = run(shift, null);
      expect(out.stars).toBe(0);
    });

    it(`${shift.id}: plays the same every time and survives a save`, () => {
      const a = run(shift, 0.7);
      const b = run(shift, 0.7);
      expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
      const half = run(shift, 0.7, { until: shift.flights[shift.flights.length - 1].at / 2 });
      const restored = JSON.parse(JSON.stringify(half.state)) as State;
      // The bot's own clock is not part of the save, so compare what matters to the player.
      const c = run(shift, 0, { state: restored });
      expect(c.state.over).toBe("won");
      expect(c.state.onTime + c.state.late + c.state.diverted).toBe(shift.flights.length);
    });

    it(`${shift.id}: planes on the ground never overlap`, () => {
      const def = AIRPORTS[shift.airport];
      let worst = Infinity;
      for (const react of [0, 1.3, 2]) {
        run(shift, react, {
          check: (s) => {
            const poses = s.flights.map((f) => ({ f, p: flightPose(def, f) })).filter((x) => x.p && x.p.alt === 0);
            for (let i = 0; i < poses.length; i++)
              for (let j = i + 1; j < poses.length; j++) {
                const gap = dist(poses[i].p!, poses[j].p!) - (PLANE[poses[i].f.size].len + PLANE[poses[j].f.size].len) / 2;
                worst = Math.min(worst, gap);
              }
          },
        });
      }
      expect(worst).toBeGreaterThan(-12);
    });

    it(`${shift.id}: is about the right length and its goals can be met`, () => {
      const { state } = run(shift, 0);
      expect(state.t).toBeLessThan(400);
      expect(shift.star3).toBeLessThanOrEqual(shift.flights.length);
      expect(shift.star2).toBeLessThan(shift.star3);
    });
  }
});

describe("balance report", () => {
  it("prints how each kind of player does", () => {
    const rows = SHIFTS.map((shift) => {
      const cells = [0, 1, 2, 3].map((react) => {
        const { state, out } = run(shift, react);
        return `${react}s: ${out.stars}★ ${state.onTime}/${shift.flights.length}${out.bonus ? " +bonus" : ""}${state.diverted ? ` div${state.diverted}` : ""}${state.over === "lost" ? " LOST" : ""}`;
      });
      const quick = run(shift, 0).state;
      const slack = Math.min(...quick.earlies).toFixed(0);
      return `${shift.id} (${quick.t.toFixed(0)}s, least spare time ${slack}s, score ${quick.score})  ${cells.join(" | ")}`;
    });
    console.log(rows.join("\n"));
    expect(rows.length).toBe(SHIFTS.length);
  }, 120000);
});
