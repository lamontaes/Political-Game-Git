// Options (the approved drawing): two panels of one-line settings, each its name at the left and
// its choice at the right, lit toggles and never checkboxes, then a row of buttons. From the
// title there is no life, so nothing about a life is on it.
import { el } from "./dom.mjs";

/**
 * `panels`: [{ title?, rows: [{ label, control }] }] in reading order, two to a row.
 * `buttons`: the buttons at the left of the foot; `done` sits at its right.
 */
export function optionsScreen({ panels, buttons = [], done }) {
  return [
    el(
      "div",
      { className: "options-page" },
      ...panels.map(({ title, rows }) =>
        el(
          "section",
          { className: "options-panel" },
          ...(title ? [el("h3", { textContent: title })] : []),
          ...rows.map(({ label, control }) =>
            el(
              "div",
              { className: "options-row" },
              el("span", { textContent: label }),
              control,
            ),
          ),
        ),
      ),
      el(
        "div",
        { className: "options-foot" },
        ...buttons,
        el("span", { className: "options-gap" }),
        done,
      ),
    ),
  ];
}
