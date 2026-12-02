// Menus: title, shift list, briefing, pause menu and results.

import { JOB_COLOR, svg, type IconName } from "../render/icons";
import type { Save } from "../save";
import { BONUS_MONEY, type Outcome } from "../sim/sim";
import { shiftsOf } from "../sim/shifts";
import type { ShiftDef, State } from "../sim/types";
import { T } from "../strings";

const h = (html: string): HTMLElement => {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};

const stars = (n: number, cls = "") => `<span class="stars ${cls}">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}">${svg("star")}</i>`).join("")}</span>`;
const money = (n: number) => `$${n.toLocaleString("en")}`;
const on = (root: HTMLElement, sel: string, fn: () => void) => root.querySelector<HTMLElement>(sel)?.addEventListener("click", fn);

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
        <button class="btn ${hasShift ? "" : "primary"}" data-a="play">${hasShift ? "" : svg("play")}${hasShift ? T.shifts : T.play}</button>
        <button class="btn ghost" data-a="sound">${svg(save.sound ? "sound" : "mute")}${save.sound ? T.soundOn : T.soundOff}</button>
      </div>
    </div>`);
  on(el, '[data-a="play"]', go.play);
  on(el, '[data-a="resume"]', go.resume);
  on(el, '[data-a="sound"]', go.sound);
  return el;
}

export const unlocked = (save: Save, shift: ShiftDef): boolean => {
  if (shift.index === 0) return true;
  const prev = shiftsOf(shift.airport)[shift.index - 1];
  return (save.stars[prev.id] ?? 0) >= 1;
};

