/* global window */
// Find a job (the approved drawing): the openings in a list at the left, the
// chosen one beside it under its workplace's picture, and the filters under
// both. It only lays out what the openings view and the screen's words hand it.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { factRow, noteLine } from "./list-row.mjs";
import { personCard } from "./person-card.mjs";
import { rosterScreen } from "./roster-screen.mjs";

// One press at a time: while it posts and the page redraws, a second click
// does nothing, so nobody applies or answers twice.
let posting = false;
const once = (onclick) => async () => {
  if (posting) return;
  posting = true;
  try {
    await onclick();
  } finally {
    posting = false;
  }
};

const action = ({ text, testid, onclick, reason, main }) => {
  const button = makeButton({
    className: main ? "action primary" : "action",
    textContent: text,
    onclick: once(onclick),
    reason,
  });
  button.disabled = Boolean(reason);
  button.dataset.testid = testid;
  return button;
};

/**
 * `jobs`: [{ key, title, employer, pay, filter, picture, rows: [{ label, value }],
 * owner: person or null, actions: [{ text, testid, onclick, reason, main }] }];
 * `chosen` the key to open on. `current`: { row: { label, value }, leave: action or
 * null }. `filters`: [{ key, label }], the first showing everything.
 */
export function jobsScreen({ title, jobs, chosen, current, filters, labels }) {
  const holder = el("div", { className: "find-job" });
  const currentNodes = () => [
    factRow(current.row.label, current.row.value),
    ...(current.leave ? [buttonRow(action(current.leave))] : []),
  ];
  const page = (job) => [
    el(
      "div",
      { className: "find-job-head" },
      ...(job.picture ? [el("img", { src: job.picture, alt: "" })] : []),
      el(
        "div",
        { className: "find-job-head-words" },
        el("h3", { textContent: job.title }),
        ...(job.employer ? [el("span", { textContent: job.employer })] : []),
      ),
    ),
    el(
      "div",
      { className: "find-job-facts" },
      ...job.rows.map((row) => factRow(row.label, row.value)),
      factRow(current.row.label, current.row.value),
    ),
    ...(job.owner
      ? [
          el("h3", { textContent: labels.supervisor }),
          personCard(job.owner, { layout: "beside" }),
        ]
      : []),
    el(
      "div",
      { className: "find-job-actions" },
      ...[...(current.leave ? [current.leave] : []), ...job.actions].map(
        action,
      ),
    ),
  ];
  const draw = (filter) => {
    const shown = jobs.filter(
      (job) => filter === filters[0].key || job.filter === filter,
    );
    const list = shown.length
      ? rosterScreen({
          title,
          headed: false,
          wholeRows: true,
          // The drawing's rows; closer ones where the window is low.
          rowHeight: window.innerHeight > 800 ? 70 : 62,
          maxRows: 9,
          chosenKey: chosen,
          groups: [
            {
              entries: shown.map((job) => ({
                key: job.key,
                label: job.title,
                note: job.employer,
                aside: job.pay,
              })),
            },
          ],
          render: (entry) => page(shown.find((job) => job.key === entry.key)),
        })
      : [noteLine(labels.noOpenings), ...currentNodes()];
    const chips = filters.map((chip) => {
      const button = makeButton({
        className: "action",
        textContent: chip.label,
        onclick: () => draw(chip.key),
      });
      button.setAttribute("aria-pressed", String(chip.key === filter));
      button.dataset.testid = `jobs-filter-${chip.key}`;
      return button;
    });
    holder.replaceChildren(
      ...list,
      ...(filters.length > 1
        ? [el("div", { className: "find-job-filters" }, ...chips)]
        : []),
    );
  };
  draw(filters[0].key);
  return [holder];
}
