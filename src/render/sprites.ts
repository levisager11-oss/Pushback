// Planes and vehicles, drawn from above. Everything points along +x and is rotated by the caller.

import { PLANE } from "../sim/airport";
import type { Size, VehicleType } from "../sim/types";

interface PlaneShape {
  body: Path2D;
  wings: Path2D;
  tips: Path2D;
  engines: Path2D;
  props: Path2D;
  fin: Path2D;
  band: Path2D;
  cockpit: Path2D;
}

const shapes = new Map<Size, PlaneShape>();

function poly(p: Path2D, pts: number[][], mirror = true): void {
  for (const sign of mirror ? [1, -1] : [1]) {
    pts.forEach(([x, y], i) => (i ? p.lineTo(x, y * sign) : p.moveTo(x, y * sign)));
    p.closePath();
  }
}

function shape(size: Size): PlaneShape {
  let s = shapes.get(size);
  if (s) return s;
  const L = PLANE[size].len / 2;
  const hs = PLANE[size].span / 2;
  const w = size === "S" ? 7 : size === "M" ? 9.500 : 12.500;
  const body = new Path2D();
  body.moveTo(-L + 4, -w * 0.4);
  body.lineTo(L - w * 2.800, -w);
  body.quadraticCurveTo(L, -w * 0.9, L, 0);
  body.quadraticCurveTo(L, w * 0.9, L - w * 2.800, w);
  body.lineTo(-L + 4, w * 0.4);
  body.quadraticCurveTo(-L - 2, 0, -L + 4, -w * 0.4);
  body.closePath();

  const wings = new Path2D();
  const tips = new Path2D();
  const engines = new Path2D();
  const props = new Path2D();
  if (size === "S") {
    // A turboprop: straight wings, propellers.
    poly(wings, [[13, w - 1], [8, hs], [-3, hs], [-7, w - 1]]);
    poly(tips, [[8, hs], [-3, hs], [-3.700, hs - 9], [8.900, hs - 9]]);
    poly(wings, [[-L + 14, 2], [-L + 9, 19], [-L + 2, 19], [-L + 3, 2]]);
    for (const y of [-20, 20]) {
      engines.roundRect(0, y - 3.500, 20, 7, 3);
      props.rect(20.500, y - 10, 1.800, 20);
    }
  } else {
    // A jet: swept wings, engines under them.
    const sweep = hs * 0.62;
    poly(wings, [[L * 0.3, w - 1], [L * 0.3 - sweep, hs], [L * 0.3 - sweep - 11, hs], [-L * 0.14, w - 1]]);
    poly(tips, [[L * 0.3 - sweep, hs], [L * 0.3 - sweep - 11, hs], [L * 0.3 - sweep - 5, hs - 11], [L * 0.3 - sweep + 6.500, hs - 11]]);
    poly(wings, [[-L + 26, 2], [-L + 8, hs * 0.38], [-L + 1, hs * 0.38], [-L + 6, 2]]);
    const pods = size === "M" ? [0.42] : [0.36, 0.66];
    for (const k of pods)
      for (const sign of [-1, 1]) {
        const y = hs * k * sign;
        const x = L * 0.3 - sweep * k - 2;
        engines.roundRect(x, y - 4.500, size === "M" ? 20 : 24, 9, 4);
      }
  }
  const fin = new Path2D();
  fin.roundRect(-L + 1, -1.600, L * 0.44, 3.200, 1.600);
  const band = new Path2D();
  band.rect(-L, -w, L * 0.56, w * 2);
  const cockpit = new Path2D();
  cockpit.moveTo(L - w * 1.500, -w * 0.72);
  cockpit.quadraticCurveTo(L - w * 0.5, -w * 0.5, L - w * 0.55, 0);
  cockpit.quadraticCurveTo(L - w * 0.5, w * 0.5, L - w * 1.500, w * 0.72);
  cockpit.quadraticCurveTo(L - w * 1.100, 0, L - w * 1.500, -w * 0.72);
  s = { body, wings, tips, engines, props, fin, band, cockpit };
  shapes.set(size, s);
  return s;
}

function all(ctx: CanvasRenderingContext2D, s: PlaneShape): void {
  ctx.fill(s.wings);
  ctx.fill(s.engines);
  ctx.fill(s.body);
}

/** The plane's shadow; higher planes throw it further away. */
export function drawPlaneShadow(ctx: CanvasRenderingContext2D, size: Size, x: number, y: number, a: number, alt: number): void {
  const s = shape(size);
  const off = 5 + alt * 46;
  ctx.save();
  ctx.translate(x + off * 0.7, y + off);
  ctx.rotate(a);
  ctx.fillStyle = `rgba(20,40,60,${0.2 - alt * 0.1})`;
  all(ctx, s);
  ctx.restore();
}

