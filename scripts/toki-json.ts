// Writes toki.json (how the game appears on Toki) from the game's own lists, so badges and
// high-score lists can't drift apart. Run with: npx vite-node scripts/toki-json.ts
import { writeFileSync } from "node:fs";
import { ACHIEVEMENTS, badgeDe } from "../src/achievements";
import { AIRPORTS, AIRPORT_LIST, FIRST_SIX } from "../src/sim/airport";
import { SHIFTS } from "../src/sim/shifts";

const toki = {
  title: "Pushback",
  slug: "pushback",
  description:
    `Run the ground crew of a busy airport. Give every arriving plane a gate, send out fuel, baggage, catering and cleaning crews, and call the tug before the clock runs out. ${AIRPORT_LIST.length} airports from a tiny island strip to a mega hub, ${SHIFTS.length} shifts, a daily shift, an endless shift, free play, and co-op for up to four players on one airport.`,
  description_de:
    `Leite die Bodencrew eines Flughafens. Gib jedem Flugzeug ein Gate, schick Tankwagen, Gepäck, Catering und Reinigung los und ruf den Schlepper, bevor die Zeit abläuft. ${AIRPORT_LIST.length} Flughäfen von der winzigen Insel-Piste bis zum Mega-Drehkreuz, ${SHIFTS.length} Schichten, eine Tagesschicht, eine Endlos-Schicht, freies Spiel und Koop für bis zu vier Spieler auf einem Flughafen.`,
  controls: "Tap or click a plane or a flight card, then a gate or a job. Pinch or scroll to zoom. Space pauses, Tab picks the next plane, the number keys press the buttons.",
  category: "strategy",
  engine: "TypeScript",
  folder: "dist",
  version: "2.0",
  update_title: "Four new airports and a daily shift",
  notes: [
    "Four new airports with 21 new shifts: Tern Rock, a tiny island where fuel comes by ferry and gusts shut the runway; Kestrel Peak, deep in the snowy mountains; Gantry Point, a freight port that works through the night; and Twin Crowns, a mega hub with two terminals",
    "New vehicles to go with them: a snow plough for the runway, container trains for the freighters, and buses out to remote stands",
    "A daily shift: the same shift for every player each day, at a different airport, with its own high-score list",
    "The new airports are in endless, free play and co-op too",
    "Pushback now speaks German: pick the language in the settings",
    "New players go straight into their first shift",
  ],
  cover_image: "toki/cover.jpg",
  // Toki takes at most four screenshots; with more, it rejects the whole update of the game's page.
  screenshots: ["toki/shot-strip.jpg", "toki/shot-peak.jpg", "toki/shot-freight.jpg", "toki/shot-mega.jpg"],
  score_order: "high",
  score_format: "points",
  // Co-op rooms that friends join with a code (?room=CODE in invite links).
  multiplayer: true,
  max_players: 4,
  boards: [
    { id: "", name: "Endless shift", name_de: "Endlos-Schicht" },
    { id: "own", name: "Endless, your airport", name_de: "Endlos, dein Flughafen", score_order: "high", score_format: "points" },
    // One list for each of the six first airports; the four of version 2 share one.
    ...FIRST_SIX.map((id) => ({ id, name: `${AIRPORTS[id].name} shifts`, name_de: `${AIRPORTS[id].name}: Schichten`, score_order: "high", score_format: "points" })),
    { id: "coop", name: "Co-op endless, Meridian", name_de: "Koop endlos, Meridian", score_order: "high", score_format: "points" },
    { id: "frontier", name: "Tern Rock to Twin Crowns shifts", name_de: "Tern Rock bis Twin Crowns: Schichten", score_order: "high", score_format: "points" },
    { id: "daily", name: "Daily shift", name_de: "Tagesschicht", score_order: "high", score_format: "points", day_list: true },
  ],
  achievements: ACHIEVEMENTS.map((a) => {
    const [name_de, description_de] = badgeDe(a);
    return { id: a.id, name: a.name, name_de, description: a.description, description_de, icon: a.icon };
  }),
};

writeFileSync(new URL("../toki.json", import.meta.url), JSON.stringify(toki, null, 2) + "\n");
console.log(`toki.json: ${toki.boards.length} lists, ${toki.achievements.length} badges`);
