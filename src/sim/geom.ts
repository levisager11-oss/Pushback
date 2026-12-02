// Small geometry helpers shared by the rules and the drawing.

export interface Pt {
  x: number;
  y: number;
}

/** A polyline with the distance along it at every point. */
export interface Path {
  pts: Pt[];
  cum: number[];
  total: number;
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function makePath(pts: Pt[]): Path {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { pts, cum, total: cum[cum.length - 1] };
}

/** Position and direction (radians) at distance s along a path. */
export function pathAt(p: Path, s: number): { x: number; y: number; a: number } {
  const n = p.pts.length;
  if (n === 1) return { x: p.pts[0].x, y: p.pts[0].y, a: 0 };
  s = clamp(s, 0, p.total);
  let lo = 0;
  let hi = n - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (p.cum[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  const a = p.pts[lo];
  const b = p.pts[lo + 1];
  const seg = p.cum[lo + 1] - p.cum[lo];
  const t = seg > 0 ? (s - p.cum[lo]) / seg : 0;
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), a: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Index of the segment that holds distance s. */
export function segAt(p: Path, s: number): number {
  let i = 0;
  while (i < p.pts.length - 2 && p.cum[i + 1] <= s) i++;
  return i;
}

/** Round the corners of a polyline so planes turn instead of snapping. */
export function fillet(pts: Pt[], r: number, steps = 8): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const la = dist(a, b);
    const lc = dist(b, c);
    const t = Math.min(r, la / 2, lc / 2);
    if (t < 1) {
      out.push(b);
      continue;
    }
    const p1 = { x: b.x + ((a.x - b.x) / la) * t, y: b.y + ((a.y - b.y) / la) * t };
    const p2 = { x: b.x + ((c.x - b.x) / lc) * t, y: b.y + ((c.y - b.y) / lc) * t };
    for (let k = 0; k <= steps; k++) {
      const u = k / steps;
      const v = 1 - u;
      out.push({ x: v * v * p1.x + 2 * v * u * b.x + u * u * p2.x, y: v * v * p1.y + 2 * v * u * b.y + u * u * p2.y });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A smooth curve through the given points (Catmull-Rom). */
export function spline(pts: Pt[], steps = 10): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Shortest turn from angle a to angle b. */
export function angDiff(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** A small seeded random number generator (mulberry32), so shifts play the same every time. */
export function rngNext(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
