import "./style.css";
import { ACHIEVEMENTS, badgeText, newlyEarned } from "./achievements";
import { music, setSound, setVolumes, sfx, unlockAudio } from "./audio/sfx";
import { hostForToki, inRoom, openCoop, type App } from "./coopPlay";
import { Game, type GameOpts } from "./game";
import { dailyShift, endlessShift, freeShift, optionalJobs, today, type FreeSetup } from "./modes";
import { loadSave, loadShift, storeSave, storeShift, type Mode } from "./save";
import { AIRPORTS, AIRPORT_ORDER, FIRST_SIX, NEXT_AIRPORT } from "./sim/airport";
import { BONUS_MONEY, outcome } from "./sim/sim";
import { SHIFTS, SHIFT_BY_ID, shiftsOf } from "./sim/shifts";
import type { ShiftDef, State } from "./sim/types";
import { tokiAchievement, tokiEvent, tokiOnHost, tokiOnName, tokiScore } from "./toki";
import { T, setLang } from "./strings";
import {
  airportOpen,
  briefScreen,
  dailyScreen,
  dayOf,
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
import { beat } from "./pace";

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
  kick();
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
    toast(badgeText(a)[0], a.icon, T.badgeEarned);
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
    // The first steps of a new player, in the first shift.
    onMoment: (what) => {
      if (shift.id === "island-1" && !save.stars["island-1"]) tokiEvent(what === "gate" ? "first-gate" : "first-pushback");
    },
  });
}

/** An airport plays by itself behind the menus: the furthest one the player has opened. */
function demo(): void {
  music("menu");
  if (game?.demo && !game.state.over) return;
  const open = AIRPORT_ORDER.filter((id) => airportOpen(save, id));
  const list = shiftsOf(open[open.length - 1]);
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
  if (s.mode === "daily") return dailyShift(Number(s.state.shift.slice(6)) || today());
  return endlessShift(s.mode === "endlessOwn", s.state.airport, 1);
}

