import "./style.css";
import { ACHIEVEMENTS, newlyEarned } from "./achievements";
import { music, setSound, setVolumes, sfx, unlockAudio } from "./audio/sfx";
import { hostForToki, inRoom, openCoop, type App } from "./coopPlay";
import { Game, type GameOpts } from "./game";
import { endlessShift, freeShift, optionalJobs, type FreeSetup } from "./modes";
import { loadSave, loadShift, storeSave, storeShift, type Mode } from "./save";
import { AIRPORT_LIST } from "./sim/airport";
import { BONUS_MONEY, outcome } from "./sim/sim";
import { SHIFT_BY_ID, shiftsOf } from "./sim/shifts";
import type { ShiftDef, State } from "./sim/types";
import { tokiAchievement, tokiEvent, tokiOnHost, tokiOnName, tokiScore } from "./toki";
import { T } from "./strings";
import {
  airportOpen,
  briefScreen,
  endlessResultScreen,
  endlessScreen,
  freeScreen,
  hubScreen,
  logbookScreen,
  menuScreen,
  resultScreen,
  settingsScreen,
  shiftsScreen,
  shopScreen,
  titleScreen,
} from "./ui/screens";
import { buy, simOptsFor } from "./upgrades";

const app = document.getElementById("app")!;
const stage = document.createElement("div");
stage.className = "stage";
const overlay = document.createElement("div");
overlay.className = "overlay";
const toasts = document.createElement("div");
toasts.className = "toasts";
const netWarn = document.createElement("div");
netWarn.className = "netwarn";
netWarn.setAttribute("role", "status");
app.append(stage, overlay, toasts, netWarn);

const save = loadSave();
setSound(save.sound);
setVolumes(save.set);
let game: Game | null = null;
/** What is being played, so "try again" and saving know. */
let current: { mode: Mode; shift: ShiftDef; free?: FreeSetup; relaxed: boolean } | null = null;

window.addEventListener("pointerdown", unlockAudio, { capture: true });
window.addEventListener("keydown", unlockAudio, { capture: true });
// No page zoom or text selection by accident while playing.
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest(".btn,.ibtn,.shift,.chip,.mode")) sfx.tap();
});

function show(screen: HTMLElement | null): void {
  overlay.replaceChildren(...(screen ? [screen] : []));
  overlay.classList.toggle("open", !!screen);
  if (game) game.covered = !!screen;
}

