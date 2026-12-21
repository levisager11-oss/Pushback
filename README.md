# Pushback

A browser game about airport ground operations, made for [Toki](https://playtoki.app). You assign gates, send out fuel, baggage and catering trucks, and push every plane back before its departure time.

Version 2 added four airports with 21 shifts (Tern Rock: fuel by ferry and gusts; Kestrel Peak: snow plough, 22-second de-icing and dusk; Gantry Point: container trains; Twin Crowns International: two terminals and remote stands served by buses), a daily shift, and German. New players go from "Play" straight to the first shift's briefing.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` writes the finished game to `dist/`. `npm test` runs the rule tests, including a test player that plays every shift to check its balance.

## Where things are

- `src/sim/`: the rules, with no drawing and no browser code. `sim.ts` is one shift, `airport.ts` the ten airports, the paths planes follow and what opens each airport (`UNLOCK`, `AIRPORT_ORDER`), `shifts.ts` the campaign, `gen.ts` makes flight lists, `bot.ts` is the test player.
- Weather and supplies live in `state.ops` (`sim.ts`): the island's fuel tank and its ferry timetable, gusts that close the runway (`runwayShut`), snow on the runway and the plough (`orderPlough`, `movePlough`). An airport switches them on with `ferry`, `gusts`, `snow`, `holdover` and `dusk` in its spec. A remote stand (`remote` in the spec) turns a flight's boarding job (`pax`) into a bus job (`bus`) when the plane is given that stand; `uld` (container train, vehicle `dolly`) waits for the loader's `cargo` job.
- The daily shift is `dailyShift(day)` in `modes.ts`: the airport changes every UTC day (all ten in turn), with the airport's standard kit and no upgrades.
- `src/coop.ts`: co-op rules (Meridian International, which grows with the team, the six airports scaled for two to four players, co-op shifts). `src/coopPlay.ts` and `src/ui/coopScreens.ts`: joining a room, the room screen and results. `src/net/`: the connection to a room (`room.ts`), keeping everyone's airport the same (`session.ts`) and packing states (`wire.ts`).
- `server/`: the room server, a Cloudflare Worker with one Durable Object per room code. It only knows players and passes messages; the host's browser runs the shift.
- `src/modes.ts`: the endless shift (waves and bonus cards) and free play. `src/upgrades.ts`: what money buys. `src/achievements.ts`: the badges.
- `src/render/`: the airport, planes and vehicles on a canvas. Phones draw it at 2x at most.
- How often the game draws: `Game.fps` (`game.ts`) says what it wants and the loop at the end of `main.ts` keeps the beat (`src/pace.ts`). In play phones take at most 60 frames a second and computers follow their screen; behind the menus 30; a pause nobody touches for 4 seconds, a menu over a shift and a finished shift stand still (the airport is drawn again only when it changes, the clock ticks on a timer). The shift runs on fixed steps, so this never changes what happens in it. Sound is suspended while the page is hidden or the sound is off.
- Toki's small box on a phone (about 390x291): the rules under `(max-height: 480px) and (max-width: 560px)` at the end of `style.css` keep the airport in view (the plane's buttons slide sideways in one row) and the menus within the screen.
- `src/ui/`: play screen, menus and the hints that teach the game.
- `src/audio/sfx.ts`: sound. The recordings are in `public/audio/`; interface sounds are made in the browser.
- `src/strings.ts` and `src/strings-de.ts`: every text players see, in English and German (standard German, informal "du", "ss" instead of "ß"). The language follows the browser and can be changed in the settings (`pushback.lang` in localStorage). Radio voices stay English; their subtitles follow the language.
- `toki.json`: how the game appears on Toki (high-score lists, badges, pictures). It is written by `scripts/toki-json.ts` from the game's own lists: run `npx vite-node scripts/toki-json.ts` after changing badges or airports. `tests/toki.test.ts` fails if the two drift apart.

## Toki

- Lists: the main list is the endless shift with the standard kit; `own` endless at your airport; one per first-version airport (`island` to `coast`, the sum of the best scores of its shifts); `coop` (co-op endless at Meridian); `frontier` (the four airports of version 2 together); `daily` (the daily shift, a new list every UTC day).
- Badges: 30, Toki's maximum, so version 2 added none. "Every star" now counts the new shifts too.
- Stats moments (`tokiEvent`), each counted once per player and day: `first-gate` and `first-pushback` (the first steps in the first shift), `tutorial-done` (first shift won), `shift-won`, `shift-failed`, `country-open`, `winter-open`, `city-open`, `night-open`, `coast-open`, `strip-open`, `peak-open`, `freight-open`, `mega-open` (an airport opened), `endless-start`, `endless-wave-5`, `daily-played`, `upgrade-bought`, `coop-room` (a room opened or joined), `coop-start` (a co-op shift started).
- On the dev server, `?autoplay=1` lets the test player run any shift (for checks and pictures).

## Publishing

The game is on Toki from this repository. `.github/workflows/toki.yml` (added by Toki) runs on every push to the `claude/upbeat-fermat-gla1a3` branch: it installs the packages, runs `npm run build` and uploads `dist/` to Toki. It needs no key. It can also be started by hand on GitHub under Actions, Toki, Run workflow. Raise `version` in `scripts/toki-json.ts` and add `notes` there when players should get an update note.

## Co-op

Two to four players run one airport together. One of them is the host: their browser runs the shift and sends its whole state (rounded and compressed, a few kilobytes) about once a second, and passes every order on. The others run the same shift in between, carry out their own orders at once and redo the ones the host hasn't confirmed on top of each new state. If the host leaves or goes quiet for a few seconds, the room server names someone else, whose game carries on.

The room server is deployed at `wss://pushback-rooms.levisager.workers.dev` (set `VITE_ROOMS` to use another). To deploy a change:

```bash
cd server && npm install && npx wrangler deploy
```

To try co-op locally, open two browser windows. `?room=CODE` joins a room, `?speed=4` runs the clock faster and, on the dev server, `?bot=1` lets a test player run the host's side.

## Balance

`npm test` plays every shift with a quick, a slow and an idle test player and prints how each does. To retune turnaround times after changing layouts or job lengths:

```bash
TUNE=1 npx vitest run tests/tune.test.ts
```

It prints, for every shift after the island, the turnaround time at which a quick player has a few seconds to spare. `tests/coop.test.ts` does the same for the co-op shifts with two, three and four players, played by a test team.

## Sound

Effects, music and radio voices were generated with ElevenLabs (sound effects v2, music v2, and the voices Roger, George and Sarah with multilingual v2), then trimmed and levelled with ffmpeg. Take-off and landing are soft whooshes on purpose (no engine roar or tyre screech), filtered and kept quiet, because they play all the time. The radio crackle is added in the browser.
