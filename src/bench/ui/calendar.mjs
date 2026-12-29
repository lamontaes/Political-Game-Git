// The calendar: a compact month of day tiles with a small
// icon for each thing on the day, the chosen day on a plate of its own between, and Coming up
// beside it paged inside its box (owner, Oct 29: a menu never scrolls as a page). The screen
// hands it the day that is today, the dated items in words, the labels from the controls
// file, and what skipping forward to a day does.
import { el, viewHeight } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { giveReason } from "./hover-reason.mjs";
import { listRow } from "./list-row.mjs";
import { pager } from "./pager.mjs";
import { stripBoard, stripSection } from "./strips.mjs";
import { dateWords, monthWords } from "../../english/plain-words.mjs";

/** How many things a day names on the month; the rest are on its plate. */
const DAY_LINES = 2;

// The icon each kind of dated thing shows on its day.
const dayIcon = (kind) =>
  ({
    birthday: "birthday",
    "your-birthday": "birthday",
    "filing-opens": "deadline",
    "filing-deadline": "deadline",
    primary: "election",
    election: "election",
    "takes-office": "election",
    holiday: "meeting",
  })[kind] ?? "meeting";

// The kinds a player keeps on a calendar, each with its own color (owner, Nov
// 1: "color code those things. Like town meetings and stuff. And be able to
// hide them if you want"); the key above the month names them and hides them.
const GROUPS = [
  { key: "duty", kinds: ["duty"] },
  { key: "birthday", kinds: ["birthday", "your-birthday"] },
  { key: "deadline", kinds: ["filing-opens", "filing-deadline"] },
  { key: "election", kinds: ["primary", "election", "takes-office"] },
  { key: "meeting", kinds: ["meeting"] },
  { key: "holiday", kinds: ["holiday"] },
];
const groupOf = (kind) =>
  GROUPS.find((group) => group.kinds.includes(kind))?.key ?? "meeting";
// The kinds the player hides hold for this play session only: every launch opens with every kind
// on (owner, Dec 1: the filing dates and elections filters start on). A kept choice in the browser
// opened a calendar with a kind a past click had hidden, and nothing on screen said so.
const hiddenKinds = new Set();

/**
 * Whether a chosen day offers the jump to it: a later day, and no stop open. A stop waiting
 * holds the clock, so a jump has nowhere to go (the server refuses it, as it does Week).
 */
export const offersJump = ({ selected, date, held }) =>
  selected > date && !held;

/**
 * The order the things of one day are named in: what happens once before what
 * comes round again (a duty of a series the calendar holds more than once, a
 * body's meeting), then the player's own, so a routine day never pushes a
 * birthday or an election off its tile.
 */
export function dayOrder(items) {
  const times = new Map();
  for (const { series } of items)
    if (series) times.set(series, (times.get(series) ?? 0) + 1);
  const round = (item) =>
    Number(item.kind === "meeting" || times.get(item.series) > 1);
  return (a, b) => round(a) - round(b) || Number(b.own) - Number(a.own);
}

/** What is next, in date order; a duty that comes round again (`series`) is named once, on its next day. */
export function comingUp(items, date) {
  const named = new Set();
  const order = dayOrder(items);
  return items
    .filter((item) => item.date >= date)
    .toSorted((a, b) => a.date.localeCompare(b.date) || order(a, b))
    .filter((item) => {
      if (!item.series) return true;
      if (named.has(item.series)) return false;
      named.add(item.series);
      return true;
    });
}

