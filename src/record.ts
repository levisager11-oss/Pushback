// Recording mode: ?record=1&scene=<n>&seed=<number> shows one scene of Pushback playing by itself,
// for the daily promo videos of toki-clips (its RECORDING.md is the contract). An automatic player
// runs the ground crew of an endless shift with the real rules; only the picture is arranged: no
// bars, buttons or menus, and a camera that frames the action in a portrait window.
// main.ts only loads this file with that parameter, so normal players never get it.

import { Game } from "./game";
import { applyCard, drawCards, endlessShift, nextWave, waveDone } from "./modes";
import { AIRPORTS } from "./sim/airport";
import { botStep, newBot } from "./sim/bot";
import { seeded } from "./sim/gen";
import { shiftsOf } from "./sim/shifts";
import { createSim, multiplier, step } from "./sim/sim";
import { noMods, type Ev, type Flight, type Kit, type State } from "./sim/types";

interface SceneDef {
  id: number;
  name: string;
  about: string;
}

const SCENES: SceneDef[] = [
  { id: 0, name: "island", about: "A calm shift on a small island strip: a few small planes land one after the other, the fuel truck, baggage cart and tug scurry between the gates, and every plane leaves on time." },
  { id: 1, name: "hub", about: "A big international hub at rush hour: wide-body planes at every gate, vehicles of every kind driving everywhere, planes circling above and queuing for the runway." },
  { id: 2, name: "turnaround", about: "A close-up of one plane being turned around: it taxis in, the fuel truck, baggage cart, catering and cleaning crews arrive, the timer under its tail counts down, then the tug pushes it back on time." },
  { id: 3, name: "winter", about: "Norrvik, a cold-weather airport where planes also need cleaning and de-icing: crews and trucks of every kind work along the long apron while planes queue for the runway." },
];

interface Setup {
  airport: string;
  /** Which shift of the airport lends its fleet and gates. */
  kit: number;
  /** Seconds between two moves of the player (a lower number is a faster player). */
  react: number;
  /** Seconds played through before the first picture. */
  warm: number;
  wave: number;
  /** Places in the holding pattern: enough that the shift is never lost on camera. */
  hold: number;
  camera: "fit" | "close" | "follow";
  /** How much closer than the whole airport the "close" camera looks. */
  zoom?: number;
  depot2?: boolean;
  extra?: { gates?: number; hold?: number };
}

const SETUP: Setup[] = [
  { airport: "island", kit: 5, react: 1.2, warm: 22, wave: 2, hold: 3, camera: "close", zoom: 1.7 },
  { airport: "coast", kit: 5, react: 0.5, warm: 60, wave: 3, hold: 6, camera: "close", zoom: 1.3, depot2: true },
  { airport: "city", kit: 5, react: 0.45, warm: 15, wave: 1, hold: 6, camera: "follow" },
  { airport: "winter", kit: 5, react: 1.0, warm: 40, wave: 2, hold: 6, camera: "close", zoom: 1.5 },
];

interface Moment {
  t: number;
  kind: string;
  text: string;
}

const params = new URLSearchParams(location.search);
const sceneNo = Math.max(0, Math.min(SCENES.length - 1, Math.floor(Number(params.get("scene")) || 0)));
const seed = Math.floor(Number(params.get("seed")) || 1);
const setup = SETUP[sceneNo];

const rec = {
  ready: false,
  canvas: null as HTMLCanvasElement | null,
  scene: SCENES[sceneNo],
  scenes: SCENES,
  moments: [] as Moment[],
  stats: {} as Record<string, number | string>,
};
(window as unknown as { __record: typeof rec }).__record = rec;

// The same seed gives the same video: nothing in the game may use real chance.
const rnd = seeded(seed * 7919 + sceneNo * 104729);
Math.random = rnd;

const STEP = 1 / 60;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

let readyAt = 0;
let live = false;
const moment = (kind: string, text: string) => {
  if (live) rec.moments.push({ t: +((performance.now() - readyAt) / 1000).toFixed(2), kind, text });
};

/** The plane that has just parked when the picture starts: the close-up begins on it. */
let startFocus = -1;

