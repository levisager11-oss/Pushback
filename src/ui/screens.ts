// Menus: title, airports, shifts, briefing, shop, endless, free play, settings, logbook and results.

import { ACHIEVEMENTS, badgeText } from "../achievements";
import { optionalJobs, type FreeSetup } from "../modes";
import { JOB_COLOR, svg, type IconName } from "../render/icons";
import type { Save } from "../save";
import { AIRPORTS, AIRPORT_ORDER, UNLOCK } from "../sim/airport";
import type { Traffic } from "../sim/gen";
import { BONUS_MONEY, type Outcome } from "../sim/sim";
import { SHIFTS, shiftsOf } from "../sim/shifts";
import type { ShiftDef, State, VehicleType } from "../sim/types";
import { LANG, T, fmt, nameOf } from "../strings";
import { COMPANY_UPGRADES, airportUpgrades, level, type Upgrade } from "../upgrades";

const h = (html: string): HTMLElement => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};

const stars = (n: number, cls = "") => `<span class="stars ${cls}">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}">${svg("star")}</i>`).join("")}</span>`;
const num = fmt;
const money = (n: number) => `$${num(n)}`;
const on = (root: HTMLElement, sel: string, fn: () => void) => root.querySelector<HTMLElement>(sel)?.addEventListener("click", fn);
const head = (title: string, sub = "", right = "") =>
  `<div class="phead"><button class="ibtn" data-a="back" aria-label="${T.back}">${svg("back")}</button><div class="ptitle">${sub ? `<small>${sub}</small>` : ""}<b>${title}</b></div>${right}</div>`;
const tally = (save: Save, got: number, of: number) => `<div class="tally"><span>${svg("star")}${got}/${of}</span><span>${svg("money")}${num(save.money)}</span></div>`;

// ----- Progress ---------------------------------------------------------------------------------

export const starsAt = (save: Save, airport: string) => shiftsOf(airport).reduce((a, s) => a + (save.stars[s.id] ?? 0), 0);
export const airportOpen = (save: Save, airport: string): boolean => {
  const u = UNLOCK[airport];
  return !u || starsAt(save, u.after) >= u.stars;
};
/** The airports in the order they are listed, the open ones only. */
const openAirports = (save: Save) => AIRPORT_ORDER.filter((id) => airportOpen(save, id)).map((id) => AIRPORTS[id]);
export const shiftOpen = (save: Save, shift: ShiftDef): boolean => {
  if (!airportOpen(save, shift.airport)) return false;
  if (shift.index === 0) return true;
  return (save.stars[shiftsOf(shift.airport)[shift.index - 1].id] ?? 0) >= 1;
};
export const endlessOpen = (save: Save) => (save.stars["island-3"] ?? 0) >= 1;

// ----- Title and hub ------------------------------------------------------------------------------

export function titleScreen(save: Save, hasShift: boolean, go: { play: () => void; resume: () => void; sound: () => void }): HTMLElement {
  const el = h(`
    <div class="screen title">
      <div class="logo">
        <div class="mark">${svg("plane")}</div>
        <h1>${T.title}</h1>
        <p>${T.tagline}</p>
      </div>
      <div class="col">
        ${hasShift ? `<button class="btn primary" data-a="resume">${svg("play")}${T.continueShift}</button>` : ""}
        <button class="btn ${hasShift ? "" : "primary"}" data-a="play">${hasShift ? "" : svg("play")}${T.play}</button>
        <button class="btn ghost" data-a="sound">${svg(save.sound ? "sound" : "mute")}${save.sound ? T.soundOn : T.soundOff}</button>
      </div>
    </div>`);
  on(el, '[data-a="play"]', go.play);
  on(el, '[data-a="resume"]', go.resume);
  on(el, '[data-a="sound"]', go.sound);
  return el;
}

export function hubScreen(
  save: Save,
  daily: ShiftDef,
  go: { back: () => void; airport: (id: string) => void; endless: () => void; free: () => void; daily: () => void; coop: () => void; shop: () => void; logbook: () => void; settings: () => void },
): HTMLElement {
  const total = SHIFTS.reduce((a, s) => a + (save.stars[s.id] ?? 0), 0);
  const rows = AIRPORT_ORDER.map((id) => {
    const a = AIRPORTS[id];
    const open = airportOpen(save, id);
    const list = shiftsOf(id);
    const got = starsAt(save, id);
    const u = UNLOCK[id];
    // Opened but not played yet: say so.
    const fresh = open && !got && id !== "island" ? `<span class="newtag">${T.newTag}</span>` : "";
    return `
      <button class="shift ${open ? "" : "locked"}" data-id="${id}" ${open ? "" : "disabled"}>
        <span class="num code">${open ? a.code : svg("lock")}</span>
        <span class="mid"><b>${a.name}${fresh}</b><small>${open ? T.airports[id] : T.airportLocked(u.stars, AIRPORTS[u.after].name)}</small></span>
        <span class="end count">${svg("star")}${got}/${list.length * 3}</span>
      </button>`;
  }).join("");
  const dailyBest = save.daily.day === dayOf(daily) ? save.daily.best : 0;
  const el = h(`
    <div class="screen map">
      <div class="panel">
        ${head(T.airportsTitle, "", tally(save, total, SHIFTS.length * 3))}
        <div class="row three">
          <button class="btn soft" data-a="shop">${svg("upgrade")}${T.hub.shop}</button>
          <button class="btn soft" data-a="logbook">${svg("book")}${T.hub.logbook}</button>
          <button class="btn soft" data-a="settings">${svg("tune")}${T.hub.settings}</button>
        </div>
        <div class="modes">
          <button class="mode" data-a="endless" ${endlessOpen(save) ? "" : "disabled"}>${svg("hold")}<b>${T.hub.endless}</b><small>${endlessOpen(save) ? T.hub.endlessSub : T.hub.needIsland}</small></button>
          <button class="mode" data-a="free" ${endlessOpen(save) ? "" : "disabled"}>${svg("play")}<b>${T.hub.free}</b><small>${endlessOpen(save) ? T.hub.freeSub : T.hub.needIsland}</small></button>
          <button class="mode daily" data-a="daily" ${endlessOpen(save) ? "" : "disabled"}>${svg("clock")}<b>${T.hub.daily}</b><small>${endlessOpen(save) ? (dailyBest ? `${AIRPORTS[daily.airport].name} · ${T.best(dailyBest)}` : T.daily.sub(AIRPORTS[daily.airport].name)) : T.hub.needIsland}</small></button>
          <button class="mode wide half" data-a="coop">${svg("team")}<b>${T.hub.coop}</b><small>${T.coop.hubSub}</small></button>
        </div>
        <div class="list">${rows}</div>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="endless"]', go.endless);
  on(el, '[data-a="free"]', go.free);
  on(el, '[data-a="daily"]', go.daily);
  on(el, '[data-a="coop"]', go.coop);
  on(el, '[data-a="shop"]', go.shop);
  on(el, '[data-a="logbook"]', go.logbook);
  on(el, '[data-a="settings"]', go.settings);
  el.querySelectorAll<HTMLElement>(".shift:not(.locked)").forEach((b) => b.addEventListener("click", () => go.airport(b.dataset.id!)));
  return el;
}

