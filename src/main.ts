import "./style.css";
import { setSound, sfx, unlockAudio } from "./audio/sfx";
import { Game } from "./game";
import { loadSave, loadShift, storeSave, storeShift } from "./save";
import { BONUS_MONEY, outcome } from "./sim/sim";
import { SHIFT_BY_ID, shiftsOf } from "./sim/shifts";
import type { ShiftDef, State } from "./sim/types";
import { tokiEvent, tokiScore } from "./toki";
import { briefScreen, mapScreen, menuScreen, resultScreen, titleScreen } from "./ui/screens";

const app = document.getElementById("app")!;
const stage = document.createElement("div");
stage.className = "stage";
const overlay = document.createElement("div");
overlay.className = "overlay";
app.append(stage, overlay);

const save = loadSave();
setSound(save.sound);
let game: Game | null = null;

window.addEventListener("pointerdown", unlockAudio, { capture: true });
window.addEventListener("keydown", unlockAudio, { capture: true });
// No page zoom or text selection by accident while playing.
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest(".btn,.ibtn,.shift")) sfx.tap();
});

function show(screen: HTMLElement | null): void {
  overlay.replaceChildren(...(screen ? [screen] : []));
  overlay.classList.toggle("open", !!screen);
  if (game) game.covered = !!screen;
}

function startGame(shift: ShiftDef, opts: { demo?: boolean; resume?: State } = {}): void {
  game?.destroy();
  game = new Game(stage, {
    shift,
    demo: opts.demo,
    resume: opts.resume,
    seen: save.seen,
    onSeen: () => storeSave(save),
    onMenu: openMenu,
    onOver: (state) => finish(shift, state),
    onSave: (state) => storeShift({ state }),
  });
}

/** The airport plays by itself behind the menus. */
function demo(): void {
  if (game && game.el.classList.contains("demo") && !game.state.over) return;
  startGame(SHIFT_BY_ID["island-6"], { demo: true });
}

function toggleSound(then: () => void): void {
  save.sound = !save.sound;
  setSound(save.sound);
  storeSave(save);
  then();
}

function title(): void {
  demo();
  const saved = loadShift();
  show(
    titleScreen(save, !!saved && !!SHIFT_BY_ID[saved.state.shift], {
      play: map,
      resume: () => {
        const s = loadShift();
        if (s && SHIFT_BY_ID[s.state.shift]) play(SHIFT_BY_ID[s.state.shift], s.state);
        else map();
      },
      sound: () => toggleSound(title),
    }),
  );
}

function map(): void {
  demo();
  show(mapScreen(save, { back: title, shift: brief }));
}

function brief(shift: ShiftDef): void {
  demo();
  show(briefScreen(shift, save, { back: map, start: () => play(shift) }));
}

function play(shift: ShiftDef, resume?: State): void {
  if (!resume) storeShift(null);
  startGame(shift, { resume });
  show(null);
  if (resume && game) game.paused = true;
  if (!resume) tokiEvent(`start-${shift.id}`);
}

function openMenu(): void {
  if (!game || game.state.over) return;
  const g = game;
  g.saveNow();
  show(
    menuScreen(save, {
      resume: () => show(null),
      restart: () => play(g.shift),
      quit: () => {
        storeShift(null);
        map();
      },
      sound: () => toggleSound(openMenu),
    }),
  );
}

function finish(shift: ShiftDef, state: State): void {
  storeShift(null);
  const out = outcome(state, shift);
  const passed = out.stars > 0;
  const bonusFirst = passed && out.bonus && !save.bonus[shift.id];
  const earned = passed ? Math.max(0, state.money) + (bonusFirst ? BONUS_MONEY : 0) : 0;
  const newBest = passed && state.score > (save.best[shift.id] ?? 0);
  if (passed) {
    save.stars[shift.id] = Math.max(save.stars[shift.id] ?? 0, out.stars);
    if (newBest) save.best[shift.id] = state.score;
    if (out.bonus) save.bonus[shift.id] = true;
    save.money += earned;
    storeSave(save);
    tokiEvent(`won-${shift.id}`);
    // One list per airport: the sum of the best scores of its shifts.
    tokiScore(shiftsOf(shift.airport).reduce((a, s) => a + (save.best[s.id] ?? 0), 0), shift.airport);
  } else tokiEvent(state.over === "lost" ? "holding-full" : "shift-failed");
  const list = shiftsOf(shift.airport);
  const next = list[shift.index + 1];
  show(
    resultScreen(
      { shift, state, out, earned, newBest, bonusFirst, hasNext: !!next },
      { next: () => (next ? brief(next) : map()), retry: () => play(shift), map },
    ),
  );
  if (passed) for (let i = 0; i < out.stars; i++) setTimeout(() => sfx.star(i), 350 + i * 320);
}

// Leaving the page or switching apps: pause and keep the shift.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && game && !game.el.classList.contains("demo") && !game.state.over) {
    game.paused = true;
    game.saveNow();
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

title();
