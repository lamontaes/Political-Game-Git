import { el } from "./dom.mjs";
import { pickRow } from "./list-row.mjs";
import { tabBar, chooseTab } from "./tab.mjs";
import { ALL, filterLaws, levelChoices } from "./issue-filter.mjs";
import { recordStand } from "./where-i-stand-screen.mjs";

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

const artwork = {
  fiscal: "bank-lobby",
  "housing-land-use": "apartment-starter-living",
  "labor-workforce": "factory-floor",
  "labor-commerce": "factory-exterior",
  "health-human-services": "hospital-lobby",
  education: "school-exterior",
  "justice-public-safety": "county-courthouse",
  "environment-energy": "park",
  "business-commerce": "downtown-sidewalk",
  "agriculture-natural-resources": "farm-field",
  "technology-privacy": "public-library",
  "transportation-infrastructure": "train-platform",
  "civil-family-community": "apartment-kitchen",
  "government-operations": "city-hall-exterior",
};

function stance(race, law, controls, post) {
  const id = race.filing.id;
  const w = controls.politics.board;
  const position = () =>
    String(
      race.campaign.platform.find((s) => s.question === law.series)?.position ??
        0,
    );
  const bar = choices(
    "position",
    [
      ["1", w.for],
      ["-1", w.against],
      ["0", w.unset],
    ],
    position(),
    async (key) => {
      if (key === position()) return;
      const buttons = bar.querySelectorAll("button");
      for (const button of buttons) button.disabled = true;
      try {
        const saved = await recordStand(post, id, law.series, Number(key));
        race.campaign.platform = saved.platform;
        chooseTab(bar, "position", position());
      } finally {
        for (const button of buttons) button.disabled = false;
      }
    },
  );
  return box("issue-stance", title(controls.whereIStand.title), bar);
}

export function issuesPage({
  gov,
  controls,
  bodies,
  races,
  post,
  state,
  groupOf,
  policyLabel,
  valueText,
  lawPage,
}) {
  const labels = controls.politics,
    fw = labels.issueFilter;
  const levels = places(gov, bodies, levelChoices(gov.law));
  const nameOf = (law) =>
    law.said
      ? law.said[0].toUpperCase() + law.said.slice(1)
      : policyLabel(law.series);
  if (!levels.some(([key]) => state.level === key)) state.level = ALL;
  const content = box("issues-subjects");
  const force = choices(
    "force",
    [
      [ALL, fw.all],
      ["in", fw.inForce],
      ["not", fw.notInForce],
    ],
    state.force,
    (key) => {
      state.force = key;
      chooseTab(force, "force", key);
      draw();
    },
  );
  const screen = page(
    "issues-screen",
    content,
    levels,
    state.level,
    labels,
    (key) => {
      state.level = key;
      chooseTab(screen, "level", key);
      draw();
    },
    force,
  );
  function draw() {
    const laws = filterLaws(gov.law, { ...state, subject: ALL }, groupOf);
    const groups = [...new Set(laws.map((l) => groupOf(l.series)))];
    const order = Object.keys(labels.issueGroups);
    groups.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (!groups.length) {
      content.replaceChildren(box("record-empty", fw.none));
      return;
    }
    if (!groups.includes(state.subject)) state.subject = groups[0];
    const main = box("issues-laws");
    const subject = list(
      "subject",
      groups.map((k) => [k, labels.issueGroups[k]]),
      state.subject,
      (key) => {
        state.subject = key;
        showLaws();
      },
    );
    content.replaceChildren(subject, main);
    function showLaws() {
      const rows = laws
        .filter((l) => groupOf(l.series) === state.subject)
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      if (!rows.some((l) => l.series === state.series))
        state.series = rows[0].series;
      const right = box("issue-detail");
      const menu = list(
        "series",
        rows.map((l) => [l.series, nameOf(l), valueText(l, state.level)]),
        state.series,
        (key) => {
          state.series = key;
          showLaw();
        },
      );
      const art = artwork[state.subject] ?? "city-hall-exterior";
      const picture = () =>
        el("img", { src: "/art/backdrops/" + art + "__midday.jpg", alt: "" });
      main.replaceChildren(menu, right);
      if (rows.length <= 5) {
        menu.prepend(picture());
        right.classList.add("compact-art");
      }
      function showLaw() {
        const law = rows.find((l) => l.series === state.series);
        const hero = box(
          "issue-hero",
          ...(rows.length > 5
            ? [picture()]
            : [
                el("img", {
                  src: "/art/backdrops/county-courthouse__midday.jpg",
                  alt: "",
                }),
              ]),
          title(nameOf(law)),
        );
        const detail = box("issue-record");
        right.replaceChildren(hero, detail);
        // Only a uniquely identified, eligible filing can speak for the player.
        const eligible = races.filter((r) =>
          r.stands.some((s) => s.question === law.series),
        );
        if (eligible.length === 1)
          right.append(stance(eligible[0], law, controls, post));
        // A late response can only fill its own selection, even after switching subjects.
        lawPage(law).then((nodes) => detail.replaceChildren(...nodes));
      }
      showLaw();
    }
    showLaws();
  }
  draw();
  return screen;
}

export { box, title, list, places, page };
