import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/achievements";
import { AIRPORT_LIST } from "../src/sim/airport";
import { SHIFTS } from "../src/sim/shifts";
import { T } from "../src/strings";
import toki from "../toki.json";

describe("what Toki is told about the game", () => {
  it("lists every badge the game can give, within Toki's limits", () => {
    expect(toki.achievements.map((a) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
    expect(toki.achievements.length).toBeLessThanOrEqual(30);
    for (const a of toki.achievements) {
      expect(a.id).toMatch(/^[a-z0-9_.-]{1,32}$/);
      expect(a.name.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120);
    }
  });

  it("has a high-score list for every airport, both endless shifts and co-op", () => {
    const ids = toki.boards.map((b) => b.id);
    expect(ids).toEqual(["", "own", ...AIRPORT_LIST.map((a) => a.id), "coop"]);
    expect(toki.boards.length - 1).toBeLessThanOrEqual(10);
    for (const b of toki.boards) expect(b.name.length).toBeLessThanOrEqual(40);
  });
});

describe("multiplayer", () => {
  it("is listed as a game with rooms for up to four", () => {
    expect(toki.multiplayer).toBe(true);
    expect(toki.max_players).toBe(4);
  });
});

describe("pictures", () => {
  it("has a cover and no more screenshots than Toki takes", () => {
    expect(toki.cover_image).toBeTruthy();
    expect(toki.screenshots.length).toBeGreaterThan(0);
    expect(toki.screenshots.length).toBeLessThanOrEqual(4);
  });
});

describe("texts", () => {
  it("every shift has a briefing and every airport a description", () => {
    for (const s of SHIFTS) expect(T.brief[s.id], s.id).toBeTruthy();
    for (const a of AIRPORT_LIST) expect(T.airports[a.id], a.id).toBeTruthy();
    for (const list of Object.values(T.news)) for (const k of list) expect(T.newText[k], k).toBeTruthy();
  });
});
