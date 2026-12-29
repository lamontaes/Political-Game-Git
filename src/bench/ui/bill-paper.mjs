// The bill on paper: the document menu type. The designation, the title, the sponsor,
// each section a control in plain words, the floor and vote lines, and beside it the
// estimate for the chosen section (the first one to start). The screen hands it the
// words and each section's estimate lines; nothing here computes.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { makeCard } from "./card.mjs";
import { bold, line, prose } from "./text.mjs";
import { stripSection, typedRow } from "./strips.mjs";
import { tabBar, chooseTab } from "./tab.mjs";
import { signature } from "./signature.mjs";

/**
 * Today's amount beside the new one: two cells, the law in force as it stands
 * and what the bill makes it (the owner, Oct 29: "the bill ... with today's amount beside
 * the new one").
 */
const compareOf = (compare) =>
  compare
    ? el(
        "div",
        { className: "bill-compare" },
        el(
          "span",
          { className: "bill-compare-cell" },
          el("small", { textContent: compare.todayLabel }),
          el("strong", { textContent: compare.today }),
        ),
        el(
          "span",
          { className: "bill-compare-cell new" },
          el("small", { textContent: compare.newLabel }),
          el("strong", { textContent: compare.proposed }),
        ),
      )
    : "";

// The column's strip already carries the label, so the estimate starts at its words.
const estimateOf = (estimate) => [
  ...(estimate.prose ? [prose(estimate.prose)] : []),
  compareOf(estimate.compare),
  ...estimate.lines.filter(Boolean).map((text) => line(text)),
];

// "Section 1." in bold, then its words.
const numbered = (text) => {
  const [, number, words] = /^(Section \d+\.)?\s*([\s\S]*)$/.exec(text);
  return number ? [el("b", { textContent: number }), " ", words] : [words];
};

// The sponsor's own hand (ui/signature.mjs), over their seat.
const sponsorLine = (person, seat) => {
  const node = signature(person, person.name);
  if (seat) node.append(el("small", { textContent: seat }));
  node.classList.add("bill-sponsored");
  node.dataset.noTerms = "";
  return node;
};

/**
 * The paper as the legislation mock draws it (docs/mocks/2026-11-08-legislation/, "Following a
 * bill"): three columns, where it is on the left, the bill typed on the paper in the middle, the
 * estimate and the vote on the right. `paper`: { spoken, title, sponsor, sectionsLabel, whereLabel,
 * billLabel, estimateLabel, sections: [{ text, estimate: { prose, lines } }], lines:
 * [text] (where it is), votes: [{ title, parties, rows: [[label, counts]] }] (each chamber's vote by party),
 * blank: { prose, lines } (the estimate shown when the bill has no sections), extra: [node]
 * (figures under the estimate), where: { steps: [{ name, details, now }] }, views: { clean, compare }
 * (the toggle's names), amendsLabel, and each section's `inserted`, `struck` and `amends` (the
 * citation text) }. An estimate may carry `compare`: { todayLabel, today, newLabel,
 * proposed }.
 */