export function shiftsScreen(save: Save, airport: string, go: { back: () => void; shift: (s: ShiftDef) => void; shop: () => void }): HTMLElement {
  const list = shiftsOf(airport);
  const def = AIRPORTS[airport];
  const rows = list
    .map((s) => {
      const open = shiftOpen(save, s);
      const st = save.stars[s.id] ?? 0;
      return `
      <button class="shift ${open ? "" : "locked"}" data-id="${s.id}" ${open ? "" : "disabled"}>
        <span class="num">${open ? s.index + 1 : svg("lock")}</span>
        <span class="mid"><b>${nameOf(s.name)}</b><small>${open ? `${T.flights(s.flights.length)}${save.best[s.id] ? ` · ${T.best(save.best[s.id])}` : ""}` : T.locked}</small></span>
        <span class="end">${stars(st)}${save.bonus[s.id] ? `<i class="bonusdot" title="${T.result.bonus}">${svg("bolt")}</i>` : ""}</span>
      </button>`;
    })
    .join("");
  const el = h(`
    <div class="screen map">
      <div class="panel">
        ${head(def.name, T.airports[airport], tally(save, starsAt(save, airport), list.length * 3))}
        <div class="list two">${rows}</div>
        <button class="btn soft" data-a="shop">${svg("upgrade")}${T.hub.shop}</button>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="shop"]', go.shop);
  el.querySelectorAll<HTMLElement>(".shift:not(.locked)").forEach((b) => b.addEventListener("click", () => go.shift(list.find((s) => s.id === b.dataset.id)!)));
  return el;
}

export function briefScreen(shift: ShiftDef, save: Save, go: { back: () => void; start: () => void }): HTMLElement {
  const n = shift.flights.length;
  const news = (T.news[shift.id] ?? [])
    .map((k) => `<li><i style="background:${JOB_COLOR[k] ?? "#14213d"}">${svg((T.newIcon[k] ?? k) as IconName)}</i><span>${T.newText[k]}</span></li>`)
    .join("");
  const got = save.stars[shift.id] ?? 0;
  const el = h(`
    <div class="screen brief">
      <div class="panel">
        ${head(nameOf(shift.name), `${AIRPORTS[shift.airport].name} · ${T.shiftN(shift.index + 1)}`)}
        <div class="chief"><div class="face">${svg("plane")}</div><div class="say"><small>${T.chief}</small><p>${T.brief[shift.id] ?? ""}</p></div></div>
        ${news ? `<ul class="news">${news}</ul>` : ""}
        <div class="goals">
          <div class="goal ${got >= 1 ? "got" : ""}">${stars(1, "mini")}<span>${T.star1}</span></div>
          <div class="goal ${got >= 2 ? "got" : ""}">${stars(2, "mini")}<span>${T.star2(shift.star2)}</span></div>
          <div class="goal ${got >= 3 ? "got" : ""}">${stars(3, "mini")}<span>${T.star3(n)}</span></div>
          <div class="goal bonus ${save.bonus[shift.id] ? "got" : ""}"><i>${svg("bolt")}</i><span>${T.bonus(shift.bonus)}</span><em>+${money(BONUS_MONEY)}</em></div>
        </div>
        <button class="btn primary big" data-a="start">${svg("play")}${T.start}</button>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="start"]', go.start);
  return el;
}

// ----- Daily shift -------------------------------------------------------------------------------------

/** The day a daily shift belongs to (from its id, "daily-<day>"). */
export const dayOf = (shift: ShiftDef) => Number(shift.id.slice(6)) || 0;

export function dailyScreen(shift: ShiftDef, save: Save, go: { back: () => void; start: () => void }): HTMLElement {
  const n = shift.flights.length;
  const today = save.daily.day === dayOf(shift);
  const date = new Date(dayOf(shift) * 86400000).toLocaleDateString(LANG === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const open = airportOpen(save, shift.airport);
  const el = h(`
    <div class="screen brief">
      <div class="panel">
        ${head(T.daily.title, `${date} · ${T.daily.sub(AIRPORTS[shift.airport].name)}`)}
        <div class="chief"><div class="face">${svg("clock")}</div><div class="say"><small>${T.chief}</small><p>${T.daily.note}${open ? "" : ` ${T.daily.locked}`}</p></div></div>
        <div class="goals">
          <div class="goal">${stars(1, "mini")}<span>${T.star1}</span></div>
          <div class="goal">${stars(2, "mini")}<span>${T.star2(shift.star2)}</span></div>
          <div class="goal">${stars(3, "mini")}<span>${T.star3(n)}</span></div>
          ${today && save.daily.best ? `<div class="goal got"><i>${svg("star")}</i><span>${T.daily.best}: ${num(save.daily.best)} · ${T.daily.played(save.daily.plays)}</span></div>` : ""}
        </div>
        <button class="btn primary big" data-a="start">${svg("play")}${T.start}</button>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="start"]', go.start);
  return el;
}

// ----- Shop -----------------------------------------------------------------------------------------

export function shopScreen(save: Save, airport: string, go: { back: () => void; buy: (u: Upgrade) => void; airport: (id: string) => void }): HTMLElement {
  const row = (u: Upgrade) => {
    const l = level(save, u.id);
    const maxed = l >= u.max;
    const price = maxed ? 0 : u.price(l);
    const isVeh = u.key.startsWith("veh.");
    const name = isVeh ? T.vehicle[u.key.slice(4) as VehicleType] : T.shop.names[u.key];
    const desc = isVeh ? T.shop.desc.veh : T.shop.desc[u.key];
    const pips = Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? "on" : ""}"></i>`).join("");
    return `
      <div class="up ${maxed ? "maxed" : ""}">
        <span class="upicon">${svg(u.icon)}</span>
        <span class="mid"><b>${name}<span class="lv">${pips}</span></b><small>${desc}</small></span>
        <button class="buy" data-id="${u.id}" ${maxed || save.money < price ? "disabled" : ""}>${maxed ? T.shop.max : money(price)}</button>
      </div>`;
  };
  const tabs = openAirports(save)
    .map((a) => `<button class="chip ${a.id === airport ? "on" : ""}" data-ap="${a.id}">${a.name}</button>`)
    .join("");
  const local = airportUpgrades(airport);
  const el = h(`
    <div class="screen shop">
      <div class="panel">
        ${head(T.shop.title, "", `<div class="tally"><span class="cash">${svg("money")}${num(save.money)}</span></div>`)}
        <div class="chips">${tabs}</div>
        <div class="ups">${local.map(row).join("")}</div>
        <div class="sect"><b>${T.shop.company}</b><small>${T.shop.companySub}</small></div>
        <div class="ups">${COMPANY_UPGRADES.map(row).join("")}</div>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  const all = [...local, ...COMPANY_UPGRADES];
  el.querySelectorAll<HTMLElement>(".buy:not([disabled])").forEach((b) => b.addEventListener("click", () => go.buy(all.find((u) => u.id === b.dataset.id)!)));
  el.querySelectorAll<HTMLElement>(".chip").forEach((b) => b.addEventListener("click", () => go.airport(b.dataset.ap!)));
  return el;
}

// ----- Endless and free play ------------------------------------------------------------------------

export function endlessScreen(save: Save, airport: string, go: { back: () => void; start: (own: boolean, airport: string) => void; airport: (id: string) => void }): HTMLElement {
  const tabs = openAirports(save)
    .map((a) => `<button class="chip ${a.id === airport ? "on" : ""}" data-ap="${a.id}">${a.name}</button>`)
    .join("");
  const el = h(`
    <div class="screen endless">
      <div class="panel">
        ${head(T.endless.title)}
        <div class="choice">
          <div class="mid"><b>${T.endless.std}</b><small>${T.endless.stdSub}</small>${save.endless.std ? `<em>${T.best(save.endless.std)}</em>` : ""}</div>
          <button class="btn primary" data-a="std">${svg("play")}${T.play}</button>
        </div>
        <div class="choice">
          <div class="mid"><b>${T.endless.own}</b><small>${T.endless.ownSub}</small>${save.endless.own ? `<em>${T.best(save.endless.own)}</em>` : ""}<div class="chips">${tabs}</div></div>
          <button class="btn primary" data-a="own">${svg("play")}${T.play}</button>
        </div>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="std"]', () => go.start(false, "island"));
  on(el, '[data-a="own"]', () => go.start(true, airport));
  el.querySelectorAll<HTMLElement>(".chip").forEach((b) => b.addEventListener("click", () => go.airport(b.dataset.ap!)));
  return el;
}

