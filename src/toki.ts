// The game runs on Toki (playtoki.app), which adds window.toki. Everywhere else these do nothing.

interface Toki {
  score?: (points: number, board?: string) => void;
  achievement?: (id: string) => void;
  event?: (name: string) => void;
}

const toki = (): Toki | undefined => (window as unknown as { toki?: Toki }).toki;

export const tokiScore = (points: number, board?: string) => {
  try {
    if (board) toki()?.score?.(points, board);
    else toki()?.score?.(points);
  } catch {
    // Never let the site's script break the game.
  }
};

export const tokiAchievement = (id: string) => {
  try {
    toki()?.achievement?.(id);
  } catch {
    // See above.
  }
};

export const tokiEvent = (name: string) => {
  try {
    toki()?.event?.(name);
  } catch {
    // See above.
  }
};
