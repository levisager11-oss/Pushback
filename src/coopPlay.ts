// Co-op from the player's side: joining a room, the room screen, playing and the results.

import { music, sfx } from "./audio/sfx";
import { COOP_BY_ID, HUB, coopSimOpts, gameMode, shiftFor, type Pick, type Setup } from "./coop";
import { Game, type GameOpts } from "./game";
import { cleanCode, type RoomError } from "./net/room";
import { Session } from "./net/session";
import type { Save } from "./save";
import { outcome } from "./sim/sim";
import type { State } from "./sim/types";
import { T, nameOf } from "./strings";
import { tokiEvent, tokiName, tokiRoom, tokiScore } from "./toki";
import { coopEntryScreen, coopMenuScreen, coopResultScreen, lobbyScreen, type EntryState } from "./ui/coopScreens";

/** What the rest of the app lends co-op. */
export interface App {
  save: Save;
  store(): void;
  show(screen: HTMLElement | null): void;
  /** Put a co-op game on the stage (replacing whatever plays there). */
  play(opts: GameOpts): Game;
  /** Back to the menus, with the demo behind them. */
  menus(): void;
  hub(): void;
  settings(back: () => void): void;
  toggleSound(then: () => void): void;
  toast(text: string): void;
  /** Lifetime stats and badges after a shift. */
  record(state: State): void;
  netWarn(on: boolean): void;
}

let app: App;
let session: Session | null = null;
/** What is on screen: the room, the game, its menu or the results. */
let where: "entry" | "lobby" | "game" | "menu" | "result" = "entry";
let entry: EntryState = { name: "", code: "", busy: false, err: "", fixedName: false };

const myName = () => tokiName() || app.save.name || "Player";

/**
 * Open the co-op screens; with a code, join that room straight away (`now`: even without a name,
 * for a Toki invite, which should take the friend right into the room).
 */
export function openCoop(a: App, code = "", now = false): void {
  app = a;
  if (session) return lobby();
  entry = { name: myName() === "Player" && !app.save.name ? "" : myName(), code: cleanCode(code), busy: false, err: "", fixedName: !!tokiName() };
  showEntry();
  // A link with a room code: join at once if the name is known, else ask for it first.
  if (code && cleanCode(code).length === 4 && (now || tokiName() || app.save.name)) void join(code, myName());
}

/** Toki's "invite friends" before a room is open: open one. */
export function hostForToki(a: App): void {
  app = a;
  if (session) return;
  entry = { name: myName(), code: "", busy: false, err: "", fixedName: !!tokiName() };
  void create(myName());
}

export const inRoom = () => !!session;

function showEntry(): void {
  where = "entry";
  app.menus();
  app.show(
    coopEntryScreen(entry, {
      back: () => app.hub(),
      create: (name) => void create(name),
      join: (code, name) => void join(code, name),
    }),
  );
}

function keepName(name: string): void {
  if (tokiName() || !name.trim() || name === app.save.name) return;
  app.save.name = name.trim().slice(0, 16);
  app.store();
}

async function create(name: string): Promise<void> {
  keepName(name);
  entry = { ...entry, name, busy: true, err: "" };
  showEntry();
  const s = newSession();
  const err = await s.create(name);
  done(s, err);
}

async function join(code: string, name: string): Promise<void> {
  keepName(name);
  const c = cleanCode(code);
  if (c.length !== 4) {
    entry = { ...entry, name, code: c, err: T.coop.err.code };
    return showEntry();
  }
  entry = { ...entry, name, code: c, busy: true, err: "" };
  showEntry();
  const s = newSession();
  const err = await s.join(c, name);
  done(s, err);
}

function done(s: Session, err: RoomError | ""): void {
  if (err) {
    s.leave();
    if (session === s) session = null;
    entry = { ...entry, busy: false, err: T.coop.err[err] ?? T.coop.err.bad };
    return showEntry();
  }
  entry = { ...entry, busy: false, err: "" };
  tokiRoom(s.room.code);
  tokiEvent("coop-room");
  // Joined a room that is playing: the host sends the shift, and it starts by itself (it may already have).
  if (!s.game) lobby();
}

