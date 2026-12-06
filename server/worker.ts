// Rooms for Pushback's co-op mode. One Durable Object per room code, up to four players.
//
// The server does not know the game's rules. One player is the host: their browser runs the
// shift and sends the state to the others, who send their orders back. The server keeps the
// list of players, says who the host is, hands the host role on when the host leaves or goes
// quiet, and passes messages along.
//
// Connect: wss://<worker>/ws/<CODE>?pid=<player id>&name=<name>[&create=1]
// Close codes: 4004 no such room, 4009 code already taken, 4010 room full, 4001 same player
// joined again from somewhere else, 4000 bad request.
//
// Client to server:
//   { t: "msg", to?: pid, d }   passed on as { t: "msg", from, d } (to one player, or to all others)
//   { t: "lobby", d }           host only: what the host has picked; kept and sent to everyone
//   { t: "claim" }              "the host has gone quiet": take over if the host sent nothing for a while
//   { t: "yield" }              host only: "I'm away" (the page was hidden): hand the host role on
//   { t: "ping", n }            answered with { t: "pong", n }
// Server to client:
//   { t: "welcome", you, host, players, lobby }
//   { t: "players", host, players }
//   { t: "lobby", d }

import { DurableObject } from "cloudflare:workers";

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
}

interface Member {
  pid: string;
  name: string;
  seat: number;
  joined: number;
}

const MAX = 4;
const CODE = /^[A-Z]{4}$/;
const PID = /^[A-Za-z0-9_-]{6,40}$/;
/** A host that has sent no game message for this long can be replaced (a little less than the players wait before asking). */
const QUIET_MS = 2500;
/** How long an empty room keeps its code, so a player whose connection dropped can come back. */
const KEEP_MS = 60_000;

const cors = { "Access-Control-Allow-Origin": "*" };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/health") return new Response("pushback rooms", { headers: cors });
    const m = url.pathname.match(/^\/ws\/([A-Za-z]+)$/);
    if (!m) return new Response("not found", { status: 404, headers: cors });
    const code = m[1].toUpperCase();
    if (!CODE.test(code)) return new Response("bad code", { status: 400, headers: cors });
    if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426, headers: cors });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};