export function freeScreen(save: Save, setup: FreeSetup, go: { back: () => void; change: (s: FreeSetup) => void; start: (s: FreeSetup) => void }): HTMLElement {
  const chips = (items: [string, string][], cur: string, attr: string) => items.map(([v, label]) => `<button class="chip ${v === cur ? "on" : ""}" data-${attr}="${v}">${label}</button>`).join("");
  const airports = openAirports(save).map((a): [string, string] => [a.id, a.name]);
  const jobs = optionalJobs(setup.airport);
  const el = h(`
    <div class="screen free">
      <div class="panel">
        ${head(T.free.title)}
        <div class="field"><label>${T.free.airport}</label><div class="chips">${chips(airports, setup.airport, "ap")}</div></div>
        <div class="field"><label>${T.free.traffic}</label><div class="chips">${chips(Object.entries(T.free.trafficOpt), setup.traffic, "tr")}</div></div>
        <div class="field"><label>${T.free.length}</label><div class="chips">${chips(Object.entries(T.free.lengthOpt).map(([k, v]): [string, string] => [k, v]), String(setup.waves), "len")}</div></div>
        <div class="field"><label>${T.free.jobs}</label><div class="chips">${jobs.map((l) => `<button class="chip ${setup.jobs.includes(l) ? "on" : ""}" data-job="${l}">${T.free.jobLetter[l]}</button>`).join("")}</div></div>
        <div class="field"><div class="chips"><button class="chip ${setup.canLose ? "on" : ""}" data-lose="1">${svg(setup.canLose ? "check" : "close")}${T.free.canLose}</button></div></div>
        <p class="note">${T.free.note}</p>
        <button class="btn primary big" data-a="start">${svg("play")}${T.start}</button>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="start"]', () => go.start(setup));
  el.querySelectorAll<HTMLElement>("[data-ap]").forEach((b) => b.addEventListener("click", () => go.change({ ...setup, airport: b.dataset.ap!, jobs: optionalJobs(b.dataset.ap!) })));
  el.querySelectorAll<HTMLElement>("[data-tr]").forEach((b) => b.addEventListener("click", () => go.change({ ...setup, traffic: b.dataset.tr as Traffic })));
  el.querySelectorAll<HTMLElement>("[data-len]").forEach((b) => b.addEventListener("click", () => go.change({ ...setup, waves: Number(b.dataset.len) })));
  el.querySelectorAll<HTMLElement>("[data-job]").forEach((b) =>
    b.addEventListener("click", () => {
      const l = b.dataset.job!;
      go.change({ ...setup, jobs: setup.jobs.includes(l) ? setup.jobs.filter((x) => x !== l) : [...setup.jobs, l] });
    }),
  );
  on(el, "[data-lose]", () => go.change({ ...setup, canLose: !setup.canLose }));
  return el;
}

// ----- Settings and logbook ---------------------------------------------------------------------------

export function settingsScreen(save: Save, go: { back: () => void; changed: () => void; redraw: () => void; lang: (l: "en" | "de") => void }): HTMLElement {
  const s = save.set;
  const slider = (key: "music" | "sfx" | "voice", label: string) =>
    `<div class="field"><label for="set-${key}">${label}</label><input id="set-${key}" type="range" min="0" max="100" step="5" value="${Math.round(s[key] * 100)}" data-vol="${key}" /></div>`;
  const toggle = (onNow: boolean, attr: string, label: string, note = "") =>
    `<div class="field"><div class="chips"><button class="chip ${onNow ? "on" : ""}" ${attr}>${svg(onNow ? "check" : "close")}${label}</button></div>${note ? `<small>${note}</small>` : ""}</div>`;
  const el = h(`
    <div class="screen settings">
      <div class="panel">
        ${head(T.settings.title)}
        ${slider("music", T.settings.music)}
        ${slider("sfx", T.settings.sfx)}
        ${slider("voice", T.settings.voice)}
        ${toggle(s.subs, "data-subs", T.settings.subs)}
        <div class="field"><label>${T.settings.speed}</label><div class="chips">${[1, 0.75].map((v) => `<button class="chip ${s.speed === v ? "on" : ""}" data-speed="${v}">${T.settings.speedOpt[v]}</button>`).join("")}</div><small>${T.settings.speedNote}</small></div>
        ${toggle(s.lefty, "data-lefty", T.settings.lefty, T.settings.leftyNote)}
        <div class="field"><label>${T.settings.lang}</label><div class="chips">${(["en", "de"] as const).map((l) => `<button class="chip ${LANG === l ? "on" : ""}" data-lang="${l}">${l === "en" ? "English" : "Deutsch"}</button>`).join("")}</div><small>${T.settings.langNote}</small></div>
      </div>
    </div>`);
  el.querySelectorAll<HTMLElement>("[data-lang]").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.lang !== LANG) go.lang(b.dataset.lang as "en" | "de");
    }),
  );
  on(el, '[data-a="back"]', go.back);
  el.querySelectorAll<HTMLInputElement>("[data-vol]").forEach((r) =>
    r.addEventListener("input", () => {
      s[r.dataset.vol as "music" | "sfx" | "voice"] = Number(r.value) / 100;
      go.changed();
    }),
  );
  on(el, "[data-subs]", () => {
    s.subs = !s.subs;
    go.changed();
    go.redraw();
  });
  on(el, "[data-lefty]", () => {
    s.lefty = !s.lefty;
    go.changed();
    go.redraw();
  });
  el.querySelectorAll<HTMLElement>("[data-speed]").forEach((b) =>
    b.addEventListener("click", () => {
      s.speed = Number(b.dataset.speed);
      go.changed();
      go.redraw();
    }),
  );
  return el;
}

export function logbookScreen(save: Save, go: { back: () => void }): HTMLElement {
  const st = save.stats;
  const handled = st.onTime + st.late;
  const total = SHIFTS.reduce((a, s) => a + (save.stars[s.id] ?? 0), 0);
  const passed = SHIFTS.filter((s) => (save.stars[s.id] ?? 0) >= 1).length;
  const cell = (label: string, value: string) => `<div><b>${value}</b><span>${label}</span></div>`;
  const badges = ACHIEVEMENTS.map((a) => {
    const [name, desc] = badgeText(a);
    return `<div class="badge ${save.ach[a.id] ? "got" : ""}"><i>${a.icon}</i><span><b>${name}</b><small>${desc}</small></span></div>`;
  }).join("");
  const el = h(`
    <div class="screen logbook">
      <div class="panel">
        ${head(T.logbook.title)}
        <div class="stats three">
          ${cell(T.logbook.flights, num(handled))}
          ${cell(T.logbook.onTimeRate, handled ? `${Math.round((st.onTime / handled) * 100)}%` : "–")}
          ${cell(T.logbook.streak, num(st.bestStreak))}
          ${cell(T.logbook.shifts, `${passed}/${SHIFTS.length}`)}
          ${cell(T.logbook.stars, `${total}/${SHIFTS.length * 3}`)}
          ${cell(T.logbook.earned, money(st.earned))}
          ${cell(T.logbook.endlessStd, num(save.endless.std))}
          ${cell(T.logbook.endlessOwn, num(save.endless.own))}
          ${cell(T.logbook.wave, num(st.bestWave))}
          ${cell(T.logbook.daily, num(save.daily.days))}
        </div>
        <div class="sect"><b>${T.logbook.badges}</b><small>${Object.values(save.ach).filter(Boolean).length}/${ACHIEVEMENTS.length}</small></div>
        <div class="badges">${badges}</div>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  return el;
}

// ----- In a shift ---------------------------------------------------------------------------------------

export function menuScreen(save: Save, go: { resume: () => void; restart: () => void; quit: () => void; sound: () => void; settings: () => void }): HTMLElement {
  const el = h(`
    <div class="screen menu">
      <div class="panel small">
        <h2>${T.menu}</h2>
        <div class="col">
          <button class="btn primary" data-a="resume">${svg("play")}${T.resume}</button>
          <button class="btn" data-a="restart">${svg("retry")}${T.restart}</button>
          <button class="btn" data-a="sound">${svg(save.sound ? "sound" : "mute")}${save.sound ? T.soundOn : T.soundOff}</button>
          <button class="btn" data-a="settings">${svg("tune")}${T.hub.settings}</button>
          <button class="btn ghost" data-a="quit">${T.quit}</button>
        </div>
      </div>
    </div>`);
  on(el, '[data-a="resume"]', go.resume);
  on(el, '[data-a="restart"]', go.restart);
  on(el, '[data-a="quit"]', go.quit);
  on(el, '[data-a="sound"]', go.sound);
  on(el, '[data-a="settings"]', go.settings);
  return el;
}

export interface ResultInfo {
  shift: ShiftDef;
  state: State;
  out: Outcome;
  earned: number;
  newBest: boolean;
  bonusFirst: boolean;
  /** What "next" leads to: the next shift, the next airport, or nothing. */
  next: "shift" | "airport" | "";
  relaxed: boolean;
  free: boolean;
  /** The daily shift (its own line on top, no next shift). */
  daily?: boolean;
}

const statRow = (state: State) => `
  <div class="stats">
    <div><b class="good">${state.onTime}<small>/${state.flights.length}</small></b><span>${T.result.onTime}</span></div>
    <div><b class="${state.late ? "warn" : ""}">${state.late}</b><span>${T.result.late}</span></div>
    <div><b class="${state.diverted ? "bad" : ""}">${state.diverted}</b><span>${T.result.diverted}</span></div>
    <div><b>${state.bestStreak}</b><span>${T.result.streak}</span></div>
  </div>`;

export function resultScreen(r: ResultInfo, go: { next: () => void; retry: () => void; map: () => void; shop: () => void }): HTMLElement {
  const { state, out, shift } = r;
  const passed = out.stars > 0;
  const title = state.over === "lost" ? T.result.lost : passed ? T.result.won : T.result.failed;
  const tone = !passed ? "bad" : out.stars === 3 ? "perfect" : out.stars === 2 ? "good" : "ok";
  const says = T.airlineSay[tone];
  const say = says[(state.score + state.flights.length) % says.length];
  const over = r.free ? T.result.free : r.daily ? `${T.daily.title} · ${AIRPORTS[shift.airport].name}` : `${AIRPORTS[shift.airport].name} · ${T.shiftN(shift.index + 1)} · ${nameOf(shift.name)}`;
  const el = h(`
    <div class="screen result ${passed ? "won" : "lost"}">
      <div class="panel">
        <small class="over">${over}</small>
        <h2>${title}</h2>
        ${passed ? stars(out.stars, "big pop") : `<p class="why">${state.over === "lost" ? T.result.lostText : T.result.failedText}</p>`}
        ${statRow(state)}
        <div class="totals">
          <div><span>${T.result.score}</span><b>${num(state.score)}${r.newBest ? `<em>${T.result.newBest}</em>` : ""}</b></div>
          <div><span>${T.result.earned}</span><b>${money(r.earned)}</b></div>
        </div>
        ${r.free ? "" : `<div class="goal bonus ${out.bonus ? "got" : ""}"><i>${svg(out.bonus ? "check" : "bolt")}</i><span>${T.bonus(shift.bonus)}</span>${r.bonusFirst ? `<em>+${money(BONUS_MONEY)}</em>` : ""}</div>`}
        ${r.relaxed ? `<p class="note">${T.result.relaxed}</p>` : `<p class="quote">“${say}”</p>`}
        <div class="row">
          <button class="btn ghost" data-a="map">${svg("back")}</button>
          ${r.free ? "" : `<button class="btn ghost" data-a="shop">${svg("upgrade")}</button>`}
          <button class="btn ${passed && r.next ? "" : "primary"}" data-a="retry">${svg("retry")}${T.retry}</button>
          ${passed && r.next ? `<button class="btn primary" data-a="next">${r.next === "airport" ? T.nextAirport : T.next}${svg("play")}</button>` : ""}
        </div>
      </div>
    </div>`);
  on(el, '[data-a="next"]', go.next);
  on(el, '[data-a="retry"]', go.retry);
  on(el, '[data-a="map"]', go.map);
  on(el, '[data-a="shop"]', go.shop);
  return el;
}

export function endlessResultScreen(
  r: { state: State; score: number; live: boolean; newBest: boolean; best: number; relaxed: boolean },
  go: { retry: () => void; map: () => void },
): HTMLElement {
  const { state } = r;
  const el = h(`
    <div class="screen result lost">
      <div class="panel">
        <small class="over">${T.endless.title} · ${AIRPORTS[state.airport].name}</small>
        <h2>${T.result.endless}</h2>
        <p class="why">${T.result.lostText}</p>
        <div class="stats">
          <div><b>${state.wave + 1}</b><span>${T.result.waves}</span></div>
          <div><b class="good">${state.onTime}</b><span>${T.result.onTime}</span></div>
          <div><b class="${state.late ? "warn" : ""}">${state.late}</b><span>${T.result.late}</span></div>
          <div><b>${state.bestStreak}</b><span>${T.result.streak}</span></div>
        </div>
        <div class="totals">
          <div><span>${T.result.score}</span><b>${num(r.score)}${r.newBest ? `<em>${T.result.newBest}</em>` : ""}</b></div>
          <div><span>${T.best(r.best).split(" ")[0]}</span><b>${num(r.best)}</b></div>
        </div>
        ${r.live ? `<div class="goal bonus got"><i>${svg("check")}</i><span>${T.result.live}</span></div>` : ""}
        ${r.relaxed ? `<p class="note">${T.result.relaxed}</p>` : ""}
        <div class="row">
          <button class="btn ghost" data-a="map">${svg("back")}</button>
          <button class="btn primary" data-a="retry">${svg("retry")}${T.retry}</button>
        </div>
      </div>
    </div>`);
  on(el, '[data-a="retry"]', go.retry);
  on(el, '[data-a="map"]', go.map);
  return el;
}
