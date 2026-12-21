// How often the game draws: a steady beat that may be slower than the screen.

/**
 * Whether a screen frame at `now` (ms) is taken for a beat of `gap` ms, and when the next beat is
 * due. Frames up to 4 ms early count (screens don't tick exactly), and a beat that fell far behind
 * starts again from now. `gap` 0 takes every frame.
 */
export function beat(now: number, nextAt: number, gap: number): { take: boolean; nextAt: number } {
  if (nextAt > now + gap) nextAt = now; // asked for more frames than before: start now
  if (now < nextAt - 4) return { take: false, nextAt };
  return { take: true, nextAt: Math.max(nextAt + gap, now - gap) };
}
