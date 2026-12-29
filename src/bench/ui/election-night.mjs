// Election night (owner, Oct 26: "its own pop-up menu kind of thing"; drawn Dec 23): the race
// with everyone's face and votes, then the places as they report, or, once it is called, the
// town's other races, the governors around the country and who is with the player. A reading is shown
// only when supplied, and only a person with an available record opens a card.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { evenCut } from "./even-cut.mjs";
import { face as drawFace } from "./face.mjs";

/** The most candidates who each get a big face; a longer race is rows of small ones. */
const BIG_FACES = 3;
/** The most candidates with a column of their own in the table of places. */
const TABLE_NAMES = 5;
const STATE_PAGE = 36;
const MAX_FACES = 9;
/** What the called page's sections hold; anything longer goes on to the next page. */
const RACE_LINES = 6;
const NATION_ROWS = 2;
const PEOPLE = 5;
/** The most rows of small faces the race can stand on with a full section under it. */
const MANY = 6;
/** The lines of races beside the people there once the race stands on more than that. */
const TIGHT_LINES = 4.5;
/** And the people beside its places as they report. */
const TIGHT_PEOPLE = 3;
/** A page of races alone: its columns, and the lines each holds. */
const COLUMNS = 2;
const COLUMN_LINES = 12;
/** A race's title is one line and a half, and each name a line. */
const linesOf = (race) => race.candidates.length + 1.5;

const said = (n) => n.toLocaleString("en-US");
const fill = (label, values) =>
  label.replace(/\{(\w+)\}/g, (_, key) => values[key]);
const gold = (textContent) => el("span", { className: "gold", textContent });
const section = (className, ...nodes) =>
  el("section", { className: `night-section ${className}` }, ...nodes);
const heading = (textContent) => el("h3", { textContent });

/**
 * The pages of a night, in order: one for each look at the places, the call, then the races and
 * states the call has no room for. Each is `{ step, here }`, `{ step, races, nation, here }`,
 * `{ columns }` or `{ nation }`.
 */
export function nightPages(night) {
  const called = night.steps.at(-1);
  const others = [...night.others];
  const tight = called.totals.length > MANY;
  const few = !tight && night.nation.length <= NATION_ROWS;
  const here = (night.scene?.people ?? []).slice(0, PEOPLE);
  const nation = few ? night.nation : [];
  // The races beside the people and the states, or in both columns when neither is there.
  const beside = [];
  for (let at = 0; at < (here.length || nation.length ? 1 : COLUMNS); at += 1) {
    let room = tight ? TIGHT_LINES : RACE_LINES;
    const column = [];
    for (const race of [...others]) {
      if (linesOf(race) > room) continue;
      room -= linesOf(race);
      column.push(...others.splice(others.indexOf(race), 1));
    }
    if (column.length) beside.push(column);
  }
  const pages = [
    ...night.steps.slice(0, -1).flatMap((step) => {
      // Keep every place and every candidate, even on a ballot wider than its table.
      const groups = [];
      for (let i = 0; i < step.totals.length; i += TABLE_NAMES) {
        const names = step.totals.slice(i, i + TABLE_NAMES);
        groups.push({
          step,
          names,
          more: i + names.length < step.totals.length,
          here: tight ? here.slice(0, TIGHT_PEOPLE) : here,
        });
      }
      return groups;
    }),
    ...Array.from(
      { length: Math.max(1, Math.ceil(called.totals.length / MAX_FACES)) },
      (_, i) => {
        const start = i * MAX_FACES;
        const more = start + MAX_FACES < called.totals.length;
        return {
          step: called,
          names: called.totals.slice(start, start + MAX_FACES),
          more,
          races: more ? [] : beside,
          nation: more ? [] : nation,
          here: more ? [] : here,
        };
      },
    ),
  ];
  let columns = [];
  let left = 0;
  for (const race of others) {
    const lines = linesOf(race);
    if (lines > left) {
      if (columns.length === COLUMNS) columns = [];
      if (!columns.length) pages.push({ columns });
      columns.push([]);
      left = COLUMN_LINES;
    }
    columns.at(-1).push(race);
    left -= lines;
  }
  const last = columns.flat();
  if (last.length > 1) {
    const cut = evenCut(last.map(linesOf));
    columns.splice(0, COLUMNS, last.slice(0, cut), last.slice(cut));
  }
  if (!few)
    for (let i = 0; i < night.nation.length; i += STATE_PAGE)
      pages.push({ nation: night.nation.slice(i, i + STATE_PAGE) });
  return pages;
}

/**
 * `night` as `/api/election-night` gives it; `page`, one of its `nightPages`; `next`, whether
 * another follows; `labels`; `onPerson({ personId, name })`; `onNext()`; `onTalk()`; `onLeave()`.
 */
