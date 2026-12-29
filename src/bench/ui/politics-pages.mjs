import { el } from "./dom.mjs";
import { pickRow } from "./list-row.mjs";
import { tabBar } from "./tab.mjs";
import { ALL } from "./issue-filter.mjs";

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

// Both pages use the same places, in order from the player's home out.
function places(gov, bodies, levels) {
  const names = new Map(
    gov.law.flatMap((law) =>
      law.levels
        .filter((l) => l.government)
        .map((l) => [l.level, l.government]),
    ),
  );
  for (const body of bodies) {
    if (body.level === "federal" || body.level === "state") continue;
    if (body.government) names.set(body.level, body.government);
  }
  for (const seat of gov.seats)
    if (!names.has(seat.level) && seat.government)
      names.set(seat.level, seat.government);
  const rank = (k) =>
    k === "federal" ? 3 : k === "state" ? 2 : k === "county" ? 1 : 0;
  return [...names]
    .filter(([k]) => levels.includes(k))
    .sort(([a], [b]) => rank(a) - rank(b));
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