/** Start the shift as if it was already under way: the player has been working for a while. */
function build(): State {
  const list = shiftsOf(setup.airport);
  const kit: Kit = { ...list[Math.min(setup.kit, list.length - 1)].kit, holdSlots: setup.hold };
  const shift = { ...endlessShift(true, setup.airport, seed * 31 + sceneNo), kit };
  const state = createSim(shift, { endless: true, mods: { ...noMods(), depot2: !!setup.depot2 }, extra: setup.extra });
  state.wave = setup.wave;
  nextWave(state, 3);
  const bot = newBot(setup.react * (0.85 + rnd() * 0.3));
  const ev: Ev[] = [];
  const warm = setup.camera === "follow" ? 120 : setup.warm + rnd() * 12;
  for (let i = 0; i < warm / STEP; i++) {
    botStep(state, bot);
    step(state, STEP, ev);
    ev.length = 0;
    if (waveDone(state)) nextRound(state);
    // The close-up starts as a plane parks, so its whole turnaround is on camera.
    if (setup.camera === "follow" && i * STEP > setup.warm) {
      const parked = state.flights.find((f) => f.st === "atGate" && state.t - f.atGateAt < 0.5 && f.jobs.filter((j) => j.type !== "pushback" && j.st !== "done").length >= 2);
      if (parked) {
        startFocus = parked.id;
        break;
      }
    }
  }
  return state;
}

/** The wave is over: take one of the bonuses on offer and start the next one. */
function nextRound(state: State): void {
  const cards = drawCards(state);
  if (cards.length) applyCard(state, cards[Math.floor(rnd() * cards.length)]);
  state.wave++;
  nextWave(state, 5);
}

