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

- `src/sim/`: the rules, with no drawing and no browser code. `sim.ts` is one shift, `airport.ts` the layouts and paths, `shifts.ts` the campaign, `bot.ts` the test player.
- `src/render/`: the airport, planes and vehicles on a canvas.
- `src/ui/`: play screen, menus and the hints that teach the game.
- `src/strings.ts`: every text players see.
- `toki.json`: how the game appears on Toki.
