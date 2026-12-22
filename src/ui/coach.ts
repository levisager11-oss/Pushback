// Hints that teach the game while it is played. A hint points at something and, for the very first
// steps, holds the clock until the player has done it.

import type { Pt } from "../sim/geom";
import { canPlough, jobOf, prereqOk, serviceDone } from "../sim/sim";
import type { Flight } from "../sim/types";
import { T } from "../strings";
import type { Game } from "../game";

type Target = HTMLElement | Pt | null;

interface Step {
  id: string;
  text: string;
  when: (g: Game) => boolean;
  done: (g: Game) => boolean;
  target: (g: Game) => Target;
  freeze?: boolean;
  /** Seconds the hint stays up (for tips that need no action). */
  secs?: number;
}

const HAS_GATE: Flight["st"][] = ["cleared", "landing", "taxiIn", "atGate"];
const selected = (g: Game) => (g.sel >= 0 ? g.state.flights[g.sel] : null);
const firstHolding = (g: Game) => g.state.flights.find((f) => f.st === "holding");
const needs = (f: Flight | null | undefined, job: "bags" | "fuel") => !!f && HAS_GATE.includes(f.st) && jobOf(f, job)?.st === "todo";
const readyOne = (g: Game) => g.state.flights.find((f) => f.st === "atGate" && serviceDone(f) && jobOf(f, "pushback")!.st === "todo");
const standOf = (g: Game, f: Flight): Pt => g.scene.def.stand(f.gate, f.size);

const tip = (id: keyof typeof T.coach, when: (g: Game) => boolean, target: (g: Game) => Target = () => null, secs = 7): Step => ({
  id,
  text: T.coach[id],
  when,
  done: () => false,
  target,
  secs,
});

const flightWhere = (g: Game, test: (f: Flight) => boolean) => g.state.flights.find(test);
/** Point at a button if the flight is selected, at its card otherwise. */
const btnOrCard = (g: Game, f: Flight | undefined, button: string): Target => (f ? (selected(g) === f ? (g.hud.button(button) ?? g.hud.cardOf(f.id)) : g.hud.cardOf(f.id)) : null);
const ON_BOARD: Flight["st"][] = ["inbound", "holding"];
/** The airport's own card (fuel, wind, snow). */
const OPS = -2;
const opsCard = (g: Game) => g.hud.cardOf(OPS);

const paxOff = tip("paxOff", (g) => !!flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "pax")?.phase === 0), (g) => btnOrCard(g, flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "pax")?.phase === 0), '[data-job="pax"]'), 8);
const boardable = (f: Flight) => f.st === "atGate" && jobOf(f, "pax")?.phase === 1 && jobOf(f, "pax")!.st === "todo" && prereqOk(f, "pax");
const boardNow = tip("boardNow", (g) => !!flightWhere(g, boardable), (g) => btnOrCard(g, flightWhere(g, boardable), '[data-job="pax"]'), 8);
const cleanFirst = tip("cleanFirst", (g) => !!flightWhere(g, (f) => HAS_GATE.includes(f.st) && jobOf(f, "clean")?.st === "todo"), (g) => btnOrCard(g, flightWhere(g, (f) => HAS_GATE.includes(f.st) && jobOf(f, "clean")?.st === "todo"), '[data-job="clean"]'), 9);
const deiced = (f: Flight) => f.st === "atGate" && jobOf(f, "deice")?.st === "done" && jobOf(f, "pushback")!.st === "todo";
const holdover = tip("holdover", (g) => !!flightWhere(g, deiced), (g) => btnOrCard(g, flightWhere(g, deiced), '[data-job="pushback"]'), 7);
const onBoard = (id: keyof typeof T.coach, test: (f: Flight) => boolean, secs = 8) => tip(id, (g) => !!flightWhere(g, (f) => ON_BOARD.includes(f.st) && test(f)), (g) => g.hud.cardOf(flightWhere(g, (f) => ON_BOARD.includes(f.st) && test(f))?.id ?? -1), secs);