function newSession(): Session {
  session?.leave();
  const s: Session = new Session({
    changed: () => {
      if (session === s && where === "lobby") lobby();
    },
    begin: (setup, state, hooks) => begin(s, setup, state, hooks),
    over: (setup, state) => over(s, setup, state),
    note: (text) => app.toast(text),
    reconnecting: (on) => app.netWarn(on),
    closed: (why) => {
      if (session !== s) return;
      leave();
      entry = { ...entry, err: T.coop.err[why] ?? T.coop.err.offline };
      showEntry();
    },
  });
  session = s;
  return s;
}

function leave(): void {
  session?.leave();
  session = null;
  tokiRoom(null);
  app.netWarn(false);
}

function lobby(): void {
  const s = session;
  if (!s) return showEntry();
  where = "lobby";
  if (s.game) {
    s.dropGame();
    app.menus();
  }
  const l = s.lobby;
  app.show(
    lobbyScreen(
      app.save,
      { code: s.room.code, me: s.room.pid, host: s.room.host, players: s.room.players, pick: l.pick, isHost: s.isHost, playing: l.playing },
      {
        back: () => {
          leave();
          app.hub();
        },
        invite: () => invite(s.room.code),
        pick: (p: Pick) => s.setPick(p),
        start: () => s.start(),
      },
    ),
  );
}

async function invite(code: string): Promise<void> {
  const url = `${location.origin}${location.pathname}?room=${code}`;
  const text = `${T.title}: ${T.coop.room} ${code}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: T.title, text, url });
      return;
    }
  } catch {
    // Cancelled: fall back to copying.
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    app.toast(T.coop.copied);
  } catch {
    app.toast(`${T.coop.room} ${code}`);
  }
}

function begin(s: Session, setup: Setup, state: State | null, hooks: GameOpts["net"]): Game {
  where = "game";
  app.netWarn(false);
  const shift = shiftFor(setup);
  const game = app.play({
    shift,
    mode: gameMode(setup),
    sim: coopSimOpts(setup.players),
    resume: state ?? undefined,
    speed: 1,
    lefty: app.save.set.lefty,
    subs: app.save.set.subs,
    seen: app.save.seen,
    onSeen: () => app.store(),
    onMenu: () => menu(s),
    onOver: (st) => s.finished(st),
    onSave: () => undefined,
    net: hooks,
  });
  app.show(null);
  music("calm");
  tokiEvent("coop-start");
  return game;
}

function menu(s: Session): void {
  if (!s.game || s.game.state.over) return;
  where = "menu";
  const back = () => menu(s);
  app.show(
    coopMenuScreen(app.save, s.room.code, {
      resume: () => {
        where = "game";
        app.show(null);
      },
      sound: () => app.toggleSound(back),
      settings: () => app.settings(back),
      leave: () => {
        leave();
        app.hub();
      },
    }),
  );
}

/** The shift is over: keep the stars and the team's best, then show how it went. */
function over(s: Session, setup: Setup, state: State): void {
  const shift = shiftFor(setup);
  const save = app.save;
  music("menu");
  let out = null;
  let newBest = false;
  let best = 0;
  if (setup.mode === "endless") {
    const key = setup.airport;
    newBest = state.score > (save.coopBest[key] ?? 0);
    if (newBest) save.coopBest[key] = state.score;
    best = save.coopBest[key];
    // The team list on Toki is Meridian's.
    if (setup.airport === HUB) tokiScore(state.score, "coop");
  } else {
    out = outcome(state, shift);
    if (setup.mode === "shift" && COOP_BY_ID[setup.shift] && out.stars > 0) {
      save.coopStars[setup.shift] = Math.max(save.coopStars[setup.shift] ?? 0, out.stars);
      // (Co-op shifts won are not counted on their own: "coop-start" covers co-op.)
    }
  }
  // Lifetime numbers and badges, once the stars are in.
  app.record(state);
  const screen = coopResultScreen(
    { setup, state, out, score: state.score, newBest, best, shiftName: nameOf(shift.name), bonus: setup.mode === "shift" ? shift.bonus : null, isHost: s.isHost },
    {
      lobby: () => lobby(),
      again: () => {
        if (session !== s || !s.isHost) return;
        s.start();
      },
    },
  );
  const g = s.game;
  setTimeout(
    () => {
      if (session !== s || s.game !== g || where === "lobby") return;
      where = "result";
      app.show(screen);
      if (out && out.stars > 0) for (let i = 0; i < out.stars; i++) setTimeout(() => sfx.star(i), 350 + i * 320);
    },
    state.over === "lost" ? 1400 : 700,
  );
}
