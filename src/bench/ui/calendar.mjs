// The calendar as drawn (owner, Dec 29, 1:23 AM): a week in rows with faces. Three weeks and
// Later along the top, seven days under them, one of them open, and the kinds the calendar
// holds along the foot. Nothing scrolls: the rows share the panel's height, and what a row
// cannot hold is counted on it or paged inside it. A day has a room picture only when the
// record names a room; a child has a name and no face.
import { el } from "./dom.mjs";
import { makeTab } from "./tab.mjs";
import { makeButton } from "./button.mjs";
import { giveReason } from "./hover-reason.mjs";
import { personCard } from "./person-card.mjs";
import { dateWords } from "../../english/plain-words.mjs";

/** Weeks named by their first day; what comes after them is Later. */
const WEEKS = 3;
/** Days on a page of Later, the rows a week holds. */
const PAGE = 7;
/** Things a closed row names side by side; the rest are counted on it. */
const ROW_ITEMS = 3;
/** Faces a closed row shows beside one thing. */
const ROW_FACES = 4;

// The kinds a player keeps on a calendar, named along the foot and hidden from there
// (owner, Nov 1: "be able to hide them if you want").
const GROUPS = [
  { key: "duty", kinds: ["duty"] },
  { key: "meeting", kinds: ["meeting", "party-meeting"] },
  { key: "election", kinds: ["primary", "election", "takes-office"] },
  { key: "deadline", kinds: ["filing-opens", "filing-deadline"] },
  { key: "birthday", kinds: ["birthday", "your-birthday"] },
  { key: "holiday", kinds: ["holiday"] },
];
const groupOf = (kind) =>
  kind === "community-event"
    ? null
    : (GROUPS.find((group) => group.kinds.includes(kind))?.key ?? "meeting");
// The kinds the player hides hold for this play session only: every launch opens with every
// kind on (owner, Dec 1: the filing dates and elections filters start on).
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
 * birthday or an election off its row.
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

const noon = (iso) => new Date(`${iso}T12:00:00Z`);
const plus = (iso, days) => {
  const at = noon(iso);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};
const weekdayOf = (iso) =>
  noon(iso).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/** The calendar's node, for the sheet's body. */
