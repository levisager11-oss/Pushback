// A simple player, used by the tests to check that shifts are fair and on the title screen as a demo.

import { assignGate, bestGate, canPlough, jobBlock, jobOf, orderJob, orderPlough, prereqOk, serviceDone } from "./sim";
import { JOB_ORDER, type Flight, type State } from "./types";

export interface Bot {
  /** Seconds between two actions (0 = acts at once, on everything). */
  react: number;
  next: number;
}

export const newBot = (react = 0): Bot => ({ react, next: react });

type Action = () => boolean;

/** Everything a sensible dispatcher would do right now, most urgent first. */
function actions(state: State): Action[] {
  const out: Action[] = [];
  // Snow: send the plough well before the runway closes.
  if ((state.ops?.snow ?? 0) >= 0.5 && canPlough(state)) out.push(() => orderPlough(state));
  const byStd = (a: Flight, b: Flight) => a.std - b.std;
  const flights = state.flights.filter((f) => f.st === "cleared" || f.st === "landing" || f.st === "taxiIn" || f.st === "atGate").sort(byStd);
  for (const f of flights) if (f.st === "atGate" && serviceDone(f) && !jobBlock(f, "pushback")) out.push(() => orderJob(state, f.id, "pushback"));
  for (const id of state.holding) {
    const f = state.flights[id];
    if (f.st !== "holding") continue;
    const g = bestGate(state, f);
    if (g >= 0) out.push(() => assignGate(state, f.id, g));
  }
  for (const f of flights)
    for (const job of JOB_ORDER) {
      if (job === "pushback" || jobBlock(f, job)) continue;
      // De-icing wears off, so it is only called once everything else is done.
      if (job === "deice" && !prereqOk(f, "deice")) continue;
      // A container train goes ahead only while another one is free; else it waits until the loader is at work.
      if (job === "uld" && !["working", "done"].includes(jobOf(f, "cargo")?.st ?? "done") && !state.vehicles.some((v) => v.type === "dolly" && v.st === "idle" && v.load > 0) || (job === "uld" && state.queues.dolly.length > 0 && jobOf(f, "cargo")?.st !== "done" && jobOf(f, "cargo")?.st !== "working")) continue;
      out.push(() => orderJob(state, f.id, job));
    }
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
