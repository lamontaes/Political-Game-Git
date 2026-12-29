// The Campaign page's row (the approved Dec 28 drawing): its name in a darker block at the left.
import { el } from "./dom.mjs";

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

/** The last row: its name over the first panel, and a second panel beside it. */
export function nextRow(title, first, second) {
  return el(
    "section",
    { className: "campaign-row campaign-next" },
    el(
      "header",
      { className: "campaign-row-name" },
      el("h3", { textContent: title }),
    ),
    el("div", { className: "campaign-row-body" }, first),
    second,
  );
}