const SCRIPTS: Record<string, Step[]> = {
  basics: [
    { id: "tapPlane", text: T.coach.tapPlane, freeze: true, when: (g) => !!firstHolding(g) && !g.state.mods.autoGate, done: (g) => selected(g)?.st === "holding", target: (g) => g.hud.cardOf(firstHolding(g)?.id ?? -1) },
    { id: "tapGate", text: T.coach.tapGate, freeze: true, when: (g) => selected(g)?.st === "holding", done: (g) => !!selected(g) && HAS_GATE.includes(selected(g)!.st), target: (g) => g.hud.button("[data-gate]:not([disabled])") },
    {
      id: "orderBags",
      text: T.coach.orderBags,
      freeze: true,
      when: (g) => g.state.flights.some((f) => needs(f, "bags")),
      done: (g) => !g.state.flights.some((f) => needs(f, "bags")),
      target: (g) => (needs(selected(g), "bags") ? g.hud.button('[data-job="bags"]') : g.hud.cardOf(g.state.flights.find((f) => needs(f, "bags"))?.id ?? -1)),
    },
    tip("waitJob", (g) => g.state.flights.some((f) => f.st === "atGate"), (g) => {
      const f = g.state.flights.find((x) => x.st === "atGate");
      return f ? standOf(g, f) : null;
    }, 6),
    {
      id: "pushback",
      text: T.coach.pushback,
      freeze: true,
      when: (g) => !!readyOne(g) && !g.state.mods.autoTug,
      done: (g) => !readyOne(g),
      target: (g) => (selected(g) === readyOne(g) ? g.hud.button('[data-job="pushback"]') : g.hud.cardOf(readyOne(g)?.id ?? -1)),
    },
    tip("onTime", (g) => g.state.onTime > 0, (g) => g.hud.top.querySelector<HTMLElement>(".mult"), 6),
    tip("hold", (g) => g.state.holding.length > 0 && g.state.onTime > 0, (g) => ({ x: g.scene.def.hold.cx, y: g.scene.def.hold.cy }), 8),
  ],
  fuel: [
    {
      id: "both",
      text: T.coach.both,
      freeze: true,
      when: (g) => needs(selected(g), "fuel"),
      done: (g) => !needs(selected(g), "fuel") && !needs(selected(g), "bags"),
      target: (g) => g.hud.button(needs(selected(g), "fuel") ? '[data-job="fuel"]' : '[data-job="bags"]'),
    },
    tip("pause", (g) => g.state.t > 36, (g) => g.hud.pauseBtn, 8),
  ],
  catering: [
    tip("preorder", (g) => g.state.flights.some((f) => f.st === "cleared" || f.st === "landing"), (g) => g.hud.button("[data-job]:not([disabled])"), 8),
    tip("refill", (g) => g.state.vehicles.some((v) => v.st === "refill" && v.type !== "bags"), (g) => {
      const v = g.state.vehicles.find((x) => x.st === "refill" && x.type !== "bags");
      return v ? { x: v.x, y: v.y } : null;
    }, 7),
  ],
  queue: [tip("queue", (g) => (["fuel", "catering", "bags"] as const).some((k) => g.state.queues[k].length > 1), (g) => g.hud.button(".rush"), 9)],
  schedule: [tip("retimed", (g) => g.state.flights.some((f) => f.st === "inbound" && f.retimed), (g) => g.hud.cardOf(g.state.flights.find((f) => f.st === "inbound" && f.retimed)?.id ?? -1), 8)],
  pax: [paxOff, boardNow],
  clean: [cleanFirst, boardNow],
  board: [boardNow],
  sizes: [tip("sizes", (g) => selected(g)?.st === "holding" && selected(g)!.size !== "S", (g) => g.hud.button("[data-gate]:not([disabled])"), 9)],
  airlines: [onBoard("premium", (f) => f.airline === "aldera"), tip("homeGate", (g) => !!g.hud.button(".act.gate.home"), (g) => g.hud.button(".act.gate.home"), 9)],
  deice: [
    tip("deiceLast", (g) => !!flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "deice")?.st === "todo"), (g) => btnOrCard(g, flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "deice")?.st === "todo"), '[data-job="deice"]'), 9),
    holdover,
  ],
  holdover: [holdover],
  zoom: [tip("zoom", (g) => g.state.t > 1.500, () => null, 9)],
  repair: [tip("fault", (g) => !!flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "repair")?.hidden === false && jobOf(f, "repair")!.st === "todo"), (g) => btnOrCard(g, flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "repair")?.hidden === false && jobOf(f, "repair")!.st === "todo"), '[data-job="repair"]'), 9)],
  vip: [onBoard("vip", (f) => f.special === "vip")],
  wide: [tip("sizes", (g) => selected(g)?.st === "holding" && selected(g)!.size === "L", (g) => g.hud.button("[data-gate]:not([disabled])"), 9)],
  med: [onBoard("med", (f) => f.special === "med")],
  cargo: [onBoard("cargo", (f) => f.cargo, 9)],
  mixed: [onBoard("mixed", (f) => f.cargo, 9)],
  ferry: [
    tip("ferry", (g) => g.state.t > 1.500, (g) => ({ x: g.scene.def.roadX1 + 20, y: 210 }), 9),
    tip("ferryDry", (g) => (g.state.ops?.fuel ?? 1) < 1 && g.state.vehicles.some((v) => v.type === "fuel" && v.st === "refill"), opsCard, 9),
  ],
  gust: [tip("gust", (g) => !!g.state.ops?.gustAt && g.state.ops.gustAt > g.state.t && g.state.ops.gustAt - g.state.t < 10, opsCard, 8)],
  plough: [
    {
      id: "plough",
      text: T.coach.plough,
      freeze: true,
      when: (g) => (g.state.ops?.snow ?? 0) >= 0.45 && canPlough(g.state) && g.sel !== OPS,
      done: (g) => g.sel === OPS || !canPlough(g.state),
      target: opsCard,
    },
    {
      id: "ploughBtn",
      text: T.coach.ploughBtn,
      freeze: true,
      when: (g) => g.sel === OPS && canPlough(g.state),
      done: (g) => !canPlough(g.state),
      target: (g) => g.hud.button("[data-ops]"),
    },
  ],
  quickice: [tip("quickice", (g) => !!flightWhere(g, deiced), (g) => btnOrCard(g, flightWhere(g, deiced), '[data-job="pushback"]'), 7)],
  uld: [tip("uld", (g) => !!flightWhere(g, (f) => HAS_GATE.includes(f.st) && jobOf(f, "uld")?.st === "todo"), (g) => btnOrCard(g, flightWhere(g, (f) => HAS_GATE.includes(f.st) && jobOf(f, "uld")?.st === "todo"), '[data-job="uld"]'), 9)],
  remote: [
    tip("remote", (g) => selected(g)?.st === "holding" && !!g.hud.button(".act.gate.remote"), (g) => g.hud.button(".act.gate.remote"), 9),
    tip("busBack", (g) => !!flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "bus")?.phase === 1 && jobOf(f, "bus")!.st === "todo" && prereqOk(f, "bus")), (g) => btnOrCard(g, flightWhere(g, (f) => f.st === "atGate" && jobOf(f, "bus")?.phase === 1 && jobOf(f, "bus")!.st === "todo" && prereqOk(f, "bus")), '[data-job="bus"]'), 8),
  ],
  rush: [onBoard("rush", (f) => f.size === "L", 8)],
};

