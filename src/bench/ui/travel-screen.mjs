// Travel uses the shared sheet. The tabs are the groups the game offers in this life.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { picture } from "./picture.mjs";
import { face } from "./face.mjs";

const PAGE = 9;
function art(entry) {
  return entry.picture
    ? [picture({ src: entry.picture, className: "travel-art" })]
    : [];
}

export function travelScreen({ entries, labels, nothing, onPerson }) {
  // Nowhere to go: the panel says so and shrinks to fit.
  if (!entries.length)
    return [el("p", { className: "travel-nothing", textContent: nothing })];
  const groups = new Map();
  for (const e of entries) {
    if (!groups.has(e.group)) groups.set(e.group, []);
    groups.get(e.group).push(e);
  }
  const grid = el("div", { className: "travel-grid" });
  const tabs = el("div", { className: "travel-tabs" });
  const detail = el("div", { className: "travel-detail" });
  const preview = el("div", { className: "travel-preview" }, detail);
  const nav = el("div", { className: "travel-nav" }, tabs);
  const screen = el(
    "div",
    { className: "travel-screen" },
    el("div", { className: "travel-left" }, grid, nav),
    preview,
  );
  let group = entries.find((e) => !e.filing)?.group ?? entries[0].group;
  let start = 0,
    request = 0;
  const buttons = new Map();
  const more = makeButton({
    className: "travel-more",
    textContent: labels.morePlaces,
  });
  more.addEventListener("click", () => {
    start = start + PAGE >= groups.get(group).length ? 0 : start + PAGE;
    draw();
  });
  function showPeople(people) {
    const list = el("div", { className: "travel-list" });
    for (const person of people.slice(0, 4)) {
      const card = makeButton(
        { className: "travel-person" },
        ...(person.face ? [face(person.face, { shape: "bust-small" })] : []),
        el("span", { textContent: person.name }),
      );
      card.addEventListener("click", () => onPerson(person.personId));
      list.append(card);
    }
    detail.append(
      el(
        "div",
        { className: "travel-people" },
        el("h3", { textContent: labels.peopleOfInterest }),
        list,
      ),
    );
  }
  async function choose(entry, tile) {
    const mine = ++request;
    for (const other of grid.children)
      other.setAttribute("aria-pressed", String(other === tile));
    preview.replaceChildren(detail);
    detail.replaceChildren(
      el(
        "div",
        { className: "travel-hero" },
        ...art(entry),
        el("h2", { textContent: entry.title }),
      ),
    );
    const info = (await entry.load?.()) ?? {};
    if (mine !== request) return;
    const meta = [];
    if (info.minutes > 0)
      meta.push(
        el("div", {
          className: "travel-time",
          textContent: (info.minutes === 1
            ? labels.minuteAway
            : labels.minutesAway
          ).replace("{n}", info.minutes),
        }),
      );
    if (info.status)
      meta.push(
        el("div", { className: "travel-status", textContent: info.status }),
      );
    if (meta.length)
      detail.append(el("div", { className: "travel-facts" }, ...meta));
    if (info.does?.length) {
      // Each one takes you there, where the game offers it.
      const actions = el(
        "div",
        { className: "travel-does", role: "group" },
        ...info.does.map((textContent) =>
          makeButton({
            className: "travel-do action",
            textContent,
            onclick: entry.go?.onClick,
          }),
        ),
      );
      actions.setAttribute("aria-label", labels.whatICanDo);
      detail.append(actions);
    }
    if (info.people?.length) showPeople(info.people);
    detail.scrollTop = 0;
    if (entry.go) {
      const go = makeButton({
        className: "travel-go action primary",
        textContent: entry.go.label,
      });
      go.dataset.testid = "place-go";
      go.addEventListener("click", entry.go.onClick);
      preview.append(go);
    }
  }
  function draw() {
    for (const [name, button] of buttons)
      button.setAttribute("aria-pressed", String(name === group));
    const rows = groups.get(group);
    more.remove();
    if (rows.length > PAGE) nav.append(more);
    const page = rows.slice(start, start + PAGE);
    const first = page.find((e) => !e.home) ?? page[0];
    grid.replaceChildren();
    for (const entry of page) {
      const tile = makeButton(
        { className: "travel-tile" },
        ...art(entry),
        el("b", { textContent: entry.title }),
      );
      tile.dataset.place = entry.title;
      if (entry.filing) tile.dataset.filing = "true";
      tile.addEventListener("click", () => choose(entry, tile));
      grid.append(tile);
    }
    void choose(first, grid.children[page.indexOf(first)]);
  }
  for (const name of [
    group,
    ...[...groups.keys()].filter((key) => key !== group),
  ]) {
    const tab = makeButton({ textContent: name });
    if (groups.get(name).some((e) => e.filing))
      tab.dataset.filingGroup = "true";
    tab.addEventListener("click", () => {
      group = name;
      start = 0;
      draw();
    });
    buttons.set(name, tab);
    tabs.append(tab);
  }
  draw();
  return [screen];
}
