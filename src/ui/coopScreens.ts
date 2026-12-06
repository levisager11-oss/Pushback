// Co-op menus: joining a room, the room itself, the menu during a co-op shift and the results.

import { COOP_AIRPORTS, HUB, MAX_PLAYERS, airportName, clampPlayers, coopShiftsOf, type CoopMode, type Pick, type Setup } from "../coop";
import { svg } from "../render/icons";
import type { Save } from "../save";
import { AIRPORTS, hubId } from "../sim/airport";
import type { Traffic } from "../sim/gen";
import type { Outcome } from "../sim/sim";
import type { Bonus, State } from "../sim/types";
import type { Player } from "../net/room";
import { SEAT_COLOR } from "../net/session";
import { T } from "../strings";
import { airportOpen } from "./screens";

const h = (html: string): HTMLElement => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => n.toLocaleString("en");
const on = (root: HTMLElement, sel: string, fn: () => void) => root.querySelector<HTMLElement>(sel)?.addEventListener("click", fn);
const stars = (n: number, cls = "") => `<span class="stars ${cls}">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}">${svg("star")}</i>`).join("")}</span>`;
const head = (title: string, sub = "", right = "") =>
  `<div class="phead"><button class="ibtn" data-a="back" aria-label="${T.back}">${svg("back")}</button><div class="ptitle">${sub ? `<small>${sub}</small>` : ""}<b>${title}</b></div>${right}</div>`;

/** Is this co-op shift open for this player (as host)? The first of each airport always is. */
export const coopShiftOpen = (save: Save, id: string): boolean => {
  const c = coopShiftsOf(id.replace(/^coop-(.+)-\d+$/, "$1"));
  const i = c.findIndex((s) => s.id === id);
  return i === 0 || (i > 0 && (save.coopStars[c[i - 1].id] ?? 0) >= 1);
};

export const coopAirportOpen = (save: Save, airport: string) => airport === HUB || airportOpen(save, airport);

// ----- Joining ------------------------------------------------------------------------------------

export interface EntryState {
  name: string;
  code: string;
  busy: boolean;
  err: string;
  /** The name comes from Toki: no need to ask. */
  fixedName: boolean;
}

export function coopEntryScreen(s: EntryState, go: { back: () => void; create: (name: string) => void; join: (code: string, name: string) => void }): HTMLElement {
  const el = h(`
    <div class="screen coop">
      <div class="panel">
        ${head(T.coop.title)}
        <p class="lead">${T.coop.intro}</p>
        ${
          s.fixedName
            ? ""
            : `<div class="field"><label for="cname">${T.coop.name}</label><input id="cname" class="tin" maxlength="16" autocomplete="nickname" placeholder="${T.coop.namePh}" value="${esc(s.name)}" /></div>`
        }
        <button class="btn primary big" data-a="create" ${s.busy ? "disabled" : ""}>${svg("team")}${s.busy ? T.coop.connecting : T.coop.create}</button>
        <div class="joinrow">
          <input class="tin code" maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="${T.coop.codePh}" aria-label="${T.coop.codePh}" value="${esc(s.code)}" />
          <button class="btn" data-a="join" ${s.busy ? "disabled" : ""}>${T.coop.join}</button>
        </div>
        <p class="note">${T.coop.joinNote}</p>
        ${s.err ? `<p class="err" role="alert">${s.err}</p>` : ""}
      </div>
    </div>`);
  const nameIn = el.querySelector<HTMLInputElement>("#cname");
  const codeIn = el.querySelector<HTMLInputElement>(".code")!;
  const name = () => (nameIn ? nameIn.value.trim() : s.name) || "Player";
  codeIn.addEventListener("input", () => (codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4)));
  codeIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") go.join(codeIn.value, name());
  });
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="create"]', () => go.create(name()));
  on(el, '[data-a="join"]', () => go.join(codeIn.value, name()));
  return el;
}

// ----- The room ------------------------------------------------------------------------------------

export interface LobbyView {
  code: string;
  me: string;
  host: string;
  players: Player[];
  pick: Pick;
  isHost: boolean;
  /** A shift is running (someone who just came back from the results waits for the next). */
  playing: boolean;
}

export function lobbyScreen(
  save: Save,
  v: LobbyView,
  go: { back: () => void; invite: () => void; pick: (p: Pick) => void; start: () => void },
): HTMLElement {
  const { pick, isHost } = v;
  const n = clampPlayers(v.players.length);
  const players = [0, 1, 2, 3]
    .slice(0, MAX_PLAYERS)
    .map((seat) => {
      const p = v.players.find((x) => x.seat === seat);
      if (!p) return `<div class="pl empty"><i class="dot"></i><span>—</span></div>`;
      return `<div class="pl"><i class="dot" style="background:${SEAT_COLOR[seat]}"></i><span>${esc(p.name)}${p.pid === v.me ? ` <small>(${T.coop.you})</small>` : ""}</span>${p.pid === v.host ? `<em>${T.coop.host}</em>` : ""}</div>`;
    })
    .join("");
  const chip = (on: boolean, attr: string, val: string, label: string) => `<button class="chip ${on ? "on" : ""}" data-${attr}="${val}" ${isHost ? "" : "disabled"}>${label}</button>`;
  const modes = (["endless", "shift", "free"] as CoopMode[]).map((m) => chip(pick.mode === m, "mode", m, T.coop.modes[m])).join("");
  const airports = (isHost ? COOP_AIRPORTS.filter((a) => coopAirportOpen(save, a)) : [pick.airport]).map((a) => chip(pick.airport === a, "ap", a, airportName(a))).join("");
  const gates = AIRPORTS[hubId(n)].gates.length;
  const apNote = pick.airport === HUB ? T.coop.hubNote(n, gates) : T.coop.campNote;
  let detail = "";
  if (pick.mode === "shift") {
    detail = `<div class="list">${coopShiftsOf(pick.airport)
      .map((c) => {
        const open = !isHost || coopShiftOpen(save, c.id);
        const s = save.coopStars[c.id] ?? 0;
        return `<button class="shift ${pick.shift === c.id ? "on" : ""} ${open ? "" : "locked"}" data-shift="${c.id}" ${isHost && open ? "" : "disabled"}>
          <span class="num">${open ? c.index + 1 : svg("lock")}</span>
          <span class="mid"><b>${c.name}</b><small>${open ? T.bonus(c.bonus) : T.coop.shiftLocked}</small></span>
          <span class="end">${stars(s)}</span>
        </button>`;
      })
      .join("")}</div>`;
  } else if (pick.mode === "free") {
    const f = pick.free;
    detail = `
      <div class="field"><label>${T.free.traffic}</label><div class="chips">${Object.entries(T.free.trafficOpt).map(([k, l]) => chip(f.traffic === k, "tr", k, l)).join("")}</div></div>
      <div class="field"><label>${T.free.length}</label><div class="chips">${Object.entries(T.free.lengthOpt).map(([k, l]) => chip(String(f.waves) === k, "len", k, l)).join("")}</div></div>
      <div class="field"><div class="chips">${chip(f.canLose, "lose", "1", `${svg(f.canLose ? "check" : "close")}${T.free.canLose}`)}</div></div>`;
  } else {
    const best = save.coopBest[pick.airport] ?? 0;
    if (best) detail = `<p class="note">${T.coop.teamBest}: <b>${num(best)}</b></p>`;
  }
  const starter = isHost
    ? `<button class="btn primary big" data-a="start" ${v.players.length < 2 ? "disabled" : ""}>${svg("play")}${v.players.length < 2 ? T.coop.waiting : T.coop.start}</button>`
    : `<p class="wait">${v.playing ? T.coop.connecting : T.coop.waitHost(esc(v.players.find((p) => p.pid === v.host)?.name ?? T.coop.host))}</p>`;
  const el = h(`
    <div class="screen coop lobby">
      <div class="panel">
        ${head(`<span class="roomcode">${v.code}</span>`, T.coop.room, `<button class="btn soft invite" data-a="invite">${svg("team")}${T.coop.invite}</button>`)}
        <div class="players">${players}</div>
        <div class="field"><label>${T.coop.modeTitle}</label><div class="chips">${modes}</div><p class="note">${T.coop.modeSub[pick.mode]}</p></div>
        <div class="field"><label>${T.coop.airport}</label><div class="chips">${airports}</div><p class="note">${apNote}</p></div>
        ${detail}
        ${starter}
      </div>
    </div>`);
  el.querySelector('[data-a="back"]')?.setAttribute("aria-label", T.coop.leave);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="invite"]', go.invite);
  on(el, '[data-a="start"]', go.start);
  if (!isHost) return el;
  const all = <T extends Element>(sel: string) => el.querySelectorAll<T & HTMLElement>(sel);
  all("[data-mode]").forEach((b) => b.addEventListener("click", () => go.pick({ ...pick, mode: b.dataset.mode as CoopMode })));
  all("[data-ap]").forEach((b) =>
    b.addEventListener("click", () => {
      const ap = b.dataset.ap!;
      // The first open shift that has no three stars yet.
      const list = coopShiftsOf(ap).filter((c) => coopShiftOpen(save, c.id));
      const next = list.find((c) => (save.coopStars[c.id] ?? 0) < 3) ?? list[list.length - 1];
      go.pick({ ...pick, airport: ap, shift: next.id, free: { ...pick.free, airport: ap } });
    }),
  );
  all("[data-shift]").forEach((b) => b.addEventListener("click", () => go.pick({ ...pick, shift: b.dataset.shift! })));
  all("[data-tr]").forEach((b) => b.addEventListener("click", () => go.pick({ ...pick, free: { ...pick.free, traffic: b.dataset.tr as Traffic } })));
  all("[data-len]").forEach((b) => b.addEventListener("click", () => go.pick({ ...pick, free: { ...pick.free, waves: Number(b.dataset.len) } })));
  on(el, "[data-lose]", () => go.pick({ ...pick, free: { ...pick.free, canLose: !pick.free.canLose } }));
  return el;
}

// ----- In a co-op shift ----------------------------------------------------------------------------

export function coopMenuScreen(save: Save, code: string, go: { resume: () => void; sound: () => void; settings: () => void; leave: () => void }): HTMLElement {
  const el = h(`
    <div class="screen menu">
      <div class="panel small">
        <h2>${T.menu}</h2>
        <p class="note">${T.coop.room} <b>${code}</b> · ${T.coop.menuNote}</p>
        <div class="col">
          <button class="btn primary" data-a="resume">${svg("play")}${T.resume}</button>
          <button class="btn" data-a="sound">${svg(save.sound ? "sound" : "mute")}${save.sound ? T.soundOn : T.soundOff}</button>
          <button class="btn" data-a="settings">${svg("tune")}${T.hub.settings}</button>
          <button class="btn ghost" data-a="leave">${T.coop.leave}</button>
        </div>
      </div>
    </div>`);
  on(el, '[data-a="resume"]', go.resume);
  on(el, '[data-a="sound"]', go.sound);
  on(el, '[data-a="settings"]', go.settings);
  on(el, '[data-a="leave"]', go.leave);
  return el;
}

export interface CoopResult {
  setup: Setup;
  state: State;
  /** Shifts and free play: stars and bonus. */
  out: Outcome | null;
  score: number;
  newBest: boolean;
  best: number;
  shiftName: string;
  bonus: Bonus | null;
  isHost: boolean;
}

export function coopResultScreen(r: CoopResult, go: { lobby: () => void; again: () => void }): HTMLElement {
  const { state, out, setup } = r;
  const endless = setup.mode === "endless";
  const passed = !!out && out.stars > 0;
  const title = endless ? T.result.endless : state.over === "lost" ? T.result.lost : passed ? T.result.won : T.result.failed;
  const over = `${T.coop.title} · ${airportName(setup.airport)} · ${r.shiftName} · ${T.coop.players(setup.players)}`;
  const stats = endless
    ? `<div class="stats">
        <div><b>${state.wave + 1}</b><span>${T.result.waves}</span></div>
        <div><b class="good">${state.onTime}</b><span>${T.result.onTime}</span></div>
        <div><b class="${state.late ? "warn" : ""}">${state.late}</b><span>${T.result.late}</span></div>
        <div><b>${state.bestStreak}</b><span>${T.result.streak}</span></div>
      </div>`
    : `<div class="stats">
        <div><b class="good">${state.onTime}<small>/${state.flights.length}</small></b><span>${T.result.onTime}</span></div>
        <div><b class="${state.late ? "warn" : ""}">${state.late}</b><span>${T.result.late}</span></div>
        <div><b class="${state.diverted ? "bad" : ""}">${state.diverted}</b><span>${T.result.diverted}</span></div>
        <div><b>${state.bestStreak}</b><span>${T.result.streak}</span></div>
      </div>`;
  const el = h(`
    <div class="screen result ${passed ? "won" : "lost"}">
      <div class="panel">
        <small class="over">${over}</small>
        <h2>${title}</h2>
        ${endless ? `<p class="why">${T.result.lostText}</p>` : passed ? stars(out!.stars, "big pop") : `<p class="why">${state.over === "lost" ? T.result.lostText : T.result.failedText}</p>`}
        ${stats}
        <div class="totals">
          <div><span>${T.result.score}</span><b>${num(r.score)}${r.newBest ? `<em>${T.result.newBest}</em>` : ""}</b></div>
          ${r.best ? `<div><span>${T.coop.teamBest}</span><b>${num(r.best)}</b></div>` : ""}
        </div>
        ${setup.mode === "shift" && out && r.bonus ? `<div class="goal bonus ${out.bonus ? "got" : ""}"><i>${svg(out.bonus ? "check" : "bolt")}</i><span>${T.bonus(r.bonus)}</span></div>` : ""}
        <div class="row">
          <button class="btn ${r.isHost ? "" : "primary"}" data-a="lobby">${svg("team")}${T.coop.backLobby}</button>
          ${r.isHost ? `<button class="btn primary" data-a="again">${svg("retry")}${T.coop.again}</button>` : ""}
        </div>
      </div>
    </div>`);
  on(el, '[data-a="lobby"]', go.lobby);
  on(el, '[data-a="again"]', go.again);
  return el;
}
