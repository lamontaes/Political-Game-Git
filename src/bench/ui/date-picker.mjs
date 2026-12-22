// The one date picker, in the game's look (owner, Dec 1: "one date picker in the game's
// look"): a button that reads the date, and a dark glass plate under it holding the year
// (by decade), the month and the day, each a grid of buttons. No system date field, no scrolling
// list. The screen says which years a month and day allow (`yearsFor`), and what a pick does.
/* global window */
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { dropPlate } from "./choice-menu.mjs";
import { MONTH_NAMES } from "../../english/plain-words.mjs";

/** Days in a month, the creator's way: February keeps 28 (a leap day is never offered). */
const daysIn = (month) => new Date(Date.UTC(2001, month, 0)).getUTCDate();

const iso = (d) =>
  `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

/**
 * `labels`: { year, month, day, decade ("{decade}s") }; `monthNames`: the twelve names.
 * `yearsFor(month, day)` resolves to the allowed years ({ year, label }). `onChange` gets
 * { year, month, day } after each pick. `.set(date)` shows a date without calling it, and
 * `.get()` reads it. With `empty` (the words on the button until a day is picked) the picker
 * starts with no date; `.value` then reads and sets the day as YYYY-MM-DD ("" until picked),
 * and each pick fires an "input" event, as a date field's did.
 */
export function datePicker({ labels, monthNames, yearsFor, onChange, empty }) {
  let date = { year: 0, month: 1, day: 1 };
  let years = [];
  let decade = 0;
  const trigger = makeButton({ className: "action small date-trigger" });
  const plate = el("div", { className: "date-plate", hidden: true });
  const root = el("div", { className: "date-picker" }, trigger, plate);
  const dropper = dropPlate({ trigger, plate });
  const decadeOf = (year) => Math.floor(year / 10) * 10;
  const yearLabel = () => years.find((row) => row.year === date.year)?.label;
  const lit = (button, on) => {
    button.setAttribute("aria-pressed", String(on));
    return button;
  };
  const draw = () => {
    trigger.textContent = date.year
      ? `${monthNames[date.month - 1]} ${date.day}, ${yearLabel() ?? date.year}`
      : (empty ?? "");
    const months = monthNames.map((name, i) => {
      const b = lit(
        makeButton({ className: "action small", textContent: name }),
        i + 1 === date.month,
      );
      b.dataset.testid = `birth-month-${i + 1}`;
      b.addEventListener("click", () => void pick({ month: i + 1 }));
      return b;
    });
    const days = Array.from({ length: daysIn(date.month) }, (_, i) => {
      const b = lit(
        makeButton({ className: "action small", textContent: String(i + 1) }),
        i + 1 === date.day,
      );
      b.dataset.testid = `birth-day-${i + 1}`;
      b.addEventListener("click", () => void pick({ day: i + 1 }, true));
      return b;
    });
    const decades = [...new Set(years.map((row) => decadeOf(row.year)))].sort();
    const here = decades.includes(decade) ? decade : decadeOf(date.year);
    const shown = decades.includes(here) ? here : decades[0];
    const tabs = decades.map((d) => {
      const b = lit(
        makeButton({
          className: "action small",
          textContent: labels.decade.replace("{decade}", String(d)),
        }),
        d === shown,
      );
      b.dataset.testid = `birth-decade-${d}`;
      b.addEventListener("click", () => {
        decade = d;
        draw();
      });
      return b;
    });
    const yearButtons = years
      .filter((row) => decadeOf(row.year) === shown)
      .map((row) => {
        const b = lit(
          makeButton({
            className: "action small",
            textContent: String(row.year),
          }),
          row.year === date.year,
        );
        b.dataset.testid = `birth-year-${row.year}`;
        b.addEventListener("click", () => void pick({ year: row.year }));
        return b;
      });
    const section = (title, className, ...nodes) =>
      el(
        "div",
        { className: "date-section" },
        el("span", { className: "label", textContent: title }),
        el("div", { className }, ...nodes),
      );
    plate.replaceChildren(
      section(labels.year, "date-decades", ...tabs),
      el("div", { className: "date-years" }, ...yearButtons),
      section(labels.month, "date-months", ...months),
      section(labels.day, "date-days", ...days),
    );
  };
  // A pick keeps the other two parts; a year the new month or day does not allow becomes
  // the nearest one that is, as the creator always did.
  let queue = Promise.resolve();
  // Picks run one after another, so a quick month then day never lets the earlier one finish last.
  const pick = (change, close = false) =>
    (queue = queue.then(() => apply(change, close)));
  async function apply(change, close) {
    const next = { ...date, ...change };
    if (!next.year) next.year = years[0]?.year ?? 0;
    next.day = Math.min(next.day, daysIn(next.month));
    years = await yearsFor(next.month, next.day);
    const nearest = years.reduce(
      (best, row) =>
        Math.abs(row.year - next.year) < Math.abs(best.year - next.year)
          ? row
          : best,
      years[0],
    );
    next.year = nearest.year;
    date = next;
    decade = decadeOf(date.year);
    draw();
    if (close) dropper.close(true);
    root.dispatchEvent(new window.Event("input"));
    onChange?.({ ...date });
  }
  root.set = async (next) => {
    years = await yearsFor(next.month, next.day);
    const nearest = years.reduce(
      (best, row) =>
        Math.abs(row.year - next.year) < Math.abs(best.year - next.year)
          ? row
          : best,
      years[0],
    );
    date = { ...next, year: nearest.year };
    decade = decadeOf(date.year);
    draw();
  };
  root.get = () => ({ ...date });
  Object.defineProperty(root, "value", {
    get: () => (date.year ? iso(date) : ""),
    set: (text) => {
      const [year, month, day] = String(text).split("-").map(Number);
      if (year && month && day) void root.set({ year, month, day });
    },
  });
  if (empty !== undefined)
    void yearsFor(1, 1).then((rows) => {
      if (!date.year) {
        years = rows;
        draw();
      }
    });
  return root;
}

/** Dev mode's picker: any day of a run, from the first year the game simulates, empty until picked. */
export const anyDayPicker = (dateWords) =>
  datePicker({
    labels: dateWords,
    monthNames: MONTH_NAMES,
    empty: dateWords.pick,
    yearsFor: async () =>
      Array.from({ length: 201 }, (_, i) => ({
        year: 1925 + i,
        label: String(1925 + i),
      })),
  });
