import { el } from "./dom.mjs";
import { pickRow } from "./list-row.mjs";
import { tabBar } from "./tab.mjs";
import { ALL } from "./issue-filter.mjs";
import { places } from "./politics-places.mjs";

const box = (className, ...children) => el("div", { className }, ...children);
const title = (textContent) => el("h3", { textContent });
function choices(attr, rows, active, onPick) {
  return tabBar({
    attr,
    active,
    tabs: rows.map(([key, label]) => ({
      key,
      label,
      onSelect: () => onPick(key),
    })),
  });
}
function list(attr, entries, active, select) {
  const out = box("pick-list roster");
  for (const [key, label, aside] of entries) {
    const button = pickRow({ label, aside, className: "roster-row" });
    button.dataset.key = key;
    button.dataset[attr] = key;
    button.setAttribute("aria-pressed", String(active === key));
    button.onclick = () => {
      for (const row of out.querySelectorAll(".roster-row"))
        row.setAttribute("aria-pressed", String(row === button));
      select(key);
    };
    out.append(button);
  }
  return out;
}

function page(kind, content, levels, chosen, labels, change, ...extras) {
  const footer = box(
    "politics-places",
    choices(
      "level",
      [[ALL, labels.issueFilter.all], ...levels],
      chosen,
      change,
    ),
    ...extras,
  );
  return box("politics-page " + kind, content, footer);
}

export { box, title, list, places, page };