function title(): void {
  demo();
  const saved = loadShift();
  show(
    titleScreen(save, !!saved && !!shiftFromSave(saved), {
      // A new player goes straight to the first shift's briefing.
      play: () => (!save.stars["island-1"] && !save.stats.flights ? brief(shiftsOf("island")[0]) : hub()),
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
    hubScreen(save, dailyShift(today()), {
      back: title,
      airport: shifts,
      endless: () => endless("island"),
      free: () => free(freeDefault()),
      daily,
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

function daily(): void {
  demo();
  const shift = dailyShift(today());
  show(
    dailyScreen(shift, save, {
      back: hub,
      start: () => play(shift, "daily"),
    }),
  );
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
      lang: (l) => {
        // Every text is picked when the game starts: start it again in the new language.
        setLang(l);
        game?.saveNow();
        storeSave(save);
        location.reload();
      },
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
        else if (cur.mode === "daily") daily();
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
  else if (mode === "daily") play(dailyShift(today()), mode);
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
    award(state);
    showLater(state, endlessResultScreen({ state, score, live, newBest, best: save.endless[key], relaxed }, { retry: replay, map: hub }));
    return;
  }

  const out = outcome(state, shift);
  const passed = out.stars > 0;
  if (mode === "daily") {
    // The daily shift: its own high-score list on Toki (a new list every day), the pay as usual.
    const day = dayOf(shift);
    const sameDay = day === today();
    tokiEvent("daily-played");
    if (save.daily.day !== day) {
      save.daily = { day, best: 0, plays: 0, days: save.daily.days + 1 };
    }
    save.daily.plays++;
    const newBest = !relaxed && state.score > save.daily.best;
    if (newBest) save.daily.best = state.score;
    if (!relaxed && sameDay) tokiScore(state.score, "daily");
    const earned = passed ? Math.max(0, state.money) : 0;
    save.money += earned;
    save.stats.earned += earned;
    award(state);
    showLater(
      state,
      resultScreen({ shift, state, out, earned, newBest, bonusFirst: false, next: "", relaxed, free: false, daily: true }, { next: hub, retry: replay, map: hub, shop: () => shop(lastAirport(), hub) }),
      () => {
        if (passed) for (let i = 0; i < out.stars; i++) setTimeout(() => sfx.star(i), 350 + i * 320);
      },
    );
    return;
  }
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
  const openBefore = AIRPORT_ORDER.filter((id) => airportOpen(save, id));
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
    // Airports this shift's stars have just opened.
    for (const id of AIRPORT_ORDER) {
      if (openBefore.includes(id) || !airportOpen(save, id)) continue;
      tokiEvent(`${id}-open`);
      toast(T.opened(AIRPORTS[id].name), "🛫");
    }
    // One list per airport: the sum of the best scores of its shifts. The four airports of version 2 share one list.
    const own = FIRST_SIX.includes(shift.airport);
    const pool = own ? list : SHIFTS.filter((s) => !FIRST_SIX.includes(s.airport));
    if (!relaxed) tokiScore(pool.reduce((a, s) => a + (save.best[s.id] ?? 0), 0), own ? shift.airport : "frontier");
  } else tokiEvent("shift-failed");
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

const nextAirport = (airport: string): string => NEXT_AIRPORT[airport] ?? "";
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

// Phones and tablets: at most 60 frames a second in play, even on 120 Hz screens (saves battery
// and heat). Computers follow their screen. The game itself asks for fewer behind menus and while
// it stands still (Game.fps).
const TOUCH = matchMedia("(pointer: coarse)").matches;

let last = performance.now();
let nextAt = 0;
let raf = 0;
let timer = 0;
/** Ask for the next frame: from the screen, or a plain timer while the airport stands still. */
function schedule(): void {
  if (raf || timer || document.hidden) return;
  const fps = game ? game.fps(TOUCH) : 30;
  const frame = () => (raf = requestAnimationFrame((now) => ((raf = 0), loop(now))));
  if (fps <= 15) timer = window.setTimeout(() => ((timer = 0), loop(performance.now())), 1000 / fps);
  else if (fps <= 30) {
    // Calm frames: sleep until the next beat, then take the screen's next frame (timed by the
    // clock: a frame asked for between two screen ticks can carry the earlier tick's time).
    const calm = () => (raf = requestAnimationFrame(() => ((raf = 0), loop(performance.now()))));
    const wait = Math.ceil(nextAt - 3 - performance.now()); // timers count whole milliseconds
    if (wait > 1) timer = window.setTimeout(() => ((timer = 0), calm()), wait);
    else calm();
  } else frame();
}
/** The game wants frames sooner than the timer it is waiting on (it was woken, or a menu closed). */
function kick(): void {
  if (timer && game && game.fps(TOUCH) > 15) {
    clearTimeout(timer);
    timer = 0;
    schedule();
  }
}
function loop(now: number): void {
  try {
    if (document.hidden) return;
    const b = beat(now, nextAt, 1000 / (game ? game.fps(TOUCH) : 30));
    nextAt = b.nextAt;
    if (!b.take) return;
    // The shift runs on its own fixed steps, so fewer frames never change what happens in it.
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    game?.frame(dt);
    if (splash) hideSplash(true);
  } finally {
    schedule();
  }
}
schedule();
// Any touch, click or key brings a resting airport back to life at once.
for (const type of ["pointerdown", "pointermove", "wheel", "keydown"])
  window.addEventListener(
    type,
    () => {
      game?.wake();
      kick();
    },
    { capture: true, passive: true },
  );
// Back from another app or tab: frames again (none are taken while the page is hidden).
document.addEventListener("visibilitychange", schedule);

/** The logo shown by index.html while the game loads: it fades once the airport is drawn. */
let splash = document.getElementById("splash");
function hideSplash(fade: boolean): void {
  const s = splash;
  if (!s) return;
  splash = null;
  if (!fade) return s.remove();
  s.classList.add("gone");
  setTimeout(() => s.remove(), 400);
}

// Recording mode (?record=1): a scene that plays by itself, for promo videos. Its code is only
// loaded with that parameter, so normal players never get it.
if (new URLSearchParams(location.search).has("record")) {
  hideSplash(false);
  void import("./record").then((m) => m.start(stage));
} else {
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
