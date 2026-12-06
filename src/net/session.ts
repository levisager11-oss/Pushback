// A co-op room while it plays: who leads, what is played, and keeping every player's airport
// the same.
//
// The host's game is the real one. It sends its whole state about once a second, and passes
// every order on to the others as it carries it out. The others run the same shift on their own
// screen in between (so it moves smoothly), carry out their own orders at once, send them to
// the host, and take over each state the host sends. If the host leaves or goes quiet, the room
// server names someone else, whose game just carries on.

import { cleanPick, cleanSetup, defaultPick, type Pick, type Setup } from "../coop";
import type { Cmd, Game, NetHooks } from "../game";
import type { Mark } from "../render/scene";
import type { State } from "../sim/types";
import { T } from "../strings";
import { Room, type Player, type RoomError } from "./room";
import { canUnzip, packText, serialize, unpack, type Packed } from "./wire";

/** Seat colours: the ring round a teammate's plane and their dot in the room. */
export const SEAT_COLOR = ["#ff6b4a", "#3b8cff", "#a259ff", "#1fb57a"];

/** What the host keeps on the room server for everyone (and for players who join later). */
export interface Lobby {
  pick: Pick;
  playing: boolean;
  run: number;
}

export interface SessionUI {
  /** The players or the host's pick changed. */
  changed(): void;
  /** A shift starts (or is joined in the middle): build it and show it. */
  begin(setup: Setup, state: State | null, hooks: NetHooks): Game;
  /** The shift is over: show how it went. */
  over(setup: Setup, state: State): void;
  note(text: string): void;
  reconnecting(on: boolean): void;
  /** Out of the room for good. */
  closed(why: RoomError): void;
}

type Msg =
  | { k: "hello"; z: boolean }
  | { k: "start"; setup: Setup; s: Packed; paused: boolean; by: string }
  | { k: "snap"; run: number; s: Packed; paused: boolean; by: string }
  | { k: "cmd"; run: number; c: Cmd; by?: string; n?: number }
  | { k: "nack"; run: number; n: number }
  | { k: "sel"; id: number }
  | { k: "end"; run: number; s: Packed };

const SNAP_MS = 1000;
/** No word from the host for this long during a shift: ask to take over. */
const QUIET_MS = 3000;

export class Session {
  readonly room = new Room();
  game: Game | null = null;
  setup: Setup | null = null;
  private wasHost = false;
  private known = new Map<string, string>();
  /** Teammates' picked planes. */
  private sels = new Map<string, number>();
  private lastSel = -2;
  /** Players whose browser can't read packed states. */
  private plain = new Set<string>();
  /** Who paused (a player id), as the host saw it. */
  private pauser = "";
  /** This player's orders the host hasn't confirmed yet: done again on top of each new state. */
  private pending: { n: number; c: Cmd; at: number }[] = [];
  private seq = 0;
  private lastHost = 0;
  private lastClaim = 0;
  private sinceSnap = 0;
  private timer = 0;
  private out: Promise<void> = Promise.resolve();
  private inbox: Promise<void> = Promise.resolve();
  private helloDue = true;
  private hostPid = "";
  /** The run whose end this player has seen. */
  private endedRun = 0;
  /** Since when the host's room says the shift is over while this game still runs. */
  private overSince = 0;
  /** Left the room: whatever is still on its way is ignored. */
  private dead = false;
  private onVis = () => {
    if (this.dead) return;
    if (document.hidden) {
      // A hidden page stops the game: let someone else lead while this player is away.
      if (this.isHost && this.game && !this.game.state.over) this.room.yieldHost();
    } else this.room.checkAlive();
  };

  constructor(private ui: SessionUI) {
    this.room.ev = {
      players: (list, host) => !this.dead && this.onPlayers(list, host),
      lobby: () => !this.dead && this.ui.changed(),
      msg: (from, d) => {
        this.inbox = this.inbox.then(() => this.onMsg(from, d as Msg)).catch(() => undefined);
      },
      reconnecting: (on) => {
        if (this.dead) return;
        if (on) this.helloDue = true;
        this.ui.reconnecting(on);
      },
      closed: (why) => !this.dead && this.ui.closed(why),
    };
    this.timer = window.setInterval(() => this.tick(), 250);
    document.addEventListener("visibilitychange", this.onVis);
  }