export function calendarScreen({
  date,
  weekStart,
  items: every,
  labels,
  onAdvance,
  onAttend,
  onEventAttend,
  onFile,
  onPerson,
  held = false,
  hidden = hiddenKinds,
}) {
  const laterFrom = plus(weekStart, WEEKS * 7);
  let tab = 0;
  let laterPage = 0;
  let laterPages = 1;
  /** The open day, null for the tab's own choice; then which page of its faces. */
  let selected = null;
  let facePage = 0;

  const button = (label, fn, className) => {
    const b = makeButton({
      textContent: label,
      ...(className ? { className } : {}),
    });
    b.addEventListener("click", fn);
    return b;
  };
  const more = (count) => labels.more.replace("{count}", String(count));

  // The weeks sit in the page's heading row, like every page's tabs.
  const tabs = el("nav", { className: "tab-rail week-tabs" });
  const rows = el("div", { className: "week-rows" });
  const foot = el("nav", {
    className: "week-foot calendar-key",
    "aria-label": labels.key,
  });
  const root = el("div", { className: "calendar-board" }, rows, foot);
  root.headTabs = tabs;

  const person = (who, named) =>
    personCard(
      {
        name: named === "short" ? who.short : who.name,
        fullName: who.name,
        face: who.face,
        onOpen: onPerson && (() => onPerson(who.cardId)),
      },
      { layout: "day", named: Boolean(named) },
    );

  const words = (item) =>
    el(
      "div",
      { className: "week-words" },
      ...(item.label && item.name
        ? [el("span", { className: "week-kind", textContent: item.label })]
        : []),
      el("span", { className: "what", textContent: item.name || item.label }),
    );

  const entryClass = (item) => `calendar-entry${item.own ? " own" : ""}`;

  const closedEntry = (item) => {
    const faces = item.people.slice(0, ROW_FACES);
    const node = el(
      "div",
      { className: entryClass(item) },
      words(item),
      ...faces.map((who) => person(who, false)),
      ...(item.people.length > faces.length
        ? [
            el("span", {
              className: "week-more",
              textContent: more(item.people.length - faces.length),
            }),
          ]
        : []),
    );
    node.dataset.kind = groupOf(item.kind);
    return node;
  };

  const openEntry = (item, fits) => {
    const pages = Math.max(1, Math.ceil(item.people.length / fits));
    const at = facePage % pages;
    const faces = item.people.slice(at * fits, (at + 1) * fits);
    const acts = [];
    if (item.file && onFile)
      acts.push(
        button(
          labels.fileForIt,
          () => onFile(item.file),
          "action small file-for-it",
        ),
      );
    if (item.eventAttend && onEventAttend) {
      const b = button(
        item.eventAttend.marked ? labels.attending : labels.attend,
        async () => {
          b.disabled = true;
          every = await onEventAttend(
            item.eventAttend,
            !item.eventAttend.marked,
          );
          draw();
        },
        "action small attend-event",
      );
      b.setAttribute("aria-pressed", String(item.eventAttend.marked));
      acts.push(b);
    }
    if (item.attend && onAttend) {
      const b = button(
        item.attend.marked ? labels.attending : labels.attend,
        async () => {
          b.disabled = true;
          every = await onAttend(item.attend, !item.attend.marked);
          draw();
        },
        "action small attend-meeting",
      );
      b.setAttribute("aria-pressed", String(item.attend.marked));
      acts.push(b);
    }
    const node = el(
      "div",
      { className: entryClass(item) },
      el(
        "div",
        { className: "week-head" },
        el(
          "div",
          { className: "week-title" },
          ...(item.attend?.starts
            ? [
                el("span", {
                  className: "attend-starts",
                  textContent: item.attend.starts,
                }),
              ]
            : []),
          words(item),
        ),
        ...acts,
      ),
      el(
        "div",
        { className: "week-faces" },
        ...faces.map((who) =>
          person(
            who,
            // A birthday's own line already names its one face.
            item.people.length === 1 && item.name === who.name
              ? false
              : item.people.length > ROW_FACES
                ? "short"
                : "full",
          ),
        ),
        ...(pages > 1
          ? [
              button(
                more(item.people.length - faces.length),
                () => {
                  facePage += 1;
                  draw();
                },
                "action small week-more-faces",
              ),
            ]
          : []),
      ),
    );
    node.dataset.kind = groupOf(item.kind);
    return node;
  };

  const choose = (iso) => {
    if (selected === iso) return;
    selected = iso;
    facePage = 0;
    draw();
  };

  const rowOf = (iso, things, open) => {
    const later = tab === WEEKS;
    const isToday = iso === date;
    const day = el(
      "button",
      { type: "button", className: "week-date" },
      el("span", {
        className: "num",
        textContent: later
          ? dateWords(iso, { month: "short", year: date })
          : String(Number(iso.slice(8))),
      }),
      el("span", {
        className: "weekday",
        textContent: isToday ? labels.today : weekdayOf(iso),
      }),
    );
    day.setAttribute("aria-expanded", String(open));
    day.setAttribute(
      "aria-label",
      [dateWords(iso, { year: date }), ...things.map((t) => t.line)].join(". "),
    );
    day.addEventListener("click", () => choose(iso));
    if (isToday) day.setAttribute("aria-current", "date");

    const what = el("div", { className: "week-what" });
    const room = things.find((item) => item.room)?.room;
    if (room) what.style.setProperty("--room", `url("${room}")`);
    if (open) {
      // Every plan of the day shows at once, with no arrows. Two stand in full;
      // past two, the one that gathers most does and the rest stand beside it.
      const lead = things.toSorted(
        (a, b) => b.people.length - a.people.length,
      )[0];
      what.dataset.count = String(things.length);
      what.append(
        ...(!things.length
          ? []
          : things.length > 2
            ? things.map((item) =>
                item === lead ? openEntry(item, 4) : closedEntry(item),
              )
            : things.map((item) => openEntry(item, things.length > 1 ? 4 : 8))),
      );
    } else {
      what.append(...things.slice(0, ROW_ITEMS).map(closedEntry));
      if (things.length > ROW_ITEMS)
        what.append(
          el("span", {
            className: "week-more",
            textContent: more(things.length - ROW_ITEMS),
          }),
        );
    }
    const row = el(
      "div",
      {
        className: `week-row${open ? " open" : ""}${isToday ? " today" : ""}${iso < date ? " past" : ""}`,
      },
      el(
        "div",
        { className: "week-when" },
        day,
        ...(open && offersJump({ selected: iso, date, held })
          ? [
              button(
                labels.advance,
                () => onAdvance(iso),
                "action small go-to-day",
              ),
            ]
          : []),
      ),
      what,
    );
    row.dataset.date = iso;
    row.addEventListener("click", (event) => {
      if (!event.target.closest("button")) choose(iso);
    });
    return row;
  };

  const drawTabs = () => {
    const named = [
      ...Array.from({ length: WEEKS }, (_, at) =>
        dateWords(plus(weekStart, at * 7), { year: false }),
      ),
      labels.later,
    ];
    tabs.replaceChildren(
      ...named.map((name, at) => {
        const b = makeTab({
          key: String(at),
          label: name,
          attr: "week",
          active: at === tab,
          onSelect: () => {
            tab = at;
            selected = null;
            facePage = laterPage = 0;
            draw();
          },
        });
        b.classList.add("week-tab");
        return b;
      }),
    );
  };

  const drawRows = () => {
    const items = every.filter((item) => !hidden.has(groupOf(item.kind)));
    const byDate = new Map();
    for (const item of items)
      byDate.set(item.date, [...(byDate.get(item.date) ?? []), item]);
    const order = dayOrder(items);
    const thingsOn = (iso) =>
      (byDate.get(iso) ?? []).toSorted(
        (a, b) =>
          order(a, b) || Number(Boolean(b.file)) - Number(Boolean(a.file)),
      );
    let days;
    laterPages = 1;
    if (tab < WEEKS)
      days = Array.from({ length: 7 }, (_, at) =>
        plus(weekStart, tab * 7 + at),
      );
    else {
      const all = [
        ...new Set(comingUp(items, laterFrom).map((item) => item.date)),
      ];
      laterPages = Math.max(1, Math.ceil(all.length / PAGE));
      laterPage = Math.min(laterPage, laterPages - 1);
      days = all.slice(laterPage * PAGE, (laterPage + 1) * PAGE);
    }
    // Open on the first day from today that gathers people, else on today.
    const gathers = (iso) =>
      thingsOn(iso).some((item) => item.people.length > 1);
    const open =
      selected ??
      days.find((iso) => iso >= date && gathers(iso)) ??
      (days.includes(date) ? date : null);
    rows.classList.toggle("later", tab === WEEKS);
    rows.replaceChildren(
      ...days.map((iso) => rowOf(iso, thingsOn(iso), iso === open)),
    );
  };

  // The key lists the kinds the calendar has, never one with nothing to show.
  const drawFoot = () =>
    foot.replaceChildren(
      ...GROUPS.filter((group) =>
        every.some((item) => group.kinds.includes(item.kind)),
      ).map((group) => {
        const shown = !hidden.has(group.key);
        const toggle = button(
          labels.kinds[group.key],
          () => {
            if (hidden.has(group.key)) hidden.delete(group.key);
            else hidden.add(group.key);
            draw();
          },
          `key-chip${shown ? " on" : ""}`,
        );
        toggle.dataset.kind = group.key;
        toggle.setAttribute("aria-pressed", String(shown));
        giveReason(toggle, shown ? labels.hide : labels.show);
        return toggle;
      }),
      // More dates than rows: one plain button, as Travel has (owner: no
      // arrows on lists). Past the last of them it starts again.
      ...(laterPages > 1
        ? [
            button(
              labels.moreDates,
              () => {
                laterPage = (laterPage + 1) % laterPages;
                selected = null;
                draw();
              },
              "action small week-next-dates",
            ),
          ]
        : []),
    );

  function draw() {
    drawTabs();
    drawRows();
    drawFoot();
  }
  draw();
  return root;
}