export function mapScreen(save: Save, go: { back: () => void; shift: (s: ShiftDef) => void }): HTMLElement {
  const list = shiftsOf("island");
  const total = list.reduce((a, s) => a + (save.stars[s.id] ?? 0), 0);
  const rows = list
    .map((s) => {
      const open = unlocked(save, s);
      const st = save.stars[s.id] ?? 0;
      return `
      <button class="shift ${open ? "" : "locked"}" data-id="${s.id}" ${open ? "" : "disabled"}>
        <span class="num">${open ? s.index + 1 : svg("lock")}</span>
        <span class="mid"><b>${s.name}</b><small>${open ? `${T.flights(s.flights.length)}${save.best[s.id] ? ` · ${T.best(save.best[s.id])}` : ""}` : T.locked}</small></span>
        <span class="end">${stars(st)}${save.bonus[s.id] ? `<i class="bonusdot" title="${T.result.bonus}">${svg("bolt")}</i>` : ""}</span>
      </button>`;
    })
    .join("");
  const el = h(`
    <div class="screen map">
      <div class="panel">
        <div class="phead">
          <button class="ibtn" data-a="back" aria-label="${T.back}">${svg("back")}</button>
          <div class="ptitle"><b>${T.airports.island.name}</b><small>${T.airports.island.blurb}</small></div>
          <div class="tally"><span>${svg("star")}${total}/${list.length * 3}</span><span>${svg("money")}${save.money.toLocaleString("en")}</span></div>
        </div>
        <div class="list">${rows}</div>
        <div class="soon"><small>${T.comingNext}</small><div>${T.soon.map((n) => `<span>${svg("lock")}${n}</span>`).join("")}</div></div>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  el.querySelectorAll<HTMLElement>(".shift:not(.locked)").forEach((b) => b.addEventListener("click", () => go.shift(list.find((s) => s.id === b.dataset.id)!)));
  return el;
}

export function briefScreen(shift: ShiftDef, save: Save, go: { back: () => void; start: () => void }): HTMLElement {
  const b = T.brief[shift.id];
  const n = shift.flights.length;
  const news = (b?.new ?? [])
    .map((k) => `<li><i style="background:${JOB_COLOR[k]}">${svg(k as IconName)}</i><span>${T.newText[k]}</span></li>`)
    .join("");
  const got = save.stars[shift.id] ?? 0;
  const el = h(`
    <div class="screen brief">
      <div class="panel">
        <div class="phead">
          <button class="ibtn" data-a="back" aria-label="${T.back}">${svg("back")}</button>
          <div class="ptitle"><small>${T.airports[shift.airport].name} · ${T.shiftN(shift.index + 1)}</small><b>${shift.name}</b></div>
        </div>
        <div class="chief"><div class="face">${svg("plane")}</div><div class="say"><small>${T.chief}</small><p>${b?.say ?? ""}</p></div></div>
        ${news ? `<ul class="news">${news}</ul>` : ""}
        <div class="goals">
          <div class="goal ${got >= 1 ? "got" : ""}">${stars(1, "mini")}<span>${T.star1}</span></div>
          <div class="goal ${got >= 2 ? "got" : ""}">${stars(2, "mini")}<span>${T.star2(shift.star2)}</span></div>
          <div class="goal ${got >= 3 ? "got" : ""}">${stars(3, "mini")}<span>${T.star3(shift.star3, shift.star3 === n)}</span></div>
          <div class="goal bonus ${save.bonus[shift.id] ? "got" : ""}"><i>${svg("bolt")}</i><span>${T.bonus(shift.bonus)}</span><em>+${money(BONUS_MONEY)}</em></div>
        </div>
        <button class="btn primary big" data-a="start">${svg("play")}${T.start}</button>
      </div>
    </div>`);
  on(el, '[data-a="back"]', go.back);
  on(el, '[data-a="start"]', go.start);
  return el;
}

export function menuScreen(save: Save, go: { resume: () => void; restart: () => void; quit: () => void; sound: () => void }): HTMLElement {
  const el = h(`
    <div class="screen menu">
      <div class="panel small">
        <h2>${T.menu}</h2>
        <div class="col">
          <button class="btn primary" data-a="resume">${svg("play")}${T.resume}</button>
          <button class="btn" data-a="restart">${svg("retry")}${T.restart}</button>
          <button class="btn" data-a="sound">${svg(save.sound ? "sound" : "mute")}${save.sound ? T.soundOn : T.soundOff}</button>
          <button class="btn ghost" data-a="quit">${T.quit}</button>
        </div>
      </div>
    </div>`);
  on(el, '[data-a="resume"]', go.resume);
  on(el, '[data-a="restart"]', go.restart);
  on(el, '[data-a="quit"]', go.quit);
  on(el, '[data-a="sound"]', go.sound);
  return el;
}

export interface ResultInfo {
  shift: ShiftDef;
  state: State;
  out: Outcome;
  earned: number;
  newBest: boolean;
  bonusFirst: boolean;
  hasNext: boolean;
}

export function resultScreen(r: ResultInfo, go: { next: () => void; retry: () => void; map: () => void }): HTMLElement {
  const { state, out, shift } = r;
  const passed = out.stars > 0;
  const title = state.over === "lost" ? T.result.lost : passed ? T.result.won : T.result.failed;
  const n = state.flights.length;
  const tone = !passed ? "bad" : out.stars === 3 ? "perfect" : out.stars === 2 ? "good" : "ok";
  const says = T.airlineSay[tone];
  const say = says[(state.score + n) % says.length];
  const el = h(`
    <div class="screen result ${passed ? "won" : "lost"}">
      <div class="panel">
        <small class="over">${T.airports[shift.airport].name} · ${T.shiftN(shift.index + 1)} · ${shift.name}</small>
        <h2>${title}</h2>
        ${passed ? stars(out.stars, "big pop") : `<p class="why">${state.over === "lost" ? T.result.lostText : T.result.failedText}</p>`}
        <div class="stats">
          <div><b class="good">${state.onTime}<small>/${n}</small></b><span>${T.result.onTime}</span></div>
          <div><b class="${state.late ? "warn" : ""}">${state.late}</b><span>${T.result.late}</span></div>
          <div><b class="${state.diverted ? "bad" : ""}">${state.diverted}</b><span>${T.result.diverted}</span></div>
          <div><b>${state.bestStreak}</b><span>${T.result.streak}</span></div>
        </div>
        <div class="totals">
          <div><span>${T.result.score}</span><b>${state.score.toLocaleString("en")}${r.newBest ? `<em>${T.result.newBest}</em>` : ""}</b></div>
          <div><span>${T.result.earned}</span><b>${passed ? money(r.earned) : money(0)}</b></div>
        </div>
        <div class="goal bonus ${out.bonus ? "got" : ""}"><i>${svg(out.bonus ? "check" : "bolt")}</i><span>${T.bonus(shift.bonus)}</span>${r.bonusFirst ? `<em>+${money(BONUS_MONEY)}</em>` : ""}</div>
        <p class="quote">“${say}”</p>
        <div class="row">
          <button class="btn ghost" data-a="map">${T.shifts}</button>
          <button class="btn ${passed && r.hasNext ? "" : "primary"}" data-a="retry">${svg("retry")}${T.retry}</button>
          ${passed && r.hasNext ? `<button class="btn primary" data-a="next">${T.next}${svg("play")}</button>` : ""}
        </div>
      </div>
    </div>`);
  on(el, '[data-a="next"]', go.next);
  on(el, '[data-a="retry"]', go.retry);
  on(el, '[data-a="map"]', go.map);
  return el;
}
