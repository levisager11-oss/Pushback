// One shift being played (or shown as a demo behind the menus).

import { sfx } from "./audio/sfx";
import { svg } from "./render/icons";
import { Scene } from "./render/scene";
import { AIRPORTS } from "./sim/airport";
import { botStep, newBot, type Bot } from "./sim/bot";
import { assignGate, canAssign, createSim, jobBlock, jobOf, orderJob, queuePlace, rushJob, step } from "./sim/sim";
import type { Ev, JobType, ShiftDef, State } from "./sim/types";
import { T } from "./strings";
import { Coach } from "./ui/coach";
import { Hud, type HudHost } from "./ui/hud";

const STEP = 1 / 60;
// For testing: ?speed=4 runs the clock faster.
const SPEED = Math.min(8, Math.max(0.25, Number(new URLSearchParams(location.search).get("speed")) || 1));
const HAS_GATE = ["cleared", "landing", "taxiIn", "atGate"];

export interface GameOpts {
  shift: ShiftDef;
  /** A demo plays itself and has no controls. */
  demo?: boolean;
  resume?: State;
  seen: Record<string, boolean>;
  onSeen: () => void;
  onMenu: () => void;
  onOver: (state: State) => void;
  onSave: (state: State) => void;
}

export class Game implements HudHost {
  readonly el: HTMLElement;
  readonly scene: Scene;
  readonly hud: Hud;
  readonly shift: ShiftDef;
  state: State;
  sel = -1;
  paused = false;
  /** The menu or a results screen is open on top. */
  covered = false;
  private frozen = false;
  private time = 0;
  private acc = 0;
  private bot: Bot | null;
  private coach: Coach | null = null;
  private banner: HTMLElement;
  private fitBtn: HTMLElement;
  private sinceSave = 0;
  private overAt = -1;
  private ended = false;
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; moved: boolean }>();
  private pinch = 0;
  private cleanup: (() => void)[] = [];

  constructor(root: HTMLElement, private opts: GameOpts) {
    this.shift = opts.shift;
    this.state = opts.resume ?? createSim(opts.shift);
    this.bot = opts.demo ? newBot(0.9) : null;
    if (this.bot && !opts.resume) {
      // Start the demo in the middle of the action.
      const ev: Ev[] = [];
      for (let i = 0; i < 45 * 60; i++) {
        botStep(this.state, this.bot);
        step(this.state, STEP, ev);
      }
    }

    this.el = document.createElement("div");
    this.el.className = `game ${opts.demo ? "demo" : ""}`;
    const apron = document.createElement("div");
    apron.className = "apron";
    const canvas = document.createElement("canvas");
    this.banner = document.createElement("div");
    this.banner.className = "banner";
    this.banner.innerHTML = `<b>${T.paused}</b><span>${T.pausedHint}</span>`;
    // Shown while the view is zoomed in: one tap brings the whole airport back.
    this.fitBtn = document.createElement("button");
    this.fitBtn.className = "fitbtn";
    this.fitBtn.setAttribute("aria-label", T.wholeAirport);
    this.fitBtn.innerHTML = svg("fit");
    this.fitBtn.onclick = () => this.scene.fit();
    apron.append(canvas, this.banner, this.fitBtn);
    this.scene = new Scene(canvas, AIRPORTS[this.shift.airport]);
    this.hud = new Hud(this);
    this.el.append(this.hud.top, apron, this.hud.strip, this.hud.actions);
    root.append(this.el);
    if (!opts.demo) {
      this.coach = new Coach(this.el, this.shift.coach, opts.seen, opts.onSeen);
      this.bindInput(canvas);
    }
    this.layout();
    const onResize = () => this.layout();
    window.addEventListener("resize", onResize);
    this.cleanup.push(() => window.removeEventListener("resize", onResize));
    // The box around the airport also changes when bars around it do.
    const ro = new ResizeObserver(() => this.scene.resize());
    ro.observe(apron);
    this.cleanup.push(() => ro.disconnect());
  }

  destroy(): void {
    this.cleanup.forEach((f) => f());
    this.coach?.destroy();
    this.el.remove();
  }

  layout(): void {
    const wide = window.innerWidth / window.innerHeight > 1.150 && window.innerWidth >= 560;
    this.el.classList.toggle("wide", wide);
    this.scene.resize();
  }

  // ----- What the player does ---------------------------------------------------------------

  select(id: number): void {
    if (this.sel === id) return;
    this.sel = id;
    if (id >= 0) sfx.select();
  }

  assign(gate: number): void {
    const f = this.state.flights[this.sel];
    if (f && canAssign(this.state, f, gate)) {
      assignGate(this.state, f.id, gate);
      sfx.order();
    } else sfx.deny();
  }

  job(type: JobType): void {
    const f = this.state.flights[this.sel];
    if (!f) return;
    const job = jobOf(f, type);
    if (job?.st === "queued" && queuePlace(this.state, f.id, type) > 1) {
      rushJob(this.state, f.id, type);
      sfx.order();
      return;
    }
    if (!jobBlock(f, type) && orderJob(this.state, f.id, type)) sfx.order();
    else sfx.deny();
  }

  togglePause(): void {
    if (this.state.over) return;
    this.paused = !this.paused;
    (this.paused ? sfx.pause : sfx.resume)();
  }

  openMenu(): void {
    this.opts.onMenu();
  }

  private tap(sx: number, sy: number): void {
    const hit = this.scene.hit(this.state, sx, sy, this.time);
    if (!hit) {
      this.sel = -1;
      return;
    }
    if (hit.k === "flight") {
      const f = this.state.flights[hit.id];
      const sel = this.state.flights[this.sel];
      // Tapping the plane that stands on a gate while choosing a gate means that gate.
      if (sel?.st === "holding" && f.st !== "holding" && f.gate >= 0 && canAssign(this.state, sel, f.gate)) this.assign(f.gate);
      else this.select(hit.id);
      return;
    }
    const sel = this.state.flights[this.sel];
    if (sel?.st === "holding") this.assign(hit.id);
    else {
      const there = this.state.gates[hit.id].flight;
      if (there >= 0) this.select(there);
    }
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    const pos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      const p = pos(e);
      this.pointers.set(e.pointerId, { ...p, sx: p.x, sy: p.y, moved: false });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
        a.moved = b.moved = true;
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const now = pos(e);
      if (this.pointers.size === 1) {
        if (!p.moved && Math.hypot(now.x - p.sx, now.y - p.sy) > 9) p.moved = true;
        if (p.moved && this.scene.zoomed) this.scene.panBy(now.x - p.x, now.y - p.y);
      }
      p.x = now.x;
      p.y = now.y;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch > 0 && d > 0) this.scene.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch);
        this.pinch = d;
      }
    });
    const up = (e: PointerEvent) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (p && !p.moved && e.type === "pointerup") this.tap(p.x, p.y);
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const p = canvas.getBoundingClientRect();
        this.scene.zoomAt(e.clientX - p.left, e.clientY - p.top, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    const key = (e: KeyboardEvent) => {
      if (this.covered) return;
      if (e.code === "Space") {
        e.preventDefault();
        this.togglePause();
      } else if (e.code === "Escape") this.openMenu();
      else if (e.code === "Tab") {
        e.preventDefault();
        this.cycle(e.shiftKey ? -1 : 1);
      } else if (/^(Digit|Numpad)[1-9]$/.test(e.code)) {
        const n = Number(e.code.slice(-1)) - 1;
        const btn = this.hud.actions.querySelectorAll<HTMLButtonElement>(".act")[n];
        if (btn && !btn.disabled) btn.click();
      }
    };
    window.addEventListener("keydown", key);
    this.cleanup.push(() => window.removeEventListener("keydown", key));
  }

  /** Step through the flights that need attention (Tab key). */
  private cycle(dir: number): void {
    const list = this.state.flights.filter((f) => f.st === "holding" || HAS_GATE.includes(f.st));
    if (!list.length) return;
    const i = list.findIndex((f) => f.id === this.sel);
    this.select(list[(i + dir + list.length) % list.length].id);
  }

  // ----- Each frame -------------------------------------------------------------------------

  frame(dt: number): void {
    this.time += dt;
    const ev: Ev[] = [];
    this.frozen = !this.covered && !!this.coach?.update(this, dt);
    const running = !this.paused && !this.frozen && !this.covered && !this.state.over;
    if (running) {
      this.acc = Math.min(this.acc + dt * SPEED, 0.25 * SPEED);
      while (this.acc >= STEP && !this.state.over) {
        if (this.bot) botStep(this.state, this.bot);
        step(this.state, STEP, ev);
        this.acc -= STEP;
      }
    } else if (this.paused && !this.covered) this.state.pausedFor += dt;
    this.react(ev);

    // A plane that has left the gates can't be given orders any more.
    const sel = this.state.flights[this.sel];
    if (sel && sel.st !== "holding" && !HAS_GATE.includes(sel.st)) this.sel = -1;

    this.banner.classList.toggle("show", this.paused && !this.covered && !this.state.over);
    this.fitBtn.classList.toggle("show", this.scene.zoomed && !this.opts.demo);
    this.scene.draw(this.state, this.sel, this.time, running || this.opts.demo ? dt : 0, this.paused && !this.covered);
    if (!this.opts.demo) this.hud.update();

    if (this.state.over && !this.ended) {
      // Let the last moment sink in before the results come up.
      if (this.overAt < 0) this.overAt = this.time;
      if (this.time - this.overAt > (this.state.over === "lost" ? 1.400 : 0.7)) {
        this.ended = true;
        this.opts.onOver(this.state);
      }
    }
    if (!this.opts.demo && !this.state.over) {
      this.sinceSave += dt;
      if (this.sinceSave > 4) this.saveNow();
    }
  }

  saveNow(): void {
    this.sinceSave = 0;
    if (!this.opts.demo && !this.state.over && this.state.t > 1) this.opts.onSave(this.state);
  }

  private react(ev: Ev[]): void {
    const demo = !!this.opts.demo;
    const def = this.scene.def;
    for (const e of ev) {
      if (e.k === "offBlock") {
        const f = this.state.flights[e.id];
        const at = def.stand(f.gate, f.size);
        if (e.early >= 0) {
          this.scene.addFloater(at, `+${e.pts}`, "#14915a", true);
          this.scene.addFloater({ x: at.x, y: at.y + 34 }, e.mult > 1 ? `${T.onTime} x${e.mult}` : T.onTime, "#14915a");
        } else {
          this.scene.addFloater(at, `+${e.pts}`, "#c7343a", true);
          this.scene.addFloater({ x: at.x, y: at.y + 34 }, T.late, "#c7343a");
        }
        if (!demo) (e.early >= 0 ? sfx.onTime : sfx.late)();
      } else if (e.k === "diverted") {
        const h = def.hold;
        this.scene.addFloater({ x: h.cx, y: h.cy + 40 }, T.divertedFloat, "#c7343a", true);
        if (!demo) sfx.diverted();
      } else if (demo) continue;
      else if (e.k === "arrive") {
        sfx.arrive();
        if (this.state.holding.length >= this.state.holdSlots) sfx.warn();
        // Nothing picked yet: offer the new arrival straight away.
        if (this.sel < 0 && this.opts.seen.tapPlane) this.sel = e.id;
      } else if (e.k === "ready") sfx.ready();
      else if (e.k === "jobDone") sfx.jobDone();
      else if (e.k === "takeoff") sfx.takeoff();
      else if (e.k === "landed") sfx.landed();
      else if (e.k === "retimed") sfx.warn();
      else if (e.k === "over") (e.won ? sfx.win : sfx.lose)();
    }
  }
}
