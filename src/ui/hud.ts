// The play screen around the airport: top bar, flight cards and the buttons for the selected plane.

import { JOB_COLOR, svg, type IconName } from "../render/icons";
import { AIRPORTS, fits } from "../sim/airport";
import { AIRLINES, canAssign, canPlough, gusting, holdoverOf, jobBlock, jobOf, multiplier, ploughOut, queuePlace, runwayShut, serviceDone } from "../sim/sim";
import type { Flight, Job, JobType, State } from "../sim/types";
import { T, fmt } from "../strings";

/** `sel` for the airport's own card (the same value as OPS in game.ts). */
const OPS = -2;

export interface HudHost {
  state: State;
  sel: number;
  paused: boolean;
  select(id: number): void;
  assign(gate: number): void;
  job(type: JobType): void;
  togglePause(): void;
  openMenu(): void;
  /** Call the snow plough. */
  plough(): void;
  /** Co-op: the planes teammates have picked. */
  marks?: { id: number; color: string }[];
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
  who: HTMLElement;
  sig: string;
}

const tagOf = (f: Flight): string => (f.special === "vip" ? T.tag.vip : f.special === "med" ? T.tag.med : f.retimed === "early" ? T.tag.early : f.retimed === "late" ? T.tag.late : f.quick ? T.tag.quick : f.cargo ? T.tag.cargo : "");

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
  private opsCard: Card | null = null;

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
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-job],[data-gate],[data-ops]");
      if (!b) return;
      if (b.dataset.ops) host.plough();
      else if (b.dataset.job) host.job(b.dataset.job as JobType);
      else host.assign(Number(b.dataset.gate));
    };
  }

  cardOf(id: number): HTMLElement | null {
    if (id === OPS) return this.opsCard?.el ?? null;
    return this.cards.get(id)?.el ?? null;
  }

  button(sel: string): HTMLElement | null {
    return this.actions.querySelector<HTMLElement>(sel);
  }

  update(): void {
    const { state } = this.host;
    const done = state.onTime + state.late + state.diverted;
    const prog = state.endless ? `${svg("hold")}<b>${T.wave(state.wave + 1)}</b>` : `${svg("plane")}<b>${done}</b>/${state.flights.length}`;
    if (this.progress.dataset.v !== prog) {
      this.progress.dataset.v = prog;
      this.progress.innerHTML = prog;
    }
    if (state.score !== this.lastScore) {
      this.lastScore = state.score;
      this.score.textContent = fmt(state.score);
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

  /** The airport's card: the island's fuel, ferry and gusts, or the snow on the runway. */
  private updateOps(state: State): void {
    const o = state.ops;
    if (!o) return;
    const def = AIRPORTS[state.airport];
    let c = this.opsCard;
    if (!c) {
      const e = el("button", "card opscard");
      e.dataset.id = String(OPS);
      e.innerHTML = `<i class="stripe"></i><b class="call"></b><span class="tm"></span><span class="sub"></span><span class="bar"><i></i></span><span class="who"></span>`;
      c = this.opsCard = { el: e, tm: e.querySelector(".tm")!, sub: e.querySelector(".sub")!, pips: e, bar: e.querySelector(".bar i")!, who: e.querySelector(".who")!, sig: "" };
    }
    const shut = runwayShut(state, false);
    let call = "";
    let tm = "";
    let sub = "";
    let tone = "";
    let bar = 0;
    if (o.snow !== undefined) {
      call = T.ops.runway;
      tm = `${svg("deice")}${Math.round(o.snow * 100)}%`;
      sub = shut ? T.ops.shut : this.ploughText(state);
      tone = shut ? "bad" : o.snow >= 0.5 ? "warn" : "";
      bar = o.snow;
    } else {
      if (def.ferry && o.fuel !== undefined) {
        call = T.ops.tank(o.fuel, def.ferry.tank);
        const last = (o.ferry ?? 0) - def.ferry.every;
        sub = state.t < last + 8 ? T.ops.docked : T.ops.ferryAt(Math.max(0, Math.ceil((o.ferry ?? 0) - state.t)));
        bar = o.fuel / def.ferry.tank;
        // Only a worry once a truck is standing dry, waiting for the ferry.
        tone = o.fuel < 1 && state.vehicles.some((v) => v.type === "fuel" && v.st === "refill" && v.load === 0) ? "warn" : "";
      }
      if (o.gustAt !== undefined) {
        const now = gusting(state);
        const left = Math.max(0, Math.ceil((now ? o.gustEnd! : o.gustAt) - state.t));
        tm = `${svg("wind")}${left}`;
        if (now || shut) tone = "bad";
        else if (left <= 10) tone = "warn";
      }
    }
    const sig = `${call}|${tm}|${sub}|${tone}|${this.host.sel === OPS}`;
    if (sig !== c.sig) {
      c.sig = sig;
      c.el.className = `card opscard ${tone} ${this.host.sel === OPS ? "sel" : ""}`;
      c.el.querySelector(".call")!.textContent = call;
      c.tm.innerHTML = tm;
      c.sub.textContent = sub;
    }
    c.bar.style.width = `${Math.round(bar * 100)}%`;
    if (this.strip.firstChild !== c.el) this.strip.prepend(c.el);
  }

  private ploughText(state: State): string {
    const v = state.vehicles.find((x) => x.type === "plough");
    if (state.ops?.plough) return T.ops.ploughState.queued;
    if (v?.st === "toJob" || v?.st === "working") return T.ops.ploughState.out;
    if (v?.st === "toDepot") return T.ops.ploughState.back;
    return T.ops.open;
  }

  /** The actions for the airport's card: call the plough, or what the island's tank and the wind are doing. */
  private opsHtml(state: State): string {
    const o = state.ops!;
    const def = AIRPORTS[state.airport];
    const shut = runwayShut(state, false);
    const head = `<div class="selinfo"><i class="dot" style="background:${shut ? "#e5484d" : "#22b573"}"></i><b>${T.ops.runway}</b><span class="who">${shut ? T.ops.shut : T.ops.open}</span><em class="when"></em></div>`;
    if (o.snow !== undefined) {
      const out = ploughOut(state);
      const small = o.plough ? T.ops.ploughState.queued : out ? T.ops.ploughState.out : state.vehicles.some((v) => v.type === "plough" && v.st === "toDepot") ? T.ops.ploughState.back : T.ops.ploughState.todo;
      const st = o.plough ? "queued" : out ? "working" : "todo";
      const btn = `<button class="act job st-${st} ${canPlough(state) && o.snow >= 0.5 ? "go" : ""}" data-ops="plough" style="--c:${JOB_COLOR.plough}" ${canPlough(state) ? "" : "disabled"}><span class="fill"></span>${svg("plough")}<b>${T.ops.plough}</b><small>${small}</small></button>`;
      return `${head}<div class="acts" data-kind="jobs">${btn}</div>`;
    }
    const rows: string[] = [];
    if (def.ferry && o.fuel !== undefined) rows.push(`${svg("fuel")}<b>${T.ops.tank(o.fuel, def.ferry.tank)}</b> · ${T.ops.ferryAt(Math.max(0, Math.ceil((o.ferry ?? 0) - state.t)))}`);
    if (o.gustAt !== undefined) {
      const now = gusting(state);
      rows.push(`${svg("wind")}<b>${now ? T.ops.gustNow(Math.ceil(o.gustEnd! - state.t)) : T.ops.gustIn(Math.max(0, Math.ceil(o.gustAt - state.t)))}</b>`);
    }
    return `${head}<div class="opsinfo">${rows.map((r) => `<p>${r}</p>`).join("")}<small>${T.ops.tankNote}</small></div>`;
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
        e.innerHTML = `<i class="stripe" style="background:${a.color}"></i><b class="call">${f.call}</b><span class="tm"></span><span class="sub"></span><span class="pips"></span><span class="bar"><i></i></span><span class="who"></span>`;
        c = { el: e, tm: e.querySelector(".tm")!, sub: e.querySelector(".sub")!, pips: e.querySelector(".pips")!, bar: e.querySelector(".bar i")!, who: e.querySelector(".who")!, sig: "" };
        this.cards.set(f.id, c);
      }
      const left = f.std - state.t;
      const ready = f.st === "atGate" && serviceDone(f);
      let sub = "";
      let tm = "";
      let tone = "";
      const tag = tagOf(f);
      if (f.st === "inbound") {
        sub = tag;
        tm = `${Math.max(0, Math.ceil((f.retimed ? f.arriveAt : f.eta) - state.t))}`;
        tone = "eta";
      } else {
        tm = left >= 0 ? `${Math.ceil(left)}` : `+${Math.ceil(-left)}`;
        tone = left < 0 ? "bad" : left < 12 ? "warn" : ready ? "good" : "";
        if (f.st === "holding") sub = f.special ? tag : T.status.holding;
        else if (ready) sub = T.status.ready;
      }
      const pips = f.jobs
        .filter((j) => !j.hidden && (f.st !== "inbound" || j.type !== "pushback"))
        .map((j) => `<i class="pip ${j.st === "done" ? "done" : j.st === "todo" ? "" : "busy"}" style="--c:${JOB_COLOR[j.type]}"></i>`)
        .join("");
      const showSub = !!sub;
      const who = (this.host.marks ?? []).filter((m) => m.id === f.id).map((m) => `<i style="background:${m.color}"></i>`).join("");
      const sig = `${f.st}|${tm}|${tone}|${sub}|${pips}|${f.id === this.host.sel}|${f.size}|${who}`;
      if (sig !== c.sig) {
        c.sig = sig;
        c.el.className = `card st-${f.st} ${tone} ${f.id === this.host.sel ? "sel" : ""} ${f.retimed && f.st === "inbound" ? "retimed" : ""} ${f.special ? "special" : ""}`;
        c.tm.innerHTML = f.st === "inbound" ? `${svg("clock")}${tm}` : tm;
        c.sub.textContent = sub;
        c.sub.style.display = showSub ? "" : "none";
        c.pips.innerHTML = `${f.size !== "S" ? `<em class="sz">${f.size}</em>` : ""}${pips}`;
        c.pips.style.display = showSub ? "none" : "";
        c.who.innerHTML = who;
      }
      if (f.st === "holding") c.bar.style.width = `${Math.max(0, 100 - ((state.t - f.holdSince) / f.patience) * 100)}%`;
    }
    const order = show.map((f) => f.id).join(",");
    if (order !== this.order) {
      this.order = order;
      for (const f of show) this.strip.append(this.cards.get(f.id)!.el);
    }
    this.updateOps(state);
  }

  private updateActions(state: State): void {
    if (this.host.sel === OPS && state.ops) {
      const o = state.ops;
      // The countdowns change every second: rebuild then (the panel has no fill bars to keep).
      const sig = `ops|${o.fuel}|${Math.ceil((o.ferry ?? 0) - state.t)}|${Math.ceil((o.gustAt ?? 0) - state.t)}|${gusting(state)}|${o.plough}|${ploughOut(state)}|${runwayShut(state, false)}|${o.snow !== undefined && o.snow >= 0.5}|${state.vehicles.map((v) => (v.type === "plough" ? v.st : "")).join("")}`;
      if (sig !== this.actSig) {
        this.actSig = sig;
        this.actions.innerHTML = this.opsHtml(state);
      }
      return;
    }
    const f = this.host.sel >= 0 ? state.flights[this.host.sel] : null;
    const def = AIRPORTS[state.airport];
    let sig = "none";
    if (f) {
      if (f.st === "holding") sig = `h${f.id}|${def.gates.map((g) => (canAssign(state, f, g.id) ? 1 : 0)).join("")}`;
      else sig = `j${f.id}|${f.st}|${f.jobs.map((j) => `${j.st}${j.phase}${j.hidden ? "h" : ""}${queuePlace(state, f.id, j.type)}${j.st === "todo" ? jobBlock(f, j.type) : ""}`).join(",")}`;
    }
    if (sig !== this.actSig) {
      // In Toki's small box the buttons slide sideways: the same plane's buttons stay where the player slid them.
      const row = sig.split("|")[0] === this.actSig.split("|")[0] ? this.actions.querySelector(".acts") : null;
      const slid = row ? row.scrollLeft : 0;
      this.actSig = sig;
      this.actions.innerHTML = f ? this.actionsHtml(state, f) : `<div class="hint">${svg("plane")}${T.nothing}</div>`;
      const acts = this.actions.querySelector<HTMLElement>(".acts");
      if (acts && slid) acts.scrollLeft = slid;
      // The button to press now (the tug, boarding) slides into view if it is off to the side.
      const go = acts?.querySelector<HTMLElement>(".act.go");
      if (acts && go && acts.scrollWidth > acts.clientWidth + 1) {
        const rb = acts.getBoundingClientRect();
        const gb = go.getBoundingClientRect();
        if (gb.left < rb.left - 1 || gb.right > rb.right + 1) acts.scrollLeft += gb.right - rb.right + 8;
      }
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
      if (j.st === "working") {
        const fill = this.actions.querySelector<HTMLElement>(`[data-job="${j.type}"] .fill`);
        if (fill) fill.style.transform = `scaleX(${Math.min(1, j.t / j.dur)})`;
      } else if (j.type === "deice" && j.st === "done" && jobOf(f, "pushback")!.st === "todo") {
        // Show how long the de-icing still holds.
        const small = this.actions.querySelector<HTMLElement>('[data-job="deice"] small');
        const txt = T.jobState.holds(Math.max(0, Math.ceil(holdoverOf(state) - (state.t - j.doneAt))));
        if (small && small.textContent !== txt) small.textContent = txt;
      }
    }
  }

  private jobText(state: State, f: Flight, j: Job): { small: string; off: boolean; rush: boolean; icon: IconName; go: boolean } {
    const place = queuePlace(state, f.id, j.type);
    const rush = j.st === "queued" && place > 1;
    let small = "";
    let off = true;
    let go = false;
    if (j.st === "todo") {
      const block = jobBlock(f, j.type);
      off = !!block;
      if (block === "notready") small = T.jobState.locked;
      else if (block === "afterCabin") small = T.jobState.afterCabin;
      else if (block === "notParked" || block === "gettingOff") small = T.jobState.notParked;
      else small = j.type === "pax" || (j.type === "bus" && j.phase === 1) ? T.jobState.board : T.jobState.todo;
      go = !block && (j.type === "pushback" || j.type === "pax" || (j.type === "bus" && j.phase === 1)) && f.st === "atGate";
    } else if (j.st === "queued") {
      small = rush ? T.jobState.rush : T.jobState.queued(1);
      off = !rush;
    } else if (j.st === "working") {
      if (j.type === "pushback" && j.t >= j.dur) small = T.jobState.lane;
      else if (j.type === "pax" || j.type === "bus") small = j.phase === 0 ? T.jobState.gettingOff : T.jobState.boarding;
      else small = T.jobState.working;
    } else small = T.jobState[j.st as "enroute" | "ready" | "done"];
    return { small, off, rush, icon: j.st === "done" ? "check" : rush ? "bolt" : (j.type as IconName), go };
  }

  private actionsHtml(state: State, f: Flight): string {
    const def = AIRPORTS[state.airport];
    const a = AIRLINES[f.airline];
    const tag = tagOf(f);
    const head = `<div class="selinfo"><i class="dot" style="background:${a.color}"></i><b>${f.call}</b><span class="who">${tag || a.name}</span><em class="when"></em></div>`;
    if (f.st === "holding") {
      const gates = def.gates
        .filter((g) => state.gates[g.id].open)
        .map((g) => {
          const ok = canAssign(state, f, g.id);
          const small = !fits(f.size, g.size) ? T.gateFits[g.size] : g.airline === f.airline ? T.homeFloat : g.remote ? T.remote : def.gates.some((x) => x.size !== "S") ? T.gateFits[g.size] : T.gate(g.label);
          return `<button class="act gate ${g.airline === f.airline && ok ? "home" : ""} ${g.remote ? "remote" : ""}" data-gate="${g.id}" ${ok ? "" : "disabled"}><b>${g.label}</b><small>${small}</small></button>`;
        })
        .join("");
      return `${head}<div class="acts gates" data-kind="gates">${gates}</div>`;
    }
    const jobs = f.jobs
      .filter((j) => !j.hidden)
      .map((j) => {
        const t = this.jobText(state, f, j);
        return `<button class="act job st-${j.st} ${t.rush ? "rush" : ""} ${t.go ? "go" : ""}" data-job="${j.type}" style="--c:${JOB_COLOR[j.type]}" ${t.off ? "disabled" : ""}><span class="fill"></span>${svg(t.icon)}<b>${T.job[j.type]}</b><small>${t.small}</small></button>`;
      })
      .join("");
    return `${head}<div class="acts" data-kind="jobs">${jobs}</div>`;
  }
}
