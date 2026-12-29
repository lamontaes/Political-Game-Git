// Patch notes (the approved drawing): the builds listed at the left, newest first; the chosen
// build's changes in one list that scrolls, two to a line under each heading; and under the list
// one button per heading that jumps to it. No arrows, one scroll bar.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";

/** `builds`: [{ name, when, groups: [{ heading, notes: [text] }] }], newest first. */
export function patchNotesScreen({ builds }) {
  const list = el("div", { className: "notes-body" });
  const jumps = el("div", { className: "notes-jumps" });
  const names = builds.map((build, at) => {
    const node = makeButton(
      { className: "notes-build", onclick: () => show(at) },
      el("b", { textContent: build.name }),
      el("span", { textContent: build.when }),
    );
    node.dataset.testid = "notes-build";
    return node;
  });
  function show(at) {
    names.forEach((node, i) => node.classList.toggle("on", i === at));
    const heads = [];
    list.replaceChildren(
      ...builds[at].groups.flatMap((group) => {
        const head = el("h4", { textContent: group.heading });
        heads.push(head);
        return [
          head,
          el(
            "div",
            { className: "notes-pair" },
            ...group.notes.map((note) => el("p", { textContent: note })),
          ),
        ];
      }),
    );
    list.scrollTop = 0;
    jumps.replaceChildren(
      ...builds[at].groups.map((group, i) => {
        const node = makeButton({
          className: "notes-jump",
          textContent: `${group.heading} ${group.notes.length}`,
          onclick: () => {
            list.scrollTop = heads[i].offsetTop - heads[0].offsetTop;
            mark(i);
          },
        });
        node.dataset.testid = "notes-jump";
        return node;
      }),
    );
    mark(0);
  }
  const mark = (at) =>
    [...jumps.children].forEach((node, i) =>
      node.classList.toggle("on", i === at),
    );
  show(0);
  return [
    el(
      "div",
      { className: "notes-page" },
      el("nav", { className: "notes-builds" }, ...names),
      el("div", { className: "notes-main" }, list, jumps),
    ),
  ];
}
