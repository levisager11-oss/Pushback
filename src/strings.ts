// Every text players see, in one place, so another language can be added later.

import type { Bonus, JobType } from "./sim/types";

export const T = {
  title: "Pushback",
  tagline: "Every plane out on time.",
  play: "Play",
  continueShift: "Continue shift",
  shifts: "Shifts",
  soundOn: "Sound on",
  soundOff: "Sound off",
  back: "Back",
  start: "Start shift",
  retry: "Try again",
  next: "Next shift",
  resume: "Resume",
  restart: "Restart shift",
  quit: "Leave shift",
  menu: "Menu",
  paused: "Paused",
  pausedHint: "You can still give orders",
  comingNext: "Coming next",
  locked: "Earn a star in the shift before",
  shiftN: (n: number) => `Shift ${n}`,
  flights: (n: number) => `${n} flights`,
  best: (n: number) => `Best ${n.toLocaleString("en")}`,
  job: { bags: "Bags", fuel: "Fuel", catering: "Catering", pushback: "Pushback" } as Record<JobType, string>,
  jobState: {
    todo: "Tap to order",
    queued: (place: number) => (place <= 1 ? "Next in line" : `In line: ${place}`),
    enroute: "On the way",
    ready: "At the stand",
    working: "Working",
    done: "Done",
    locked: "After the jobs",
    lane: "Taxiway busy",
    rush: "Tap to rush",
  },
  nothing: "Tap a plane or a flight card",
  pickGate: "Pick a gate",
  gate: (label: string) => `Gate ${label}`,
  status: {
    inbound: (s: number) => `Lands in ${s}s`,
    holding: "Needs a gate",
    cleared: "Cleared to land",
    landing: "Landing",
    taxiIn: "Taxiing in",
    atGate: "At the gate",
    ready: "Ready to go",
    pushing: "Pushing back",
    out: "Departing",
  },
  early: "Early",
  delayed: "Delayed",
  quick: "Quick turn",
  departsIn: (s: number) => `Departs in ${s}s`,
  lateBy: (s: number) => `Late by ${s}s`,
  onTime: "On time",
  late: "Late",
  divertedFloat: "Diverted",
  holdingFull: "Holding pattern full",
  holdingN: (a: number, b: number) => `Holding ${a}/${b}`,
  result: {
    won: "Shift complete",
    failed: "Too many flights missed",
    lost: "Holding pattern full",
    lostText: "A plane arrived and had nowhere to wait. Free gates sooner so arrivals can land.",
    failedText: "At least half of the flights have to leave from your gates.",
    onTime: "On time",
    late: "Late",
    diverted: "Diverted",
    streak: "Best streak",
    score: "Score",
    earned: "Earned",
    bonus: "Bonus goal",
    newBest: "New best",
  },
  goals: "Goals",
  star1: "Finish the shift",
  star2: (n: number) => `${n} flights on time`,
  star3: (n: number, all: boolean) => (all ? `All ${n} flights on time` : `${n} flights on time`),
  bonus: (b: Bonus): string => {
    switch (b.k) {
      case "early":
        return b.n === 1 ? `Send a plane off ${b.sec} seconds early` : `Send ${b.n} planes off ${b.sec} seconds early`;
      case "streak":
        return `${b.n} on-time departures in a row`;
      case "hold":
        return `No plane circles longer than ${b.sec} seconds`;
      case "score":
        return `Score ${b.n.toLocaleString("en")} points`;
      case "nolate":
        return "No late or diverted flight";
    }
  },
  newHere: "New",
  airports: {
    island: { name: "Sola Cay", blurb: "A small island strip. Learn the ropes." },
  } as Record<string, { name: string; blurb: string }>,
  soon: ["Regional", "Winter", "City hub", "Night cargo", "International"],
  chief: "Chief Rana",
  brief: {
    "island-1": { say: "Welcome to Sola Cay. Four flights this morning. Unload the bags, then push them back out. I'll walk you through it.", new: ["bags", "pushback"] },
    "island-2": { say: "Planes are thirsty today. Fuel and bags can be done at the same time, so order both.", new: ["fuel"] },
    "island-3": { say: "Lunch service starts. Not every flight needs every job, so check what each one asks for.", new: ["catering"] },
    "island-4": { say: "Flights come in waves now. One fuel truck for three gates: decide who gets it first.", new: [] },
    "island-5": { say: "Gate 4 is open, but the schedule is a mess. Some planes show up early, some late, and quick turns leave fast.", new: [] },
    "island-6": { say: "Rush hour. Eighteen flights, four gates. Show me what you've learned.", new: [] },
  } as Record<string, { say: string; new: string[] }>,
  newText: {
    bags: "Bags: one cart per plane, then back to the terminal to unload.",
    pushback: "Pushback: when the jobs are done, the tug pushes the plane out. That is the moment that counts.",
    fuel: "Fuel: the truck fills three planes, then refills at the tanks.",
    catering: "Catering: the truck serves two planes, then restocks at the kitchen.",
  } as Record<string, string>,
  airlineSay: {
    perfect: ["Flawless. Our crews are asking for you by name.", "Every flight on time. We'll remember this."],
    good: ["Solid work out there. Almost perfect.", "Good shift. A few minutes to win back next time."],
    ok: ["We made it. Our passengers noticed the delays.", "Rough in places, but the planes got out."],
    bad: ["Our schedule is in pieces. Please do better.", "That was a long day for everyone."],
  },
  coach: {
    tapPlane: "A plane is circling, waiting to land. Tap it.",
    tapGate: "Give it a free gate.",
    selectParked: "It's on its way in. Tap the plane to see what it needs.",
    orderBags: "This flight needs its bags handled. Tap Bags and a cart drives over.",
    waitJob: "The number under the plane is the time left until departure.",
    pushback: "All jobs done. Send the tug: tap Pushback.",
    onTime: "On time! Each on-time departure in a row raises your score multiplier.",
    both: "This one needs fuel and bags. Order both: they run side by side.",
    pause: "Too much at once? Pause here. You can still give orders while the clock stands still.",
    preorder: "Tip: you can order jobs as soon as a plane has its gate. The trucks wait at the stand.",
    refill: "Trucks carry a limited load. When it runs out they refill at their depot on their own.",
    queue: "No truck free? The order waits in line. Tap a waiting order to rush it to the front.",
    retimed: "Watch the board: flights can arrive early or late. Their departure time stays the same.",
    hold: "Planes circle until you give them a gate. If the holding pattern is full when another arrives, the shift ends.",
  },
};
