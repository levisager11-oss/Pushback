// A helper for balancing, not a test: `TUNE=1 npx vitest run tests/tune.test.ts` prints, for every shift
// after the island, the turnaround time at which a quick player has the wanted few seconds to spare.
import { it } from "vitest";
import { botStep, newBot } from "../src/sim/bot";
import { SHIFTS } from "../src/sim/shifts";
import { createSim, outcome, step } from "../src/sim/sim";
import type { Ev, ShiftDef } from "../src/sim/types";

function run(shift: ShiftDef, react: number) {
  const state = createSim(shift);
  const bot = newBot(react);
  const ev: Ev[] = [];
  let guard = 0;
  while (!state.over && guard++ < 30 * 900) {
    botStep(state, bot);
    step(state, 1 / 30, ev);
  }
  return { state, out: outcome(state, shift) };
}

const SPARE = [22, 18, 14, 11, 9, 8, 7, 7];

it.skipIf(!(globalThis as { process?: { env: Record<string, string> } }).process?.env.TUNE)("suggests turnaround times", () => {
  const lines: string[] = [];
  for (const shift of SHIFTS) {
    if (shift.airport === "island") continue;
    const want = SPARE[shift.index];
    let found = -1;
    let bestNote = "";
    for (let allow = 40; allow <= 150; allow += 2) {
      const { state } = run({ ...shift, allow }, 0);
      const ok = state.over === "won" && state.late === 0 && state.diverted === 0;
      if (ok && Math.min(...state.earlies) >= want) {
        found = allow;
        break;
      }
      bestNote = `${state.over} late ${state.late} div ${state.diverted}`;
    }
    if (found < 0) {
      lines.push(`${shift.id}: NO FIT (${bestNote})`);
      continue;
    }
    const cells = [1, 2, 3].map((r) => {
      const { state, out } = run({ ...shift, allow: found }, r);
      return `${r}s ${out.stars}★ ${state.onTime}/${shift.flights.length}${state.diverted ? ` div${state.diverted}` : ""}${state.over === "lost" ? " LOST" : ""}`;
    });
    const quick = run({ ...shift, allow: found }, 0).state;
    lines.push(`${shift.id}: allow ${found} (now ${shift.allow}) ${quick.t.toFixed(0)}s score ${quick.score} | ${cells.join(" | ")}`);
  }
  console.log(lines.join("\n"));
}, 600000);
