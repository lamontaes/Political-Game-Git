// The ballot at the polls (owner, Oct 26: "Why can't you click these people"; mock pl-ballot):
// each race as a block on a paper with how many names it takes, its candidates with an oval to
// mark, Leave blank; at the right "What I know about them", the candidate under the pointer (or
// the first of the race) with face and what the player knows. Marks change nothing until the
// voter casts the ballot.
import { el } from "./dom.mjs";
import { makeButton } from "./button.mjs";
import { face as drawFace } from "./face.mjs";
import { stripSection, introText } from "./strips.mjs";

/**
 * `contests`: [{ id, title, ticketTitle?, seats, seatsSaid, candidates: [{ personId, name,
 * party, runningMate? }], marked: { candidateIds, full, blank } | null }]; `labels`: { forRace
 * ("For {title}"), forTicket ("For {title} and {ticket}"), ticket ("{name} and {mate}"),
 * voteFor, voteUpTo ("{number}" in words), full, blank, cast, leave, know }; a governor's race
 * that carries the office the law elects on its ticket is one block, each line the candidate
 * and their running mate, one mark for both; `onMark(contestId, candidateId)` (null for leave
 * blank); `know(personId) -> { name, face, summary }`; `onCast()`; `onLeave()`.
 * A race that fills several seats at once is one block listing every candidate of the field;
 * once every place is taken, the other names wait, saying why, until one comes off.
 */
export function ballotPaper({
  contests,
  labels,
  onMark,
  know,
  onCast,
  onLeave,
}) {
  const side = el("div", { className: "ballot-know strip-screen strips" });
  const paper = el("div", { className: "ballot-sheet" });
  const showKnown = async (candidates) => {
    const rows = await Promise.all(candidates.map((c) => know(c.personId)));
    side.replaceChildren(
      stripSection(
        1,
        labels.know,
        ...rows
          .filter(Boolean)
          .map((k) =>
            el(
              "div",
              { className: "ballot-person" },
              ...(k.face ? [drawFace(k.face)] : []),
              el(
                "div",
                {},
                el("b", { textContent: k.name }),
                introText((k.summary ?? []).join(" ")),
              ),
            ),
          ),
      ),
    );
  };
  for (const contest of contests) {
    const choice = (text, candidateId, candidates) => {
      const picked =
        candidateId === null
          ? Boolean(contest.marked?.blank)
          : Boolean(contest.marked?.candidateIds.includes(candidateId));
      // In a race for one, another name takes the mark's place; in a race for several, a
      // full paper takes no more until a name comes off.
      const waits =
        candidateId !== null &&
        !picked &&
        contest.seats > 1 &&
        Boolean(contest.marked?.full);
      const node = makeButton({
        className: "ballot-choice",
        ...(waits ? { disabled: true, reason: labels.full } : {}),
      });
      node.append(
        el("span", { className: "oval" }),
        el("span", { textContent: text }),
      );
      node.setAttribute("aria-pressed", String(picked));
      if (!waits)
        node.addEventListener("click", () => onMark(contest.id, candidateId));
      if (candidates) {
        node.addEventListener("mouseenter", () => showKnown(candidates));
        node.addEventListener("focus", () => showKnown(candidates));
      }
      return node;
    };
    // A ticket: the race names both offices, and each line both people; the
    // side panel tells about both.
    const known = (c) =>
      c.runningMate ? [c, { personId: c.runningMate.personId }] : [c];
    paper.append(
      el("h3", {
        className: "ballot-race",
        textContent: contest.ticketTitle
          ? labels.forTicket
              .replace("{title}", contest.title)
              .replace("{ticket}", contest.ticketTitle)
          : labels.forRace.replace("{title}", contest.title),
      }),
      el("p", {
        className: "ballot-count",
        textContent: (contest.seats > 1
          ? labels.voteUpTo
          : labels.voteFor
        ).replace("{number}", contest.seatsSaid),
      }),
      ...contest.candidates.map((c) =>
        choice(
          c.runningMate
            ? labels.ticket
                .replace("{name}", c.name)
                .replace("{mate}", c.runningMate.name)
            : c.name,
          c.personId,
          contest.candidates.flatMap(known),
        ),
      ),
      choice(labels.blank, null),
    );
  }
  const cast = makeButton({
    className: "action primary",
    textContent: labels.cast,
  });
  cast.id = "ballot-cast";
  cast.addEventListener("click", onCast);
  const leave = makeButton({ className: "action", textContent: labels.leave });
  leave.id = "ballot-leave";
  leave.addEventListener("click", onLeave);
  // Cast and Leave stay under the paper, never at the end of a long scroll (the mock's foot).
  const column = el(
    "div",
    { className: "ballot-column" },
    paper,
    el("div", { className: "ballot-foot" }, cast, leave),
  );
  if (contests[0]) showKnown(contests[0].candidates);
  return el("div", { className: "ballot-paper" }, column, side);
}
