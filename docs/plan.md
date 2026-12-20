# Pushback: what was decided and what comes next

Decisions from the planning questions (2 December 2026). The working title was Turnaround; the game is called Pushback.

## The game

- Top-down 2D apron, clean flat vector look. Real-time with a free pause; orders still work while paused. On the high-score lists a small bonus rewards playing without pausing much.
- The player is the dispatcher: tap a plane, pick a job, the nearest free truck goes. Orders wait in line when no truck is free and can be rushed to the front.
- Trucks really drive, so distance matters; fuel and catering trucks refill at their depot. Trucks don't block each other.
- Jobs: gates, fuel, bags, catering, pushback tug, passengers, cabin cleaning, de-icing, repairs. A few logical rules on order (passengers off before cleaning, cleaning and catering before boarding, everything before the tug).
- Three plane sizes with matching gates; six to eight believable made-up airlines with their own colours and wishes.
- Surprises: schedule trouble (early, late, quick turns, gate clashes) and special flights (VIP, medical, wide-body, cargo). No weather events; snow and night belong to an airport.
- Runway shown with light rules: one plane at a time, the player doesn't steer.
- Late planes keep their gate, arrivals circle in a visible holding pattern. The shift ends when a plane arrives and the pattern is full; planes that wait too long divert and cost money.
- Score rewards on-time streaks (a multiplier that a late plane resets), early departures and special flights.
- Every arrival gets its gate from the player; a suggested gate is a late upgrade.
- Easy to finish, hard to master. Three stars and one bonus goal per shift. Light flavour: a duty chief and airline messages.

## Modes and progress

- Campaign: 6 airports, about 40 shifts of around 5 minutes (island strip, regional, winter, city hub, night cargo hub, international hub). New jobs are taught by playing.
- Endless shift: fixed kit for everyone, pick 1 of 3 bonuses per wave.
- Free play: set up your own shift on any unlocked airport; uses upgrades, earns nothing.
- Money buys vehicles and build-out per airport, and crew skills and automation helpers company-wide.
- A logbook with lifetime stats. A closed shift can be resumed.
- No daily challenge and no Toki cosmetics for now.
- Co-op for two to four players, by room code, link or Toki invite. Everyone can give every order, and anyone can pause for everyone. Modes: an endless co-op shift (Meridian has its own team list on Toki), three co-op shifts per airport with stars (each unlocked by a star in the one before, as the host has them), and free play. Meridian International grows with the team (7, 9 or 11 gates, two runways); at the six campaign airports every gate is open, a second runway handles take-offs, and every player brings more trucks and busier waves. Upgrades bought alone don't count in co-op.

## Screens and sound

- Phones count as much as wide screens: upright and sideways layouts, pan and pinch-zoom on big airports.
- Settings: separate volume sliders with radio subtitles, game speed, left-hand mode.
- Sound from ElevenLabs: effects, layered music and radio voices, within 10,000 credits. The game ships with simple placeholder sounds until then.
- English only, with every text in `src/strings.ts` so another language can follow.

## Toki

- High-score lists: endless with the fixed kit (main list), endless with your own airport, one per campaign airport, and co-op endless at Meridian.
- 20 to 30 achievements, and stats moments.
- The developer adds the game from GitHub; `toki.json` describes it.

## Where it stands

Everything above is built: six airports with 40 shifts, endless shift, free play, upgrades, logbook, settings, sound, and the Toki lists, badges and stats moments. Things that were simplified on the way:

- Passengers walk: there is no bus. Jet bridges are an upgrade that speeds up getting off and boarding.
- Airline wishes are two rules: Aldera pays double, and a plane at its airline's own gate earns a quarter more. Kiteline's turnarounds are a few seconds shorter.
- "Two planes want the same gate" shows up through home gates and plane sizes, not as a separate event.
- The endless shift on the main list is always played at Sola Cay with a standard kit; "your airport" can be any unlocked airport.
- Music changes between a calm and a busy track instead of adding layers.
- Radio lines are spoken without flight numbers; the subtitle names the flight.
- Co-op: the host's browser runs the shift; the room server only passes messages. A co-op shift can't be resumed after everyone has left. Players who join a running shift play the airport at the size it started with.

## Version 2 (December 2026)

The owner chose four new airports, new crews to go with them, a daily shift and German.

- Tern Rock (opens with 12 stars at Sola Cay): three small stands, fuel by ferry (the tank holds four truck loads, three more every 50 seconds, fuel trucks fill up from it), gusts that shut the runway for 9 seconds now and then.
- Kestrel Peak (12 stars at Norrvik): every plane de-iced, de-icing holds 22 seconds, snow closes the runway until the plough has swept it (the player calls it from the runway's card), and it gets dark as the shift goes on.
- Gantry Point (12 stars at Port Corvane): freighters at night; after the loader has unloaded a plane, a container train brings and loads the next load.
- Twin Crowns International (15 stars at Halden): two terminals (A and B gates), remote stands (R) where a bus takes passengers off and brings the next ones, rush waves of wide-bodies.
- Each new airport opens next to its sister airport, so players in the middle of the campaign reach new content soon, not only after Halden.
- Daily shift: the same three waves for everyone each UTC day, at a different airport every day (also ones the player hasn't opened: a first look), standard kit, no upgrades, its own Toki list.
- German for every text; the radio voices stay English (aviation radio is English).
- Simplified on the way: the ferry runs on a timetable (it can't be called); gusts close the runway completely instead of making landings harder; there is one plough per runway and it can't be bought.

