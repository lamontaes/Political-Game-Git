/* global queueMicrotask, getComputedStyle */
// The ballot at the polls (owner, Oct 26: "Why can't you click these people"; drawn Dec 23): each
// race with how many names it takes and an oval beside each name; at the right the person the
// voter points at, with where they stand and what is between the two. Marks change nothing until
// the voter casts the ballot, and a race left alone stays blank.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";
import { sharedSaid } from "./strips.mjs";
import { capitalized } from "../../english/plain-words.mjs";

/** More races than this go side by side. */
const ONE_COLUMN = 3;

/**
 * `heading`: where and when. `contests`: [{ id, title, ticketTitle?, seats, seatsSaid, marked,
 * candidates: [{ personId, name, party, me, stands: [{ question, said, position }], backsMeFor,
 * iBack, runningMate? }] }]; a governor's race that carries the office the law elects on its
 * ticket is one block, one mark for both. `labels`: controls `polling`, with `me`, `for`,
 * `against`, `betweenUs` and `sharedWords`. `topic(question)` names a stand the bank has no words
 * for. `view` is kept by the caller across redraws: the page of races, the person pointed at and
 * their card, and why the last press failed, if it did.
 * `onMark(contestId, candidateId)`; `know(personId) -> knownCard`; `onCast()`; `onLeave()`.
 * A race for several seats takes no more names once every place has one, and says why.
 */
