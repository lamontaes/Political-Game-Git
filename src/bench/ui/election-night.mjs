// Election night (owner, Oct 26: "its own pop-up menu kind of thing"; drawn Dec 23): the race
// with everyone's face and votes, then the places as they report, or, once it is called, the
// town's other races, the governors around the country and who is with the player. The narrator's
// line and the way on are at the foot.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";

/** The most candidates who each get a big face; a longer race is rows of small ones. */
const BIG_FACES = 4;
/** The most candidates with a column of their own in the table of places. */
const TABLE_NAMES = 5;
/** What the called page's sections hold; anything longer goes on to the next page. */
const RACE_ROWS = 5;
const NATION_ROWS = 4;
const PEOPLE = 5;
/** A page of races or states alone: its columns, and the lines each holds. */
const COLUMNS = 3;
const COLUMN_LINES = 13;

const said = (n) => n.toLocaleString("en-US");
const fill = (label, values) =>
  label.replace(/\{(\w+)\}/g, (_, key) => values[key]);
const gold = (textContent) => el("span", { className: "gold", textContent });
const section = (className, ...nodes) =>
  el("section", { className: `night-section ${className}` }, ...nodes);
const heading = (textContent) => el("h3", { textContent });

/**
 * The pages of a night, in order: one for each look at the places, the call, then the races and
 * states the call has no room for. Each is `{ step }`, `{ step, races, nation, here }`,
 * `{ columns }` or `{ nation }`.
 */
export function nightPages(night) {
  const called = night.steps.at(-1);
  const others = [...night.others];
  const first = others.findIndex((race) => race.candidates.length <= RACE_ROWS);
  const beside = first < 0 ? [] : others.splice(first, 1);
  const few = night.nation.length <= NATION_ROWS;
  const pages = [
    ...night.steps.slice(0, -1).map((step) => ({ step })),
    {
      step: called,
      races: beside,
      nation: few ? night.nation : [],
      here: (night.scene?.people ?? []).slice(0, PEOPLE),
    },
  ];
  let columns = [];
  let left = 0;
  for (const race of others) {
    const lines = race.candidates.length + 2;
    if (lines > left) {
      if (columns.length === COLUMNS) columns = [];
      if (!columns.length) pages.push({ columns });
      columns.push([]);
      left = COLUMN_LINES;
    }
    columns.at(-1).push(race);
    left -= lines;
  }
  if (!few) pages.push({ nation: night.nation });
  return pages;
}

/**
 * `night` as `/api/election-night` gives it; `page`, one of its `nightPages`; `next`, whether
 * another follows; `labels`; `onNext()`; `onTalk()`; `onLeave()`.
 */
