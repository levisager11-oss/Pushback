import { describe, expect, it } from "vitest";
import { beat } from "../src/pace";

/** Frames taken in 10 seconds on a screen of `hz`, for at most `fps` a second (Infinity: all). */
function taken(hz: number, fps: number, jitter = 1): { fps: number; longest: number } {
  let nextAt = 0;
  let n = 0;
  let prev = 0;
  let longest = 0;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * jitter;
  for (let i = 1; i <= hz * 10; i++) {
    const now = (i * 1000) / hz + rnd();
    const b = beat(now, nextAt, 1000 / fps);
    nextAt = b.nextAt;
    if (!b.take) continue;
    n++;
    if (prev) longest = Math.max(longest, now - prev);
    prev = now;
  }
  return { fps: n / 10, longest };
}

describe("frame pacing", () => {
  it("phones in play: 60 a second on 60, 90, 120 and 144 Hz screens, evenly", () => {
    for (const hz of [60, 90, 120, 144]) {
      const r = taken(hz, 60);
      expect(r.fps).toBeGreaterThan(58);
      expect(r.fps).toBeLessThanOrEqual(60.5);
      expect(r.longest).toBeLessThan(26);
    }
  });

  it("menus: 30 a second on any screen", () => {
    for (const hz of [60, 90, 120, 144]) {
      const r = taken(hz, 30);
      expect(r.fps).toBeGreaterThan(29);
      expect(r.fps).toBeLessThanOrEqual(30.5);
    }
  });

  it("computers in play: every frame of the screen", () => {
    expect(taken(144, Infinity).fps).toBeCloseTo(144, 0);
    expect(taken(60, Infinity).fps).toBeCloseTo(60, 0);
  });

  it("a 60 Hz screen never loses a frame to jitter at 60", () => {
    expect(taken(60, 60, 3).fps).toBeCloseTo(60, 0);
  });

  it("asking for more frames takes the next one at once", () => {
    // A still airport (15 a second) is touched: the next screen frame is taken.
    const b = beat(1000, 1060, 1000 / 60);
    expect(b.take).toBe(true);
  });
});
