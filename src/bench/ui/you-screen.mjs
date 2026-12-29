// You and My life (the approved drawings): who the player is, and their life in the records it
// left. Every name, post and row comes from the game; nothing here words a sentence about them.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { personCard } from "./person-card.mjs";
import { dotRows, perkList } from "./strips.mjs";

const part = (heading, ...body) =>
  el(
    "section",
    { className: "sec" },
    el("h3", { className: "sechead", textContent: heading }),
    el("div", { className: "secbody" }, ...body),
  );

/** Written prose as paragraphs; nothing where the game holds none. */
const prose = (text) =>
  text ? text.split("\n\n").map((line) => el("p", { textContent: line })) : [];

/** The life's records, the year first; dev mode's rows open their record. */
const yearRows = (lines, onOpen) =>
  lines.map((line) => {
    const row = el(
      "div",
      { className: "life-row" },
      el("b", { textContent: line.year }),
      el("span", { textContent: line.text }),
    );
    row.dataset.record = line.recordId;
    if (!onOpen) return row;
    row.classList.add("pick");
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.addEventListener("click", () => onOpen(line.recordId));
    row.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onOpen(line.recordId);
    });
    return row;
  });

const cast = (people) =>
  el(
    "div",
    { className: "you-cast" },
    ...people.map((person) => personCard(person, { layout: "kin" })),
  );

/**
 * Who I am. `person`: { name, face, role, born }; `facts` are { label, value } rows; `view` the
 * words for where they stand, if they do; `traits` { name, strength }; `people` the household.
 * `profile` is the written short profile, a string or null.
 */
export function whoScreen({
  person,
  profile,
  facts,
  view,
  traits,
  people,
  labels,
}) {
  return [
    el(
      "div",
      { className: "you-page" },
      el(
        "section",
        { className: "you-person" },
        ...(person.face
          ? [
              personCard(
                { face: person.face },
                { layout: "portrait", column: 330 },
              ),
            ]
          : []),
        el("h2", { textContent: person.name }),
        ...(person.role
          ? [el("p", { className: "you-role", textContent: person.role })]
          : []),
        el("p", { className: "you-born", textContent: person.born }),
      ),
      el(
        "div",
        { className: "you-column" },
        part(labels.whoIAm, ...prose(profile), dotRows(facts)),
        ...(view ? [part(labels.views, el("p", { textContent: view }))] : []),
        ...(traits.length ? [part(labels.whatImLike, perkList(traits))] : []),
      ),
      el(
        "div",
        { className: "you-column" },
        ...(people.length ? [part(labels.myPeople, cast(people))] : []),
      ),
    ),
  ];
}

/**
 * My life: the stretches of a life at the left, the chosen one's records beside them.
 * `stretches`: [{ key, label, lines }]; `people` the household, shown under All of it and Family;
 * `opening` is the Journal's written opening, shown over All of it; `picture` the room's painting. `onOpen` is dev mode's row trace, drawn by `trace`.
 */
export function lifeScreen({
  stretches,
  chosen,
  opening,
  people,
  picture,
  empty,
  onPick,
  onOpen,
  trace,
  foot,
}) {
  const current = stretches.find((s) => s.key === chosen) ?? stretches[0];
  const head = el(
    "header",
    { className: "life-head" },
    el("h2", { textContent: current.label }),
  );
  if (picture) head.style.setProperty("--room", `url("${picture}")`);
  else head.classList.add("bare");
  return [
    el(
      "div",
      { className: "life-page" },
      el(
        "nav",
        { className: "life-stretches" },
        ...stretches.map((s) =>
          makeButton({
            className: s === current ? "action on" : "action",
            textContent: s.label,
            onclick: () => onPick(s.key),
          }),
        ),
      ),
      el(
        "article",
        { className: "life-story" },
        head,
        ...(opening && current.key === "all"
          ? [el("div", { className: "life-opening" }, ...prose(opening))]
          : []),
        current.lines.length
          ? el(
              "div",
              { className: "life-rows" },
              ...yearRows(current.lines, onOpen),
            )
          : el("p", { className: "life-empty", textContent: empty }),
        ...(trace ? [trace] : []),
        ...(people.length && ["all", "family"].includes(current.key)
          ? [cast(people)]
          : []),
        ...(foot ? [el("div", { className: "life-foot" }, foot)] : []),
      ),
    ),
  ];
}