export class Coach {
  private bubble: HTMLElement;
  private ring: HTMLElement;
  private steps: Step[];
  private cur: Step | null = null;
  private shownFor = 0;

  constructor(private root: HTMLElement, script: string, private seen: Record<string, boolean>, private onSeen: () => void) {
    this.steps = SCRIPTS[script] ?? [];
    this.bubble = document.createElement("div");
    this.bubble.className = "coach";
    this.ring = document.createElement("div");
    this.ring.className = "coachring";
    root.append(this.ring, this.bubble);
    this.hide();
  }

  /** Returns true while the clock should stand still. */
  update(g: Game, dt: number): boolean {
    if (this.cur) {
      this.shownFor += dt;
      const over = this.cur.secs ? this.shownFor >= this.cur.secs : this.cur.done(g);
      if (over) {
        this.seen[this.cur.id] = true;
        this.onSeen();
        this.cur = null;
        this.hide();
      } else if (!this.cur.secs && !this.cur.when(g)) {
        // The situation changed before the player acted (for example they tapped somewhere else).
        this.cur = null;
        this.hide();
      }
    }
    if (!this.cur) {
      // Steps come in order: a later one never shows before an earlier one is done.
      const next = this.steps.find((s) => !this.seen[s.id]);
      if (next && next.when(g)) {
        this.cur = next;
        this.shownFor = 0;
        this.bubble.textContent = next.text;
        this.bubble.style.display = "";
      }
    }
    if (!this.cur) return false;
    this.place(g, this.cur.target(g));
    return !!this.cur.freeze;
  }

