// The play screen around the airport: top bar, flight cards and the buttons for the selected plane.

import { JOB_COLOR, svg, type IconName } from "../render/icons";
import { AIRPORTS } from "../sim/airport";
import { AIRLINES, canAssign, jobBlock, multiplier, queuePlace, serviceDone } from "../sim/sim";
import type { Flight, JobType, State } from "../sim/types";
import { T } from "../strings";

export interface HudHost {
  state: State;
  sel: number;
  paused: boolean;
  select(id: number): void;
  assign(gate: number): void;
  job(type: JobType): void;
  togglePause(): void;
  openMenu(): void;
}

const el = (tag: string, cls = "", html = ""): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

const GONE: Flight["st"][] = ["scheduled", "pushing", "taxiOut", "holdShort", "takeoff", "gone", "diverted"];

interface Card {
  el: HTMLElement;
  tm: HTMLElement;
  sub: HTMLElement;
  pips: HTMLElement;
  bar: HTMLElement;
  sig: string;
}

export class Hud {
  readonly top: HTMLElement;
  readonly strip: HTMLElement;
  readonly actions: HTMLElement;
  readonly pauseBtn: HTMLElement;
  private progress: HTMLElement;
  private score: HTMLElement;
  private mult: HTMLElement;
  private cards = new Map<number, Card>();
  private actSig = "";
  private lastScore = -1;
  private lastMult = -1;
  private order = "";