export function drawPlane(ctx: CanvasRenderingContext2D, size: Size, x: number, y: number, a: number, alt: number, color: string, time: number, spinning: boolean): void {
  const s = shape(size);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  const k = 1 + alt * 0.22;
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  ctx.fillStyle = "#eef2f6";
  ctx.strokeStyle = "rgba(60,80,100,.35)";
  ctx.lineWidth = 1.200;
  ctx.fill(s.wings);
  ctx.stroke(s.wings);
  ctx.fillStyle = color;
  ctx.fill(s.tips);
  ctx.fillStyle = "#56616d";
  ctx.fill(s.engines);
  ctx.fillStyle = "#ffffff";
  ctx.fill(s.body);
  ctx.save();
  ctx.clip(s.body);
  ctx.fillStyle = color;
  ctx.fill(s.band);
  ctx.restore();
  ctx.stroke(s.body);
  ctx.fillStyle = "rgba(255,255,255,.85)";
  ctx.fill(s.fin);
  ctx.fillStyle = "#2b3a4a";
  ctx.fill(s.cockpit);
  if (size === "S") {
    if (spinning) {
      ctx.fillStyle = "rgba(60,70,80,.22)";
      for (const py of [-20, 20]) {
        ctx.beginPath();
        ctx.ellipse(21.500, py, 1.800, 10.500 + Math.sin(time * 40 + py) * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "#3a444e";
      ctx.fill(s.props);
    }
  }
  ctx.restore();
}

const VCOL: Record<VehicleType, { main: string; dark: string; light: string }> = {
  fuel: { main: "#f59e0b", dark: "#b96f00", light: "#ffd27a" },
  bags: { main: "#3b82f6", dark: "#1f57c2", light: "#a9c8ff" },
  catering: { main: "#22a06b", dark: "#14724a", light: "#e9fff4" },
  tug: { main: "#ef5b45", dark: "#b53a28", light: "#ffc2b8" },
  clean: { main: "#17b6c9", dark: "#0d7f8d", light: "#d5f6fa" },
  mech: { main: "#7c8794", dark: "#4f5964", light: "#ffd34d" },
  deice: { main: "#4f93f0", dark: "#2f66b8", light: "#e3f0ff" },
  loader: { main: "#d6409f", dark: "#9c2470", light: "#ffd9ef" },
  dolly: { main: "#c2410c", dark: "#7c2d12", light: "#fed7aa" },
  bus: { main: "#0284c7", dark: "#075985", light: "#e0f2fe" },
  plough: { main: "#ea580c", dark: "#9a3412", light: "#ffedd5" },
};

export function drawVehicle(ctx: CanvasRenderingContext2D, type: VehicleType, x: number, y: number, a: number, scale: number, busy: boolean, time: number): void {
  const c = VCOL[type];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(scale, scale);
  const box = (bx: number, by: number, w: number, h: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, r);
    ctx.fill();
  };
  // shadow
  ctx.save();
  ctx.translate(2, 3);
  ctx.globalAlpha = 0.22;
  if (type === "bags") {
    box(9, -7.500, 14, 15, 3, "#14283c");
    box(-8, -6.500, 13, 13, 2, "#14283c");
    box(-23, -6.500, 13, 13, 2, "#14283c");
  } else if (type === "tug") box(-13, -10, 26, 20, 4, "#14283c");
  else if (type === "dolly") {
    box(9, -7.500, 13, 15, 3, "#14283c");
    box(-11, -9, 17, 18, 2, "#14283c");
    box(-31, -9, 17, 18, 2, "#14283c");
  } else if (type === "bus") box(-25, -9.500, 50, 19, 5, "#14283c");
  else if (type === "plough") {
    box(-15, -9, 32, 18, 4, "#14283c");
    box(18, -17, 6, 34, 2, "#14283c");
  } else box(-20, -9.500, 40, 19, 4, "#14283c");
  ctx.restore();

  if (type === "fuel") {
    box(-20, -8.500, 28, 17, 7, c.main);
    box(-16, -2, 20, 4, 2, c.light);
    box(9, -9, 11, 18, 3, c.dark);
    box(14, -6.500, 4, 13, 1.500, "#cfe6ff");
  } else if (type === "catering") {
    box(-19, -9.500, 27, 19, 3, c.light);
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 2.400;
    ctx.beginPath();
    ctx.moveTo(-15, -5.500);
    ctx.lineTo(4, 5.500);
    ctx.moveTo(-15, 5.500);
    ctx.lineTo(4, -5.500);
    ctx.stroke();
    box(9, -9, 10, 18, 3, c.main);
    box(13.500, -6.500, 4, 13, 1.500, "#cfe6ff");
  } else if (type === "bags") {
    ctx.strokeStyle = "#5b6b7c";
    ctx.lineWidth = 1.600;
    ctx.beginPath();
    ctx.moveTo(-17, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    box(9, -7.500, 14, 15, 3, c.main);
    box(17, -5, 4, 10, 1.500, "#cfe6ff");
    for (const bx of [-8, -23]) {
      box(bx, -6.500, 13, 13, 2, c.dark);
      box(bx + 2, -4.500, 4, 4, 1, "#ffd27a");
      box(bx + 7, -4.500, 4, 4, 1, c.light);
      box(bx + 2, 0.5, 4, 4, 1, "#ffb4a3");
      box(bx + 7, 0.5, 4, 4, 1, "#b8f0c8");
    }
  } else if (type === "clean" || type === "mech") {
    // A crew van.
    box(-15, -8, 30, 16, 4, c.main);
    box(-11, -5.500, 15, 11, 2, type === "mech" ? c.dark : c.light);
    box(8, -6, 4, 12, 1.500, "#cfe6ff");
    if (type === "mech") box(-4, -8, 3, 16, 1, c.light);
  } else if (type === "deice") {
    // A de-icer with its spray boom.
    box(-20, -9, 28, 18, 4, c.light);
    box(-16, -5.500, 12, 11, 3, c.main);
    box(9, -9, 11, 18, 3, c.main);
    box(14, -6.500, 4, 13, 1.500, "#cfe6ff");
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(6, busy ? Math.sin(time * 3) * 16 : -14);
    ctx.stroke();
  } else if (type === "loader") {
    // A high loader carrying a container.
    box(-22, -10, 44, 20, 3, c.dark);
    box(-18, -8, 24, 16, 2, c.light);
    box(-14, -5, 16, 10, 1.500, c.main);
    box(11, -8, 9, 16, 2.500, c.main);
    box(15, -5.500, 3.500, 11, 1.500, "#cfe6ff");
  } else if (type === "dolly") {
    // A tractor pulling two flat carts with a container each.
    ctx.strokeStyle = "#5b6b7c";
    ctx.lineWidth = 1.600;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    box(9, -7.500, 13, 15, 3, c.main);
    box(16.500, -5, 4, 10, 1.500, "#cfe6ff");
    for (const bx of [-11, -31]) {
      box(bx, -9, 17, 18, 2, "#6b7280");
      box(bx + 1.500, -7.500, 14, 15, 1.500, bx === -11 ? c.light : "#fde68a");
      ctx.fillStyle = "rgba(124,45,18,.35)";
      for (let k = 0; k < 3; k++) ctx.fillRect(bx + 4 + k * 4, -7.500, 1.300, 15);
    }
  } else if (type === "bus") {
    // An apron bus: long, with windows down both sides.
    box(-24, -9, 48, 18, 5, c.main);
    box(-21, -6.500, 37, 13, 3, c.light);
    ctx.fillStyle = c.main;
    for (let k = -14; k < 16; k += 7.500) ctx.fillRect(k, -6.500, 1.500, 13);
    box(18, -7, 4, 14, 1.500, "#cfe6ff");
  } else if (type === "plough") {
    // A truck with a wide blade, angled to throw the snow aside.
    box(-15, -8.500, 22, 17, 3, c.main);
    box(-12, -5.500, 15, 11, 2, c.dark);
    box(6, -8, 10, 16, 3, c.main);
    box(11, -6, 3.500, 12, 1.500, "#cfe6ff");
    ctx.save();
    ctx.translate(21, 0);
    ctx.rotate(-0.18);
    box(-2.500, -17, 5, 34, 2, "#f3f4f6");
    box(-2.500, -17, 5, 34, 2, "rgba(234,88,12,.35)");
    ctx.restore();
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, -4);
    ctx.lineTo(19, -4);
    ctx.moveTo(16, 4);
    ctx.lineTo(19, 4);
    ctx.stroke();
  } else {
    box(-13, -10, 26, 20, 4, c.main);
    box(-6, -6, 12, 12, 3, c.dark);
    box(7, -7, 4, 14, 1.500, "#ffe9a8");
  }
  if (busy) {
    // A little orange beacon while it works.
    const on = Math.sin(time * 9) > 0;
    ctx.fillStyle = on ? "#ffb020" : "rgba(255,176,32,.35)";
    ctx.beginPath();
    ctx.arc(type === "bags" ? 13 : type === "tug" ? 0 : 12, 0, 2.600, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
