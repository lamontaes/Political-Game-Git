// The one person card (play-one-person-shows-two-faces): every place a screen
// shows a person by face and name builds it here, from the one face record the
// server gives for that person (scene.ts faceOf), drawn by the one face part
// (face.mjs). Each layout is a mock's arrangement of the same parts; none
// draws a face its own way. Never a mark for how someone feels about you
// (owner, Oct 29: no scale of what someone thinks of you); no letter in a
// circle (owner, Nov 8).
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { face as drawFace } from "./face.mjs";
import { partyClass } from "./map.mjs";
import { stripSection, nameLink } from "./strips.mjs";

/**
 * `person`: { name, face, party?, line?, onOpen?, more? }. `line` is a seat,
 * post or role in words (or a node a screen drew: a post underlined as a Guide
 * term). `more` are nodes under the card (a candidate's stances).
 *
 * Layouts:
 * - `member` (default): a round face, the name and the line under it, a
 *   control that opens their card, the party in its color; `large` is the
 *   executive's card (the mock's Mayor).
 * - `leader`: a bust at the left, the name big beside it, `party · line`
 *   under it, then `note` (the mock's mayor and governor).
 * - `section`: a strip section headed `heading` (the name where none),
 *   holding a bust, then the name and line when a heading is given, then
 *   `more` and `actions` as a row of buttons (Play as).
 * - `day`: the headshot on a calendar row, the name under it when `named`; a child, who
 *   has no face, is the name alone.
 * - `head`: the head over the name, at the top of a column of what they say
 *   (Where I stand, the Money page's donors, with `figure` under the name); a
 *   button when `onOpen` is given. `crop` is the face part's shape ("head"
 *   where none; the donors take the shoulders too).
 * - `relative`: a small bust beside the name and what they are (the person
 *   card's family); a child has the words alone.
 * - `node`: a bust with the name and line under it, or over it when `above`
 *   (the People map); a child has the words alone, and a button when `onOpen`
 *   is given.
 * - `record`: a bust beside the name, the line and `more`, what the records
 *   say of the two of you (Ask for money).
 * - `portrait`: the bust alone, `column` wide, over words the screen sets (Saved games).
 * - `holder`: a small bust with the name and line beside it, a button (the Guide).
 * - `kin`: a small bust over the name and what they are to you, a button (You, My life).
 * - `beside`: a bust beside the name, then `figure` (a number about them) and
 *   the line (the Campaign page); a button when `onOpen` is given.
 */
export function personCard(
  person,
  {
    layout = "member",
    large = false,
    heading,
    note,
    actions = [],
    column,
    figure,
    crop,
    above,
    named = false,
  } = {},
) {
  if (layout === "leader") return leaderCard(person, note);
  if (layout === "portrait")
    return drawFace(person.face, { shape: "bust", column });
  if (layout === "holder") return holderCard(person);
  if (layout === "kin") return kinCard(person);
  if (layout === "section")
    return sectionCard(person, { heading, actions, column });
  if (layout === "day") return dayCard(person, named);
  if (layout === "head") return headCard(person, figure, crop);
  if (layout === "beside") return besideCard(person, figure);
  if (layout === "node") return nodeCard(person, column, above);
  if (layout === "relative") return relativeCard(person);
  if (layout === "record") return recordCard(person, column);
  const card = memberLayout(person, large);
  return person.more
    ? el("div", { className: "candidate" }, card, ...person.more)
    : card;
}

function lineNode(line, className) {
  if (!line) return [];
  return [
    typeof line === "string"
      ? el("span", { className, textContent: line })
      : el("span", { className }, line),
  ];
}

function memberLayout(person, large) {
  const face = drawFace(person.face, { shape: "bust-small" });
  face.classList.add("member-face");
  const card = makeButton(
    {
      className: `member-card ${partyClass(person.party)}${large ? " large" : ""}`,
    },
    face,
    el(
      "span",
      { className: "member-text" },
      el("span", { className: "member-name", textContent: person.name }),
      ...lineNode(person.line, "member-line"),
    ),
  );
  if (person.onOpen) card.addEventListener("click", person.onOpen);
  return card;
}

function leaderCard(person, note) {
  const nameNode = nameLink(person.name, person.onOpen);
  nameNode.className = "leader-name pick";
  return el(
    "div",
    { className: "leader" },
    drawFace(person.face, { shape: "bust", alt: person.name, column: 150 }),
    el(
      "div",
      { className: "leader-text" },
      nameNode,
      el(
        "p",
        { className: "leader-post" },
        ...(person.party
          ? [
              el("span", {
                className: "leader-party",
                textContent: person.party,
              }),
              " · ",
            ]
          : []),
        person.line ?? "",
      ),
      ...(note ? [el("p", { className: "intro", textContent: note })] : []),
    ),
  );
}

