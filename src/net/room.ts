// The connection to a co-op room on the room server (server/worker.ts). It knows nothing about
// the game: it joins, keeps the list of players, passes messages and comes back after a dropped
// connection.

export const SERVER = (import.meta.env.VITE_ROOMS as string | undefined) ?? "wss://pushback-rooms.levisager.workers.dev";

export interface Player {
  pid: string;
  name: string;
  seat: number;
  joined: number;
}

export type RoomError = "noroom" | "taken" | "full" | "replaced" | "offline" | "bad";

/** Letters that can't be mistaken for each other or for digits. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);

/** This tab's player id: kept for the visit, so a reload rejoins as the same player. */
export function myPid(): string {
  const KEY = "pushback.pid";
  try {
    const old = sessionStorage.getItem(KEY);
    if (old) return old;
  } catch {
    // No storage: a new id each time.
  }
  const id = `p${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
  try {
    sessionStorage.setItem(KEY, id);
  } catch {
    // See above.
  }
  return id;
}

export interface RoomEvents {
  /** The player list or the host changed. */
  players(list: Player[], host: string): void;
  lobby(d: unknown): void;
  msg(from: string, d: unknown): void;
  /** Lost the connection and trying again (true), or back (false). */
  reconnecting(on: boolean): void;
  /** The room is gone for good. */
  closed(why: RoomError): void;
}

const CLOSE: Record<number, RoomError> = { 4004: "noroom", 4009: "taken", 4010: "full", 4001: "replaced", 4000: "bad" };

export class Room {
  readonly pid = myPid();
  code = "";
  players: Player[] = [];
  host = "";
  lobbyData: unknown = null;
  /** Round trip to the server in milliseconds. */
  rtt = 120;
  private ws: WebSocket | null = null;
  private name = "";
  private left = false;
  private tries = 0;
  private pingTimer = 0;
  private retryTimer = 0;
  private everJoined = false;
  /** When anything last came from the server: a connection that says nothing for long is dead. */
  private lastRecv = 0;
  ev: RoomEvents | null = null;

  get isHost(): boolean {
    return this.host === this.pid;
  }

  get me(): Player | undefined {
    return this.players.find((p) => p.pid === this.pid);
  }

  /** Open a new room with a fresh code (tries a few codes if one is taken). */
  async create(name: string): Promise<RoomError | ""> {
    for (let i = 0; i < 6; i++) {
      const err = await this.open(newCode(), name, true);
      if (err !== "taken") return err;
    }
    return "taken";
  }

  join(code: string, name: string): Promise<RoomError | ""> {
    return this.open(cleanCode(code), name, false);
  }

  private open(code: string, name: string, create: boolean): Promise<RoomError | ""> {
    this.code = code;
    this.name = name;
    this.left = false;
    return new Promise((resolve) => {
      let settled = false;
      const done = (r: RoomError | "") => {
        if (settled) return;
        settled = true;
        resolve(r);
      };
      this.connect(create, done);
      setTimeout(() => done("offline"), 9000);
    });
  }

  private connect(create: boolean, first?: (r: RoomError | "") => void): void {
    const url = `${SERVER}/ws/${this.code}?pid=${encodeURIComponent(this.pid)}&name=${encodeURIComponent(this.name)}${create ? "&create=1" : ""}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      first?.("offline");
      return;
    }
    this.ws = ws;
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      this.lastRecv = performance.now();
      let m: { t: string; [k: string]: unknown };
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (m.t === "welcome") {
        this.tries = 0;
        this.players = m.players as Player[];
        this.host = m.host as string;
        this.lobbyData = m.lobby ?? null;
        if (this.everJoined) this.ev?.reconnecting(false);
        this.everJoined = true;
        first?.("");
        first = undefined;
        this.ev?.players(this.players, this.host);
        if (this.lobbyData) this.ev?.lobby(this.lobbyData);
        this.startPing();
      } else if (m.t === "players") {
        this.players = m.players as Player[];
        this.host = m.host as string;
        this.ev?.players(this.players, this.host);
      } else if (m.t === "lobby") {
        this.lobbyData = m.d ?? null;
        this.ev?.lobby(this.lobbyData);
      } else if (m.t === "msg") {
        this.ev?.msg(m.from as string, m.d);
      } else if (m.t === "pong") {
        const sent = Number(m.n);
        if (sent) this.rtt = this.rtt * 0.7 + (performance.now() - sent) * 0.3;
      }
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      const why = CLOSE[e.code];
      if (first) {
        this.ws = null;
        clearInterval(this.pingTimer);
        first(why ?? "offline");
        return;
      }
      this.dropped(ws, why);
    };
  }

  /** The connection is gone (closed, or silent for too long): try again, unless the room is gone. */
  private dropped(ws: WebSocket, why?: RoomError): void {
    if (this.ws !== ws) return;
    this.ws = null;
    clearInterval(this.pingTimer);
    try {
      ws.close();
    } catch {
      // Already closed.
    }
    if (this.left) return;
    if (why === "replaced" || why === "noroom" || why === "full" || why === "bad") {
      this.left = true;
      this.ev?.closed(why);
      return;
    }
    // Dropped: try again for about half a minute.
    this.tries++;
    if (this.tries > 10) {
      this.left = true;
      this.ev?.closed("offline");
      return;
    }
    this.ev?.reconnecting(true);
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.connect(false), Math.min(4000, 400 * this.tries));
  }

  private startPing(): void {
    clearInterval(this.pingTimer);
    this.lastRecv = performance.now();
    this.pingTimer = window.setInterval(() => {
      this.raw({ t: "ping", n: performance.now() });
      this.checkAlive(8000);
    }, 2500);
  }

  /**
   * A phone that slept or changed networks can keep a dead connection that still looks open:
   * if nothing came for a while (pongs come every few seconds), start again.
   */
  checkAlive(ms = 5000): void {
    const ws = this.ws;
    if (ws && this.everJoined && ws.readyState === WebSocket.OPEN && performance.now() - this.lastRecv > ms) this.dropped(ws);
  }

  /** Hand the host role on (this player's page was hidden). */
  yieldHost(): void {
    if (this.isHost && this.players.length > 1) this.raw({ t: "yield" });
  }

  private raw(m: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  get online(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  /** To one player, or to everyone else. */
  send(d: unknown, to?: string): void {
    this.raw(to ? { t: "msg", to, d } : { t: "msg", d });
  }

  setLobby(d: unknown): void {
    this.lobbyData = d;
    this.raw({ t: "lobby", d });
  }

  /** Ask to take over as host (the server only agrees if the host has gone quiet). */
  claim(): void {
    this.raw({ t: "claim" });
  }

  leave(): void {
    this.left = true;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close(1000, "bye");
    } catch {
      // Already closed.
    }
  }
}
