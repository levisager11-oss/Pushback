import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/achievements";
import { AIRPORT_LIST, FIRST_SIX } from "../src/sim/airport";
import { SHIFTS } from "../src/sim/shifts";
import { T } from "../src/strings";
import { DE } from "../src/strings-de";
import toki from "../toki.json";

describe("what Toki is told about the game", () => {
  it("lists every badge the game can give, within Toki's limits", () => {
    expect(toki.achievements.map((a) => a.id)).toEqual(ACHIEVEMENTS.map((a) => a.id));
    expect(toki.achievements.length).toBeLessThanOrEqual(30);
    for (const a of toki.achievements) {
      expect(a.id).toMatch(/^[a-z0-9_.-]{1,32}$/);
      expect(a.name.length).toBeLessThanOrEqual(40);
      expect(a.description.length).toBeLessThanOrEqual(120);
      expect(a.name_de.length).toBeLessThanOrEqual(40);
      expect(a.description_de.length).toBeLessThanOrEqual(120);
    }
  });

  it("keeps every list it had, and adds one for the new airports and a daily list", () => {
    const ids = toki.boards.map((b) => b.id);
    expect(ids).toEqual(["", "own", ...FIRST_SIX, "coop", "frontier", "daily"]);
    expect(toki.boards.length - 1).toBeLessThanOrEqual(10);
    for (const b of toki.boards) expect(b.name.length).toBeLessThanOrEqual(40);
    expect(toki.boards.find((b) => b.id === "daily")?.day_list).toBe(true);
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

  it("every text is there in German too", () => {
    for (const s of SHIFTS) {
      expect(DE.brief[s.id], s.id).toBeTruthy();
      expect(DE.names[s.name], s.name).toBeTruthy();
    }
    for (const a of AIRPORT_LIST) expect(DE.airports[a.id], a.id).toBeTruthy();
    for (const list of Object.values(DE.news)) for (const k of list) expect(DE.newText[k], k).toBeTruthy();
    for (const a of ACHIEVEMENTS) expect(DE.badges[a.id], a.id).toBeTruthy();
    expect(Object.keys(DE.coach).sort()).toEqual(Object.keys(T.coach).sort());
  });
});