  constructor(private host: HudHost) {
    this.top = el("header", "top");
    const menu = el("button", "tbtn", svg("menu"));
    menu.setAttribute("aria-label", T.menu);
    menu.onclick = () => host.openMenu();
    this.progress = el("div", "prog");
    this.score = el("div", "score", "0");
    this.mult = el("div", "mult", "x1");
    this.pauseBtn = el("button", "tbtn pausebtn", svg("pause"));
    this.pauseBtn.setAttribute("aria-label", T.paused);
    this.pauseBtn.onclick = () => host.togglePause();
    this.top.append(menu, this.progress, this.score, this.mult, this.pauseBtn);

    this.strip = el("div", "strip");
    this.strip.onclick = (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
      if (card) host.select(Number(card.dataset.id));
    };
    this.actions = el("div", "actions");
    this.actions.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-job],[data-gate]");
      if (!b) return;
      if (b.dataset.job) host.job(b.dataset.job as JobType);
      else host.assign(Number(b.dataset.gate));
    };
  }

  cardOf(id: number): HTMLElement | null {
    return this.cards.get(id)?.el ?? null;
  }

  button(sel: string): HTMLElement | null {
    return this.actions.querySelector<HTMLElement>(sel);
  }

  update(): void {
    const { state } = this.host;
    const done = state.onTime + state.late + state.diverted;
    const prog = `${svg("plane")}<b>${done}</b>/${state.flights.length}`;
    if (this.progress.dataset.v !== prog) {
      this.progress.dataset.v = prog;
      this.progress.innerHTML = prog;
    }
    if (state.score !== this.lastScore) {
      this.lastScore = state.score;
      this.score.textContent = state.score.toLocaleString("en");
      this.score.classList.remove("bump");
      void this.score.offsetWidth;
      this.score.classList.add("bump");
    }
    const m = multiplier(state.streak);
    if (m !== this.lastMult) {
      this.mult.textContent = `x${m % 1 ? m.toFixed(2).replace(/0$/, "") : m}`;
      this.mult.classList.toggle("hot", m >= 2);
      this.mult.classList.toggle("cold", m === 1);
      if (m > this.lastMult && this.lastMult > 0) {
        this.mult.classList.remove("bump");
        void this.mult.offsetWidth;
        this.mult.classList.add("bump");
      }
      this.lastMult = m;
    }
    const pauseIcon = this.host.paused ? "play" : "pause";
    if (this.pauseBtn.dataset.v !== pauseIcon) {
      this.pauseBtn.dataset.v = pauseIcon;
      this.pauseBtn.innerHTML = svg(pauseIcon);
      this.pauseBtn.classList.toggle("on", this.host.paused);
    }
    this.updateStrip(state);
    this.updateActions(state);
  }

  private updateStrip(state: State): void {
    let inbound = 0;
    const show = state.flights.filter((f) => !GONE.includes(f.st) && (f.st !== "inbound" || inbound++ < 3));
    const ids = new Set(show.map((f) => f.id));
    for (const [id, c] of this.cards) {
      if (!ids.has(id)) {
        c.el.remove();
        this.cards.delete(id);
      }
    }
    for (const f of show) {
      let c = this.cards.get(f.id);
      if (!c) {
        const a = AIRLINES[f.airline];
        const e = el("button", "card");
        e.dataset.id = String(f.id);
        e.innerHTML = `<i class="stripe" style="background:${a.color}"></i><b class="call">${f.call}</b><span class="tm"></span><span class="sub"></span><span class="pips"></span><span class="bar"><i></i></span>`;
        c = { el: e, tm: e.querySelector(".tm")!, sub: e.querySelector(".sub")!, pips: e.querySelector(".pips")!, bar: e.querySelector(".bar i")!, sig: "" };
        this.cards.set(f.id, c);
      }
      const left = f.std - state.t;
      const ready = f.st === "atGate" && serviceDone(f);
      let sub = "";
      let tm = "";
      let tone = "";
      if (f.st === "inbound") {
        sub = f.retimed === "early" ? T.early : f.retimed === "late" ? T.delayed : f.quick ? T.quick : "";
        tm = `${Math.max(0, Math.ceil((f.retimed ? f.arriveAt : f.eta) - state.t))}`;
        tone = "eta";
      } else {
        tm = left >= 0 ? `${Math.ceil(left)}` : `+${Math.ceil(-left)}`;
        tone = left < 0 ? "bad" : left < 12 ? "warn" : ready ? "good" : "";
        if (f.st === "holding") sub = T.status.holding;
        else if (ready) sub = T.status.ready;
        else sub = T.gate(AIRPORTS[state.airport].gates[f.gate].label);
      }
      const pips = f.st === "inbound" && !f.quick && !f.retimed ? f.jobs.filter((j) => j.type !== "pushback").map((j) => `<i class="pip ${j.type}"></i>`).join("") : "";
      const jobPips =
        f.st === "inbound"
          ? pips
          : f.jobs.map((j) => `<i class="pip ${j.type} ${j.st === "done" ? "done" : j.st === "todo" ? "" : "busy"}"></i>`).join("");
      const sig = `${f.st}|${tm}|${tone}|${sub}|${jobPips}|${f.id === this.host.sel}|${f.retimed}`;
      if (sig !== c.sig) {
        c.sig = sig;
        c.el.className = `card st-${f.st} ${tone} ${f.id === this.host.sel ? "sel" : ""} ${f.retimed && f.st === "inbound" ? "retimed" : ""}`;
        c.tm.innerHTML = f.st === "inbound" ? `${svg("clock")}${tm}` : tm;
        c.sub.textContent = sub;
        c.sub.style.display = sub && (f.st === "inbound" || f.st === "holding" || ready) ? "" : "none";
        c.pips.innerHTML = jobPips;
        c.pips.style.display = c.sub.style.display === "none" || f.st === "inbound" ? "" : "none";
        if (f.st === "inbound" && sub) c.pips.style.display = "none";
      }
      if (f.st === "holding") c.bar.style.width = `${Math.max(0, 100 - ((state.t - f.holdSince) / state.patience) * 100)}%`;
    }
    const order = show.map((f) => f.id).join(",");
    if (order !== this.order) {
      this.order = order;
      for (const f of show) this.strip.append(this.cards.get(f.id)!.el);
    }
  }

  private updateActions(state: State): void {
    const f = this.host.sel >= 0 ? state.flights[this.host.sel] : null;
    const def = AIRPORTS[state.airport];
    let sig = "none";
    if (f) {
      if (f.st === "holding") sig = `h${f.id}|${def.gates.map((g) => (canAssign(state, f, g.id) ? 1 : 0)).join("")}`;
      else sig = `j${f.id}|${f.st}|${f.jobs.map((j) => `${j.st}${queuePlace(state, f.id, j.type)}`).join(",")}|${serviceDone(f)}`;
    }
    if (sig !== this.actSig) {
      this.actSig = sig;
      this.actions.innerHTML = f ? this.actionsHtml(state, f) : `<div class="hint">${svg("plane")}${T.nothing}</div>`;
    }
    if (!f) return;
    const info = this.actions.querySelector<HTMLElement>(".when");
    if (info) {
      const left = f.std - state.t;
      const txt = left >= 0 ? T.departsIn(Math.ceil(left)) : T.lateBy(Math.ceil(-left));
      if (info.textContent !== txt) {
        info.textContent = txt;
        info.className = `when ${left < 0 ? "bad" : left < 12 ? "warn" : ""}`;
      }
    }
    for (const j of f.jobs) {
      if (j.st !== "working") continue;
      const fill = this.actions.querySelector<HTMLElement>(`[data-job="${j.type}"] .fill`);
      if (fill) fill.style.transform = `scaleX(${Math.min(1, j.t / j.dur)})`;
    }
  }

  private actionsHtml(state: State, f: Flight): string {
    const def = AIRPORTS[state.airport];
    const a = AIRLINES[f.airline];
    const head = `<div class="selinfo"><i class="dot" style="background:${a.color}"></i><b>${f.call}</b><span class="who">${a.name}</span><em class="when"></em></div>`;
    if (f.st === "holding") {
      const gates = def.gates
        .filter((g) => state.gates[g.id].open)
        .map((g) => {
          const ok = canAssign(state, f, g.id);
          return `<button class="act gate" data-gate="${g.id}" ${ok ? "" : "disabled"}><b>${g.label}</b><small>${T.gate(g.label)}</small></button>`;
        })
        .join("");
      return `${head}<div class="acts" data-kind="gates">${gates}</div>`;
    }
    const ready = serviceDone(f);
    const jobs = f.jobs
      .map((j) => {
        const place = queuePlace(state, f.id, j.type);
        const blocked = j.st === "todo" ? jobBlock(f, j.type) : "";
        let small = "";
        if (j.st === "todo") small = blocked === "notready" ? T.jobState.locked : T.jobState.todo;
        else if (j.st === "queued") small = place > 1 ? `${T.jobState.queued(place)}` : T.jobState.queued(1);
        else if (j.st === "working" && j.type === "pushback" && j.t >= j.dur) small = T.jobState.lane;
        else small = T.jobState[j.st as "enroute" | "ready" | "working" | "done"];
        const rush = j.st === "queued" && place > 1;
        const off = (j.st === "todo" && blocked) || (j.st !== "todo" && !rush);
        const pulse = j.type === "pushback" && j.st === "todo" && ready && f.st === "atGate";
        const icon = j.st === "done" ? "check" : rush ? "bolt" : (j.type as IconName);
        return `<button class="act job st-${j.st} ${rush ? "rush" : ""} ${pulse ? "go" : ""}" data-job="${j.type}" style="--c:${JOB_COLOR[j.type]}" ${off ? "disabled" : ""}><span class="fill"></span>${svg(icon)}<b>${T.job[j.type]}</b><small>${rush ? T.jobState.rush : small}</small></button>`;
      })
      .join("");
    return `${head}<div class="acts" data-kind="jobs">${jobs}</div>`;
  }
}
