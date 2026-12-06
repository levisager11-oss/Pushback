// Writes toki.json (how the game appears on Toki) from the game's own lists, so badges and
// high-score lists can't drift apart. Run with: npx vite-node scripts/toki-json.ts
import { writeFileSync } from "node:fs";
import { ACHIEVEMENTS } from "../src/achievements";
import { AIRPORT_LIST } from "../src/sim/airport";

const toki = {
  title: "Pushback",
  slug: "pushback",
  description:
    "Run the ground crew of a busy airport. Give every arriving plane a gate, send out fuel, baggage, catering and cleaning crews, and call the tug before the clock runs out. Six airports, 40 shifts, an endless shift, free play, and co-op for up to four players on one airport.",
  description_de:
    "Leite die Bodencrew eines Flughafens. Gib jedem Flugzeug ein Gate, schick Tankwagen, Gepäck, Catering und Reinigung los und ruf den Schlepper, bevor die Zeit abläuft. Sechs Flughäfen, 40 Schichten, eine Endlos-Schicht, freies Spiel und Koop für bis zu vier Spieler auf einem Flughafen.",
  controls: "Tap or click a plane or a flight card, then a gate or a job. Pinch or scroll to zoom. Space pauses, Tab picks the next plane, the number keys press the buttons.",
  category: "strategy",
  engine: "TypeScript",
  folder: "dist",
  version: "1.1",
  update_title: "Co-op: run an airport with friends",
  notes: [
    "Six airports with 40 shifts, from a small island strip to a big international hub",
    "Endless shift with its own high-score list, and free play",
    "Co-op: run one airport together with up to three friends, by room code or Toki invite",
    "Upgrades for your airports, 30 badges to earn",
    "Music, sound and radio voices",
  ],
  cover_image: "toki/cover.jpg",
  // Toki takes at most four screenshots; with more, it rejects the whole update of the game's page.
  screenshots: ["toki/shot-1.jpg", "toki/shot-3.jpg", "toki/shot-5.jpg", "toki/shot-6.jpg"],
  score_order: "high",
  score_format: "points",
  // Co-op rooms that friends join with a code (?room=CODE in invite links).
  multiplayer: true,
  max_players: 4,
  boards: [
    { id: "", name: "Endless shift", name_de: "Endlos-Schicht" },
    { id: "own", name: "Endless, your airport", name_de: "Endlos, dein Flughafen", score_order: "high", score_format: "points" },
    ...AIRPORT_LIST.map((a) => ({ id: a.id, name: `${a.name} shifts`, name_de: `${a.name}: Schichten`, score_order: "high", score_format: "points" })),
    { id: "coop", name: "Co-op endless, Meridian", name_de: "Koop endlos, Meridian", score_order: "high", score_format: "points" },
  ],
  achievements: ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.name, description: a.description, icon: a.icon })),
};

writeFileSync(new URL("../toki.json", import.meta.url), JSON.stringify(toki, null, 2) + "\n");
console.log(`toki.json: ${toki.boards.length} lists, ${toki.achievements.length} badges`);