export function ballotPaper({
  heading,
  contests,
  labels,
  topic,
  view,
  onMark,
  know,
  onCast,
  onLeave,
}) {
  // The card stays up across redraws, so a mark never blinks the face beside it.
  const side = (view.side ??= el("div", { className: "ballot-know" }));
  const titleOf = (contest) =>
    contest.ticketTitle
      ? labels.ticket
          .replace("{name}", contest.title)
          .replace("{mate}", contest.ticketTitle)
      : contest.title;

  const point = async (contest, c) => {
    view.person = c.personId;
    for (const node of paper.querySelectorAll(".ballot-choice"))
      node.classList.toggle("shown", node.dataset.person === c.personId);
    if (side.dataset.person === c.personId) return;
    const people = [
      { id: c.personId, office: contest.title },
      ...(c.runningMate
        ? [{ id: c.runningMate.personId, office: contest.ticketTitle }]
        : []),
    ];
    const known = await Promise.all(people.map((row) => know(row.id)));
    // Another name was pointed at while this one was being read.
    if (view.person !== c.personId) return;
    const [first] = known;
    const group = (title, lines) =>
      lines.length
        ? [
            el("h3", { textContent: title }),
            ...lines.map((textContent) => el("p", { textContent })),
          ]
        : [];
    side.dataset.person = c.personId;
    side.replaceChildren(
      ...known.flatMap((k, at) =>
        k
          ? [
              el(
                "div",
                { className: "ballot-person" },
                drawFace(k.face, { shape: "bust-small" }),
                el(
                  "div",
                  {},
                  el("b", { textContent: k.name }),
                  el("span", { textContent: people[at].office }),
                ),
              ),
            ]
          : [],
      ),
      ...group(
        first?.pronouns
          ? labels.stands.replace("{lower}", first.pronouns.lower)
          : labels.standsThey,
        c.stands.map(
          (stand) =>
            `${stand.position > 0 ? labels.for : labels.against} ${stand.said ?? topic(stand.question)}`,
        ),
      ),
      ...group(
        labels.betweenUs,
        c.me
          ? []
          : [
              ...(first?.relation ? [capitalized(first.relation)] : []),
              ...sharedSaid(first?.shared, labels.sharedWords),
              ...(c.backsMeFor
                ? [labels.backsMe.replace("{title}", c.backsMeFor)]
                : []),
              ...(c.iBack ? [labels.iBack] : []),
            ],
      ),
    );
  };

  const choice = (contest, c) => {
    const picked = contest.marked.includes(c.personId);
    const waits =
      !picked && contest.seats > 1 && contest.marked.length === contest.seats;
    const node = makeButton(
      {
        className: "ballot-choice",
        ...(waits ? { disabled: true, reason: labels.full } : {}),
      },
      el("span", { className: "oval" }),
      el("span", {
        className: "ballot-name",
        textContent: c.runningMate
          ? labels.ticket
              .replace("{name}", c.name)
              .replace("{mate}", c.runningMate.name)
          : c.name,
      }),
      el("span", {
        className: "ballot-aside",
        textContent: [c.party, c.me ? labels.me : null]
          .filter(Boolean)
          .join(" · "),
      }),
    );
    node.dataset.person = c.personId;
    node.setAttribute("aria-pressed", String(picked));
    if (!waits)
      node.addEventListener("click", () => onMark(contest.id, c.personId));
    for (const event of ["mouseenter", "focus"])
      node.addEventListener(event, () => point(contest, c));
    return node;
  };

  const paper = el(
    "div",
    {
      className:
        contests.length > ONE_COLUMN
          ? "ballot-sheet side-by-side"
          : "ballot-sheet",
    },
    ...contests.map((contest) =>
      el(
        "section",
        { className: "ballot-race" },
        el(
          "div",
          { className: "ballot-race-head" },
          el("h3", { textContent: titleOf(contest) }),
          el("span", {
            textContent: contest.candidates.length
              ? (contest.seats > 1 ? labels.voteUpTo : labels.voteFor).replace(
                  "{number}",
                  contest.seatsSaid,
                )
              : labels.noFilers,
          }),
        ),
        el(
          "div",
          { className: "ballot-names" },
          ...contest.candidates.map((c) => choice(contest, c)),
        ),
      ),
    ),
  );

  const press = (id, textContent, onClick, primary = false) => {
    const node = makeButton({
      id,
      className: primary ? "action primary" : "action",
      textContent,
    });
    node.addEventListener("click", onClick);
    return node;
  };
  const turn = (by) => () => {
    view.page += by;
    fit();
    const [first] = [...paper.querySelectorAll("button")].filter(
      (node) => node.tabIndex === 0,
    );
    const at = every.find(([, c]) => c.personId === first?.dataset.person);
    if (at) point(...at);
  };
  const back = press("ballot-back", labels.back, turn(-1));
  const more = press("ballot-more", labels.more, turn(1), true);
  const cast = press("ballot-cast", labels.cast, onCast, true);

  // The races on the last page, in their order, split where its two columns come out most even.
  const shareLastPage = (start) => {
    const races = [...paper.querySelectorAll(".ballot-race")].filter(
      (node) => node.offsetLeft >= start - 1,
    );
    if (races.length < 2) return;
    const height = (rows) => rows.reduce((sum, n) => sum + n.offsetHeight, 0);
    const taller = (at) =>
      Math.max(height(races.slice(0, at)), height(races.slice(at)));
    const [cut] = races
      .map((_, at) => at)
      .slice(1)
      .sort((a, b) => taller(a) - taller(b) || b - a);
    races[cut].style.breakBefore = "column";
  };

  // A ballot too long for the panel flows into columns past its edge, and each panel's width of
  // them is a page: Cast my ballot waits on the last, so no race is missed.
  const fit = () => {
    const step =
      paper.clientWidth + parseFloat(getComputedStyle(paper).columnGap);
    const pages = Math.max(1, Math.ceil(paper.scrollWidth / step));
    // A last page with one column of races is still a whole page: without its width the paper
    // could not turn that far, and would show the page before's races again.
    if (pages > 1 && !paper.querySelector(".ballot-page-end")) {
      const end = el("div", { className: "ballot-page-end" });
      end.style.left = `${(pages - 1) * step + paper.clientWidth - 1}px`;
      paper.append(end);
    }
    if (pages > 1) shareLastPage((pages - 1) * step);
    view.page = Math.min(view.page, pages - 1);
    paper.scrollLeft = view.page * step;
    const left = paper.getBoundingClientRect().left;
    for (const node of paper.querySelectorAll("button")) {
      const at = node.getBoundingClientRect().left - left;
      node.tabIndex = at >= 0 && at < paper.clientWidth ? 0 : -1;
    }
    back.hidden = view.page === 0;
    more.hidden = view.page === pages - 1;
    cast.hidden = !more.hidden;
  };
  // Before anything is painted: a redraw that showed page one for a frame would put another name
  // under the pointer, and its face beside the ballot.
  queueMicrotask(fit);

  const every = contests.flatMap((contest) =>
    contest.candidates.map((c) => [contest, c]),
  );
  const shown = every.find(([, c]) => c.personId === view.person) ?? every[0];
  if (shown) point(...shown);
  return el(
    "div",
    { className: "ballot-paper" },
    el(
      "div",
      { className: "ballot-head" },
      el("h2", { textContent: labels.title }),
      el("span", { textContent: heading }),
    ),
    el("div", { className: "ballot-body" }, paper, side),
    el(
      "div",
      { className: "ballot-foot" },
      press("ballot-leave", labels.leave, onLeave),
      ...(view.failed
        ? [
            el(
              "div",
              { id: "ballot-failed", role: "alert" },
              el("p", { textContent: labels.failed }),
              el("p", { className: "dev-only", textContent: view.failed }),
            ),
          ]
        : []),
      el("div", {}, back, more, cast),
    ),
  );
}