  // ----- The room ------------------------------------------------------------------------------

  get lobby(): Lobby {
    const l = this.room.lobbyData as Partial<Lobby> | null;
    if (!l || typeof l !== "object") return { pick: defaultPick(), playing: false, run: 0 };
    return { pick: cleanPick(l.pick), playing: l.playing === true, run: typeof l.run === "number" ? l.run : 0 };
  }

  get isHost(): boolean {
    return this.room.isHost;
  }

  nameOf(pid: string): string {
    return this.room.players.find((p) => p.pid === pid)?.name ?? this.known.get(pid) ?? "";
  }

  async create(name: string): Promise<RoomError | ""> {
    const err = await this.room.create(name);
    if (!err) this.room.setLobby({ pick: defaultPick(), playing: false, run: 0 } satisfies Lobby);
    return err;
  }

  join(code: string, name: string): Promise<RoomError | ""> {
    return this.room.join(code, name);
  }

  /** The host picks what to play next. */
  setPick(pick: Pick): void {
    if (!this.isHost) return;
    this.room.setLobby({ ...this.lobby, pick } satisfies Lobby);
    this.ui.changed();
  }

  leave(): void {
    this.dead = true;
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.onVis);
    this.room.leave();
    this.game = null;
  }

  /** Back from the results (the game is gone). */
  dropGame(): void {
    this.game = null;
    this.pending = [];
  }

  private onPlayers(list: Player[], host: string): void {
    const me = this.room.pid;
    // The first list is everyone already here: nobody "joined".
    const first = this.known.size === 0;
    for (const p of list) {
      if (!this.known.has(p.pid) && !first && p.pid !== me) this.ui.note(T.coop.joined(p.name));
      this.known.set(p.pid, p.name);
    }
    for (const [pid, name] of this.known) {
      if (!list.some((p) => p.pid === pid)) {
        this.ui.note(T.coop.left(name));
        this.known.delete(pid);
        this.sels.delete(pid);
        this.plain.delete(pid);
      }
    }
    const isHost = host === me;
    if (isHost !== this.wasHost) {
      if (isHost && this.game) {
        // The host left or went quiet: this game is the real one now.
        this.game.setFollower(false);
        this.pending = [];
        this.ui.note(T.coop.nowHost);
        this.sendSnap();
      } else if (!isHost && this.game) this.game.setFollower(true);
      this.wasHost = isHost;
    }
    this.lastHost = performance.now();
    const newHost = host !== this.hostPid;
    this.hostPid = host;
    if (!isHost && (this.helloDue || newHost)) {
      // Say hello to each new host: it learns whether this browser reads packed states, and
      // sends the running shift if this player just came (back).
      this.helloDue = false;
      this.post({ k: "hello", z: canUnzip }, host);
      // Orders the old host may never have seen go to the new one.
      if (newHost && this.setup) for (const p of this.pending) this.post({ k: "cmd", run: this.setup.run, c: p.c, n: p.n }, host);
    }
    this.updateMarks();
    this.ui.changed();
  }

  // ----- Starting and ending -----------------------------------------------------------------------

  /** The host starts the picked shift for everyone in the room. */
  start(): void {
    if (!this.isHost || this.room.players.length < 2) return;
    const lobby = this.lobby;
    const setup: Setup = { ...lobby.pick, players: this.room.players.length, seed: (Math.random() * 1e9) | 0, run: lobby.run + 1 };
    this.room.setLobby({ ...lobby, playing: true, run: setup.run } satisfies Lobby);
    this.begin(setup, null);
    this.sendStart();
  }

  private begin(setup: Setup, state: State | null): void {
    this.setup = setup;
    this.overSince = 0;
    this.pending = [];
    this.pauser = "";
    this.lastSel = -2;
    this.lastHost = performance.now();
    this.game = this.ui.begin(setup, state, this.hooks());
    this.game.setFollower(!this.isHost);
    this.updateMarks();
  }

  /** The game says the shift is over (the host's own game, or the host's word for the others). */
  finished(state: State): void {
    const setup = this.setup;
    if (!setup || this.endedRun === setup.run) return;
    this.endedRun = setup.run;
    if (this.isHost) {
      this.room.setLobby({ ...this.lobby, playing: false } satisfies Lobby);
      this.sendEnd(state);
    }
    this.ui.over(setup, state);
  }

  private hooks(): NetHooks {
    return { local: (c) => this.local(c), selected: () => this.sendSel() };
  }

  // ----- Orders -------------------------------------------------------------------------------------

  /** This player did something. */
  private local(c: Cmd): void {
    const g = this.game;
    const setup = this.setup;
    if (!g || !setup) return;
    if (this.isHost) {
      if (!g.apply(c, true)) return;
      if (c.a === "pause") this.pauser = c.on ? this.room.pid : "";
      this.post({ k: "cmd", run: setup.run, c, by: this.room.pid });
      if (c.a === "card") this.sendSnap();
      return;
    }
    // The bonus cards wait for the host: two players could pick at once.
    if (c.a !== "card" && !g.apply(c, true)) return;
    const n = ++this.seq;
    this.pending.push({ n, c, at: performance.now() });
    this.post({ k: "cmd", run: setup.run, c, n }, this.room.host);
  }

  private async onMsg(from: string, m: Msg): Promise<void> {
    if (this.dead || !m || typeof m !== "object") return;
    const host = this.room.host;
    if (from === host) this.lastHost = performance.now();
    if (m.k === "sel") {
      if (typeof m.id === "number") this.sels.set(from, m.id);
      this.updateMarks();
      return;
    }
    if (m.k === "hello") {
      if (!m.z) this.plain.add(from);
      else this.plain.delete(from);
      // Joining in the middle of a shift: send it (or how it ended, if that message was missed).
      if (this.isHost && this.game && this.setup) {
        if (this.game.state.over) this.sendEnd(this.game.state, from);
        else this.sendStart(from);
      }
      return;
    }
    if (this.isHost) {
      if (m.k !== "cmd" || !this.game || !this.setup || m.run !== this.setup.run) return;
      const ok = this.game.apply(m.c, false, this.nameOf(from));
      if (ok) {
        if (m.c.a === "pause") this.pauser = m.c.on ? from : "";
        this.post({ k: "cmd", run: m.run, c: m.c, by: from, n: m.n });
        if (m.c.a === "card") this.sendSnap();
      } else if (typeof m.n === "number") {
        this.post({ k: "nack", run: m.run, n: m.n }, from);
        this.sendSnap(from);
      }
      return;
    }
    if (from !== host) return;
    // Unpacking takes a moment: by then this player may have left or become the host.
    const still = () => !this.dead && !this.isHost && from === this.room.host;
    if (m.k === "start") {
      const setup = cleanSetup(m.setup);
      const state = setup && (await unpack<State>(m.s));
      if (!setup || !state || !still()) return;
      if (!this.game || !this.setup || this.setup.run !== setup.run) {
        if (this.endedRun === setup.run) return;
        try {
          this.begin(setup, state);
        } catch {
          return;
        }
      }
      this.adopt(state, !!m.paused, String(m.by ?? ""));
      return;
    }
    if (!this.game || !this.setup || m.run !== this.setup.run) return;
    if (m.k === "snap") {
      const state = await unpack<State>(m.s);
      if (state && still() && this.game && this.setup?.run === m.run) this.adopt(state, !!m.paused, String(m.by ?? ""));
    } else if (m.k === "cmd") {
      if (m.by === this.room.pid) this.pending = this.pending.filter((p) => p.n !== m.n);
      else this.game.apply(m.c, false, this.nameOf(m.by ?? ""));
    } else if (m.k === "nack") {
      this.pending = this.pending.filter((p) => p.n !== m.n);
    } else if (m.k === "end") {
      const state = await unpack<State>(m.s);
      if (state && !this.dead && this.game && this.setup?.run === m.run) this.game.end(state);
    }
  }

  /** Take over the host's state, catch up the time it took to get here, and redo this player's unconfirmed orders. */
  private adopt(state: State, paused: boolean, by: string): void {
    const g = this.game;
    if (!g) return;
    g.adopt(state, paused, by === this.room.pid ? "" : this.nameOf(by));
    // The state left the host about one round trip ago (host to server, server to here).
    g.advance(Math.min(0.5, this.room.rtt / 1000));
    const now = performance.now();
    this.pending = this.pending.filter((p) => now - p.at < 4000);
    for (const p of this.pending) if (p.c.a !== "card") g.apply(p.c, false, "", true);
  }

  // ----- Sending ------------------------------------------------------------------------------------

  /** Messages go out in order, even those that take a moment to pack. */
  private queue(make: () => Promise<Msg> | Msg, to?: string): Promise<void> {
    this.out = this.out
      .then(async () => this.room.send(await make(), to))
      .catch(() => undefined);
    return this.out;
  }

  private post(m: Msg, to?: string): void {
    void this.queue(() => m, to);
  }

  /** The state as it is now (packing it can take a moment; orders carried out meanwhile are sent after it). */
  private packNow(state: State, to?: string): Promise<Packed> {
    const zip = to ? !this.plain.has(to) : this.plain.size === 0;
    return packText(serialize(state), zip);
  }

  private sendStart(to?: string): void {
    const g = this.game;
    const setup = this.setup;
    if (!g || !setup) return;
    const s = this.packNow(g.state, to);
    const paused = g.paused;
    const by = this.pauser;
    void this.queue(async () => ({ k: "start", setup, s: await s, paused, by }) satisfies Msg, to);
  }

  private sendSnap(to?: string): void {
    const g = this.game;
    const setup = this.setup;
    if (!g || !setup || g.state.over) return;
    this.sinceSnap = 0;
    const s = this.packNow(g.state, to);
    const paused = g.paused;
    const by = g.paused ? this.pauser : "";
    void this.queue(async () => ({ k: "snap", run: setup.run, s: await s, paused, by }) satisfies Msg, to);
  }

  private sendEnd(state: State, to?: string): void {
    const setup = this.setup;
    if (!setup) return;
    const s = this.packNow(state, to);
    void this.queue(async () => ({ k: "end", run: setup.run, s: await s }) satisfies Msg, to);
  }

  private sendSel(): void {
    const id = this.game?.sel ?? -1;
    if (id === this.lastSel) return;
    this.lastSel = id;
    this.post({ k: "sel", id });
  }

  private tick(): void {
    const g = this.game;
    if (!g || this.dead) return;
    const now = performance.now();
    if (!this.isHost && this.setup && this.endedRun !== this.setup.run) {
      // The host's word that the shift ended went missing: the room says it is over, so end it here.
      const l = this.lobby;
      const over = l.run === this.setup.run && !l.playing;
      if (!over) this.overSince = 0;
      else if (!this.overSince) this.overSince = now;
      else if (now - this.overSince > 4000) return g.end(g.state);
    }
    if (g.state.over) return;
    this.sendSel();
    if (this.isHost) {
      // A hidden page's game stands still: send nothing, so the others take over.
      if (document.hidden) return;
      this.sinceSnap += 250;
      if (this.sinceSnap >= SNAP_MS && this.room.players.length > 1) this.sendSnap();
      return;
    }
    if (this.room.online && now - this.lastHost > QUIET_MS && now - this.lastClaim > QUIET_MS) {
      this.lastClaim = now;
      this.room.claim();
    }
  }

  private updateMarks(): void {
    if (!this.game) return;
    const marks: Mark[] = [];
    for (const [pid, id] of this.sels) {
      const p = this.room.players.find((x) => x.pid === pid);
      if (!p || id < 0 || pid === this.room.pid) continue;
      marks.push({ id, color: SEAT_COLOR[p.seat % 4], initial: (p.name.trim()[0] ?? "?").toUpperCase() });
    }
    this.game.marks = marks;
  }
}
