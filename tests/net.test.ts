import { describe, expect, it } from "vitest";
import { defaultPick, shiftFor, type Setup } from "../src/coop";
import { pack, unpack } from "../src/net/wire";
import { createSim } from "../src/sim/sim";
import { coopSimOpts } from "../src/coop";

describe("packing states for the room", () => {
  const setup: Setup = { ...defaultPick(), mode: "shift", shift: "coop-hub-2", players: 3, seed: 5, run: 1 };
  const state = createSim(shiftFor(setup), coopSimOpts(3));

  it("comes back the same, packed or plain", async () => {
    for (const zip of [true, false]) {
      const back = await unpack<typeof state>(await pack(state, zip));
      expect(back?.flights.length).toBe(state.flights.length);
      expect(back?.vehicles.map((v) => v.type)).toEqual(state.vehicles.map((v) => v.type));
      expect(back?.rng).toBe(state.rng);
    }
  });

  it("packs a state small", async () => {
    const p = await pack(state, true);
    expect("z" in p).toBe(true);
    expect(JSON.stringify(p).length).toBeLessThan(JSON.stringify(state).length / 3);
  });

  it("ignores broken messages", async () => {
    expect(await unpack({ z: "not base64!" })).toBeNull();
    expect(await unpack({ j: "{" })).toBeNull();
  });
});

describe("what a room plays", () => {
  it("everyone builds the same shift from the host's setup", () => {
    for (const mode of ["endless", "shift", "free"] as const) {
      const s: Setup = { ...defaultPick(), mode, airport: "city", shift: "coop-city-3", players: 4, seed: 99, run: 2 };
      expect(JSON.stringify(shiftFor(s))).toBe(JSON.stringify(shiftFor({ ...s })));
      expect(shiftFor(s).airport).toBe("city-co");
    }
  });
});
