// The President's morning folder: paper pages in an open folder, and the one
// picked up close with its buttons.
import { makeButton } from "./button.mjs";
import { el } from "./dom.mjs";
import { personCard } from "./person-card.mjs";

const fill = (words, values) =>
  words.replace(/\{(\w+)\}/g, (_, key) => values[key]);

const percent = (n) => `${n.toFixed(1)}%`;

const rows = (list) =>
  el(
    "dl",
    { className: "folder-rows" },
    ...list
      .filter(([, value]) => value !== null)
      .flatMap(([name, value]) => [
        el("dt", { textContent: name }),
        el("dd", { textContent: value }),
      ]),
  );

const faceFor = (person) =>
  person.face
    ? personCard(person, { layout: "portrait", column: 110 })
    : el("span", {});

const button = (label, onClick) => {
  const node = makeButton({ className: "folder-act", textContent: label });
  node.addEventListener("click", onClick);
  return node;
};

function summary(page, labels) {
  if (page.kind === "figure")
    return [
      el("h3", { textContent: labels.outOfWork }),
      el("p", { className: "folder-big", textContent: percent(page.now) }),
      rows([
        [
          labels.lastMonth,
          page.lastMonth === null ? null : percent(page.lastMonth),
        ],
        [labels.yearAgo, page.yearAgo === null ? null : percent(page.yearAgo)],
      ]),
    ];
  if (page.kind === "post")
    return [
      el("h3", { textContent: page.title }),
      el("p", { textContent: labels.nobody }),
      el("div", { className: "folder-faces" }, ...page.names.map(faceFor)),
      rows([
        [labels.names, String(page.names.length)],
        [labels.whoVotes, labels.senate],
      ]),
    ];
  return [
    el("h3", { textContent: page.title }),
    el("p", {
      className: "folder-big",
      textContent:
        page.daysLeft === null
          ? ""
          : fill(labels.daysLeft, { n: page.daysLeft }),
    }),
    rows([
      [labels.toDo, labels.signOrVeto],
      ...page.houses.map((h) => [
        h.chamber.endsWith("Senate") ? labels.senate : labels.house,
        fill(labels.tally, { yes: h.yes, no: h.no }),
      ]),
    ]),
  ];
}

function openPage(page, { labels, desk, choosing, on }) {
  if (page.kind === "post")
    return [
      el("h3", { textContent: page.title }),
      el(
        "div",
        { className: "folder-names" },
        ...page.names.map((person) =>
          el(
            "div",
            { className: "folder-name" },
            faceFor(person),
            el(
              "p",
              { className: "folder-senate" },
              ...(person.senate
                ? [
                    el("span", { textContent: labels.senate }),
                    el("b", {
                      textContent: fill(labels.yesNo, person.senate),
                    }),
                  ]
                : []),
            ),
            el("b", { textContent: person.name }),
            el("span", { textContent: person.work ?? "" }),
            button(labels.nominate, () => on.nominate(page.post, person.id)),
          ),
        ),
      ),
    ];
  const acts = choosing
    ? [
        el("p", { textContent: desk.vetoWhy }),
        ...page.vetoReasons.map((reason) =>
          button(desk.reasons[reason], () => on.veto(page.billId, reason)),
        ),
        button(desk.back, on.stopVeto),
      ]
    : [
        button(desk.sign, (event) =>
          on.sign(page.billId, event.currentTarget.parentElement),
        ),
        button(desk.veto, on.startVeto),
      ];
  return [
    ...summary(page, labels),
    el("div", { className: "folder-acts" }, ...acts),
  ];
}

export function folderScreen({
  pages,
  open,
  labels,
  desk,
  choosing,
  when,
  on,
}) {
  const close = makeButton({
    className: "folder-close",
    textContent: "×",
  });
  close.setAttribute("aria-label", labels.close);
  close.addEventListener("click", on.close);
  const sheets =
    open === null
      ? pages.map((page, i) => {
          const sheet = el(
            "article",
            { className: "folder-page" },
            ...summary(page, labels),
          );
          if (page.kind === "figure") return sheet;
          sheet.classList.add("pick");
          sheet.tabIndex = 0;
          sheet.setAttribute("role", "button");
          sheet.addEventListener("click", () => on.open(i));
          sheet.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            on.open(i);
          });
          return sheet;
        })
      : [
          el(
            "article",
            { className: "folder-page wide" },
            ...openPage(pages[open], { labels, desk, choosing, on }),
          ),
        ];
  const cover = el("div", { className: "folder-cover" }, close, ...sheets);
  cover.style.setProperty("--pages", sheets.length);
  cover.classList.toggle("opened", open !== null);
  return el(
    "div",
    { className: "folder-desk" },
    el(
      "div",
      { className: "folder-plate panel" },
      el("b", { textContent: labels.place }),
      el("span", { textContent: when }),
    ),
    cover,
  );
}