function toast(text: string, icon = "✈️", small = ""): void {
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<i>${icon}</i><span>${small ? `<small>${small}</small>` : ""}<b></b></span>`;
  t.querySelector("b")!.textContent = text;
  toasts.append(t);
  setTimeout(() => t.remove(), 4200);
}

/** A badge earned: tell Toki, and show it here too (Toki shows its own note when the game runs there). */
function award(state: State | null): void {
  for (const id of newlyEarned(save, state)) {
    tokiAchievement(id);
    const a = ACHIEVEMENTS.find((x) => x.id === id)!;
    toast(a.name, a.icon, "Badge earned");
  }
  storeSave(save);
}

function startGame(shift: ShiftDef, mode: Mode | "demo", resume?: State, relaxed = false): void {
  game?.destroy();
  const upgrades = mode === "campaign" || mode === "endlessOwn" || mode === "free";
  game = new Game(stage, {
    shift,
    mode,
    sim: upgrades ? simOptsFor(save, shift.airport) : undefined,
    resume,
    speed: relaxed ? 0.75 : 1,
    lefty: save.set.lefty,
    subs: save.set.subs,
    seen: save.seen,
    onSeen: () => storeSave(save),
    onMenu: openMenu,
    onOver: (state) => finish(state),
    onSave: (state) => current && storeShift({ state, mode: current.mode, free: current.free, relaxed: current.relaxed }),
    onWave: (wave) => {
      save.stats.bestWave = Math.max(save.stats.bestWave, wave);
      if (wave === 5) tokiEvent("endless-wave-5");
      award(null);
    },
  });
}

/** An airport plays by itself behind the menus: the furthest one the player has opened. */
function demo(): void {
  music("menu");
  if (game?.demo && !game.state.over) return;
  const open = AIRPORT_LIST.filter((a) => airportOpen(save, a.id));
  const list = shiftsOf(open[open.length - 1].id);
  startGame(list[list.length - 1], "demo");
}

function toggleSound(then: () => void): void {
  save.sound = !save.sound;
  setSound(save.sound);
  storeSave(save);
  then();
}

function shiftFromSave(s: NonNullable<ReturnType<typeof loadShift>>): ShiftDef | null {
  if (s.mode === "campaign") return SHIFT_BY_ID[s.state.shift] ?? null;
  if (s.mode === "free") return s.free ? freeShift(s.free as FreeSetup) : null;
  return endlessShift(s.mode === "endlessOwn", s.state.airport, 1);
}

function title(): void {
  demo();
  const saved = loadShift();
  show(
    titleScreen(save, !!saved && !!shiftFromSave(saved), {
      play: hub,
      resume: () => {
        const s = loadShift();
        const shift = s && shiftFromSave(s);
        if (s && shift) play(shift, s.mode, s.state, s.free as FreeSetup | undefined, !!s.relaxed);
        else hub();
      },
      sound: () => toggleSound(title),
    }),
  );
}

function hub(): void {
  if (inRoom()) return openCoop(coopApp);
  demo();
  show(
    hubScreen(save, {
      back: title,
      airport: shifts,
      endless: () => endless("island"),
      free: () => free(freeDefault()),
      coop: () => openCoop(coopApp),
      shop: () => shop(lastAirport(), hub),
      logbook,
      settings: () => settings(hub),
    }),
  );
}

/** What co-op needs from here. */
const coopApp: App = {
  save,
  store: () => storeSave(save),
  show,
  play: (opts: GameOpts) => {
    game?.destroy();
    current = null;
    game = new Game(stage, opts);
    return game;
  },
  menus: () => {
    if (game?.coop) game.destroy(), (game = null);
    demo();
  },
  hub: () => {
    if (game?.coop) game.destroy(), (game = null);
    hub();
  },
  settings,
  toggleSound,
  toast: (text) => toast(text, "👥"),
  record: (state) => {
    record(state);
    award(state);
  },
  netWarn: (on) => {
    netWarn.textContent = T.coop.reconnecting;
    netWarn.classList.toggle("show", on);
  },
};

const lastAirport = () => current?.shift.airport ?? "island";

function shifts(airport: string): void {
  demo();
  show(shiftsScreen(save, airport, { back: hub, shift: brief, shop: () => shop(airport, () => shifts(airport)) }));
}

function brief(shift: ShiftDef): void {
  demo();
  show(briefScreen(shift, save, { back: () => shifts(shift.airport), start: () => play(shift, "campaign") }));
}

function shop(airport: string, back: () => void): void {
  show(
    shopScreen(save, airport, {
      back,
      airport: (id) => shop(id, back),
      buy: (u) => {
        if (buy(save, u)) {
          sfx.buy();
          tokiEvent("upgrade-bought");
          award(null);
          shop(airport, back);
        } else sfx.deny();
      },
    }),
  );
}

function endless(airport: string): void {
  demo();
  show(
    endlessScreen(save, airport, {
      back: hub,
      airport: endless,
      start: (own, ap) => {
        tokiEvent("endless-start");
        play(endlessShift(own, ap, (Math.random() * 1e9) | 0), own ? "endlessOwn" : "endless");
      },
    }),
  );
}

const freeDefault = (): FreeSetup => ({ airport: lastAirport(), traffic: "normal", waves: 3, jobs: optionalJobs(lastAirport()), canLose: true, seed: 1 });

function free(setup: FreeSetup): void {
  demo();
  show(
    freeScreen(save, setup, {
      back: hub,
      change: free,
      start: (s) => {
        const withSeed = { ...s, seed: (Math.random() * 1e9) | 0 };
        tokiEvent("freeplay-start");
        play(freeShift(withSeed), "free", undefined, withSeed);
      },
    }),
  );
}

function settings(back: () => void): void {
  show(
    settingsScreen(save, {
      back,
      changed: () => {
        setVolumes(save.set);
        storeSave(save);
        if (game && !game.demo) game.applySettings(save.set.lefty, save.set.subs);
      },
      redraw: () => settings(back),
    }),
  );
}

function logbook(): void {
  show(logbookScreen(save, { back: hub }));
}

function play(shift: ShiftDef, mode: Mode, resume?: State, freeSetup?: FreeSetup, wasRelaxed?: boolean): void {
  if (!resume) storeShift(null);
  // The speed is fixed when a shift starts: changing the setting later applies to the next one.
  const relaxed = wasRelaxed ?? save.set.speed < 1;
  current = { mode, shift, free: freeSetup, relaxed };
  startGame(shift, mode, resume, relaxed);
  show(null);
  music("calm");
  if (resume && game) game.paused = true;
}

/** Show a result once the last moment of the shift has sunk in. */
function showLater(state: State, screen: HTMLElement, then?: () => void): void {
  const g = game;
  setTimeout(
    () => {
      if (game !== g) return;
      show(screen);
      then?.();
    },
    state.over === "lost" ? 1400 : 700,
  );
}

function openMenu(): void {
  if (!game || game.state.over || !current) return;
  const g = game;
  const cur = current;
  g.saveNow();
  show(
    menuScreen(save, {
      resume: () => show(null),
      restart: () => replay(),
      quit: () => {
        storeShift(null);
        if (cur.mode === "campaign") shifts(cur.shift.airport);
        else hub();
      },
      sound: () => toggleSound(openMenu),
      settings: () => settings(openMenu),
    }),
  );
}

function replay(): void {
  if (!current) return;
  const { mode, shift, free: f } = current;
  if (mode === "campaign") play(shift, mode);
  else if (mode === "free" && f) {
    const again = { ...f, seed: (Math.random() * 1e9) | 0 };
    play(freeShift(again), mode, undefined, again);
  } else play(endlessShift(mode === "endlessOwn", shift.airport, (Math.random() * 1e9) | 0), mode);
}

/** Add what happened in a shift to the lifetime numbers. */
function record(state: State): void {
  const st = save.stats;
  st.flights += state.flights.filter((f) => f.result).length;
  st.onTime += state.onTime;
  st.late += state.late;
  st.diverted += state.diverted;
  st.bestStreak = Math.max(st.bestStreak, state.bestStreak);
  for (const [k, v] of Object.entries(state.tally)) st.tally[k] = (st.tally[k] ?? 0) + v;
}

function finish(state: State): void {
  if (!current) return;
  storeShift(null);
  music("menu");
  const { mode, shift } = current;
  const { relaxed } = current;
  record(state);

  if (mode === "endless" || mode === "endlessOwn") {
    // A small reward for playing live: hardly any pausing.
    const live = state.pausedFor < 3 * (state.wave + 1) && state.wave >= 2;
    const score = Math.round(state.score * (live ? 1.05 : 1));
    const key = mode === "endless" ? "std" : "own";
    const newBest = !relaxed && score > save.endless[key];
    if (newBest) save.endless[key] = score;
    save.stats.bestWave = Math.max(save.stats.bestWave, state.wave + 1);
    if (!relaxed) {
      if (mode === "endless") tokiScore(score);
      else tokiScore(score, "own");
    }
    tokiEvent("holding-full");
    award(state);
    showLater(state, endlessResultScreen({ state, score, live, newBest, best: save.endless[key], relaxed }, { retry: replay, map: hub }));
    return;
  }

  const out = outcome(state, shift);
  const passed = out.stars > 0;
  if (mode === "free") {
    award(state);
    const starSounds = () => {
      if (passed) for (let i = 0; i < out.stars; i++) setTimeout(() => sfx.star(i), 350 + i * 320);
    };
    showLater(state, resultScreen({ shift, state, out, earned: 0, newBest: false, bonusFirst: false, next: "", relaxed: false, free: true }, { next: hub, retry: replay, map: hub, shop: hub }), starSounds);
    return;
  }

  const bonusFirst = passed && out.bonus && !save.bonus[shift.id];
  const earned = passed ? Math.max(0, state.money) + (bonusFirst ? BONUS_MONEY : 0) : 0;
  const newBest = passed && !relaxed && state.score > (save.best[shift.id] ?? 0);
  const list = shiftsOf(shift.airport);
  const wasOpenNext = nextAirportOpen(shift.airport);
  if (passed) {
    const first = !save.stars[shift.id];
    save.stars[shift.id] = Math.max(save.stars[shift.id] ?? 0, out.stars);
    if (newBest) save.best[shift.id] = state.score;
    if (out.bonus) save.bonus[shift.id] = true;
    save.money += earned;
    save.stats.earned += earned;
    if (first) save.stats.shifts++;
    tokiEvent("shift-won");
    if (shift.id === "island-1" && first) tokiEvent("tutorial-done");
    if (first && shift.index === list.length - 1) tokiEvent(`${shift.airport}-done`);
    if (!wasOpenNext && nextAirportOpen(shift.airport)) tokiEvent(`${nextAirport(shift.airport)}-open`);
    // One list per airport: the sum of the best scores of its shifts.
    if (!relaxed) tokiScore(list.reduce((a, s) => a + (save.best[s.id] ?? 0), 0), shift.airport);
  } else tokiEvent(state.over === "lost" ? "holding-full" : "shift-failed");
  award(state);

  const nextShift = list[shift.index + 1];
  const nextAp = nextAirport(shift.airport);
  const next: "shift" | "airport" | "" = nextShift ? "shift" : nextAp && nextAirportOpen(shift.airport) ? "airport" : "";
  showLater(
    state,
    resultScreen(
      { shift, state, out, earned, newBest, bonusFirst, next, relaxed, free: false },
      {
        next: () => (nextShift ? brief(nextShift) : nextAp ? shifts(nextAp) : hub()),
        retry: replay,
        map: () => shifts(shift.airport),
        shop: () => shop(shift.airport, () => shifts(shift.airport)),
      },
    ),
    () => {
      if (passed) for (let i = 0; i < out.stars; i++) setTimeout(() => sfx.star(i), 350 + i * 320);
    },
  );
}

const nextAirport = (airport: string): string => AIRPORT_LIST[AIRPORT_LIST.findIndex((a) => a.id === airport) + 1]?.id ?? "";
const nextAirportOpen = (airport: string): boolean => {
  const n = nextAirport(airport);
  return !!n && airportOpen(save, n);
};

// Leaving the page or switching apps: pause and keep the shift. The time away counts as a pause.
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  // A co-op shift goes on for the others.
  if (!game || game.demo || game.coop || game.state.over) return;
  if (document.hidden) {
    hiddenAt = performance.now();
    game.paused = true;
    game.saveNow();
  } else if (hiddenAt) {
    game.addPause((performance.now() - hiddenAt) / 1000);
    hiddenAt = 0;
  }
});
window.addEventListener("pagehide", () => game?.saveNow());

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game?.frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Recording mode (?record=1): a scene that plays by itself, for promo videos. Its code is only
// loaded with that parameter, so normal players never get it.
if (new URLSearchParams(location.search).has("record")) void import("./record").then((m) => m.start(stage));
else {
  title();
  // A link to a co-op room (?room=CODE), or Toki asking to open one.
  const room = new URLSearchParams(location.search).get("room") ?? new URLSearchParams(location.search).get("join");
  const inToki = !!(window as unknown as { toki?: unknown }).toki && window.parent !== window;
  let joined = false;
  const joinRoom = () => {
    if (!room || joined) return;
    joined = true;
    openCoop(coopApp, room, inToki);
  };
  // In Toki an invite brings the friend straight into the room, under their Toki name: wait a
  // moment for Toki to say it. Elsewhere, ask for a name first if none is saved.
  if (room && inToki && !save.name) setTimeout(joinRoom, 1500);
  else joinRoom();
  tokiOnHost(() => hostForToki(coopApp));
  tokiOnName(() => {
    // The name is read from Toki whenever a room is opened or joined.
    if (room && !joined) joinRoom();
  });
}