export function billPaper(paper) {
  // A phase-in is one bill with a step to a section: its estimate lists every step
  // with its day, in order, whichever section is chosen.
  const dated = paper.sections.filter((section) => section.estimate.dated);
  const estimates = (section) =>
    dated.length > 1
      ? dated.map((step, at) =>
          el(
            "div",
            { className: "bill-step" },
            // Only the first step's left box is the law in force today; a later
            // step's is what stands until it takes effect.
            ...estimateOf(
              at && step.estimate.compare
                ? {
                    ...step.estimate,
                    compare: {
                      ...step.estimate.compare,
                      todayLabel: paper.untilLabel,
                    },
                  }
                : step.estimate,
            ),
          ),
        )
      : estimateOf(section.estimate);
  const aside = makeCard(
    "bill-estimate",
    {},
    ...(paper.sections[0]
      ? estimates(paper.sections[0])
      : estimateOf(paper.blank)),
  );
  // The estimate's strip shows only when the records give it something to say: a section with no
  // figure and no step leaves no heading over an empty card.
  // With a figure the law sets today, the box is the current law beside the bill's.
  const current = paper.sections.some((s) => s.estimate.compare);
  const estimateStrip = stripSection(
    4,
    current ? paper.currentLawLabel : paper.estimateLabel,
    aside,
  );
  const fitEstimate = () => {
    estimateStrip.hidden = !aside.childElementCount;
  };
  fitEstimate();
  const showEstimate = (section) => {
    aside.replaceChildren(...estimates(section));
    fitEstimate();
  };
  // The bill as typed: Compare strikes the clause the law in force holds and inserts the bill's;
  // Clean copy shows the bill's alone (the views are the same records, drawn two ways).
  const views = paper.views;
  const changes = el("div", { className: "bill-changes" });
  const drawChanges = (compare) => {
    changes.classList.toggle("compare", compare);
    changes.replaceChildren(
      ...paper.sections.flatMap((section) => {
        if (!section.inserted) return [];
        // The typed clause is the section: clicking it shows its estimate.
        const clause = el(
          "p",
          { className: "bill-clause", tabIndex: 0 },
          ...(compare && section.struck
            ? [el("s", { textContent: section.struck }), " "]
            : []),
          el("u", {}, ...numbered(section.inserted)),
        );
        clause.setAttribute("role", "button");
        clause.addEventListener("click", () => showEstimate(section));
        clause.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          showEstimate(section);
        });
        return [
          clause,
          ...(section.amends
            ? [typedRow(paper.amendsLabel, section.amends)]
            : []),
        ];
      }),
    );
  };
  let viewBar = "";
  if (views) {
    drawChanges(false);
    viewBar = tabBar({
      active: "clean",
      attr: "view",
      tabs: [
        {
          key: "clean",
          label: views.clean,
          onSelect: () => {
            chooseTab(viewBar, "view", "clean");
            drawChanges(false);
          },
        },
        {
          key: "compare",
          label: views.compare,
          onSelect: () => {
            chooseTab(viewBar, "view", "compare");
            drawChanges(true);
          },
        },
      ],
    });
  }
  const listed = paper.sections.filter(
    (section) => !views || !section.inserted,
  );
  const typed = el(
    "div",
    { className: "bill-doc ink" },
    ...(viewBar ? [viewBar] : []),
    prose(paper.title),
    // A field and a name, not prose: the glossary does not underline the label (CTO, Nov 24:
    // "Sponsor is underlined like a link").

    ...(views ? [changes] : []),
    // A section the paper has typed above is not listed again; one with no
    // typed clause is listed here, so every section can be clicked once.
    ...(listed.length ? [bold(paper.sectionsLabel)] : []),
    ...listed.map((section) => {
      const open = makeButton({ className: "action bill-section" });
      open.append(...numbered(section.text));
      open.addEventListener("click", () => showEstimate(section));
      return open;
    }),
  );
  typed.append(sponsorLine(paper.signer, paper.sponsorSeat));
  // The names each way, the desk and the cosponsors open under the bill. A part
  // the player has to act in stays on the page.
  const acts = (node) => node.querySelector("button.action:not(.small)");
  const quiet = paper.rollCalled
    ? (paper.stage ?? []).filter((node) => !acts(node))
    : [];
  if (quiet.length) {
    const rolls = el("div", { className: "bill-rolls" }, ...quiet);
    rolls.hidden = true;
    const open = makeButton({
      className: "action",
      textContent: paper.rollsLabel,
    });
    open.setAttribute("aria-expanded", "false");
    open.addEventListener("click", () => {
      rolls.hidden = !rolls.hidden;
      open.setAttribute("aria-expanded", String(!rolls.hidden));
    });
    typed.append(open, rolls);
  }
  const where = [
    ...(paper.where?.steps ?? []).map((step) =>
      el(
        "div",
        {
          className: `bill-step-at${step.now ? " now" : ""}${step.ahead ? " ahead" : ""}`,
        },
        el("b", { textContent: step.name }),
        ...step.details.map((text) => el("span", { textContent: text })),
      ),
    ),
    ...paper.lines.filter(Boolean).map((text) => line(text)),
  ];
  // Each chamber's vote, by party.
  // Names and offices, not prose: no glossary underline on a step.
  for (const node of where) node.dataset.noTerms = "";
  const votes = (paper.votes ?? []).map((vote) => {
    const table = el("div", { className: "bill-votes" });
    table.style.setProperty("--parties", vote.parties.length);
    if (vote.rows.length)
      table.append(
        el("span"),
        ...vote.parties.map((party) => el("b", { textContent: party })),
      );
    for (const [label, counts] of vote.rows)
      table.append(
        el("span", { textContent: label }),
        ...counts.map((count) => el("strong", { textContent: count })),
      );
    return stripSection(2, vote.title, table);
  });
  return el(
    "div",
    { className: "strip-screen strip-board strips ol-g bill-board" },
    // The body's room under the bill's number and the body's name, when the body has a room picture.
    ...(paper.band?.picture
      ? [
          el(
            "header",
            { className: "bill-band" },
            el("img", { src: paper.band.picture, alt: "" }),
            el("h2", { textContent: paper.band.title }),
          ),
        ]
      : []),
    el(
      "div",
      { className: "board-cols" },
      el(
        "div",
        { className: "mx3col" },
        stripSection(1, paper.whereLabel, ...where),
        estimateStrip,
        // Where the bill stands and what the player may do about it (the
        // committee, the floor, staff, their vote), under where it is.
        ...(paper.stage ?? []).filter((node) => !quiet.includes(node)),
      ),
      el(
        "div",
        { className: "mx3col" },
        stripSection(3, paper.billLabel, typed),
      ),
      el(
        "div",
        { className: "mx3col" },
        ...votes,
        ...(paper.voted?.length
          ? [stripSection(2, paper.votedLabel, ...paper.voted)]
          : []),
        ...(paper.people?.length
          ? [stripSection(2, paper.peopleLabel, ...paper.people)]
          : []),
        ...(paper.extra ?? []),
      ),
    ),
  );
}