export function electionNight({
  night,
  page,
  next,
  failed,
  labels,
  onPerson,
  onNext,
  onDial,
  onTalk,
  onLeave,
}) {
  // A person's face and what is said of them: one button that opens their card.
  const person = (className, { id, name, face, cardId }, shape, ...nodes) => {
    const props = { className: `night-who ${className}` };
    const children = [drawFace(face, { shape }), ...nodes];
    const node =
      cardId === null
        ? el("div", { ...props, role: "group" }, ...children)
        : makeButton(props, ...children);
    node.setAttribute("aria-label", name);
    if (cardId === null) return node;
    const personId = cardId ?? id;
    node.dataset.person = personId;
    node.addEventListener("click", () => onPerson({ personId, name }));
    return node;
  };
  const outcome = (row) =>
    row.won
      ? row.by
        ? fill(labels.wonBy, { number: said(row.by) })
        : labels.won
      : row.ahead
        ? fill(labels.aheadBy, { number: said(row.ahead) })
        : row.tied
          ? labels.tied
          : "";

  const titleRace = (totals) =>
    section(
      totals.length > BIG_FACES ? "night-race many" : "night-race",
      ...totals.map((row) =>
        person(
          row.mine ? "night-person mine" : "night-person",
          { id: row.id, ...night.people[row.id] },
          totals.length > BIG_FACES ? "round" : "bust-small",
          el(
            "span",
            { className: "night-count" },
            el("b", { textContent: night.people[row.id].name }),
            el("strong", { textContent: said(row.votes) }),
            gold(
              page.races && night.settled === false && !row.won
                ? row.tied
                  ? labels.tied
                  : ""
                : outcome(row),
            ),
          ),
        ),
      ),
    );

  const raceRows = (race) =>
    el(
      "div",
      { className: "night-rows" },
      heading(race.title),
      ...race.candidates.map((row) =>
        el(
          "div",
          {
            className: ["night-row", row.won && "won", row.mine && "mine"]
              .filter(Boolean)
              .join(" "),
          },
          person(
            "",
            row,
            "round",
            el("span", { className: "night-name", textContent: row.name }),
          ),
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
          textContent:
            row.winnerParty && row.marginPoints > 0
              ? fill(labels.partyBy, {
                  party: row.winnerParty,
                  number: String(row.marginPoints),
                })
              : (row.winnerParty ?? ""),
        }),
      ),
    );

  const placesTable = (step, names) => {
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
                most > 0 && votes === most ? "number" : "number less",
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
            ...people.map((row) =>
              person(
                "night-guest",
                { id: row.personId, name: row.name, face: row.face },
                "bust-small",
                el("b", { textContent: row.name.split(" ")[0] }),
                gold(row.role ?? ""),
              ),
            ),
          ),
        ]
      : [];

  // The places as they report, with the people here down the side.
  const counting = (at) =>
    el(
      "div",
      { className: "night-cols counting" },
      placesTable(at.step, at.names),
      ...(at.here.length
        ? [
            section(
              "night-with",
              heading(labels.here),
              ...at.here.map((row) =>
                person(
                  "",
                  { id: row.personId, name: row.name, face: row.face },
                  "bust-small",
                  el(
                    "span",
                    { className: "night-count" },
                    el(
                      "b",
                      {},
                      row.name.split(" ")[0],
                      el("span", {
                        className: "night-family",
                        textContent: row.name.slice(
                          row.name.split(" ")[0].length,
                        ),
                      }),
                    ),
                    gold(row.role ?? ""),
                  ),
                ),
              ),
            ),
          ]
        : []),
    );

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
      ...at.races.map((races) => section("", ...races.map(raceRows))),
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
  const dial = !next && night.phone?.contact;
  const talks = !next && !night.phone && night.resultMomentId && night.asker;
  // The rows are only there when the count has them.
  const details =
    page.races && !page.more
      ? page.step.rows.filter(
          (row) => row.label === labels.seats || row.label === labels.yourRace,
        )
      : [];
  const lines = (page.more ? [] : (page.step?.lines ?? []))
    .map((line) => line.text)
    .join(" ");
  return el(
    "div",
    { className: "night-board" },
    el(
      "div",
      { className: "night-head" },
      el("h2", {
        textContent: page.step
          ? night.title
          : page.columns
            ? labels.others
            : labels.nation,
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
    ...(page.step
      ? [
          titleRace(
            page.step.totals.length > MAX_FACES ? page.names : page.step.totals,
          ),
        ]
      : []),
    ...(moving
      ? [counting(page)]
      : page.step
        ? [called(page)]
        : page.columns
          ? [
              el(
                "div",
                { className: "night-cols races" },
                ...page.columns.map((races) =>
                  section("", ...races.map((race) => raceRows(race))),
                ),
              ),
            ]
          : [section("night-states", ...stateRows(page.nation))]),
    section(
      "night-foot",
      ...details.map((row) =>
        el(
          "span",
          { className: "night-result" },
          el("b", { textContent: row.label }),
          gold(row.value),
        ),
      ),
      ...(lines && night.reader
        ? [
            person(
              "night-reader",
              { id: night.reader.personId, ...night.reader },
              "bust-small",
            ),
            el(
              "div",
              { className: "night-said" },
              el(
                "div",
                {},
                el("b", { textContent: night.reader.name }),
                gold(night.reader.calls ? labels.phone : ""),
              ),
              el("p", { textContent: lines }),
            ),
          ]
        : []),
      el(
        "div",
        { className: "night-buttons" },
        ...(failed
          ? [
              el(
                "div",
                { id: "returns-failed", role: "alert" },
                el("p", { textContent: labels.failed }),
                el("p", { className: "dev-only", textContent: failed }),
              ),
            ]
          : []),
        ...(next
          ? [
              button(
                "returns-next",
                page.more
                  ? labels.next
                  : moving
                    ? labels.nextPlace
                    : labels.moreRaces,
                onNext,
                true,
              ),
            ]
          : [
              ...(dial
                ? [button("returns-dial", "☎ " + dial.name, onDial, true)]
                : []),
              button("returns-leave", labels.leave, onLeave, !talks && !dial),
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
    ),
  );
}
