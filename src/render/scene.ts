// Draws the airport and everything on it, and answers "what did the player tap?".

import { PLANE, type AirportDef, type Theme } from "../sim/airport";
import { angDiff, clamp, lerp, spline, type Pt } from "../sim/geom";
import { AIRLINES, VEH, canAssign, flightPose, gusting, prereqOk, runwayShut, serviceDone, type Pose } from "../sim/sim";
import type { Flight, JobType, State, Vehicle } from "../sim/types";

/** A teammate's pick in co-op. */
export interface Mark {
  id: number;
  color: string;
  initial: string;
}
import { JOB_COLOR, drawIcon, type IconName } from "./icons";
import { drawPlane, drawPlaneShadow, drawVehicle } from "./sprites";

export interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  t: number;
  big: boolean;
}

export type Hit = { k: "flight"; id: number } | { k: "gate"; id: number } | { k: "runway" } | null;

const C = {
  foam: "rgba(255,255,255,.55)",
  yellow: "#f4c531",
  ink: "#14213d",
  good: "#22b573",
  warn: "#f5a623",
  bad: "#e5484d",
};

interface Look {
  bgTop: string;
  bgBot: string;
  ground: string;
  apron: string;
  apronEdge: string;
  taxi: string;
  runway: string;
  shoulder: string;
  road: string;
  roof: string;
  tree: string;
  treeDark: string;
  night: boolean;
}

/** How wide a stand of each size is. */
const PITCH = { S: 200, M: 250, L: 320 };

/**
 * The sharpest the canvas is drawn. Phones are drawn at 2x at most: on their 3x screens it looks the
 * same at arm's length with a third fewer pixels than 2.5x, which saves battery and heat.
 */
const MAX_DPR = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 2 : 2.5;

/** Below this many pixels per world unit, planes get too small to read on a phone. */
const COMFORT = 0.36;

const LOOK: Record<Theme, Look> = {
  island: { bgTop: "#7fd0dc", bgBot: "#58b9cf", ground: "#b9dc9f", apron: "#e3e7ea", apronEdge: "#cdd3d8", taxi: "#9aa6b1", runway: "#4b5763", shoulder: "#d9cfae", road: "#c9d0d6", roof: "#ff7a59", tree: "#4fae6b", treeDark: "#3c8f55", night: false },
  country: { bgTop: "#b3d98f", bgBot: "#a3cf83", ground: "#aed58b", apron: "#e6e9e4", apronEdge: "#cfd5c8", taxi: "#9ea8a4", runway: "#4d5860", shoulder: "#c4d3a0", road: "#ccd2cc", roof: "#3b6fe0", tree: "#4a9a52", treeDark: "#357a3e", night: false },
  winter: { bgTop: "#f2f6f9", bgBot: "#e2ebf2", ground: "#eaf1f6", apron: "#dbe3ea", apronEdge: "#c3ced9", taxi: "#93a1b0", runway: "#465360", shoulder: "#f8fbfd", road: "#c2ccd6", roof: "#3aa7d9", tree: "#3f7f66", treeDark: "#2f6450", night: false },
  city: { bgTop: "#d9dee3", bgBot: "#ccd3da", ground: "#d3d9de", apron: "#e6e9ec", apronEdge: "#c5ccd3", taxi: "#98a3ae", runway: "#48535e", shoulder: "#bcc5cd", road: "#c9d0d6", roof: "#7a4fd6", tree: "#5aa867", treeDark: "#418a4f", night: false },
  night: { bgTop: "#cfd6de", bgBot: "#c2cad4", ground: "#c8d0d8", apron: "#e2e6ea", apronEdge: "#bec6cf", taxi: "#96a1ad", runway: "#454f5a", shoulder: "#b4bdc7", road: "#c6cdd4", roof: "#e0a526", tree: "#5aa867", treeDark: "#418a4f", night: true },
  desert: { bgTop: "#f0dcab", bgBot: "#e6cd95", ground: "#ead3a0", apron: "#ecebe6", apronEdge: "#d6d1c3", taxi: "#a6a59c", runway: "#4e555c", shoulder: "#dcc58e", road: "#d3d0c6", roof: "#e86a3a", tree: "#5aa36a", treeDark: "#428651", night: false },
  coast: { bgTop: "#bfe0a0", bgBot: "#a9d58e", ground: "#b4da98", apron: "#e6e9ea", apronEdge: "#cbd2d6", taxi: "#9aa5af", runway: "#49545f", shoulder: "#cfd9b0", road: "#cad1d6", roof: "#1fa3a3", tree: "#4fa560", treeDark: "#3a874a", night: false },
  rock: { bgTop: "#5fa8c4", bgBot: "#3f8db0", ground: "#a7c78e", apron: "#e1e5e8", apronEdge: "#c9cfd4", taxi: "#98a3ad", runway: "#4a5560", shoulder: "#cdc6ae", road: "#c7ced4", roof: "#ec4899", tree: "#5e9e63", treeDark: "#467d4b", night: false },
  peak: { bgTop: "#eef3f8", bgBot: "#dfe7ef", ground: "#edf2f7", apron: "#d8e0e8", apronEdge: "#c0cbd6", taxi: "#909eae", runway: "#45525f", shoulder: "#f7fafc", road: "#bfc9d3", roof: "#0e7490", tree: "#3d7a63", treeDark: "#2c5f4c", night: false },
  freight: { bgTop: "#c6ced8", bgBot: "#b8c1cc", ground: "#c2cad3", apron: "#dfe3e8", apronEdge: "#bac3cc", taxi: "#939eab", runway: "#434d58", shoulder: "#aeb8c3", road: "#c3cad2", roof: "#65a30d", tree: "#5aa867", treeDark: "#418a4f", night: true },
  mega: { bgTop: "#cbdcc0", bgBot: "#bcd2ae", ground: "#c4d6b6", apron: "#e7e9eb", apronEdge: "#c8ced4", taxi: "#99a4ae", runway: "#47525d", shoulder: "#c7d1b6", road: "#cad0d5", roof: "#1e3a8a", tree: "#51a061", treeDark: "#3b8249", night: false },
};

/** How dark it is: the night airports all the time, the mountain as its short day ends. */
export function darkness(def: AirportDef, state: State): number {
  if (LOOK[def.theme].night) return 1;
  if (!def.dusk) return 0;
  const k = clamp((state.t - 50) / 230, 0, 1);
  return k * k * (3 - 2 * k) * 0.85;
}

export class Scene {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  def: AirportDef;
  w = 1;
  h = 1;
  dpr = 1;
  /** World point at the middle of the view, and pixels per world unit. */
  cam = { x: 0, y: 0, z: 1 };
  fitZ = 1;
  /** On upright screens the airport is shown turned a quarter, so it fills the height. */
  turned = false;
  /** "home" and "fit" follow the screen size; "free" is where the player put the view. */
  private view: "home" | "fit" | "free" = "home";
  private target: Pt | null = null;
  private openGates: number[] = [];
  floaters: Floater[] = [];
  /** Smoothed headings of vehicles, so they turn instead of snapping. */
  private vAng = new Map<number, number>();
  private landPath: Path2D | null = null;
  private grassPath: Path2D | null = null;
  /** Co-op: planes and trucks that jumped when the host's state came in, eased back over a moment. */
  private nudges = new Map<string, { dx: number; dy: number; at: number }>();

