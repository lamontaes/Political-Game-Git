// What I've done (the approved Dec 28 drawings): a page inside Campaign. The months are its tabs;
// the month's acts are at the left with what came of each, and the chosen act's people at the
// right by what they said. Only what the records hold is told.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { dollars } from "./campaign-acts.mjs";
import { tabBar } from "./tab.mjs";
import { personCard } from "./person-card.mjs";
import { rosterScreen } from "./roster-screen.mjs";
import { dateWords, monthName } from "../../english/plain-words.mjs";

/** The acts a month lists at once; its earlier ones are a press away. */
const ACTS_SHOWN = 6;
/** The people an act shows at once; the rest are a press away. */
const PEOPLE_SHOWN = 6;

const fill = (text, facts) =>
  Object.entries(facts).reduce(
    (out, [key, value]) => out.replace(`{${key}}`, String(value)),
    text,
  );

function wordsOf(ctx, entry) {
  const words = ctx.controls.campaignDone.acts[entry.act];
  if (!words) throw new Error(`No words for the campaign act ${entry.act}.`);
  return words;
}

/** What was done, in full: "Knocked on doors". */
export const doneTitle = (ctx, entry) =>
  fill(wordsOf(ctx, entry)[0], { name: entry.by });
/** The same in a word or two, before what came of it: "Doors". */
export const doneShort = (ctx, entry) =>
  fill(wordsOf(ctx, entry)[1], { name: (entry.by ?? "").split(" ")[0] });

/** What came of it: "4 yes, 2 no", "34 of 100", "$89 from 2". */
export function doneResult(ctx, entry) {
  const T = ctx.controls.campaignDone;
  if (entry.act === "interview-no") return T.why[entry.why];
  if (entry.act === "gifts")
    return fill(T.from, {
      amount: dollars(entry.raisedMinor),
      n: entry.reached,
    });
  if (entry.act === "poll")
    return fill(T.of, { yes: entry.yes, n: entry.reached });
  if (entry.no !== undefined)
    return fill(T.yesNo, { yes: entry.yes, no: entry.no });
  if (entry.act === "door" || entry.act === "volunteer-door")
    return fill(T.met, { n: entry.reached });
  return entry.warmer
    ? fill(T.liked, { n: entry.warmer })
    : fill(T.heard, { n: entry.reached });
}

/** The chosen act's people under what they said; one group for an act that asked nothing. */
function groupsOf(ctx, entry) {
  const T = ctx.controls.campaignDone.groups;
  const by = (label, people) => (people.length ? [{ label, people }] : []);
  if (entry.act === "gifts") return by(T.gave, entry.people);
  return [
    ...by(
      T.yes,
      entry.people.filter((p) => p.yes === true),
    ),
    ...by(
      T.no,
      entry.people.filter((p) => p.yes === false),
    ),
    ...by(
      T.met,
      entry.people.filter((p) => p.yes === undefined),
    ),
  ];
}

/** `race` is one row of `/api/campaign`; `aside` the race and its day. */
export function campaignDonePage(ctx, { race, aside, month }) {
  const T = ctx.controls.campaignDone;
  const monthOf = (entry) => entry.date.slice(0, 7);
  const months = [...new Set(race.done.map(monthOf))].sort();
  const open = month ?? months.at(-1);
  const entries = race.done.filter((entry) => monthOf(entry) === open);
  const card = (person) =>
    personCard(
      {
        ...person,
        line: person.work,
        onOpen: () => {
          ctx.closeSheet();
          ctx.showPerson({ personId: person.personId });
        },
      },
      {
        layout: "beside",
        note: person.gaveMinor ? dollars(person.gaveMinor) : undefined,
      },
    );
  const page = (entry, show) => {
    const draw = (all) => {
      const groups = groupsOf(ctx, entry);
      let room = all ? Infinity : PEOPLE_SHOWN;
      show(
        el("h2", {
          className: "done-title",
          textContent: doneTitle(ctx, entry),
        }),
        el("p", {
          className: "done-day",
          textContent: dateWords(entry.date, { weekday: true, year: false }),
        }),
        ...(groups.length
          ? groups.flatMap(({ label, people }, at) => {
              // Each group still to come keeps room for two of its people.
              const after = groups.length - at - 1;
              const shown = people.slice(0, Math.max(2, room - after * 2));
              room -= shown.length;
              return [
                el(
                  "div",
                  { className: "done-group" },
                  el("h3", { textContent: label }),
                  ...(shown.length < people.length
                    ? [
                        makeButton({
                          className: "action small",
                          textContent: fill(ctx.controls.campaignBoard.all, {
                            n: people.length,
                          }),
                          onclick: () => draw(true),
                        }),
                      ]
                    : []),
                ),
                el(
                  "div",
                  { className: all ? "people-grid many" : "people-grid" },
                  ...shown.map(card),
                ),
              ];
            })
          : [el("p", { textContent: doneResult(ctx, entry) })]),
      );
    };
    draw(false);
  };
  const screen = el("div", { className: "campaign-done" });
  const list = (from) => {
    const rows = entries.slice(from, from + ACTS_SHOWN);
    const name = monthName(entries[0].date);
    const turn = (key, words, to) => ({
      key,
      label: fill(words, { month: name }),
      onSelect: () => list(to),
    });
    screen.replaceChildren(
      ...rosterScreen({
        title: T.title,
        headed: false,
        stacked: true,
        className: "done-list",
        groups: [
          {
            entries: [
              ...rows.map((entry, at) => ({
                key: String(from + at),
                label: doneTitle(ctx, entry),
                aside: [
                  dateWords(entry.date, { year: false }),
                  doneResult(ctx, entry),
                ],
                entry,
              })),
              ...(from + ACTS_SHOWN < entries.length
                ? [turn("earlier", T.earlier, from + ACTS_SHOWN)]
                : []),
              ...(from ? [turn("later", T.later, from - ACTS_SHOWN)] : []),
            ],
          },
        ],
        rowHeight: 62,
        render: (row, show) => page(row.entry, show),
      }),
    );
  };
  list(0);
  return ctx.openInsidePage({
    title: T.title,
    tabs: tabBar({
      tabs: months.map((key) => ({
        key,
        label: monthName(key),
        onSelect: () => campaignDonePage(ctx, { race, aside, month: key }),
      })),
      active: open,
      attr: "month",
    }),
    back: () => ctx.backToCampaign(race.filing.id),
    build: async () => [screen],
  });
}