const clean = (s: string) => s.replace(/[\u0000-\u001f<>&"']/g, "").replace(/\s+/g, " ").trim().slice(0, 16);

export class Room extends DurableObject<Env> {
  /** When the host last sent something (kept in memory only: after a sleep it starts fresh). */
  private hostSeen = Date.now();

  private members(): { ws: WebSocket; m: Member }[] {
    const out: { ws: WebSocket; m: Member }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) continue;
      const m = ws.deserializeAttachment() as Member | null;
      if (m) out.push({ ws, m });
    }
    return out.sort((a, b) => a.m.joined - b.m.joined);
  }

  private async host(): Promise<string> {
    return (await this.ctx.storage.get<string>("host")) ?? "";
  }

  private send(ws: WebSocket, msg: unknown): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // The socket is closing; its close event tidies up.
    }
  }

  private async broadcastPlayers(): Promise<void> {
    const list = this.members();
    const host = await this.host();
    const msg = JSON.stringify({ t: "players", host, players: list.map((x) => x.m) });
    for (const { ws } of list) {
      try {
        ws.send(msg);
      } catch {
        // See send().
      }
    }
  }

  /** Make sure the host is someone who is here: else the player who has been here longest. */
  private async fixHost(): Promise<void> {
    const list = this.members();
    const host = await this.host();
    if (list.some((x) => x.m.pid === host)) return;
    const next = list[0]?.m.pid ?? "";
    await this.ctx.storage.put("host", next);
    this.hostSeen = Date.now();
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pid = url.searchParams.get("pid") ?? "";
    const name = clean(url.searchParams.get("name") ?? "") || "Player";
    const create = url.searchParams.get("create") === "1";
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const refuse = (code: number, why: string) => {
      server.accept();
      server.close(code, why);
      return new Response(null, { status: 101, webSocket: client });
    };
    if (!PID.test(pid)) return refuse(4000, "bad player id");

    const others = this.members().filter((x) => x.m.pid !== pid);
    const keepUntil = (await this.ctx.storage.get<number>("keep")) ?? 0;
    const alive = others.length > 0 || Date.now() < keepUntil;
    const known = ((await this.ctx.storage.get<string[]>("pids")) ?? []).includes(pid);
    if (create && alive && !known) return refuse(4009, "taken");
    if (!create && !alive) return refuse(4004, "no room");
    if (others.length >= MAX) return refuse(4010, "full");
    if (create && !alive) {
      // A fresh room: forget whatever an older room with this code left behind.
      await this.ctx.storage.deleteAll();
    }

    // The same player again (a reload, or a second tab): the new connection replaces the old.
    let seat = -1;
    let joined = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const m = ws.deserializeAttachment() as Member | null;
      if (m?.pid !== pid) continue;
      seat = m.seat;
      joined = m.joined;
      ws.serializeAttachment(null);
      try {
        ws.close(4001, "replaced");
      } catch {
        // Already closed.
      }
    }
    if (seat < 0) {
      const taken = new Set(others.map((x) => x.m.seat));
      const seats = (await this.ctx.storage.get<Record<string, number>>("seats")) ?? {};
      // Coming back after a dropped connection: the old seat (and colour), if it is still free.
      seat = seats[pid] !== undefined && !taken.has(seats[pid]) ? seats[pid] : [0, 1, 2, 3].find((s) => !taken.has(s))!;
      seats[pid] = seat;
      await this.ctx.storage.put("seats", seats);
    }
    const pids = new Set((await this.ctx.storage.get<string[]>("pids")) ?? []);
    pids.add(pid);
    await this.ctx.storage.put("pids", [...pids].slice(-16));

    this.ctx.acceptWebSocket(server, [pid]);
    server.serializeAttachment({ pid, name, seat, joined } satisfies Member);
    await this.ctx.storage.delete("keep");
    await this.fixHost();
    const host = await this.host();
    const lobby = (await this.ctx.storage.get("lobby")) ?? null;
    this.send(server, { t: "welcome", you: pid, host, players: this.members().map((x) => x.m), lobby });
    await this.broadcastPlayers();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const me = ws.deserializeAttachment() as Member | null;
    // Cloudflare takes messages up to 1 MiB.
    if (!me || typeof raw !== "string" || raw.length > 1_000_000) return;
    let msg: { t?: string; to?: string; d?: unknown; n?: number };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const host = await this.host();
    if (msg.t === "ping") return this.send(ws, { t: "pong", n: msg.n });
    // Pings don't count: a host whose game stopped (a hidden tab) still pings.
    if (me.pid === host) this.hostSeen = Date.now();
    if (msg.t === "msg") {
      const out = JSON.stringify({ t: "msg", from: me.pid, d: msg.d });
      for (const { ws: other, m } of this.members()) {
        if (other === ws || (msg.to && m.pid !== msg.to)) continue;
        try {
          other.send(out);
        } catch {
          // See send().
        }
      }
      return;
    }
    if (msg.t === "lobby" && me.pid === host) {
      await this.ctx.storage.put("lobby", msg.d ?? null);
      const out = JSON.stringify({ t: "lobby", d: msg.d ?? null });
      for (const { ws: other } of this.members()) {
        if (other === ws) continue;
        try {
          other.send(out);
        } catch {
          // See send().
        }
      }
      return;
    }
    if (msg.t === "yield" && me.pid === host) {
      const next = this.members().find((x) => x.m.pid !== me.pid);
      if (!next) return;
      await this.ctx.storage.put("host", next.m.pid);
      this.hostSeen = Date.now();
      await this.broadcastPlayers();
      return;
    }
    if (msg.t === "claim" && me.pid !== host) {
      const hostHere = this.members().some((x) => x.m.pid === host);
      if (hostHere && Date.now() - this.hostSeen < QUIET_MS) return;
      await this.ctx.storage.put("host", me.pid);
      this.hostSeen = Date.now();
      await this.broadcastPlayers();
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.left(ws);
  }

  private async left(ws: WebSocket): Promise<void> {
    ws.serializeAttachment(null);
    try {
      ws.close(1000, "bye");
    } catch {
      // Already closed.
    }
    if (!this.members().length) {
      // Keep the code for a minute, then forget the room.
      await this.ctx.storage.put("keep", Date.now() + KEEP_MS);
      await this.ctx.storage.setAlarm(Date.now() + KEEP_MS + 1000);
      return;
    }
    await this.fixHost();
    await this.broadcastPlayers();
  }

  async alarm(): Promise<void> {
    if (this.members().length) return;
    const keep = (await this.ctx.storage.get<number>("keep")) ?? 0;
    if (Date.now() >= keep) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(keep + 1000);
  }
}