  constructor(canvas: HTMLCanvasElement, def: AirportDef) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.def = def;
  }

  /** The view is still easing somewhere, or planes are being eased into place: keep drawing. */
  get moving(): boolean {
    return !!this.target || this.nudges.size > 0;
  }

  setAirport(def: AirportDef): void {
    this.def = def;
    this.landPath = this.grassPath = null;
    this.vAng.clear();
    this.home();
  }

  /** Match the canvas to its box on the page. Returns true if the size changed. */
  resize(): boolean {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (w === this.w && h === this.h && dpr === this.dpr) return false;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const turnedBefore = this.turned;
    this.measure();
    // Keep the player's own view if they moved it; otherwise frame the airport again for the new size.
    if (this.view === "free" && turnedBefore === this.turned) this.clampCam();
    else if (this.view === "fit") this.fit();
    else this.home();
    return true;
  }

  private measure(): void {
    const { w: W, h: H } = this.def.world;
    const straight = Math.min(this.w / W, this.h / H);
    const quarter = Math.min(this.w / H, this.h / W);
    this.turned = quarter > straight * 1.080;
    this.fitZ = this.turned ? quarter : straight;
  }

  /** The whole airport. */
  fit(): void {
    const { w: W, h: H } = this.def.world;
    this.measure();
    this.cam = { x: W / 2, y: H / 2, z: this.fitZ };
    this.view = "fit";
    this.target = null;
  }

  /**
   * The view a shift starts with: the whole airport where that is big enough to read, otherwise
   * closer in on the gates (the rest is a drag away, and markers at the edge point to it).
   */
  home(): void {
    const def = this.def;
    const { w: W, h: H } = def.world;
    this.measure();
    const cover = this.turned ? Math.max(this.w / H, this.h / W) : Math.max(this.w / W, this.h / H);
    const z = clamp(COMFORT, this.fitZ, Math.max(this.fitZ, cover));
    const open = this.openGates.length ? this.openGates : def.gates.map((g) => g.id);
    const gx = open.reduce((a, id) => a + def.gates[id].x, 0) / open.length;
    this.cam = { x: z > this.fitZ * 1.020 ? gx : W / 2, y: z > this.fitZ * 1.020 ? (def.roadY + def.laneY) / 2 + 30 : H / 2, z };
    this.clampCam();
    this.view = "home";
    this.target = null;
  }

  /** Which gates are in use, so the starting view can centre on them. */
  setOpenGates(ids: number[]): void {
    this.openGates = ids;
  }

  /** Glide the view so this spot is on screen (used when a plane out of view is picked). */
  reveal(p: Pt): void {
    const s = this.toScreen(p);
    const pad = 70;
    if (s.x > pad && s.x < this.w - pad && s.y > pad && s.y < this.h - pad) return;
    this.target = { x: p.x, y: p.y };
  }

  private clampCam(): void {
    const { w: W, h: H } = this.def.world;
    this.cam.z = clamp(this.cam.z, this.fitZ, Math.max(this.fitZ * 3.200, 1.100));
    const hw = (this.turned ? this.h : this.w) / 2 / this.cam.z;
    const hh = (this.turned ? this.w : this.h) / 2 / this.cam.z;
    this.cam.x = hw >= W / 2 ? W / 2 : clamp(this.cam.x, hw, W - hw);
    this.cam.y = hh >= H / 2 ? H / 2 : clamp(this.cam.y, hh, H - hh);
  }

  /** Is the starting view closer in than the whole airport (so there is something to switch between)? */
  get homeIsCloser(): boolean {
    const { w: W, h: H } = this.def.world;
    const cover = this.turned ? Math.max(this.w / H, this.h / W) : Math.max(this.w / W, this.h / H);
    return clamp(COMFORT, this.fitZ, Math.max(this.fitZ, cover)) > this.fitZ * 1.020;
  }

  get zoomed(): boolean {
    return this.cam.z > this.fitZ * 1.020;
  }

  panBy(dx: number, dy: number): void {
    this.view = "free";
    this.target = null;
    if (this.turned) {
      this.cam.x += dy / this.cam.z;
      this.cam.y -= dx / this.cam.z;
    } else {
      this.cam.x -= dx / this.cam.z;
      this.cam.y -= dy / this.cam.z;
    }
    this.clampCam();
  }

  /** Zoom by a factor, keeping the world point under screen point (sx, sy) in place. */
  zoomAt(sx: number, sy: number, factor: number): void {
    this.view = "free";
    this.target = null;
    const before = this.toWorld(sx, sy);
    this.cam.z *= factor;
    this.clampCam();
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.clampCam();
  }

  toWorld(sx: number, sy: number): Pt {
    const dx = (sx - this.w / 2) / this.cam.z;
    const dy = (sy - this.h / 2) / this.cam.z;
    return this.turned ? { x: this.cam.x - dy, y: this.cam.y + dx } : { x: this.cam.x + dx, y: this.cam.y + dy };
  }

  toScreen(p: Pt): Pt {
    const dx = (p.x - this.cam.x) * this.cam.z;
    const dy = (p.y - this.cam.y) * this.cam.z;
    return this.turned ? { x: this.w / 2 + dy, y: this.h / 2 - dx } : { x: this.w / 2 + dx, y: this.h / 2 + dy };
  }

  /** Run a drawing with (x, y) as the origin and the page's "up" as up, however the view is turned. */
  private upright(ctx: CanvasRenderingContext2D, x: number, y: number, fn: () => void): void {
    ctx.save();
    ctx.translate(x, y);
    if (this.turned) ctx.rotate(Math.PI / 2);
    fn();
    ctx.restore();
  }

  /** Where a plane in the holding pattern is drawn. */
  holdPose(state: State, f: Flight, time: number): Pose {
    const h = this.def.hold;
    const i = state.holding.indexOf(f.id);
    const th = time * 0.55 + (i * Math.PI * 2) / Math.max(state.holdSlots, 1);
    return { x: h.cx + Math.cos(th) * h.rx, y: h.cy + Math.sin(th) * h.ry, a: Math.atan2(Math.cos(th) * h.ry, -Math.sin(th) * h.rx), alt: 1 };
  }

  poseOf(state: State, f: Flight, time: number): Pose | null {
    if (f.st === "holding" || f.st === "cleared") return this.holdPose(state, f, time);
    return flightPose(this.def, f);
  }

  /** Remember how far things move when a new state replaces the old one, to ease them across. */
  nudgeFrom(prev: State, next: State, time: number): void {
    if (prev.airport !== next.airport) return;
    // Where things are drawn now includes what is left of an earlier easing.
    const left = new Map<string, { x: number; y: number }>();
    for (const key of [...this.nudges.keys()]) left.set(key, this.nudge(key, time));
    for (const v of next.vehicles) {
      const o = prev.vehicles[v.id];
      if (!o) continue;
      const was = left.get(`v${v.id}`);
      const dx = o.x + (was?.x ?? 0) - v.x;
      const dy = o.y + (was?.y ?? 0) - v.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5 && d < 180) this.nudges.set(`v${v.id}`, { dx, dy, at: time });
    }
    for (const f of next.flights) {
      const o = prev.flights[f.id];
      if (!o || o.st === "holding" || f.st === "holding") continue;
      const a = this.poseOf(prev, o, time);
      const b = this.poseOf(next, f, time);
      if (!a || !b || (a.alt > 0) !== (b.alt > 0)) continue;
      const was = left.get(`f${f.id}`);
      const dx = a.x + (was?.x ?? 0) - b.x;
      const dy = a.y + (was?.y ?? 0) - b.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.5 && d < 240) this.nudges.set(`f${f.id}`, { dx, dy, at: time });
    }
  }

  private nudge(key: string, time: number): { x: number; y: number } {
    const n = this.nudges.get(key);
    if (!n) return { x: 0, y: 0 };
    const k = 1 - (time - n.at) / 0.4;
    if (k <= 0) {
      this.nudges.delete(key);
      return { x: 0, y: 0 };
    }
    return { x: n.dx * k * k, y: n.dy * k * k };
  }

  /** Markers at the edge of the screen for planes that are out of view. */
  private edgeMarks(state: State): { id: number; x: number; y: number; a: number; left: number; ready: boolean }[] {
    const out: { id: number; x: number; y: number; a: number; left: number; ready: boolean }[] = [];
    if (!this.zoomed) return out;
    const m = 24;
    for (const f of state.flights) {
      if (f.st !== "atGate" && f.st !== "taxiIn" && f.st !== "landing" && f.st !== "cleared") continue;
      const s = this.toScreen(this.def.stand(f.gate, f.size));
      if (s.x > -10 && s.x < this.w + 10 && s.y > -10 && s.y < this.h + 10) continue;
      const x = clamp(s.x, m, this.w - m);
      const y = clamp(s.y, m + 34, this.h - m);
      out.push({ id: f.id, x, y, a: Math.atan2(s.y - y, s.x - x), left: f.std - state.t, ready: f.st === "atGate" && serviceDone(f) });
    }
    return out;
  }

  private drawEdge(ctx: CanvasRenderingContext2D, state: State, time: number): void {
    for (const e of this.edgeMarks(state)) {
      const col = e.left < 0 ? C.bad : e.left < 12 ? C.warn : e.ready ? C.good : C.ink;
      const pulse = e.ready || e.left < 12 ? 1 + 0.08 * Math.sin(time * 7) : 1;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(Math.cos(e.a) * 24, Math.sin(e.a) * 24);
      ctx.lineTo(Math.cos(e.a + 0.75) * 14, Math.sin(e.a + 0.75) * 14);
      ctx.lineTo(Math.cos(e.a - 0.75) * 14, Math.sin(e.a - 0.75) * 14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "800 12px ui-rounded, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(e.left >= 0 ? `${Math.ceil(e.left)}` : `+${Math.ceil(-e.left)}`, 0, 0.5);
      ctx.restore();
    }
  }

  hit(state: State, sx: number, sy: number, time: number): Hit {
    for (const e of this.edgeMarks(state)) if (Math.hypot(e.x - sx, e.y - sy) < 24) return { k: "flight", id: e.id };
    const pad = 26; // a finger is not a mouse pointer
    let best: Hit = null;
    let bestD = Infinity;
    for (const f of state.flights) {
      const p = this.poseOf(state, f, time);
      if (!p) continue;
      const s = this.toScreen(p);
      const reach = Math.max(pad, (PLANE[f.size].len / 2 + 8) * this.cam.z);
      const d = Math.hypot(s.x - sx, s.y - sy);
      if (d < reach && d < bestD) {
        best = { k: "flight", id: f.id };
        bestD = d;
      }
    }
    if (best) return best;
    const wp = this.toWorld(sx, sy);
    const rw = this.def.runway;
    if (this.def.snow && wp.x > rw.x1 && wp.x < rw.x2 && Math.abs(wp.y - rw.y) < rw.w / 2 + 20) return { k: "runway" };
    for (const g of this.def.gates) {
      if (!state.gates[g.id].open) continue;
      const c = this.def.stand(g.id, g.size);
      const half = PLANE[g.size].span / 2 + 20;
      if (Math.abs(wp.x - c.x) < half && wp.y > g.noseY - 30 && wp.y < this.def.laneY - 20) return { k: "gate", id: g.id };
    }
    return null;
  }

  // -------------------------------------------------------------------------------------------

  draw(state: State, sel: number, time: number, dt: number, paused: boolean, frameDt = dt, marks: Mark[] = []): void {
    const ctx = this.ctx;
    const def = this.def;
    if (this.target) {
      const k = Math.min(1, frameDt * 7);
      const px = this.cam.x;
      const py = this.cam.y;
      this.cam.x += (this.target.x - px) * k;
      this.cam.y += (this.target.y - py) * k;
      this.clampCam();
      // Arrived, or as close as the edge of the airport allows.
      if (Math.hypot(this.cam.x - px, this.cam.y - py) < 0.4) this.target = null;
      this.view = "free";
    }
    const z = this.cam.z;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const look = LOOK[def.theme];
    const sea = ctx.createLinearGradient(0, 0, 0, this.h);
    sea.addColorStop(0, look.bgTop);
    sea.addColorStop(1, look.bgBot);
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, this.w, this.h);

    ctx.save();
    ctx.translate(this.w / 2, this.h / 2);
    if (this.turned) ctx.rotate(-Math.PI / 2);
    ctx.scale(z, z);
    ctx.translate(-this.cam.x, -this.cam.y);
    this.drawGround(ctx, look, state, sel, time);
    if (state.ops) this.drawOps(ctx, state, time);

    const selFlight = sel >= 0 ? state.flights[sel] : null;
    const poses = new Map<number, Pose>();
    for (const f of state.flights) {
      const p = this.poseOf(state, f, time);
      if (!p) continue;
      const n = this.nudges.size ? this.nudge(`f${f.id}`, time) : null;
      poses.set(f.id, n && (n.x || n.y) ? { ...p, x: p.x + n.x, y: p.y + n.y } : p);
    }

    // Rings painted on the ground under parked planes: how much time is left.
    for (const f of state.flights) {
      if (f.st !== "atGate" && f.st !== "taxiIn") continue;
      const c = def.stand(f.gate, f.size);
      const r = PLANE[f.size].len / 2 + 15;
      const left = f.std - state.t;
      const total = f.std - f.arriveAt;
      ctx.lineWidth = 7;
      ctx.strokeStyle = "rgba(255,255,255,.7)";
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
      const col = left < 0 ? C.bad : left < 12 ? C.warn : C.good;
      ctx.strokeStyle = col;
      ctx.lineCap = "round";
      ctx.globalAlpha = left < 0 ? 0.55 + 0.45 * Math.sin(time * 8) ** 2 : 1;
      ctx.beginPath();
      const frac = left < 0 ? 1 : clamp(left / total, 0.004, 1);
      ctx.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineCap = "butt";
    }
    if (selFlight) {
      const p = poses.get(selFlight.id);
      if (p && p.alt === 0) {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 3.500;
        ctx.setLineDash([12, 9]);
        ctx.lineDashOffset = -time * 26;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLANE[selFlight.size].len / 2 + 27, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    for (const f of state.flights) {
      const p = poses.get(f.id);
      if (p && p.alt === 0) drawPlaneShadow(ctx, f.size, p.x, p.y, p.a, 0);
    }

    // Hoses and belts between a working truck and its plane.
    for (const v of state.vehicles) {
      if (v.st !== "working" || v.type === "tug" || v.type === "plough") continue;
      const f = state.flights[v.flight];
      const c = def.stand(f.gate, f.size);
      const tx = v.type === "fuel" ? c.x - PLANE[f.size].span * 0.3 : v.x < c.x ? c.x - 6 : c.x + 6;
      ctx.strokeStyle = JOB_COLOR[v.type];
      ctx.lineWidth = v.type === "fuel" ? 3 : 6;
      ctx.lineCap = "round";
      ctx.setLineDash(v.type === "fuel" ? [] : [5, 5]);
      ctx.lineDashOffset = -time * 20;
      ctx.beginPath();
      ctx.moveTo(v.x, v.y);
      ctx.lineTo(tx, v.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = "butt";
    }

    const vScale = clamp(Math.sqrt(0.52 / z), 1, 1.350);
    for (const v of state.vehicles) {
      const a = this.vehAngle(v, dt);
      const moving = v.st === "toJob" || v.st === "toDepot";
      // Keep right, so trucks going opposite ways don't drive through each other.
      const off = moving ? 7 : 0;
      const n = this.nudges.size ? this.nudge(`v${v.id}`, time) : { x: 0, y: 0 };
      drawVehicle(ctx, v.type, v.x + n.x - Math.sin(a) * off, v.y + n.y + Math.cos(a) * off, a, vScale, v.st === "working" || v.st === "pushing", time);
      if (v.st === "refill") {
        const k = clamp(v.t / VEH[v.type].refill, 0, 1);
        ctx.strokeStyle = "rgba(255,255,255,.9)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(v.x, v.y, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = JOB_COLOR[v.type];
        ctx.beginPath();
        ctx.arc(v.x, v.y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
      }
    }

    const order = [...state.flights].filter((f) => poses.has(f.id)).sort((a, b) => poses.get(a.id)!.alt - poses.get(b.id)!.alt);
    for (const f of order) {
      const p = poses.get(f.id)!;
      if (p.alt > 0) drawPlaneShadow(ctx, f.size, p.x, p.y, p.a, p.alt);
      const engines = f.st !== "atGate" || f.readyAt > 0;
      drawPlane(ctx, f.size, p.x, p.y, p.a, p.alt, AIRLINES[f.airline].color, time, engines);
    }
    if (state.ops) this.drawWeather(ctx, state, time);
    const dark = darkness(def, state);
    if (dark > 0) this.drawNight(ctx, state, poses, time, dark);
    ctx.restore();

    this.drawHold(ctx, state, sel, time);
    if (marks.length) this.drawMarks(ctx, state, poses, marks, time);
    this.drawBadges(ctx, state, time);
    this.drawEdge(ctx, state, time);
    this.drawFloaters(ctx, dt);

    if (paused) {
      ctx.fillStyle = "rgba(20,33,61,.16)";
      ctx.fillRect(0, 0, this.w, this.h);
    }
  }

  private vehAngle(v: Vehicle, dt: number): number {
    const cur = this.vAng.get(v.id);
    if (cur === undefined || dt <= 0) {
      this.vAng.set(v.id, v.a);
      return v.a;
    }
    const next = cur + angDiff(cur, v.a) * Math.min(1, dt * 11);
    this.vAng.set(v.id, next);
    return next;
  }

  private land(): { land: Path2D; grass: Path2D } {
    if (!this.landPath || !this.grassPath) {
      const pts = this.def.land;
      const closed = spline([pts[pts.length - 1], ...pts, pts[0], pts[1]], 10);
      const cx = this.def.world.w / 2;
      const cy = this.def.world.h / 2 + 30;
      this.landPath = new Path2D();
      this.grassPath = new Path2D();
      closed.forEach((p, i) => {
        if (i) this.landPath!.lineTo(p.x, p.y);
        else this.landPath!.moveTo(p.x, p.y);
        const g = { x: lerp(cx, p.x, 0.94), y: lerp(cy, p.y, 0.93) };
        if (i) this.grassPath!.lineTo(g.x, g.y);
        else this.grassPath!.moveTo(g.x, g.y);
      });
      this.landPath.closePath();
      this.grassPath.closePath();
    }
    return { land: this.landPath, grass: this.grassPath };
  }

  private drawGround(ctx: CanvasRenderingContext2D, look: Look, state: State, sel: number, time: number): void {
    const def = this.def;
    const rw = def.runway;
    const shadow = "rgba(20,40,60,.16)";

    if (def.theme === "island" || def.theme === "rock") {
      const { land, grass } = this.land();
      // Sea: slow wave marks.
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < 26; i++) {
        const wx = ((i * 337) % 1500) - 200 + Math.sin(time * 0.4 + i) * 10;
        const wy = ((i * 211) % 950) - 70;
        this.upright(ctx, wx, wy, () => {
          ctx.beginPath();
          ctx.moveTo(-14, 0);
          ctx.quadraticCurveTo(0, -6, 14, 0);
          ctx.stroke();
        });
      }
      ctx.lineJoin = "round";
      ctx.strokeStyle = C.foam;
      ctx.lineWidth = 26 + Math.sin(time * 0.9) * 4;
      ctx.stroke(land);
      ctx.fillStyle = def.theme === "rock" ? "#d3cdbf" : "#f6e7c1";
      ctx.fill(land);
      ctx.fillStyle = look.ground;
      ctx.fill(grass);
    } else if (def.theme === "coast") {
      // The sea lies beyond the runway.
      const y = (def.depRunway ?? rw).y + 80;
      ctx.fillStyle = "#f3e6c2";
      ctx.fillRect(-900, y - 14, def.world.w + 1800, 900);
      ctx.fillStyle = "#63bfd3";
      ctx.fillRect(-900, y + 6 + Math.sin(time * 0.9) * 2, def.world.w + 1800, 900);
      ctx.fillStyle = C.foam;
      ctx.fillRect(-900, y + 4 + Math.sin(time * 0.9) * 2, def.world.w + 1800, 5);
    }

    // Things on the ground around the airport.
    for (const d of def.decor) {
      if (d.k === "peak") {
        // A snowy mountain seen from above: a dark ridge with a white cap and a shaded side.
        ctx.fillStyle = "#b9c6d3";
        ctx.beginPath();
        ctx.moveTo(d.x - d.w / 2, d.y + d.h / 2);
        ctx.lineTo(d.x - d.w * 0.08, d.y - d.h / 2);
        ctx.lineTo(d.x + d.w / 2, d.y + d.h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#97a7b8";
        ctx.beginPath();
        ctx.moveTo(d.x - d.w * 0.08, d.y - d.h / 2);
        ctx.lineTo(d.x + d.w / 2, d.y + d.h / 2);
        ctx.lineTo(d.x + d.w * 0.12, d.y + d.h / 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(d.x - d.w * 0.08, d.y - d.h / 2);
        ctx.lineTo(d.x - d.w * 0.26, d.y - d.h * 0.08);
        ctx.lineTo(d.x - d.w * 0.12, d.y - d.h * 0.14);
        ctx.lineTo(d.x - d.w * 0.02, d.y - d.h * 0.02);
        ctx.lineTo(d.x + d.w * 0.12, d.y - d.h * 0.12);
        ctx.closePath();
        ctx.fill();
      } else if (d.k === "pier") {
        ctx.fillStyle = "rgba(20,40,60,.18)";
        ctx.fillRect(d.x - d.len + 4, d.y - 7, d.len, 18);
        ctx.fillStyle = "#b08a5f";
        ctx.fillRect(d.x - d.len, d.y - 10, d.len, 18);
        ctx.fillStyle = "#8c6a44";
        for (let k = d.x - d.len + 6; k < d.x; k += 12) ctx.fillRect(k, d.y - 10, 2, 18);
      } else if (d.k === "field") {
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.a);
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.roundRect(-d.w / 2, -d.h / 2, d.w, d.h, 8);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.22)";
        ctx.lineWidth = 2;
        for (let k = -d.h / 2 + 12; k < d.h / 2; k += 14) {
          ctx.beginPath();
          ctx.moveTo(-d.w / 2 + 8, k);
          ctx.lineTo(d.w / 2 - 8, k);
          ctx.stroke();
        }
        ctx.restore();
      } else if (d.k === "dune") {
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.w / 2, d.h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.35)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(d.x, d.y - d.h * 0.12, d.w * 0.36, d.h * 0.22, 0, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      } else if (d.k === "lake") {
        ctx.fillStyle = "#cfe6f3";
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.8)";
        ctx.lineWidth = 4;
        ctx.stroke();
      } else if (d.k === "boat") {
        ctx.save();
        ctx.translate(d.x + Math.sin(time * 0.25 + d.x) * 6, d.y);
        ctx.rotate(d.a);
        ctx.strokeStyle = "rgba(255,255,255,.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-34, -5);
        ctx.lineTo(-12, 0);
        ctx.lineTo(-34, 5);
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.quadraticCurveTo(4, -7, -12, -5);
        ctx.lineTo(-12, 5);
        ctx.quadraticCurveTo(4, 7, 15, 0);
        ctx.fill();
        ctx.fillStyle = "#ff8a6b";
        ctx.fillRect(-8, -2.500, 9, 5);
        ctx.restore();
      }
    }

    // Runway (and the take-off runway of co-op airports, with the taxiway across to it).
    const dep = def.depRunway;
    for (const r of dep ? [rw, dep] : [rw]) {
      ctx.fillStyle = look.shoulder;
      ctx.beginPath();
      ctx.roundRect(r.x1 - 14, r.y - r.w / 2 - 9, r.x2 - r.x1 + 28, r.w + 18, 16);
      ctx.fill();
    }
    if (dep) {
      ctx.strokeStyle = look.taxi;
      ctx.lineWidth = 50;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(def.entryX, rw.y);
      ctx.lineTo(def.entryX, dep.y - dep.w / 2 + 2);
      ctx.stroke();
    }
    for (const r of dep ? [rw, dep] : [rw]) {
      ctx.fillStyle = look.runway;
      ctx.beginPath();
      ctx.roundRect(r.x1, r.y - r.w / 2, r.x2 - r.x1, r.w, 8);
      ctx.fill();
    }

    // Taxiways and apron.
    ctx.strokeStyle = look.taxi;
    ctx.lineWidth = 50;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(def.exitX, rw.y - rw.w / 2 + 2);
    ctx.lineTo(def.exitX, def.laneY);
    ctx.moveTo(def.entryX, rw.y - rw.w / 2 + 2);
    ctx.lineTo(def.entryX, def.laneY);
    ctx.stroke();
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(def.entryX, def.laneY);
    ctx.lineTo(def.exitX, def.laneY);
    ctx.stroke();

    const ax1 = def.roadX1 - 34;
    const ax2 = def.roadX2 + 34;
    const ay1 = def.roadY - 64;
    ctx.fillStyle = look.apronEdge;
    ctx.beginPath();
    ctx.roundRect(ax1 - 5, ay1 - 5, ax2 - ax1 + 10, def.laneY - 20 - ay1 + 10, 26);
    ctx.fill();
    ctx.fillStyle = look.apron;
    ctx.beginPath();
    ctx.roundRect(ax1, ay1, ax2 - ax1, def.laneY - 20 - ay1, 22);
    ctx.fill();

    // Runway markings.
    for (const r of dep ? [rw, dep] : [rw]) {
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (const [x, dir] of [[r.x1 + 12, 1], [r.x2 - 12, -1]] as const)
        for (let i = 0; i < 5; i++) ctx.fillRect(x + (dir > 0 ? 0 : -26), r.y - 25 + i * 11.500, 26, 5);
      ctx.setLineDash([34, 26]);
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 3;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(r.x1 + 70, r.y);
      ctx.lineTo(r.x2 - 70, r.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Yellow taxi lines.
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 2.500;
    ctx.beginPath();
    ctx.moveTo(def.exitX, rw.y - rw.w / 2);
    ctx.lineTo(def.exitX, def.laneY + 26);
    ctx.quadraticCurveTo(def.exitX, def.laneY, def.exitX - 26, def.laneY);
    ctx.lineTo(def.entryX + 26, def.laneY);
    ctx.quadraticCurveTo(def.entryX, def.laneY, def.entryX, def.laneY + 26);
    ctx.lineTo(def.entryX, rw.y - rw.w / 2);
    if (dep) {
      ctx.moveTo(def.entryX, rw.y + rw.w / 2);
      ctx.lineTo(def.entryX, dep.y - dep.w / 2);
    }
    ctx.stroke();
    // Hold-short bars.
    ctx.lineWidth = 4;
    for (const x of [def.entryX, def.exitX]) {
      ctx.beginPath();
      ctx.moveTo(x - 22, rw.y - rw.w / 2 - 22);
      ctx.lineTo(x + 22, rw.y - rw.w / 2 - 22);
      ctx.stroke();
    }
    if (dep) {
      ctx.beginPath();
      ctx.moveTo(def.entryX - 22, dep.y - dep.w / 2 - 22);
      ctx.lineTo(def.entryX + 22, dep.y - dep.w / 2 - 22);
      ctx.stroke();
    }

    // Service road with the parking bays that are in use.
    ctx.strokeStyle = look.road;
    ctx.lineWidth = 34;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(def.roadX1, def.roadY);
    ctx.lineTo(def.roadX2, def.roadY);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 12]);
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(def.roadX1, def.roadY);
    ctx.lineTo(def.roadX2, def.roadY);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const v of state.vehicles) {
      const a = def.depot[v.type] ?? [];
      const node = v.slot < a.length ? a[v.slot] : (def.depot2[v.type] ?? [])[v.slot - a.length];
      const p = def.graph.nodes[node];
      if (!p) continue;
      ctx.fillStyle = "rgba(255,255,255,.55)";
      ctx.strokeStyle = JOB_COLOR[v.type];
      ctx.lineWidth = 2.500;
      ctx.beginPath();
      ctx.roundRect(p.x - 13.500, p.y - 27, 27, 54, 6);
      ctx.fill();
      ctx.stroke();
    }

    // Stands.
    const selFlight = sel >= 0 ? state.flights[sel] : null;
    for (const g of def.gates) {
      const open = state.gates[g.id].open;
      const c = def.stand(g.id, g.size);
      const hw = PLANE[g.size].span / 2 + 16;
      const len = PLANE[g.size].len;
      if (g.airline && open) {
        // A home gate: a band in the airline's colour across the stand.
        ctx.fillStyle = AIRLINES[g.airline].color;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.roundRect(g.x - hw, g.noseY - 14, hw * 2, 12, 6);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = open ? C.yellow : "rgba(150,160,170,.7)";
      ctx.lineWidth = 2.500;
      ctx.beginPath();
      ctx.moveTo(g.x, def.laneY);
      ctx.lineTo(g.x, g.noseY - 6);
      ctx.moveTo(g.x - 14, g.noseY - 6);
      ctx.lineTo(g.x + 14, g.noseY - 6);
      ctx.stroke();
      ctx.font = `800 ${g.size === "S" ? 30 : g.size === "M" ? 36 : 44}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = open ? "rgba(20,33,61,.5)" : "rgba(20,33,61,.22)";
      this.upright(ctx, g.x - 32, g.noseY + 8, () => ctx.fillText(g.label, 0, 0));
      if (!open) {
        // Closed stand: hatched, with cones.
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(g.x - hw, g.noseY - 8, hw * 2, len + 50, 12);
        ctx.clip();
        ctx.strokeStyle = "rgba(240,150,40,.4)";
        ctx.lineWidth = 7;
        for (let k = -hw - len; k < hw + len; k += 26) {
          ctx.beginPath();
          ctx.moveTo(g.x + k, g.noseY - 10);
          ctx.lineTo(g.x + k + len + 50, g.noseY + len + 45);
          ctx.stroke();
        }
        ctx.restore();
        for (const dx of [-40, 0, 40]) {
          ctx.fillStyle = "#ff8a3d";
          ctx.beginPath();
          ctx.arc(g.x + dx, def.laneY - 96, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(g.x + dx, def.laneY - 96, 2.600, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }
      // Free gates glow while the player is choosing one for a waiting plane.
      if (selFlight && canAssign(state, selFlight, g.id)) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 5);
        ctx.fillStyle = `rgba(34,181,115,${0.14 + pulse * 0.14})`;
        ctx.strokeStyle = C.good;
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 9]);
        ctx.lineDashOffset = -time * 24;
        ctx.beginPath();
        ctx.roundRect(g.x - hw, g.noseY - 12, hw * 2, c.y - g.noseY + len / 2 + 28, 16);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Buildings and trees.
    for (const d of def.decor) {
      if (d.k === "terminal") {
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.roundRect(d.x + 6, d.y + 9, d.w, d.h, 16);
        ctx.fill();
        ctx.fillStyle = "#fffaf0";
        ctx.beginPath();
        ctx.roundRect(d.x, d.y, d.w, d.h, 16);
        ctx.fill();
        ctx.fillStyle = look.roof;
        ctx.beginPath();
        ctx.roundRect(d.x + 12, d.y + 12, d.w - 24, d.h * 0.42, 9);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.35)";
        for (let x = d.x + 34; x < d.x + d.w - 30; x += 46) ctx.fillRect(x, d.y + 12, 5, d.h * 0.42);
        ctx.fillStyle = "#8fd3e8";
        ctx.beginPath();
        ctx.roundRect(d.x + 16, d.y + d.h - 24, d.w - 32, 12, 6);
        ctx.fill();
        // Covered walkways out to the stands.
        ctx.strokeStyle = "#fffaf0";
        ctx.lineWidth = 9;
        ctx.lineCap = "round";
        for (const g of def.gates) {
          if (g.x - 28 < d.x + 10 || g.x - 28 > d.x + d.w - 10) continue;
          ctx.beginPath();
          ctx.moveTo(g.x - 28, d.y + d.h - 2);
          ctx.lineTo(g.x - 28, def.roadY - 24);
          ctx.stroke();
        }
        ctx.lineCap = "butt";
      } else if (d.k === "rock") {
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.ellipse(d.x + 4, d.y + 6, d.r * 1.1, d.r * 0.85, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#9aa3ab";
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.r * 1.1, d.r * 0.85, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#c3c9cf";
        ctx.beginPath();
        ctx.ellipse(d.x - d.r * 0.25, d.y - d.r * 0.22, d.r * 0.6, d.r * 0.42, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.k === "stack") {
        // Containers stacked in a yard, in a few liveries.
        const cw = 34;
        const ch = 14;
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.a);
        ctx.fillStyle = shadow;
        ctx.fillRect(5, 7, d.cols * cw, d.rows * ch);
        const cols = ["#c2410c", "#2563eb", "#65a30d", "#e0a526", "#64748b", "#be185d"];
        for (let i = 0; i < d.cols; i++)
          for (let j = 0; j < d.rows; j++) {
            ctx.fillStyle = cols[(i * 7 + j * 3 + Math.round(d.x)) % cols.length];
            ctx.fillRect(i * cw + 1, j * ch + 1, cw - 2, ch - 2);
            ctx.fillStyle = "rgba(0,0,0,.14)";
            for (let k = 6; k < cw - 2; k += 6) ctx.fillRect(i * cw + k, j * ch + 1, 1.200, ch - 2);
          }
        ctx.restore();
      } else if (d.k === "crane") {
        ctx.fillStyle = shadow;
        ctx.fillRect(d.x - 52, d.y + 8, 112, 22);
        ctx.fillStyle = "#e0a526";
        ctx.fillRect(d.x - 56, d.y, 112, 14);
        ctx.fillStyle = "#b7841a";
        ctx.fillRect(d.x - 56, d.y - 6, 12, 26);
        ctx.fillRect(d.x + 44, d.y - 6, 12, 26);
        ctx.fillStyle = "#3b4a5e";
        ctx.fillRect(d.x - 10, d.y + 2, 20, 10);
      } else if (d.k === "building") {
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.roundRect(d.x + 5, d.y + 7, d.w, d.h, 10);
        ctx.fill();
        ctx.fillStyle = "#fffaf0";
        ctx.beginPath();
        ctx.roundRect(d.x, d.y, d.w, d.h, 10);
        ctx.fill();
        ctx.fillStyle = d.roof;
        ctx.beginPath();
        ctx.roundRect(d.x + 8, d.y + 8, d.w - 16, d.h - 16, 6);
        ctx.fill();
      } else if (d.k === "tank") {
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.arc(d.x + 5, d.y + 7, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fdf3d6";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (d.k === "tower") {
        ctx.fillStyle = "rgba(20,40,60,.18)";
        ctx.beginPath();
        ctx.arc(d.x + 10, d.y + 14, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fffaf0";
        ctx.beginPath();
        ctx.arc(d.x, d.y, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#8fd3e8";
        ctx.beginPath();
        ctx.arc(d.x, d.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = look.roof;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 5, 0, Math.PI * 2);
        ctx.fill();
        // The radar turns.
        ctx.strokeStyle = "rgba(255,255,255,.9)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + Math.cos(time * 1.300) * 13, d.y + Math.sin(time * 1.300) * 13);
        ctx.stroke();
      } else if (d.k === "palm") {
        const sway = Math.sin(time * 0.8 + d.x * 0.1) * 0.08;
        ctx.fillStyle = "rgba(20,40,60,.15)";
        ctx.beginPath();
        ctx.arc(d.x + 4, d.y + 6, d.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = look.tree;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + sway + d.x;
          ctx.beginPath();
          ctx.ellipse(d.x + Math.cos(a) * d.r * 0.55, d.y + Math.sin(a) * d.r * 0.55, d.r * 0.62, d.r * 0.26, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = look.treeDark;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.k === "tree") {
        ctx.fillStyle = "rgba(20,40,60,.15)";
        ctx.beginPath();
        ctx.arc(d.x + 4, d.y + 6, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = look.treeDark;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = look.tree;
        ctx.beginPath();
        ctx.arc(d.x - d.r * 0.2, d.y - d.r * 0.22, d.r * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.k === "pine") {
        ctx.fillStyle = "rgba(20,40,60,.13)";
        ctx.beginPath();
        ctx.arc(d.x + 4, d.y + 6, d.r, 0, Math.PI * 2);
        ctx.fill();
        // A snowy pine seen from above: a dark star with a white middle.
        ctx.fillStyle = look.treeDark;
        ctx.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + d.x;
          const r = i % 2 ? d.r * 0.55 : d.r * 1.050;
          if (i) ctx.lineTo(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r);
          else ctx.moveTo(d.x + Math.cos(a) * r, d.y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** On the ground: snow on the runway, the runway closed, the island's fuel tank and its ferry. */
  private drawOps(ctx: CanvasRenderingContext2D, state: State, time: number): void {
    const def = this.def;
    const o = state.ops!;
    const rw = def.runway;
    if (o.snow !== undefined) {
      // Snow lies on the runway; behind a sweeping plough it is gone.
      const plough = state.vehicles.find((v) => v.type === "plough" && v.st === "working");
      const x1 = plough ? Math.max(rw.x1, plough.x - 20) : rw.x1;
      if (o.snow > 0.02 && x1 < rw.x2) {
        ctx.fillStyle = `rgba(250,252,255,${0.1 + 0.78 * o.snow})`;
        ctx.beginPath();
        ctx.roundRect(x1, rw.y - rw.w / 2, rw.x2 - x1, rw.w, 8);
        ctx.fill();
      }
      if (plough) {
        // A spray of snow thrown off to the side of the blade.
        ctx.fillStyle = "rgba(255,255,255,.85)";
        for (let i = 0; i < 7; i++) {
          const k = (time * 3 + i / 7) % 1;
          ctx.beginPath();
          ctx.arc(plough.x + 12 - k * 20, plough.y - rw.w / 2 - k * 26 + Math.sin(i * 9) * 6, 3 + k * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (runwayShut(state, false)) {
      // Closed: big crosses at both ends of the runway.
      ctx.strokeStyle = "rgba(229,72,77,.9)";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      for (const x of [rw.x1 + 120, rw.x2 - 120]) {
        ctx.beginPath();
        ctx.moveTo(x - 18, rw.y - 18);
        ctx.lineTo(x + 18, rw.y + 18);
        ctx.moveTo(x + 18, rw.y - 18);
        ctx.lineTo(x - 18, rw.y + 18);
        ctx.stroke();
      }
      ctx.lineCap = "butt";
    }
    const fer = def.ferry;
    if (fer && def.dock && o.ferry !== undefined) {
      // The fuel gauge by the tanks: one block per truck load.
      const gx = def.roadX1 - 6;
      const gy = 204;
      ctx.fillStyle = "rgba(255,255,255,.85)";
      ctx.beginPath();
      ctx.roundRect(gx - 4, gy - 4, fer.tank * 16 + 4, 20, 6);
      ctx.fill();
      for (let i = 0; i < fer.tank; i++) {
        ctx.fillStyle = i < (o.fuel ?? 0) ? JOB_COLOR.fuel : "rgba(20,33,61,.15)";
        ctx.beginPath();
        ctx.roundRect(gx + i * 16, gy, 12, 12, 3);
        ctx.fill();
      }
      // The ferry: sails in before it is due, ties up for a while, then leaves.
      const last = o.ferry - fer.every;
      const t = state.t;
      let x = NaN;
      const dock = def.dock.x;
      if (t >= o.ferry - 16) x = dock - ((o.ferry - t) / 16) * 700;
      else if (t >= last && t < last + 8) x = dock;
      else if (t >= last + 8 && t < last + 24) x = dock - ((t - last - 8) / 16) * 700;
      if (!Number.isNaN(x)) {
        const y = def.dock.y + Math.sin(time * 1.3) * 1.500;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = "rgba(255,255,255,.4)";
        ctx.beginPath();
        ctx.moveTo(-58, -8);
        ctx.lineTo(-90, 0);
        ctx.lineTo(-58, 8);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.moveTo(34, 0);
        ctx.quadraticCurveTo(26, -15, 6, -15);
        ctx.lineTo(-58, -13);
        ctx.lineTo(-58, 13);
        ctx.lineTo(6, 15);
        ctx.quadraticCurveTo(26, 15, 34, 0);
        ctx.fill();
        ctx.fillStyle = JOB_COLOR.fuel;
        for (const tx of [-44, -26, -8]) {
          ctx.beginPath();
          ctx.arc(tx, 0, 7.500, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#3b4a5e";
        ctx.beginPath();
        ctx.roundRect(10, -8, 14, 16, 3);
        ctx.fill();
        ctx.restore();
      }
    }
    // Remote stands: a bus stop sign by each.
    for (const g of def.gates) {
      if (!g.remote || !state.gates[g.id].open) continue;
      const x = g.x + PLANE[g.size].span / 2 - 4;
      const y = g.noseY + 4;
      ctx.fillStyle = JOB_COLOR.bus;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      drawIcon(ctx, "bus", x, y, 15, "#fff");
    }
  }

  /** In the air: snow falling at the mountain, gusts blowing across the island. */
  private drawWeather(ctx: CanvasRenderingContext2D, state: State, time: number): void {
    const def = this.def;
    const { w: W, h: H } = def.world;
    if (state.ops!.snow !== undefined) {
      ctx.fillStyle = "rgba(255,255,255,.8)";
      for (let i = 0; i < 90; i++) {
        const x = ((i * 397 + time * (14 + (i % 5) * 3)) % (W + 400)) - 200 + Math.sin(time + i) * 12;
        const y = ((i * 263 + time * (40 + (i % 7) * 6)) % (H + 400)) - 200;
        ctx.beginPath();
        ctx.arc(x, y, 1.6 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (gusting(state)) {
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < 40; i++) {
        const len = 60 + (i % 4) * 30;
        const x = ((i * 331 + time * 900) % (W + 800)) - 400;
        const y = ((i * 173) % (H + 200)) - 100 + Math.sin(time * 3 + i) * 10;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + len * 0.5, y - 8, x + len, y);
        ctx.stroke();
      }
      ctx.lineCap = "butt";
    }
  }

  /** Night: everything goes dark blue, then the lights come on. */
  private drawNight(ctx: CanvasRenderingContext2D, state: State, poses: Map<number, Pose>, time: number, dark = 1): void {
    const def = this.def;
    const rw = def.runway;
    ctx.save();
    ctx.globalAlpha = dark;
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#3a4a78";
    ctx.fillRect(-1500, -1200, def.world.w + 3000, def.world.h + 2400);
    ctx.globalCompositeOperation = "screen";
    const glow = (x: number, y: number, r: number, color: string) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    // Floodlights over the open stands and along the terminal.
    for (const g of def.gates) {
      if (!state.gates[g.id].open) continue;
      const c = def.stand(g.id, g.size);
      glow(g.x, c.y, PLANE[g.size].len * 0.95, "rgba(255,226,170,.62)");
    }
    for (let x = def.roadX1; x <= def.roadX2; x += 170) glow(x, def.roadY - 20, 120, "rgba(255,226,170,.4)");
    ctx.restore();
    if (dark < 0.35) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (dark - 0.35) / 0.3);
    // Runway and taxiway lights.
    ctx.fillStyle = "#fff6d8";
    for (let x = rw.x1 + 20; x < rw.x2; x += 70) {
      for (const y of def.depRunway ? [rw.y - rw.w / 2 - 4, rw.y + rw.w / 2 + 4, def.depRunway.y - rw.w / 2 - 4, def.depRunway.y + rw.w / 2 + 4] : [rw.y - rw.w / 2 - 4, rw.y + rw.w / 2 + 4]) {
        ctx.beginPath();
        ctx.arc(x, y, 3.200, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#6fb6ff";
    for (let x = def.entryX + 40; x < def.exitX; x += 60) {
      for (const y of [def.laneY - 25, def.laneY + 25]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.600, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Lights on the planes: red and green wing tips, a white flash on the tail.
    for (const f of state.flights) {
      const p = poses.get(f.id);
      if (!p) continue;
      const hs = PLANE[f.size].span / 2;
      const nx = -Math.sin(p.a);
      const ny = Math.cos(p.a);
      for (const [side, col] of [[-1, "#ff5a5a"], [1, "#5aff8a"]] as const) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x + nx * hs * side, p.y + ny * hs * side, 3.500, 0, Math.PI * 2);
        ctx.fill();
      }
      if (Math.sin(time * 6 + f.id) > 0.75) {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(p.x - Math.cos(p.a) * PLANE[f.size].len * 0.48, p.y - Math.sin(p.a) * PLANE[f.size].len * 0.48, 4.500, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Headlights.
    ctx.fillStyle = "rgba(255,240,180,.9)";
    for (const v of state.vehicles) {
      if (v.st !== "toJob" && v.st !== "toDepot" && v.st !== "pushing" && !(v.type === "plough" && v.st === "working")) continue;
      const a = this.vAng.get(v.id) ?? v.a;
      ctx.beginPath();
      ctx.arc(v.x + Math.cos(a) * 20, v.y + Math.sin(a) * 20, 4.500, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** The holding pattern: an oval track with the waiting planes going round it. */
  /** Co-op: a ring in each teammate's colour round the plane they have picked, with their initial. */
  private drawMarks(ctx: CanvasRenderingContext2D, state: State, poses: Map<number, Pose>, marks: Mark[], time: number): void {
    const count = new Map<number, number>();
    for (const m of marks) {
      const f = state.flights[m.id];
      if (!f) continue;
      const p = f.st === "holding" || f.st === "cleared" ? this.holdPose(state, f, time) : poses.get(f.id);
      if (!p) continue;
      const s = this.toScreen(p);
      const k = count.get(m.id) ?? 0;
      count.set(m.id, k + 1);
      const r = Math.max(20, (PLANE[f.size].len / 2 + 20) * this.cam.z) + k * 6;
      ctx.save();
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = time * 18;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const a = -Math.PI / 4 + k * 0.7;
      const bx = s.x + Math.cos(a) * r;
      const by = s.y + Math.sin(a) * r;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(bx, by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "800 11px ui-rounded, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(m.initial, bx, by + 0.5);
      ctx.restore();
    }
  }

  private drawHold(ctx: CanvasRenderingContext2D, state: State, sel: number, time: number): void {
    const h = this.def.hold;
    const z = this.cam.z;
    const c = this.toScreen({ x: h.cx, y: h.cy });
    const used = state.holding.length;
    const full = used >= state.holdSlots;
    const nearly = used === state.holdSlots - 1 && used > 0;
    ctx.save();
    ctx.setLineDash([6, 7]);
    ctx.lineWidth = Math.max(1.500, 3 * z);
    ctx.strokeStyle = full ? `rgba(229,72,77,${0.6 + 0.4 * Math.sin(time * 9) ** 2})` : nearly ? "rgba(245,166,35,.95)" : "rgba(255,255,255,.75)";
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, (this.turned ? h.ry : h.rx) * z, (this.turned ? h.rx : h.ry) * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // One dot per place in the pattern.
    const dot = clamp(5 * z + 2.500, 3.500, 7);
    const gap = dot * 3;
    for (let i = 0; i < state.holdSlots; i++) {
      const along = (i - (state.holdSlots - 1) / 2) * gap;
      ctx.beginPath();
      ctx.arc(this.turned ? c.x : c.x + along, this.turned ? c.y + along : c.y, dot, 0, Math.PI * 2);
      ctx.fillStyle = i < used ? (full ? C.bad : nearly ? C.warn : "#fff") : "rgba(255,255,255,.28)";
      ctx.fill();
    }
    ctx.restore();

    for (const id of state.holding) {
      const f = state.flights[id];
      const p = this.holdPose(state, f, time);
      const s = this.toScreen(p);
      const r = Math.max(15, (PLANE[f.size].len / 2 + 8) * z);
      if (f.st === "holding") {
        const left = clamp(1 - (state.t - f.holdSince) / f.patience, 0, 1);
        ctx.lineWidth = 3.500;
        ctx.strokeStyle = "rgba(255,255,255,.5)";
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = left < 0.3 ? C.bad : left < 0.6 ? C.warn : "#fff";
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
        ctx.stroke();
      } else {
        // Has a gate: waiting for the runway.
        ctx.fillStyle = C.good;
        ctx.beginPath();
        ctx.arc(s.x + r * 0.75, s.y - r * 0.75, 8, 0, Math.PI * 2);
        ctx.fill();
        drawIcon(ctx, "check", s.x + r * 0.75, s.y - r * 0.75, 10, "#fff");
      }
      if (f.special) {
        // Private jets and rescue flights stand out in the pattern.
        ctx.fillStyle = f.special === "vip" ? "#2b2f3a" : C.bad;
        ctx.beginPath();
        ctx.arc(s.x - r * 0.75, s.y - r * 0.75, 8, 0, Math.PI * 2);
        ctx.fill();
        drawIcon(ctx, f.special === "vip" ? "star" : "med", s.x - r * 0.75, s.y - r * 0.75, 10, f.special === "vip" ? "#ffd166" : "#fff");
      }
      if (f.id === sel) {
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 2.500;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -time * 20;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  /** Time left and job dots under each parked plane, at a size that stays readable on phones. */
  private drawBadges(ctx: CanvasRenderingContext2D, state: State, time: number): void {
    const z = this.cam.z;
    // Far out there is no room for icons: the jobs become plain coloured dots.
    const small = z < 0.36;
    const prBase = small ? 4.200 : clamp(z * 20, 7, 12);
    for (const f of state.flights) {
      if (f.st !== "atGate" && f.st !== "taxiIn" && f.st !== "landing" && f.st !== "cleared") continue;
      const c = this.def.stand(f.gate, f.size);
      const mid = this.toScreen(c);
      const left = f.std - state.t;
      const txt = left >= 0 ? `${Math.ceil(left)}` : `+${Math.ceil(-left)}`;
      const fs = clamp(z * 30, 11, 17);
      ctx.font = `800 ${fs}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const tag = f.special ? fs * 1.250 : 0;
      const tw = Math.max(ctx.measureText(txt).width + fs * 0.9, fs * 2.100) + tag;
      // The row has to fit between the neighbouring stands: finished jobs go first, then the dots shrink.
      const room = (this.turned ? 330 : PITCH[this.def.gates[f.gate].size]) * z - 6;
      let jobs = f.jobs.filter((j) => !j.hidden && (j.st !== "done" || !small));
      if (jobs.length * (prBase * 2 + 2.500) > room) jobs = jobs.filter((j) => j.st !== "done");
      const n = jobs.length;
      const pr = Math.max(3.600, Math.min(prBase, (room / Math.max(n, 1) - 2.500) / 2));
      const icons = pr >= 6.500;
      const step = pr * 2 + (small ? 2 : 2.500);
      // Upright view: the time sits under the tail with the job dots below it. Turned view: planes lie
      // on their side and are stacked closely, so time and dots share one row under the wing.
      const base = { x: mid.x, y: mid.y + ((this.turned ? PLANE[f.size].span + 20 : PLANE[f.size].len) / 2 + 15) * z };
      let dotsX = base.x;
      let y = base.y + fs * 0.72 + pr + 3;
      if (this.turned) {
        const total = tw + 4 + n * step;
        base.x = mid.x - total / 2 + tw / 2;
        dotsX = base.x + tw / 2 + 4 + (n * step) / 2;
        y = base.y;
      }
      const ready = f.st === "atGate" && serviceDone(f);
      ctx.fillStyle = left < 0 ? C.bad : left < 12 ? C.warn : ready ? C.good : C.ink;
      ctx.beginPath();
      ctx.roundRect(base.x - tw / 2, base.y - fs * 0.72, tw, fs * 1.440, fs * 0.72);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillText(txt, base.x + tag / 2, base.y + 0.5);
      if (f.special) drawIcon(ctx, f.special === "vip" ? "star" : "med", base.x - tw / 2 + fs * 0.85, base.y, fs * 0.95, f.special === "vip" ? "#ffd166" : "#ff9aa0");

      jobs.forEach((job, i) => {
        const x = dotsX + (i - (n - 1) / 2) * step;
        const col = JOB_COLOR[job.type];
        const locked =
          job.st === "todo" &&
          ((job.type === "pushback" && !ready) || (job.type === "pax" && (job.phase === 0 || !prereqOk(f, "pax"))) || (job.type === "bus" && !prereqOk(f, "bus")));
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        if (job.st === "done") {
          ctx.fillStyle = "rgba(255,255,255,.92)";
          ctx.fill();
          if (icons) drawIcon(ctx, "check", x, y, pr * 1.250, col);
          return;
        }
        const hollow = job.st === "todo";
        ctx.fillStyle = hollow ? "rgba(255,255,255,.92)" : col;
        ctx.globalAlpha = locked ? 0.45 : 1;
        ctx.fill();
        if (hollow) {
          ctx.strokeStyle = col;
          ctx.lineWidth = small ? 1.500 : 1.800;
          ctx.stroke();
          // Nudge the player: this still has to be ordered.
          if (!locked && f.st === "atGate" && icons) {
            ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 6) ** 2;
            ctx.lineWidth = 2.500;
            ctx.beginPath();
            ctx.arc(x, y, pr + 2.500, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
        if (icons) drawIcon(ctx, job.type as IconName, x, y, pr * 1.200, hollow ? col : "#fff");
        ctx.globalAlpha = 1;
        if (!icons) return;
        if (job.st === "working") {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2.400;
          ctx.beginPath();
          ctx.arc(x, y, pr - 1.200, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(job.t / job.dur, 0, 1));
          ctx.stroke();
        } else if (job.st === "queued") {
          ctx.strokeStyle = "rgba(255,255,255,.9)";
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 3]);
          ctx.lineDashOffset = -time * 10;
          ctx.beginPath();
          ctx.arc(x, y, pr - 1.200, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });
    }
  }

  addFloater(world: Pt, text: string, color: string, big = false): void {
    this.floaters.push({ x: world.x, y: world.y, text, color, t: 0, big });
  }

  private drawFloaters(ctx: CanvasRenderingContext2D, dt: number): void {
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < 1.600);
    for (const f of this.floaters) {
      const s = this.toScreen(f);
      const k = f.t / 1.600;
      const pop = f.t < 0.15 ? f.t / 0.15 : 1;
      const fs = (f.big ? 20 : 15) * (0.7 + 0.3 * pop);
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.font = `900 ${fs}px ui-rounded, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const y = s.y - 18 - k * 34;
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(255,255,255,.95)";
      ctx.lineJoin = "round";
      ctx.strokeText(f.text, s.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, y);
      ctx.globalAlpha = 1;
    }
  }
}

export const jobLabelColor = (job: JobType) => JOB_COLOR[job];