  private hide(): void {
    this.bubble.style.display = "none";
    this.ring.style.display = "none";
  }

  private place(g: Game, target: Target): void {
    const box = this.root.getBoundingClientRect();
    let r: { x: number; y: number; w: number; h: number } | null = null;
    if (target instanceof HTMLElement) {
      // A card or button in a row that slides sideways (Toki's small box): bring it into view.
      const row = target.parentElement;
      if (row && row.scrollWidth > row.clientWidth + 1) {
        const rb = row.getBoundingClientRect();
        const tb = target.getBoundingClientRect();
        if (tb.left < rb.left - 1 || tb.right > rb.right + 1) row.scrollLeft += tb.left - rb.left - (rb.width - tb.width) / 2;
      }
      const b = target.getBoundingClientRect();
      if (b.width) r = { x: b.left - box.left, y: b.top - box.top, w: b.width, h: b.height };
    } else if (target) {
      const c = g.scene.canvas.getBoundingClientRect();
      const s = g.scene.toScreen(target);
      r = { x: c.left - box.left + s.x - 30, y: c.top - box.top + s.y - 30, w: 60, h: 60 };
    }
    const bw = Math.min(300, box.width - 24);
    this.bubble.style.width = `${bw}px`;
    const bh = this.bubble.offsetHeight;
    if (!r) {
      this.ring.style.display = "none";
      this.bubble.style.left = `${(box.width - bw) / 2}px`;
      this.bubble.style.top = `${Math.max(60, box.height * 0.16)}px`;
      this.bubble.dataset.arrow = "";
      return;
    }
    this.ring.style.display = "";
    this.ring.style.left = `${r.x - 5}px`;
    this.ring.style.top = `${r.y - 5}px`;
    this.ring.style.width = `${r.w + 10}px`;
    this.ring.style.height = `${r.h + 10}px`;
    const above = r.y - bh - 18 > 50;
    const left = Math.max(12, Math.min(box.width - bw - 12, r.x + r.w / 2 - bw / 2));
    this.bubble.style.left = `${left}px`;
    this.bubble.style.top = `${above ? r.y - bh - 16 : r.y + r.h + 16}px`;
    this.bubble.dataset.arrow = above ? "down" : "up";
    this.bubble.style.setProperty("--ax", `${Math.max(18, Math.min(bw - 18, r.x + r.w / 2 - left))}px`);
  }

  destroy(): void {
    this.bubble.remove();
    this.ring.remove();
  }
}
