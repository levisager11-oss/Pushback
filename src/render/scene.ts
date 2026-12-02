// Draws the airport and everything on it, and answers "what did the player tap?".

import { PLANE, type AirportDef } from "../sim/airport";
import { angDiff, clamp, lerp, spline, type Pt } from "../sim/geom";
import { AIRLINES, VEH, canAssign, flightPose, serviceDone, type Pose } from "../sim/sim";
import type { Flight, JobType, State, Vehicle } from "../sim/types";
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

export type Hit = { k: "flight"; id: number } | { k: "gate"; id: number } | null;

const C = {
  seaTop: "#7fd0dc",
  seaBot: "#58b9cf",
  foam: "rgba(255,255,255,.55)",
  sand: "#f6e7c1",
  grass: "#b9dc9f",
  apron: "#e3e7ea",
  apronEdge: "#cdd3d8",
  taxi: "#9aa6b1",
  runway: "#4b5763",
  road: "#c9d0d6",
  yellow: "#f4c531",
  ink: "#14213d",
  good: "#22b573",
  warn: "#f5a623",
  bad: "#e5484d",
};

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
  floaters: Floater[] = [];
  /** Smoothed headings of vehicles, so they turn instead of snapping. */
  private vAng = new Map<number, number>();
  private landPath: Path2D | null = null;
  private grassPath: Path2D | null = null;

  constructor(canvas: HTMLCanvasElement, def: AirportDef) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.def = def;
  }

  setAirport(def: AirportDef): void {
    this.def = def;
    this.landPath = this.grassPath = null;
    this.vAng.clear();
    this.fit();
  }

  /** Match the canvas to its box on the page. Returns true if the size changed. */
  resize(): boolean {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.500);
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (w === this.w && h === this.h && dpr === this.dpr) return false;
    const wasFit = Math.abs(this.cam.z - this.fitZ) < 0.001;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    const turnedBefore = this.turned;
    this.measure();
    if (wasFit || this.cam.z < this.fitZ || turnedBefore !== this.turned) this.fit();
    else this.clampCam();
    return true;
  }

  private measure(): void {
    const { w: W, h: H } = this.def.world;
    const straight = Math.min(this.w / W, this.h / H);
    const quarter = Math.min(this.w / H, this.h / W);
    this.turned = quarter > straight * 1.080;
    this.fitZ = this.turned ? quarter : straight;
  }

  fit(): void {
    const { w: W, h: H } = this.def.world;
    this.measure();
    this.cam = { x: W / 2, y: H / 2, z: this.fitZ };
  }

  private clampCam(): void {
    const { w: W, h: H } = this.def.world;
    this.cam.z = clamp(this.cam.z, this.fitZ, Math.max(this.fitZ * 3.200, 1.100));
    const hw = (this.turned ? this.h : this.w) / 2 / this.cam.z;
    const hh = (this.turned ? this.w : this.h) / 2 / this.cam.z;
    this.cam.x = hw >= W / 2 ? W / 2 : clamp(this.cam.x, hw, W - hw);
    this.cam.y = hh >= H / 2 ? H / 2 : clamp(this.cam.y, hh, H - hh);
  }

  get zoomed(): boolean {
    return this.cam.z > this.fitZ * 1.020;
  }

  panBy(dx: number, dy: number): void {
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

  hit(state: State, sx: number, sy: number, time: number): Hit {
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
    for (const g of this.def.gates) {
      if (!state.gates[g.id].open) continue;
      const c = this.def.stand(g.id, g.size);
      const half = PLANE[g.size].span / 2 + 24;
      if (Math.abs(wp.x - c.x) < half && wp.y > g.noseY - 30 && wp.y < this.def.laneY - 20) return { k: "gate", id: g.id };
    }
    return null;
  }

  // -------------------------------------------------------------------------------------------

  draw(state: State, sel: number, time: number, dt: number, paused: boolean): void {
    const ctx = this.ctx;
    const def = this.def;
    const z = this.cam.z;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const sea = ctx.createLinearGradient(0, 0, 0, this.h);
    sea.addColorStop(0, C.seaTop);
    sea.addColorStop(1, C.seaBot);
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, this.w, this.h);

    ctx.save();
    ctx.translate(this.w / 2, this.h / 2);
    if (this.turned) ctx.rotate(-Math.PI / 2);
    ctx.scale(z, z);
    ctx.translate(-this.cam.x, -this.cam.y);
    this.drawGround(ctx, state, sel, time);

    const selFlight = sel >= 0 ? state.flights[sel] : null;
    const poses = new Map<number, Pose>();
    for (const f of state.flights) {
      const p = this.poseOf(state, f, time);
      if (p) poses.set(f.id, p);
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
      if (v.st !== "working" || v.type === "tug") continue;
      const f = state.flights[v.flight];
      const c = def.stand(f.gate, f.size);
      const tx = v.type === "fuel" ? c.x - PLANE[f.size].span * 0.3 : c.x + 6;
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
      drawVehicle(ctx, v.type, v.x - Math.sin(a) * off, v.y + Math.cos(a) * off, a, vScale, v.st === "working" || v.st === "pushing", time);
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
    ctx.restore();

    this.drawHold(ctx, state, sel, time);
    this.drawBadges(ctx, state, time);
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

  private drawGround(ctx: CanvasRenderingContext2D, state: State, sel: number, time: number): void {
    const def = this.def;
    const { land, grass } = this.land();
    const rw = def.runway;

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
    for (const d of def.decor) {
      if (d.k !== "boat") continue;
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

    ctx.lineJoin = "round";
    ctx.strokeStyle = C.foam;
    ctx.lineWidth = 26 + Math.sin(time * 0.9) * 4;
    ctx.stroke(land);
    ctx.fillStyle = C.sand;
    ctx.fill(land);
    ctx.fillStyle = C.grass;
    ctx.fill(grass);

    // Runway.
    ctx.fillStyle = "#d9cfae";
    ctx.beginPath();
    ctx.roundRect(rw.x1 - 14, rw.y - rw.w / 2 - 9, rw.x2 - rw.x1 + 28, rw.w + 18, 16);
    ctx.fill();
    ctx.fillStyle = C.runway;
    ctx.beginPath();
    ctx.roundRect(rw.x1, rw.y - rw.w / 2, rw.x2 - rw.x1, rw.w, 8);
    ctx.fill();

    // Taxiways and apron.
    ctx.strokeStyle = C.taxi;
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
    ctx.fillStyle = C.apronEdge;
    ctx.beginPath();
    ctx.roundRect(ax1 - 5, ay1 - 5, ax2 - ax1 + 10, def.laneY - 20 - ay1 + 10, 26);
    ctx.fill();
    ctx.fillStyle = C.apron;
    ctx.beginPath();
    ctx.roundRect(ax1, ay1, ax2 - ax1, def.laneY - 20 - ay1, 22);
    ctx.fill();

    // Runway markings.
    ctx.fillStyle = "rgba(255,255,255,.9)";
    for (const [x, dir] of [[rw.x1 + 12, 1], [rw.x2 - 12, -1]] as const)
      for (let i = 0; i < 5; i++) ctx.fillRect(x + (dir > 0 ? 0 : -26), rw.y - 25 + i * 11.500, 26, 5);
    ctx.setLineDash([34, 26]);
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 3;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(rw.x1 + 70, rw.y);
    ctx.lineTo(rw.x2 - 70, rw.y);
    ctx.stroke();
    ctx.setLineDash([]);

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
    ctx.stroke();
    // Hold-short bars.
    ctx.lineWidth = 4;
    for (const x of [def.entryX, def.exitX]) {
      ctx.beginPath();
      ctx.moveTo(x - 22, rw.y - rw.w / 2 - 22);
      ctx.lineTo(x + 22, rw.y - rw.w / 2 - 22);
      ctx.stroke();
    }

    // Service road with its parking bays.
    ctx.strokeStyle = C.road;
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
    for (const type of Object.keys(def.depot) as (keyof typeof def.depot)[]) {
      const nodes = [...(def.depot[type] ?? []), ...(state.mods.depot2 ? (def.depot2[type] ?? []) : [])];
      const inUse = state.vehicles.filter((v) => v.type === type).length;
      nodes.forEach((n, i) => {
        if (i >= inUse) return;
        const p = def.graph.nodes[n];
        ctx.fillStyle = "rgba(255,255,255,.55)";
        ctx.strokeStyle = JOB_COLOR[type];
        ctx.lineWidth = 2.500;
        ctx.beginPath();
        ctx.roundRect(p.x - 15, p.y - 27, 30, 54, 6);
        ctx.fill();
        ctx.stroke();
      });
    }

    // Stands.
    const selFlight = sel >= 0 ? state.flights[sel] : null;
    for (const g of def.gates) {
      const open = state.gates[g.id].open;
      const c = def.stand(g.id, g.size);
      ctx.strokeStyle = open ? C.yellow : "rgba(150,160,170,.7)";
      ctx.lineWidth = 2.500;
      ctx.beginPath();
      ctx.moveTo(g.x, def.laneY);
      ctx.lineTo(g.x, g.noseY - 6);
      ctx.moveTo(g.x - 14, g.noseY - 6);
      ctx.lineTo(g.x + 14, g.noseY - 6);
      ctx.stroke();
      ctx.font = "800 30px ui-rounded, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = open ? "rgba(20,33,61,.5)" : "rgba(20,33,61,.22)";
      this.upright(ctx, g.x - 32, g.noseY + 8, () => ctx.fillText(g.label, 0, 0));
      if (!open) {
        // Closed stand: hatched, with cones.
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(g.x - 62, g.noseY - 8, 124, 150, 12);
        ctx.clip();
        ctx.strokeStyle = "rgba(240,150,40,.4)";
        ctx.lineWidth = 7;
        for (let k = -200; k < 200; k += 26) {
          ctx.beginPath();
          ctx.moveTo(g.x + k, g.noseY - 10);
          ctx.lineTo(g.x + k + 150, g.noseY + 145);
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
        ctx.roundRect(g.x - 64, g.noseY - 12, 128, c.y - g.noseY + 78, 16);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Buildings and trees.
    for (const d of def.decor) {
      if (d.k === "terminal") {
        ctx.fillStyle = "rgba(20,40,60,.16)";
        ctx.beginPath();
        ctx.roundRect(d.x + 6, d.y + 9, d.w, d.h, 16);
        ctx.fill();
        ctx.fillStyle = "#fffaf0";
        ctx.beginPath();
        ctx.roundRect(d.x, d.y, d.w, d.h, 16);
        ctx.fill();
        ctx.fillStyle = "#ff7a59";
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
          if (g.x < d.x || g.x > d.x + d.w) continue;
          ctx.beginPath();
          ctx.moveTo(g.x - 28, d.y + d.h - 2);
          ctx.lineTo(g.x - 28, def.roadY - 24);
          ctx.stroke();
        }
        ctx.lineCap = "butt";
      } else if (d.k === "building") {
        ctx.fillStyle = "rgba(20,40,60,.16)";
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
        ctx.fillStyle = "rgba(20,40,60,.16)";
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
        ctx.fillStyle = "#ff7a59";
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
        ctx.fillStyle = "#4fae6b";
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + sway + d.x;
          ctx.beginPath();
          ctx.ellipse(d.x + Math.cos(a) * d.r * 0.55, d.y + Math.sin(a) * d.r * 0.55, d.r * 0.62, d.r * 0.26, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#3c8f55";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** The holding pattern: an oval track with the waiting planes going round it. */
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
        const left = clamp(1 - (state.t - f.holdSince) / state.patience, 0, 1);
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
    const pr = clamp(z * 20, 6.500, 12);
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
      const tw = Math.max(ctx.measureText(txt).width + fs * 0.9, fs * 2.100);
      const n = f.jobs.length;
      const step = pr * 2 + 2.500;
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
      ctx.fillText(txt, base.x, base.y + 0.5);

      f.jobs.forEach((job, i) => {
        const x = dotsX + (i - (n - 1) / 2) * step;
        const col = JOB_COLOR[job.type];
        const locked = job.type === "pushback" && !ready && job.st === "todo";
        ctx.beginPath();
        ctx.arc(x, y, pr, 0, Math.PI * 2);
        if (job.st === "done") {
          ctx.fillStyle = "rgba(255,255,255,.92)";
          ctx.fill();
          drawIcon(ctx, "check", x, y, pr * 1.250, col);
          return;
        }
        ctx.fillStyle = job.st === "todo" ? "rgba(255,255,255,.92)" : col;
        ctx.globalAlpha = locked ? 0.45 : 1;
        ctx.fill();
        if (job.st === "todo") {
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.800;
          ctx.stroke();
          // Nudge the player: this still has to be ordered.
          if (!locked && f.st === "atGate") {
            ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 6) ** 2;
            ctx.lineWidth = 2.500;
            ctx.beginPath();
            ctx.arc(x, y, pr + 2.500, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
        drawIcon(ctx, job.type as IconName, x, y, pr * 1.200, job.st === "todo" ? col : "#fff");
        ctx.globalAlpha = 1;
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
