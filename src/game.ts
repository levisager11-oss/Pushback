// One shift being played (or shown as a demo behind the menus).

import { music, radio, sfx } from "./audio/sfx";
import { applyCard, drawCards, nextWave, waveDone, type Card } from "./modes";
import { svg, type IconName } from "./render/icons";
import { Scene, type Mark } from "./render/scene";
import type { Mode } from "./save";
import { AIRPORTS } from "./sim/airport";
import { botStep, newBot, type Bot } from "./sim/bot";
import { assignGate, canAssign, canPlough, createSim, jobBlock, jobOf, orderJob, orderPlough, queuePlace, rushJob, step, upgradeState, type SimOpts } from "./sim/sim";
import type { Ev, JobType, ShiftDef, State } from "./sim/types";
import { T, cardText } from "./strings";
import { Coach } from "./ui/coach";
import { Hud, type HudHost } from "./ui/hud";

const STEP = 1 / 60;
/** Seconds without a touch, click or key before a paused airport stops being drawn again and again. */
const REST_AFTER = 4;
// For testing: ?speed=4 runs the clock faster (never slower: that would make high scores easy).
const TEST_SPEED = Math.min(8, Math.max(1, Number(new URLSearchParams(location.search).get("speed")) || 1));
const HAS_GATE = ["cleared", "landing", "taxiIn", "atGate"];
/** Things that happen once to a flight: in co-op a new state from the host can replay them, so they are shown only once. */
const ONCE = new Set<Ev["k"]>(["arrive", "landed", "ready", "takeoff", "offBlock", "diverted", "fault", "jobDone", "deiceExpired"]);

/** Something a player does, in a form that can be sent to the other players of a co-op room. */
export type Cmd = { a: "assign"; f: number; g: number } | { a: "job"; f: number; j: JobType } | { a: "pause"; on: boolean } | { a: "card"; i: number; w: number } | { a: "plough" };

/** `sel` for the airport's own card (weather, fuel, the runway) instead of a plane. */
export const OPS = -2;

/** What a co-op room adds to a shift. */
export interface NetHooks {
  /** A player here did something: the room decides who applies it. */
  local(c: Cmd): void;
  /** The player picked another plane (shown to the others). */
  selected(id: number): void;
}

export type { Mark } from "./render/scene";

export interface GameOpts {
  shift: ShiftDef;
  mode: Mode | "demo";
  sim?: SimOpts;
  resume?: State;
  /** 1 = normal, 0.75 = relaxed. */
  speed: number;
  lefty: boolean;
  subs: boolean;
  seen: Record<string, boolean>;
  onSeen: () => void;
  onMenu: () => void;
  onOver: (state: State) => void;
  onSave: (state: State) => void;
  onWave?: (wave: number) => void;
  /** Firsts worth counting: the player's first gate given, first plane sent off on time. */
  onMoment?: (what: "gate" | "pushback") => void;
  /** Co-op. */
  net?: NetHooks;
}

const CARD_ICON: Record<Card["k"], IconName> = { veh: "upgrade", gate: "plane", hold: "hold", crews: "clean", drive: "bolt", tanks: "fuel", time: "clock" };

