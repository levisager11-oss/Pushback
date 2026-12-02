// A simple player, used by the tests to check that shifts are fair and on the title screen as a demo.

import { AIRPORTS } from "./airport";
import { assignGate, canAssign, jobBlock, orderJob, serviceDone } from "./sim";
import { SERVICE_JOBS, type Flight, type State } from "./types";

export interface Bot {
  /** Seconds between two actions (0 = acts at once, on everything). */
  react: number;
  next: number;
}

export const newBot = (react = 0): Bot => ({ react, next: react });

type Action = () => boolean;

/** Everything a sensible dispatcher would do right now, most urgent first. */
function actions(state: State): Action[] {
  const def = AIRPORTS[state.airport];
  const out: Action[] = [];
  const byStd = (a: Flight, b: Flight) => a.std - b.std;
  const flights = [...state.flights].sort(byStd);
  for (const f of flights) if (f.st === "atGate" && serviceDone(f) && !jobBlock(f, "pushback")) out.push(() => orderJob(state, f.id, "pushback"));
  for (const id of state.holding) {
    const f = state.flights[id];
    if (f.st !== "holding") continue;
    // The gate with the shortest way in from the runway.
    const free = def.gates.filter((g) => canAssign(state, f, g.id)).sort((a, b) => def.arrive(a.id, f.size).total - def.arrive(b.id, f.size).total);
    if (free.length) out.push(() => assignGate(state, f.id, free[0].id));
  }
  for (const f of flights) for (const job of SERVICE_JOBS) if (!jobBlock(f, job)) out.push(() => orderJob(state, f.id, job));
  return out;
}

export function botStep(state: State, bot: Bot): void {
  if (bot.react === 0) {
    for (let guard = 0; guard < 50; guard++) {
      const list = actions(state);
      if (!list.length) return;
      list.forEach((a) => a());
    }
    return;
  }
  if (state.t < bot.next) return;
  const list = actions(state);
  if (list.length) {
    list[0]();
    bot.next = state.t + bot.react;
  }
}