/** The calendar's node, for the sheet's body. */
export function calendarScreen({
  date,
  items: every,
  labels,
  onAdvance,
  onAttend,
  onFile,
  held = false,
  hidden = hiddenKinds,
}) {
  // The kinds the player has hidden stay hidden, and the key lists the kinds
  // the calendar has (never a key for a kind with nothing to show).
  let items = every;
  let byDate = new Map();
  let ahead = [];
  let order;
  const rebuild = () => {
    items = every.filter((item) => !hidden.has(groupOf(item.kind)));
    byDate = new Map();
    for (const item of items)
      byDate.set(item.date, [...(byDate.get(item.date) ?? []), item]);
    order = dayOrder(items);
    // Coming up runs in date order; what a day holds is ordered only within it (N16-48).
    ahead = comingUp(items, date);
  };
  rebuild();
  // A day on the calendar says its year only when it is not this year's.
  const dayWords = (iso, options) => dateWords(iso, { ...options, year: date });
  // A kind is named by its icon and its words, never by a color (owner ruling, Nov 8).
  const kinded = (node, group) => {
    node.dataset.kind = group;
    return node;
  };
  const icon = (item) =>
    kinded(
      el("img", {
        src: `/ui/kit13/calendar-${dayIcon(item.kind)}.png`,
        alt: "",
        className: "day-icon",
      }),
      groupOf(item.kind),
    );
  let month = new Date(`${date.slice(0, 7)}-01T12:00:00`);
  let selected = date;
  const monthBox = el("div", { className: "calendar-month" });
  const dayBox = el("div", { className: "calendar-day" });
  const side = el("div", { className: "calendar-side" });
  const button = (label, fn, className) => {
    const b = makeButton({
      textContent: label,
      ...(className ? { className } : {}),
    });
    b.addEventListener("click", fn);
    return b;
  };
  const goTo = (iso) => {
    month = new Date(`${iso.slice(0, 7)}-01T12:00:00`);
    select(iso);
  };
  // A posted meeting the player may come to as a resident: mark it, or take the mark
  // back. The server answers with the calendar as it now stands.
  const attendButton = (item) => {
    const b = button(
      item.attend.marked ? labels.attending : labels.attend,
      async () => {
        b.disabled = true;
        every = await onAttend(item.attend, !item.attend.marked);
        rebuild();
        drawKey();
        drawMonth();
        drawDay();
        drawSide();
      },
      "action small attend-meeting",
    );
    b.setAttribute("aria-pressed", String(item.attend.marked));
    return b;
  };
  // The chosen day on its plate: weekday, the date large, how far off it is, each thing on
  // it with its icon, and the jump to it.
  const drawDay = () => {
    // In the day's own order, the ones with a File for it first among equals.
    const day = (byDate.get(selected) ?? []).toSorted(
      (a, b) =>
        order(a, b) || Number(Boolean(b.file)) - Number(Boolean(a.file)),
    );
    const weekday = new Date(`${selected}T12:00:00`).toLocaleDateString(
      "en-US",
      { weekday: "long" },
    );
    const lines = day.length
      ? day.map((item) =>
          kinded(
            el(
              "div",
              { className: `calendar-entry${item.own ? " own" : ""}` },
              icon(item),
              item.file && onFile
                ? el(
                    "div",
                    { className: "what" },
                    el("span", { textContent: item.line }),
                    button(
                      labels.fileForIt,
                      () => onFile(item.file),
                      "action small file-for-it",
                    ),
                  )
                : item.attend && onAttend
                  ? el(
                      "div",
                      { className: "what" },
                      el("span", { textContent: item.line }),
                      // Once marked, the hour it starts.
                      item.attend.starts
                        ? el("span", {
                            className: "attend-starts",
                            textContent: item.attend.starts,
                          })
                        : "",
                      attendButton(item),
                    )
                  : el("span", { className: "what", textContent: item.line }),
            ),
            groupOf(item.kind),
          ),
        )
      : [el("p", { className: "calendar-empty", textContent: labels.nothing })];
    dayBox.replaceChildren(
      stripSection(
        2,
        `${weekday}, ${dayWords(selected)}`,
        // A day with many things (every office's filing opens on one morning) sits in the one
        // long-list box, so each line and its File for it stay reachable.
        pager({
          items: lines,
          render: (node) => node,
          rows: Math.max(4, Math.min(9, Math.floor((viewHeight() - 620) / 52))),
          columns: 1,
          rowHeight: 44,
          gap: 8,
          growRows: true,
          wholeRows: true,
          className: "calendar-day-list",
        }),
        ...(offersJump({ selected, date, held })
          ? [
              button(
                labels.advance,
                () => onAdvance(selected),
                "action go-to-day",
              ),
            ]
          : []),
      ),
    );
  };
  const drawSide = () => {
    const rowOf = (item) => {
      const row = listRow(
        `calendar-entry${item.own ? " own" : ""}`,
        { as: "button", type: "button" },
        el("span", {
          className: "when",
          textContent: dayWords(item.date, { month: "short" }),
        }),
        icon(item),
        el("span", { className: "what", textContent: item.line }),
      );
      row.addEventListener("click", () => goTo(item.date));
      return kinded(row, groupOf(item.kind));
    };
    side.replaceChildren(
      stripSection(
        3,
        labels.upcoming,
        pager({
          items: ahead,
          render: rowOf,
          rows: Math.max(
            4,
            Math.min(12, Math.floor((viewHeight() - 480) / 56)),
          ),
          columns: 1,
          rowHeight: 52,
          gap: 4,
          className: "calendar-pager",
        }),
      ),
    );
  };
  const select = (iso) => {
    selected = iso;
    drawMonth();
    drawDay();
  };
  const drawMonth = () => {
    const move = (delta) => {
      month = new Date(month.getFullYear(), month.getMonth() + delta, 1, 12);
      drawMonth();
    };
    const step = (label, mark, fn) => {
      const b = button(mark, fn, "month-step");
      b.setAttribute("aria-label", label);
      giveReason(b, label);
      return b;
    };
    const header = el(
      "nav",
      { className: "calendar-heading" },
      step(labels.previousMonth, "‹", () => move(-1)),
      el("h3", {
        textContent: monthWords(
          `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`,
        ),
      }),
      step(labels.nextMonth, "›", () => move(1)),
      button(labels.today, () => goTo(date), "month-step today-step"),
    );
    const grid = el("div", { className: "month" });
    for (const weekday of labels.weekdays)
      grid.append(el("span", { className: "weekday", textContent: weekday }));
    for (let i = 0; i < month.getDay(); i++)
      grid.append(el("span", { className: "blank" }));
    const days = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0,
    ).getDate();
    for (let day = 1; day <= days; day++) {
      const iso = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const entries = (byDate.get(iso) ?? []).toSorted(order);
      const cell = button("", () => select(iso));
      cell.className = `day${iso === date ? " today" : ""}${iso === selected ? " selected" : ""}${iso < date ? " past" : ""}${entries.some((e) => e.own) ? " own" : ""}`;
      cell.dataset.date = iso;
      cell.setAttribute(
        "aria-label",
        [dayWords(iso), ...entries.map((e) => e.line)].join(". "),
      );
      cell.setAttribute("aria-pressed", String(iso === selected));
      if (iso === date) cell.setAttribute("aria-current", "date");
      cell.append(el("span", { className: "num", textContent: String(day) }));
      // Each thing on the day is named on it, its kind's icon before its own
      // line (owner: "events on their days, one worded line each naming who
      // and what"; the pl-calendar mock), in the day's order; the rest
      // are on the day's plate.
      for (const entry of entries.slice(0, DAY_LINES))
        cell.append(
          kinded(
            el(
              "span",
              { className: `mark${entry.own ? " own" : ""}` },
              icon(entry),
              el("span", { className: "what", textContent: entry.line }),
            ),
            groupOf(entry.kind),
          ),
        );
      grid.append(cell);
    }
    monthBox.replaceChildren(stripSection(1, "", header, key, grid));
    monthBox.querySelector(".sechead").remove();
  };
  const key = el("nav", {
    className: "calendar-key",
    "aria-label": labels.key,
  });
  const drawKey = () =>
    key.replaceChildren(
      ...GROUPS.filter((group) =>
        every.some((item) => group.kinds.includes(item.kind)),
      ).map((group) => {
        const shown = !hidden.has(group.key);
        const toggle = button(
          labels.kinds[group.key],
          () => {
            if (hidden.has(group.key)) hidden.delete(group.key);
            else hidden.add(group.key);
            rebuild();
            drawKey();
            drawMonth();
            drawDay();
            drawSide();
          },
          `key-chip${shown ? " on" : ""}`,
        );
        toggle.dataset.kind = group.key;
        toggle.setAttribute("aria-pressed", String(shown));
        giveReason(toggle, shown ? labels.hide : labels.show);
        return toggle;
      }),
    );
  drawKey();
  drawMonth();
  drawDay();
  drawSide();
  const root = stripBoard({ columns: [[monthBox], [dayBox, side]] });
  root.classList.add("calendar-board");
  return root;
}
