# Pushback

A browser game about airport ground operations, made for [Toki](https://playtoki.app). You assign gates, send out fuel, baggage and catering trucks, and push every plane back before its departure time.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run build` writes the finished game to `dist/`. `npm test` runs the rule tests, including a test player that plays every shift to check its balance.

## Where things are

- `src/sim/`: the rules, with no drawing and no browser code. `sim.ts` is one shift, `airport.ts` the six airports and the paths planes follow, `shifts.ts` the campaign, `gen.ts` makes flight lists, `bot.ts` is the test player.
- `src/modes.ts`: the endless shift (waves and bonus cards) and free play. `src/upgrades.ts`: what money buys. `src/achievements.ts`: the badges.
- `src/render/`: the airport, planes and vehicles on a canvas.
- `src/ui/`: play screen, menus and the hints that teach the game.
- `src/audio/sfx.ts`: sound. The recordings are in `public/audio/`; interface sounds are made in the browser.
- `src/strings.ts`: every text players see.
- `toki.json`: how the game appears on Toki (high-score lists, badges, pictures). It is written by `scripts/toki-json.ts` from the game's own lists: run `npx vite-node scripts/toki-json.ts` after changing badges or airports. `tests/toki.test.ts` fails if the two drift apart.

## Publishing

The game is on Toki from this repository. `.github/workflows/toki.yml` (added by Toki) runs on every push to the `claude/upbeat-fermat-gla1a3` branch: it installs the packages, runs `npm run build` and uploads `dist/` to Toki. It needs no key. It can also be started by hand on GitHub under Actions, Toki, Run workflow. Raise `version` in `scripts/toki-json.ts` and add `notes` there when players should get an update note.

## Balance

`npm test` plays every shift with a quick, a slow and an idle test player and prints how each does. To retune turnaround times after changing layouts or job lengths:

```bash
TUNE=1 npx vitest run tests/tune.test.ts
```

It prints, for every shift after the island, the turnaround time at which a quick player has a few seconds to spare.

## Sound

Effects, music and radio voices were generated with ElevenLabs (sound effects v2, music v2, and the voices Roger, George and Sarah with multilingual v2), then trimmed and levelled with ffmpeg. Take-off and landing are soft whooshes on purpose (no engine roar or tyre screech), filtered and kept quiet, because they play all the time. The radio crackle is added in the browser.
