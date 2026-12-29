// The Guide (the approved drawing): the chosen group's words down the left, the chosen word's
// entry beside them over the town's meeting room, who holds it here and the words tied to it
// under that, and the groups along the foot. The words, their groups and what they mean are the
// glossary's records; the screen hands them in.
import { el } from "./dom.mjs";
import { face as drawFace } from "./face.mjs";
import { makeButton } from "./button.mjs";
import { searchBox } from "./fields.mjs";

/**
 * `terms`: [{ key, term, short, explanation, contextNote, related: [name], group, place }];
 * `chosen` the key open; `room` a picture or null; `holder(term)` -> { name, face, line, onOpen }
 * or null; `learned(key)`; `onChoose(key)`; `onSearch(text) -> terms`; `onLearned(key)`.
 */
export function guideScreen({
  terms,
  labels,
  query,
  chosen,
  room,
  place,
  holder,
  learned,
  onChoose,
  onSearch,
  onLearned,
}) {
  const groups = Object.keys(labels.groups);
  const byGroup = (key) =>
    terms.filter((t) => t.group === key).sort((a, b) => a.place - b.place);
  let open = terms.find((t) => t.key === chosen) ?? byGroup(groups[0])[0];
  let found = null;
  const list = el("div", { className: "guide-list" });
  const entry = el("section", { className: "guide-entry" });
  const under = el("div", { className: "guide-under" });
  const foot = el("div", { className: "guide-groups" });
  const press = (text, className, onClick) => {
    const b = makeButton({ textContent: text, className });
    b.addEventListener("click", onClick);
    return b;
  };
  const choose = (term) => {
    open = term;
    onChoose(term.key);
    draw();
  };
  const draw = () => {
    const shown = found ?? byGroup(open.group);
    list.style.setProperty("--rows", String(Math.max(13, shown.length)));
    list.replaceChildren(
      ...(shown.length
        ? shown.map((t) =>
            press(
              t.term,
              t.key === open.key ? "guide-word on" : "guide-word",
              () => choose(t),
            ),
          )
        : [el("p", { className: "guide-none", textContent: labels.none })]),
    );
    entry.style.setProperty("--room", room ? `url("${room}")` : "none");
    entry.replaceChildren(
      el("h2", { textContent: open.term }),
      el("p", { className: "guide-short", textContent: open.short }),
      el("p", { textContent: open.explanation }),
      ...(open.contextNote ? [el("p", { textContent: open.contextNote })] : []),
    );
    const here = holder(open.term);
    const tied = open.related
      .map((name) =>
        terms.find((t) => t.term.toLowerCase() === name.toLowerCase()),
      )
      .filter(Boolean);
    const got = press(labels.gotIt, "guide-got", () => {
      onLearned(open.key);
      draw();
    });
    under.dataset.boxes = here ? "2" : "1";
    under.replaceChildren(
      ...(here
        ? [
            el(
              "section",
              { className: "guide-here" },
              el("h3", {
                textContent: labels.inPlace.replace("{place}", place),
              }),
              (() => {
                const b = press("", "guide-holder", here.onOpen);
                const picture = drawFace(here.face, { shape: "bust-small" });
                picture.classList.add("guide-face");
                b.append(
                  picture,
                  el(
                    "span",
                    {},
                    el("b", { textContent: here.name }),
                    el("i", { textContent: here.line }),
                  ),
                );
                return b;
              })(),
            ),
          ]
        : []),
      el(
        "section",
        { className: "guide-also" },
        ...(tied.length
          ? [
              el("h3", { textContent: labels.seeAlso }),
              ...tied.map((t) =>
                press(t.term, "guide-tied", () => {
                  found = null;
                  choose(t);
                }),
              ),
            ]
          : []),
        ...(learned(open.key) ? [] : [got]),
      ),
    );
    foot.replaceChildren(
      ...groups.map((key) =>
        press(
          labels.groups[key],
          !found && key === open.group ? "guide-group on" : "guide-group",
          () => {
            found = null;
            choose(byGroup(key)[0]);
          },
        ),
      ),
    );
  };
  // Not on the drawing, and kept: the search, at the right of the groups.
  const find = async (text) => {
    const rows = await onSearch(text);
    if (!rows) return;
    found = text.trim() ? rows : null;
    if (found?.length && !found.some((t) => t.key === open.key))
      return choose(found[0]);
    draw();
  };
  const search = searchBox({
    value: query,
    placeholder: labels.search,
    onInput: find,
  });
  search.setAttribute("aria-label", labels.search);
  draw();
  if (query.trim()) void find(query);
  return [
    el(
      "div",
      { className: "guide-page" },
      list,
      entry,
      under,
      el("div", { className: "guide-foot" }, foot, search),
    ),
  ];
}