export function start(stage: HTMLElement): void {
  document.documentElement.classList.add("recording");
  const style = document.createElement("style");
  // No cursor and no page selection on camera.
  style.textContent = "html.recording,html.recording *{cursor:none!important;user-select:none}";
  document.head.append(style);

  const state = build();
  const bot = newBot(setup.react * (0.85 + rnd() * 0.3));
  const shift = endlessShift(true, setup.airport, seed);
  const game = new Game(stage, {
    shift,
    mode: "demo",
    resume: state,
    speed: 1,
    lefty: false,
    subs: false,
    seen: {},
    onSeen: () => {},
    onMenu: () => {},
    onOver: () => {},
    onSave: () => {},
  });
  game.bot = bot;
  const scene = game.scene;
  rec.canvas = scene.canvas;
  const def = AIRPORTS[setup.airport];

  // What the camera looks at in the close-up scene, and where it is now.
  let focus = startFocus;
  /** The camera eases from where it was to the next plane over 1.5 seconds. */
  let move: { x: number; y: number; z: number; at: number } | null = null;
  const seen = new Map<number, { st: Flight["st"]; result: Flight["result"] }>();
  for (const f of state.flights) seen.set(f.id, { st: f.st, result: f.result });
  let wave = state.wave;
  let time = 0;
  let flipped = false;

  /** Is there still something to see at this plane: work going on, or the tug on its way? */
  const active = (f: Flight): boolean =>
    f.st === "pushing" ? f.s < 120 : f.jobs.some((j) => (j.type === "pushback" ? ["queued", "enroute", "ready", "working"].includes(j.st) : j.st !== "done"));

  function pickFocus(): void {
    const cand = state.flights.filter((f) => f.gate >= 0 && ["taxiIn", "atGate", "pushing"].includes(f.st));
    const cur = state.flights[focus];
    if (cur && cand.includes(cur) && active(cur)) return;
    // The plane with the most work still to do, so the turnaround is worth watching.
    const todo = (f: Flight) => f.jobs.filter((j) => j.st === "todo" || j.st === "queued").length;
    cand.sort((a, b) => todo(b) + (b.st === "atGate" ? 0.5 : 0) - (todo(a) + (a.st === "atGate" ? 0.5 : 0)) || a.id - b.id);
    const next = cand[0];
    if (next && next.id !== focus && todo(next) > 0) {
      focus = next.id;
      move = { x: scene.cam.x, y: scene.cam.y, z: scene.cam.z, at: time };
    }
  }

  function aim(): void {
    if (setup.camera === "fit") {
      if (!flipped) scene.fit();
      return;
    }
    if (setup.camera === "close") {
      if (!flipped) {
        scene.zoomAt(scene.w / 2, scene.h / 2, 1.0001);
        flipped = true;
      }
      // A slow drift along the row of gates, so the whole apron is seen over time.
      const open = def.gates.filter((_, i) => state.gates[i].open);
      const xs = open.map((g) => g.x);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      const half = (Math.max(...xs) - Math.min(...xs)) / 2;
      const hw = (scene.turned ? scene.h : scene.w) / 2 / (scene.fitZ * (setup.zoom ?? 1.5));
      const amp = Math.max(0, half + 90 - hw);
      scene.cam.z = scene.fitZ * (setup.zoom ?? 1.5);
      scene.cam.x = mid + Math.sin(time * 0.12 + seed) * amp;
      scene.cam.y = (def.roadY + def.laneY) / 2 + 30;
      return;
    }
    if (setup.camera !== "follow") return;
    if (!flipped) {
      scene.zoomAt(scene.w / 2, scene.h / 2, 1.0001);
      flipped = true;
      scene.cam.z = scene.fitZ * 1.2;
    }
    pickFocus();
    const f = state.flights[focus];
    const pose = f ? scene.poseOf(state, f, time) : null;
    const rest = { x: def.world.w / 2, y: def.world.h / 2 };
    const tx = pose ? pose.x : rest.x;
    const ty = pose ? pose.y : rest.y;
    // Close enough to read the dots under the tail and see the trucks around the plane.
    const tz = pose ? (f.size === "L" ? 1.9 : f.size === "M" ? 2.2 : 2.6) * Math.min(1, scene.w / 540) * (scene.turned ? scene.h / 960 * 0.9 + 0.1 : 1) : scene.fitZ * 1.2;
    const e = move ? Math.min(1, (time - move.at) / 1.5) : 1;
    const w = e * e * (3 - 2 * e);
    if (move && e >= 1) move = null;
    scene.cam.x = move ? lerp(move.x, tx, w) : tx;
    scene.cam.y = move ? lerp(move.y, ty, w) : ty;
    scene.cam.z = move ? lerp(move.z, tz, w) : tz;
  }

  function watch(): void {
    for (const f of state.flights) {
      const prev = seen.get(f.id);
      if (!prev) {
        seen.set(f.id, { st: f.st, result: f.result });
        continue;
      }
      if (f.st !== prev.st) {
        if (f.st === "landing") {
          if (f.special === "vip") moment("vip", `${f.call} private jet lands`);
          else if (f.special === "med") moment("rescue", `${f.call} rescue flight lands`);
          else moment("landing", `${f.call} lands`);
        } else if (f.st === "atGate") moment("gate", `${f.call} parks at its gate`);
        else if (f.st === "pushing") moment("pushback", `${f.call} pushes back`);
        else if (f.st === "takeoff") moment("takeoff", `${f.call} takes off`);
        prev.st = f.st;
      }
      if (f.result !== prev.result) {
        if (f.result === "ontime") moment("ontime", `${f.call} off on time`);
        else if (f.result === "late") moment("late", `${f.call} leaves late`);
        else if (f.result === "diverted") moment("diverted", `${f.call} diverted`);
        prev.result = f.result;
      }
    }
    if (state.wave !== wave) {
      wave = state.wave;
      moment("wave", `wave ${wave + 1} begins`);
    }
    const busy = state.flights.filter((f) => f.gate >= 0 && f.st === "atGate").length;
    rec.stats = {
      airport: def.name,
      score: state.score,
      onTime: state.onTime,
      late: state.late,
      diverted: state.diverted,
      streak: state.streak,
      multiplier: multiplier(state.streak),
      wave: state.wave + 1,
      planesAtGates: busy,
      vehicles: state.vehicles.length,
    };
  }

  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt;
    aim();
    game.frame(dt);
    if (!state.over && waveDone(state)) nextRound(state);
    watch();
    if (!rec.ready) {
      readyAt = performance.now();
      live = true;
      rec.ready = true;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