export function electionNight({
  night,
  page,
  next,
  labels,
  onNext,
  onTalk,
  onLeave,
}) {
  const outcome = (row) =>
    row.won
      ? row.by
        ? fill(labels.wonBy, { number: said(row.by) })
        : labels.won
      : row.ahead
        ? fill(labels.aheadBy, { number: said(row.ahead) })
        : "";

  const titleRace = (totals) =>
    section(
      totals.length > BIG_FACES ? "night-race many" : "night-race",
      ...totals.map((row) => {
        const who = night.people[row.id];
        const many = totals.length > BIG_FACES;
        return el(
          "div",
          { className: "night-person" },
          drawFace(who.face, { shape: many ? "roster-face" : "bust-small" }),
          el(
            "div",
            {},
            el("b", { textContent: who.name }),
            el("strong", { textContent: said(row.votes) }),
            gold(outcome(row)),
          ),
        );
      }),
    );

  const raceRows = (race, faces) =>
    el(
      "div",
      { className: "night-rows" },
      heading(race.title),
      ...race.candidates.map((row) =>
        el(
          "div",
          { className: row.won ? "night-row won" : "night-row" },
          ...(faces ? [drawFace(row.face, { shape: "roster-face" })] : []),
          el("span", { textContent: row.name }),
          el("span", { className: "number", textContent: said(row.votes) }),
          gold(row.won ? labels.won : outcome(row)),
        ),
      ),
    );

  const stateRows = (rows) =>
    rows.map((row) =>
      el(
        "div",
        { className: "night-row state" },
        el("span", { textContent: row.state }),
        el("span", {
          textContent: fill(labels.partyBy, {
            party: row.winnerParty,
            number: String(row.marginPoints),
          }),
        }),
      ),
    );

  const placesTable = (step) => {
    const shown = [...step.totals]
      .sort((a, b) => b.votes - a.votes)
      .slice(0, TABLE_NAMES);
    const names = step.totals.filter((row) => shown.includes(row));
    const cell = (textContent, className = "number") =>
      el("td", { className, textContent });
    return section(
      "night-places",
      el(
        "table",
        {},
        el(
          "tr",
          {},
          el("th", { textContent: labels.place }),
          ...names.map((row) =>
            el("th", {
              className: "number",
              textContent: night.people[row.id].name.split(" ").at(-1),
            }),
          ),
          el("th", { className: "number", textContent: labels.voted }),
        ),
        ...step.places.map((place) => {
          const most = Math.max(...Object.values(place.votes));
          return el(
            "tr",
            {},
            cell(place.name, ""),
            ...names.map((row) => {
              const votes = place.votes[row.id] ?? 0;
              return cell(
                said(votes),
                votes === most ? "number" : "number less",
              );
            }),
            cell(said(place.cast), "number less"),
          );
        }),
        ...step.waiting.map((name) =>
          el(
            "tr",
            { className: "waiting" },
            cell(name, ""),
            el("td", {
              className: "number gold",
              colSpan: names.length + 1,
              textContent: labels.notIn,
            }),
          ),
        ),
      ),
    );
  };

  const here = (people) =>
    people.length
      ? [
          heading(labels.here),
          el(
            "div",
            { className: "night-here" },
            ...people.map((person) =>
              el(
                "div",
                {},
                drawFace(person.face, { shape: "bust-small" }),
                el("b", { textContent: person.name.split(" ")[0] }),
                gold(person.role ?? ""),
              ),
            ),
          ),
        ]
      : [];

  const called = (at) => {
    const side = [
      ...(at.nation.length
        ? [heading(labels.nation), ...stateRows(at.nation)]
        : []),
      ...here(at.here),
    ];
    return el(
      "div",
      { className: "night-cols" },
      ...at.races.map((race) => section("", raceRows(race, true))),
      ...(side.length ? [section("night-side", ...side)] : []),
    );
  };

  const button = (id, textContent, onClick, primary) => {
    const node = makeButton({
      id,
      className: primary ? "action primary" : "action",
      textContent,
    });
    node.addEventListener("click", onClick);
    return node;
  };
  const moving = page.step && !page.races;
  const talks = !next && night.asker;
  return el(
    "div",
    { className: "night-board" },
    el(
      "div",
      { className: "night-head" },
      el("h2", {
        textContent: page.nation && !page.step ? labels.nation : night.title,
      }),
      gold(
        moving
          ? fill(labels.placesIn, {
              number: said(page.step.in),
              all: said(night.places),
            })
          : page.step
            ? fill(labels.peopleVoted, { number: said(night.voted) })
            : "",
      ),
    ),
    ...(page.step ? [titleRace(page.step.totals)] : []),
    ...(moving
      ? [placesTable(page.step)]
      : page.step
        ? [called(page)]
        : page.columns
          ? [
              el(
                "div",
                { className: "night-cols three" },
                ...page.columns.map((races) =>
                  section("", ...races.map((race) => raceRows(race, false))),
                ),
              ),
            ]
          : [section("night-states", ...stateRows(page.nation))]),
    section(
      "night-foot",
      el("p", {
        textContent: (page.step?.lines ?? [])
          .map((line) => line.text)
          .join(" "),
      }),
      ...(next
        ? [
            button(
              "returns-next",
              moving ? labels.nextPlace : labels.moreRaces,
              onNext,
              true,
            ),
          ]
        : [
            button("returns-leave", labels.leave, onLeave, !talks),
            ...(talks
              ? [
                  button(
                    "returns-talk",
                    fill(labels.talkTo, { name: night.asker.name }),
                    onTalk,
                    true,
                  ),
                ]
              : []),
          ]),
    ),
  );
}