export class Game implements HudHost {
  readonly el: HTMLElement;
  readonly scene: Scene;
  readonly hud: Hud;
  readonly shift: ShiftDef;
  readonly demo: boolean;
  state: State;
  sel = -1;
  paused = false;
  /** The menu or a results screen is open on top. */
  covered = false;
  /** Co-op, not the host: the host's game decides; this one follows it. */
  follower = false;
  /** Co-op: what the teammates have picked. */
  marks: Mark[] = [];
  /** Co-op: who paused the shift for everyone. */
  pausedBy = "";
  private frozen = false;
  private time = 0;
  /** The clock of the picture: it stops while the picture stands still, so a tap hits what is shown. */
  private anim = 0;
  /** When the player last touched, clicked or pressed a key (on `time`). */
  private lastInput = -99;
  /** What the picture showed when it was last drawn while standing still; a change draws it again. */
  private drawnSig = "";
  private still = false;
  private acc = 0;
  /** The automatic player (the demo behind the menus, and recording mode). */
  bot: Bot | null;
  private coach: Coach | null = null;
  private banner: HTMLElement;
  private fitBtn: HTMLElement;
  private subs: HTMLElement;
  private cardsEl: HTMLElement;
  private offering = false;
  private subUntil = 0;
  private sinceSave = 0;
  private ended = false;
  private busyFor = 0;
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; moved: boolean }>();
  private pinch = 0;
  private cleanup: (() => void)[] = [];
  private fired = new Set<string>();

  constructor(root: HTMLElement, private opts: GameOpts) {
    this.shift = opts.shift;
    this.demo = opts.mode === "demo";
    this.state = opts.resume ? upgradeState(opts.resume) : createSim(opts.shift, { ...opts.sim, endless: opts.mode === "endless" || opts.mode === "endlessOwn" });
    if (this.state.endless && !this.state.flights.length) nextWave(this.state, 4);
    // For testing co-op on the dev server: ?bot=1 lets a bot play the host's side (its orders reach the others with the state).
    // On the dev server, ?autoplay=1 lets a test player run any shift (for checking and for pictures of the game).
    const dev = import.meta.env.DEV ? new URLSearchParams(location.search) : null;
    this.bot = this.demo ? newBot(0.9) : dev && ((opts.net && dev.has("bot")) || dev.has("autoplay")) ? newBot(0.5) : null;
    if (this.demo && this.bot && !opts.resume) {
      // Start the demo in the middle of the action. Half as many steps as in play (the rule tests
      // play every shift with steps this long): this runs while the game starts.
      const ev: Ev[] = [];
      for (let i = 0; i < 45 * 30; i++) {
        botStep(this.state, this.bot);
        step(this.state, 2 * STEP, ev);
      }
    }

    const def = AIRPORTS[this.shift.airport];
    this.el = document.createElement("div");
    this.el.className = `game ${this.demo ? "demo" : ""} ${opts.lefty ? "lefty" : ""} ${def.jobs.length > 4 ? "manyjobs" : ""}`;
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
    this.fitBtn.onclick = () => (this.scene.zoomed ? this.scene.fit() : this.scene.home());
    this.subs = document.createElement("div");
    this.subs.className = "subs";
    this.cardsEl = document.createElement("div");
    this.cardsEl.className = "wavecards";
    apron.append(canvas, this.banner, this.subs, this.fitBtn);
    this.scene = new Scene(canvas, def);
    this.scene.setOpenGates(this.state.gates.flatMap((g, i) => (g.open ? [i] : [])));
    this.hud = new Hud(this);
    this.el.append(this.hud.top, apron, this.hud.strip, this.hud.actions, this.cardsEl);
    root.append(this.el);
    if (!this.demo) {
      if (!opts.net) this.coach = new Coach(this.el, opts.mode === "campaign" ? this.shift.coach : "", opts.seen, opts.onSeen);
      this.bindInput(canvas);
    }
    this.layout();
    const onResize = () => this.layout();
    window.addEventListener("resize", onResize);
    this.cleanup.push(() => window.removeEventListener("resize", onResize));
    // The box around the airport also changes when bars around it do.
    // A new size clears the canvas: draw it again at once, before the page is shown.
    const ro = new ResizeObserver(() => {
      if (this.scene.resize()) this.paint(0, false);
    });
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
    if (this.scene.resize()) this.drawnSig = "";
  }

  private paint(dt: number, running: boolean): void {
    this.anim += dt;
    this.scene.draw(this.state, this.sel, this.anim, running || this.demo ? dt : 0, this.paused && !this.covered, dt, this.marks);
  }

  /** The player touched, clicked or pressed a key: draw the airport live again for a while. */
  wake(): void {
    this.lastInput = this.time;
  }

  /**
   * How many times a second this game wants a frame. In play, phones get 60 and computers follow
   * their screen (Infinity). Behind the menus 30. Paused: full speed while a finger moves the view,
   * then a calm 30 on phones. A pause the player isn't touching, a menu over a shift and a finished
   * shift stand still: a few frames a second keep the clock and the bars going, and the airport is
   * drawn again only when something on it changes.
   */
  fps(touch: boolean): number {
    if (this.demo) return 30;
    if (this.covered) return this.opts.net && !this.state.over ? 30 : 15;
    const play = touch ? 60 : Infinity;
    if (!this.paused && !this.offering && !this.state.over) return play;
    const idle = this.time - this.lastInput;
    if (idle < 0.5) return play;
    if (idle > REST_AFTER && !this.scene.moving) return 15;
    return touch ? 30 : Infinity;
  }

  // ----- What the player does ---------------------------------------------------------------

  select(id: number): void {
    this.wake();
    const f = this.state.flights[id];
    // On a zoomed view, bring the plane's stand on screen.
    if (f && f.gate >= 0 && this.scene.zoomed) this.scene.reveal(this.scene.def.stand(f.gate, f.size));
    if (this.sel === id) return;
    this.sel = id;
    if (id >= 0 || id === OPS) sfx.select();
    this.opts.net?.selected(id);
  }

  assign(gate: number): void {
    const f = this.state.flights[this.sel];
    if (f && canAssign(this.state, f, gate)) this.act({ a: "assign", f: f.id, g: gate });
    else sfx.deny();
  }

  job(type: JobType): void {
    const f = this.state.flights[this.sel];
    if (!f) return;
    const job = jobOf(f, type);
    if ((job?.st === "queued" && queuePlace(this.state, f.id, type) > 1) || !jobBlock(f, type)) this.act({ a: "job", f: f.id, j: type });
    else sfx.deny();
  }

  /** Call the snow plough. */
  plough(): void {
    if (canPlough(this.state)) this.act({ a: "plough" });
    else sfx.deny();
  }

  togglePause(): void {
    if (this.state.over || this.offering) return;
    this.act({ a: "pause", on: !this.paused });
  }

  /** Do something now (alone), or hand it to the co-op room. */
  private act(c: Cmd): void {
    if (this.opts.net) this.opts.net.local(c);
    else this.apply(c, true);
  }

  /**
   * Carry out a player's command on this game's state. `mine` is true for this player's own
   * taps (they get the sounds); `by` names a teammate; `quiet` repeats a command without any
   * sound. Returns false if it can't be done (any more).
   */
  apply(c: Cmd, mine: boolean, by = "", quiet = false): boolean {
    const st = this.state;
    // An order changes the airport: draw it live again (also while paused).
    this.wake();
    if (c.a === "assign") {
      const f = st.flights[c.f];
      if (!f || !canAssign(st, f, c.g)) return false;
      assignGate(st, f.id, c.g);
      if (mine && !quiet) {
        this.opts.onMoment?.("gate");
        sfx.order();
        this.say("cleared", T.radio.cleared(f.call, AIRPORTS[st.airport].gates[c.g].label));
      }
      return true;
    }
    if (c.a === "job") {
      const f = st.flights[c.f];
      if (!f) return false;
      const job = jobOf(f, c.j);
      if (job?.st === "queued") {
        if (!rushJob(st, f.id, c.j)) return false;
        if (mine && !quiet) sfx.order();
        return true;
      }
      if (jobBlock(f, c.j) || !orderJob(st, f.id, c.j)) return false;
      if (mine && !quiet) {
        sfx.order();
        if (c.j === "pushback") this.say("push", T.radio.push(f.call));
      }
      return true;
    }
    if (c.a === "plough") {
      if (!orderPlough(st)) return false;
      if (mine && !quiet) {
        sfx.order();
        this.say("plough", T.radio.plough);
      }
      return true;
    }
    if (c.a === "pause") {
      if (st.over || this.paused === c.on) return this.paused === c.on;
      this.paused = c.on;
      this.pausedBy = c.on ? by : "";
      if (!quiet) (c.on ? sfx.pause : sfx.resume)();
      return true;
    }
    // A bonus card between endless waves.
    if (st.wave !== c.w || !st.offer[c.i]) return false;
    applyCard(st, st.offer[c.i]);
    st.offer = [];
    st.wave++;
    nextWave(st);
    this.scene.setOpenGates(st.gates.flatMap((g, i) => (g.open ? [i] : [])));
    this.closeOffer();
    if (!quiet) sfx.buy();
    this.opts.onWave?.(st.wave + 1);
    this.saveNow();
    return true;
  }

  openMenu(): void {
    this.opts.onMenu();
  }

  private tap(sx: number, sy: number): void {
    const hit = this.scene.hit(this.state, sx, sy, this.anim);
    if (!hit) {
      this.sel = -1;
      return;
    }
    if (hit.k === "runway") {
      this.select(OPS);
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
      if (this.covered || this.offering) return;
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

  // ----- Endless: a choice of bonuses after every wave ------------------------------------------

  private offer(): void {
    // In co-op only the host draws the cards; the others show what the host's state offers.
    if (!this.state.offer.length) {
      if (this.follower) return;
      this.state.offer = drawCards(this.state);
    }
    this.offering = true;
    if (!this.opts.net) this.paused = false;
    const cards = this.state.offer;
    const wave = this.state.wave;
    this.cardsEl.innerHTML = `<div class="wavebox"><h3>${T.endless.waveDone(this.state.wave + 1)}</h3><p>${this.opts.net ? T.coop.pickAny : T.endless.pick}</p><div class="wcards">${cards
      .map((c, i) => {
        const t = cardText(c);
        return `<button class="wcard" data-i="${i}">${svg(CARD_ICON[c.k])}<b>${t.title}</b><small>${t.sub}</small></button>`;
      })
      .join("")}</div></div>`;
    this.cardsEl.classList.add("show");
    sfx.ready();
    this.cardsEl.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
      if (!b) return;
      this.act({ a: "card", i: Number(b.dataset.i), w: wave });
    };
  }

  private closeOffer(): void {
    this.offering = false;
    this.cardsEl.classList.remove("show");
  }

  /**
   * Co-op: take over the host's state. Planes and trucks that jump a little are eased into
   * their new place instead.
   */
  adopt(next: State, paused: boolean, by = ""): void {
    this.scene.nudgeFrom(this.state, next, this.anim);
    const gatesBefore = this.state.gates.map((g) => g.open).join();
    this.state = next;
    this.drawnSig = "";
    if (this.paused !== paused) {
      this.paused = paused;
      this.pausedBy = paused ? by : "";
    }
    if (gatesBefore !== next.gates.map((g) => g.open).join()) this.scene.setOpenGates(next.gates.flatMap((g, i) => (g.open ? [i] : [])));
    if (this.offering && !next.offer.length) this.closeOffer();
  }

  /** Co-op: the host ended the shift. */
  end(final: State): void {
    this.adopt(final, false);
    if (this.ended) return;
    this.ended = true;
    this.opts.onOver(this.state);
  }

  /** A co-op shift (it can't be paused by leaving the page, and isn't kept). */
  get coop(): boolean {
    return !!this.opts.net;
  }

  /** Co-op: become the host (the old one left), or stop being it. */
  setFollower(on: boolean): void {
    this.follower = on;
  }

  /** Run the clock forward (co-op: catching up with the host after a snapshot). */
  advance(seconds: number): void {
    if (this.paused || this.state.over) return;
    const ev: Ev[] = [];
    for (let t = 0; t < seconds && !this.state.over; t += STEP) step(this.state, STEP, ev);
  }

  // ----- Each frame -------------------------------------------------------------------------

  frame(dt: number): void {
    this.time += dt;
    const ev: Ev[] = [];
    this.frozen = !this.covered && !this.offering && !!this.coach?.update(this, dt);
    // In co-op the shift goes on for the others while one player has the menu open.
    const covered = this.covered && !this.opts.net;
    const running = !this.paused && !this.frozen && !covered && !this.offering && !this.state.over;
    if (running) {
      const speed = this.opts.speed * TEST_SPEED;
      this.acc = Math.min(this.acc + dt * speed, 0.25 * Math.max(1, speed));
      while (this.acc >= STEP && !this.state.over) {
        if (this.bot && !this.follower) botStep(this.state, this.bot);
        step(this.state, STEP, ev);
        this.acc -= STEP;
      }
    } else if ((this.paused || covered) && !this.state.over && !this.offering && !this.follower) this.state.pausedFor += dt; // the menu counts as a pause too
    this.react(ev);
    if (this.state.endless && !this.state.over && !this.offering && !this.demo && waveDone(this.state)) this.offer();

    // A plane that has left the gates can't be given orders any more.
    const sel = this.state.flights[this.sel];
    if (sel && sel.st !== "holding" && !HAS_GATE.includes(sel.st)) this.sel = -1;

    this.banner.classList.toggle("show", this.paused && !this.covered && !this.state.over);
    const pauseText = this.pausedBy ? T.coop.pausedBy(this.pausedBy) : T.paused;
    if (this.banner.dataset.v !== pauseText) {
      this.banner.dataset.v = pauseText;
      this.banner.querySelector("b")!.textContent = pauseText;
    }
    this.fitBtn.classList.toggle("show", (this.scene.zoomed || this.scene.homeIsCloser) && !this.demo);
    this.subs.classList.toggle("show", this.time < this.subUntil && !this.paused);
    // Standing still (see fps): draw only when what the picture shows has changed.
    const still = !this.demo && !running && !(this.frozen && !this.paused) && !this.scene.moving && (covered || this.time - this.lastInput > REST_AFTER);
    if (still !== this.still) {
      this.still = still;
      // The pulsing cards and buttons hold still too.
      this.el.classList.toggle("still", still);
    }
    const sig = still ? `${this.sel}|${this.paused}|${this.covered}|${this.state.over}|${this.offering}|${this.state.flights.length}|${this.marks.map((m) => m.id).join()}` : "";
    if (!still || sig !== this.drawnSig) {
      this.paint(dt, running);
      this.drawnSig = sig;
    }
    if (!this.demo) {
      this.hud.update();
      this.tuneMusic(dt);
    }

    // Co-op: a follower's own clock may run ahead into the end; only the host's word ends the shift.
    if (this.state.over && !this.ended && !this.follower) {
      // Hand the result over at once, so closing the page now can't lose it or bring the shift back.
      this.ended = true;
      this.opts.onOver(this.state);
    }
    if (!this.demo && !this.state.over) {
      this.sinceSave += dt;
      if (this.sinceSave > 4) this.saveNow();
    }
  }

  /** Calm music while it is quiet, the busy track when most gates are working. */
  private tuneMusic(dt: number): void {
    if (this.state.over || this.covered) return;
    const active = this.state.flights.filter((f) => f.st === "holding" || HAS_GATE.includes(f.st)).length;
    const open = this.state.gates.filter((g) => g.open).length;
    const busy = active >= Math.max(3, open);
    this.busyFor = busy ? Math.min(6, this.busyFor + dt) : Math.max(0, this.busyFor - dt * 0.5);
    if (this.busyFor > 4) music("busy");
    else if (this.busyFor < 1) music("calm");
  }

  /** Settings changed from the menu while the shift is open. */
  applySettings(lefty: boolean, subs: boolean): void {
    this.el.classList.toggle("lefty", lefty);
    this.opts.subs = subs;
  }

  /** Time the page was hidden counts as a pause. */
  addPause(seconds: number): void {
    if (!this.state.over) this.state.pausedFor += seconds;
  }

  saveNow(): void {
    this.sinceSave = 0;
    // A co-op shift can't be resumed alone, so it isn't kept.
    if (!this.demo && !this.opts.net && !this.state.over && this.state.t > 1) this.opts.onSave(this.state);
  }

  /** A line on the radio, with its text on screen if subtitles are on. */
  private say(line: string, text: string): void {
    if (this.demo) return;
    radio(line);
    if (!this.opts.subs) return;
    this.subs.textContent = text;
    this.subUntil = this.time + 3.200;
  }

  /** Weather and supplies: a sound, a word on the radio and a note on the airport. */
  private opsEvent(k: "ferry" | "gustSoon" | "gust" | "snowed" | "sweep" | "ploughed"): void {
    const def = this.scene.def;
    const rw = def.runway;
    const mid = { x: (rw.x1 + rw.x2) / 2, y: rw.y - 40 };
    if (k === "ferry" && def.dock) {
      this.scene.addFloater({ x: def.dock.x + 60, y: def.dock.y - 30 }, T.ops.ferryIn, "#b96f00", true);
      sfx.ferry();
    } else if (k === "gustSoon") {
      this.scene.addFloater(mid, T.ops.gustSoon, "#c7343a", true);
      sfx.warn();
      this.say("gust", T.radio.gust);
    } else if (k === "gust") sfx.gust();
    else if (k === "sweep") sfx.plough();
    else if (k === "snowed") {
      this.scene.addFloater(mid, T.ops.snowed, "#c7343a", true);
      sfx.warn();
      this.say("snow", T.radio.snow);
    } else {
      this.scene.addFloater(mid, T.ops.cleared, "#14915a", true);
      sfx.jobDone();
    }
  }

  private react(ev: Ev[]): void {
    const demo = this.demo;
    const def = this.scene.def;
    for (const e of ev) {
      if (this.opts.net && ONCE.has(e.k) && "id" in e) {
        const key = `${e.k}:${e.id}:${"job" in e ? e.job : ""}`;
        if (this.fired.has(key)) continue;
        this.fired.add(key);
      }
      const f = "id" in e ? this.state.flights[e.id] : null;
      if (e.k === "ferry" || e.k === "gustSoon" || e.k === "gust" || e.k === "snowed" || e.k === "sweep" || e.k === "ploughed") {
        // In co-op a new state from the host can replay these: show each once.
        const key = `${e.k}:${Math.round(this.state.ops?.ferry ?? 0)}:${Math.round(this.state.ops?.gustAt ?? 0)}:${this.state.tally.plough ?? 0}`;
        if (this.fired.has(key)) continue;
        this.fired.add(key);
        if (!demo) this.opsEvent(e.k);
        continue;
      }
      if (e.k === "offBlock" && f) {
        const at = def.stand(f.gate, f.size);
        if (e.early >= 0) {
          if (!demo) this.opts.onMoment?.("pushback");
          this.scene.addFloater(at, `+${e.pts}`, "#14915a", true);
          this.scene.addFloater({ x: at.x, y: at.y + 34 }, e.mult > 1 ? `${T.onTime} x${e.mult}` : T.onTime, "#14915a");
        } else {
          this.scene.addFloater(at, `+${e.pts}`, "#c7343a", true);
          this.scene.addFloater({ x: at.x, y: at.y + 34 }, T.late, "#c7343a");
          this.say("late", T.radio.late(f.call));
        }
        if (!demo) (e.early >= 0 ? sfx.onTime : sfx.late)();
      } else if (e.k === "diverted" && f) {
        const h = def.hold;
        this.scene.addFloater({ x: h.cx, y: h.cy + 40 }, T.divertedFloat, "#c7343a", true);
        if (!demo) sfx.diverted();
        this.say("diverted", T.radio.diverted(f.call));
      } else if (e.k === "fault" && f) {
        this.scene.addFloater(def.stand(f.gate, f.size), T.faultFloat, "#c7343a", true);
        if (!demo) sfx.fault();
        this.say("fault", T.radio.fault(f.call));
      } else if (e.k === "deiceExpired" && f) {
        this.scene.addFloater(def.stand(f.gate, f.size), T.iceFloat, "#c7343a", true);
        if (!demo) sfx.warn();
      } else if (demo || !f) {
        if (e.k === "over" && !demo) (e.won ? sfx.win : sfx.lose)();
      } else if (e.k === "arrive") {
        sfx.arrive();
        if (this.state.holding.length >= this.state.holdSlots) {
          sfx.warn();
          this.say("holdfull", T.radio.holdFull);
        } else if (f.special === "vip") this.say("vip", T.radio.vip(f.call));
        else if (f.special === "med") this.say("med", T.radio.med(f.call));
        else this.say("arrive", T.radio.arrive(f.call));
        // Nothing picked yet: offer the new arrival straight away.
        if (this.sel < 0 && (this.opts.seen.tapPlane || this.opts.net)) this.sel = e.id;
      } else if (e.k === "ready") {
        sfx.ready();
        this.say("ready", T.radio.ready(f.call));
      } else if (e.k === "jobDone") {
        sfx.jobDone();
        if (e.job === "deice") sfx.spray();
      } else if (e.k === "jobStart") {
        if (e.job === "deice") sfx.spray();
      } else if (e.k === "takeoff") {
        sfx.takeoff();
        this.say("takeoff", T.radio.takeoff(f.call));
      } else if (e.k === "landed") sfx.landed();
      else if (e.k === "retimed") sfx.warn();
    }
  }
}
