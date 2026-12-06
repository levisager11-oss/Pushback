// The game runs on Toki (playtoki.app), which adds window.toki. Everywhere else these do nothing.

interface Toki {
  score?: (points: number, board?: string) => void;
  achievement?: (id: string) => void;
  event?: (name: string) => void;
  /** Multiplayer: the room the player is in (null when they leave), so they can invite Toki friends. */
  room?: (code: string | null) => void;
  /** Toki asks the game to open a room when the player invites friends before one is open. */
  onHost?: (fn: () => void) => void;
  /** The name the player goes by on Toki: now if known, and again when it changes. */
  onName?: (fn: (name: string) => void) => void;
  name?: string | null;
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

export const tokiRoom = (code: string | null) => {
  try {
    toki()?.room?.(code);
  } catch {
    // See above.
  }
};

export const tokiName = (): string => {
  try {
    const n = toki()?.name;
    return typeof n === "string" ? n.trim().slice(0, 16) : "";
  } catch {
    return "";
  }
};

export const tokiOnHost = (fn: () => void) => {
  try {
    toki()?.onHost?.(fn);
  } catch {
    // See above.
  }
};

export const tokiOnName = (fn: (name: string) => void) => {
  try {
    toki()?.onName?.(fn);
  } catch {
    // See above.
  }
};