function dayCard(person, named) {
  const card = makeButton(
    { className: "day-person" },
    ...(person.face ? [drawFace(person.face, { shape: "bust-small" })] : []),
    ...(named || !person.face
      ? [el("span", { className: "day-person-name", textContent: person.name })]
      : []),
  );
  card.setAttribute("aria-label", person.fullName);
  if (person.onOpen) card.addEventListener("click", person.onOpen);
  return card;
}

function besideCard(person, figure) {
  const picture = drawFace(person.face, { shape: "bust-small" });
  picture.classList.add("campaign-face");
  const words = el(
    "span",
    { className: "campaign-person-words" },
    el("b", { textContent: person.name }),
    ...(figure === undefined
      ? []
      : [el("strong", { textContent: String(figure) })]),
    ...(person.line ? [el("span", { textContent: person.line })] : []),
  );
  if (!person.onOpen)
    return el("div", { className: "campaign-person" }, picture, words);
  const card = makeButton(
    { className: "action campaign-person" },
    picture,
    words,
  );
  card.addEventListener("click", person.onOpen);
  return card;
}

function relativeCard(person) {
  const picture = person.face
    ? [drawFace(person.face, { shape: "bust", alt: person.name, column: 56 })]
    : [];
  const card = makeButton(
    { className: "person-relative" },
    ...picture,
    el(
      "span",
      {},
      el("b", { textContent: person.name }),
      el("i", { textContent: person.line }),
    ),
  );
  card.addEventListener("click", person.onOpen);
  return card;
}

function nodeCard(person, column, above) {
  const picture = person.face
    ? [drawFace(person.face, { shape: "bust", alt: person.name, column })]
    : [];
  const words = [
    el("b", { textContent: person.name }),
    ...(person.line ? [el("i", { textContent: person.line })] : []),
  ];
  const parts = above ? [...words, ...picture] : [...picture, ...words];
  const props = { className: "person-node" };
  if (!person.onOpen) return el("div", props, ...parts);
  const card = makeButton(props, ...parts);
  card.addEventListener("click", person.onOpen);
  return card;
}

function recordCard(person, column) {
  return el(
    "div",
    { className: "person-record" },
    el(
      "div",
      { className: "person-record-face" },
      drawFace(person.face, { shape: "bust", alt: person.name, column }),
    ),
    el(
      "div",
      { className: "person-record-facts" },
      el("h3", { textContent: person.name }),
      el("p", { textContent: person.line }),
      ...(person.more ?? []),
    ),
  );
}

function kinCard(person) {
  const picture = drawFace(person.face, { shape: "bust-small" });
  picture.classList.add("kin-face");
  const card = makeButton(
    { className: "kin" },
    picture,
    el("b", { textContent: person.name }),
    el("i", { textContent: person.line }),
  );
  card.addEventListener("click", person.onOpen);
  return card;
}

function holderCard(person) {
  const picture = drawFace(person.face, { shape: "bust-small" });
  picture.classList.add("guide-face");
  const card = makeButton(
    { className: "guide-holder" },
    picture,
    el(
      "span",
      {},
      el("b", { textContent: person.name }),
      el("i", { textContent: person.line }),
    ),
  );
  card.addEventListener("click", person.onOpen);
  return card;
}

function headCard(person, figure, crop = "head") {
  const parts = [
    drawFace(person.face, { shape: crop }),
    el("b", { textContent: person.name }),
    ...(figure === undefined
      ? []
      : [el("strong", { textContent: String(figure) })]),
  ];
  if (!person.onOpen) return el("div", { className: "head-card" }, ...parts);
  const card = makeButton({ className: "head-card" }, ...parts);
  card.addEventListener("click", person.onOpen);
  return card;
}

function sectionCard(person, { heading, actions, column }) {
  return stripSection(
    1,
    heading ?? person.name,
    drawFace(person.face, { shape: "bust", alt: person.name, column }),
    ...(heading
      ? [
          el("h2", { className: "strip-name", textContent: person.name }),
          ...(person.line
            ? [
                el("p", {
                  className: "strip-role",
                  textContent: person.line,
                }),
              ]
            : []),
        ]
      : []),
    ...(person.more ?? []),
    ...(actions.length ? [buttonRow(...actions)] : []),
  );
}
