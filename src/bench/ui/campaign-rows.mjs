// The Campaign page's parts (the approved Dec 28 drawing): a row with its name in a darker
// block at the left, and a person with their face, name and what they are to the campaign.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";

/** One row: `title` over `note` in the name block, `nodes` beside it. A `testid` names the note. */
export function campaignRow(title, note, ...nodes) {
  return el(
    "section",
    { className: "campaign-row" },
    el(
      "header",
      { className: "campaign-row-name" },
      el("h3", { textContent: title }),
      ...(note
        ? [el("span", { textContent: note, className: "campaign-note" })]
        : []),
    ),
    el("div", { className: "campaign-row-body" }, ...nodes),
  );
}

/** A face beside a name, with the number who named them after a poll, or what they are to the campaign. */
export function campaignPerson({ face, name, detail, figure, onclick }) {
  const picture = drawFace(face, { shape: "bust-small" });
  picture.classList.add("campaign-face");
  const words = el(
    "span",
    { className: "campaign-person-words" },
    el("b", { textContent: name }),
    ...(figure === undefined
      ? []
      : [el("strong", { textContent: String(figure) })]),
    ...(detail ? [el("span", { textContent: detail })] : []),
  );
  return onclick
    ? makeButton(
        { className: "action campaign-person", onclick },
        picture,
        words,
      )
    : el("div", { className: "campaign-person" }, picture, words);
}
