// The parts of the Campaign board a player presses: an act's button and a debate's
// invitation. Screens call these and never draw their own.
import { el } from "./dom.mjs";
import { buttonRow, makeButton } from "./button.mjs";
import { listRow } from "./list-row.mjs";

/** An act on the board: what it does, and under it what it takes (its hours, its price) when it takes anything. */
export function actButton({ label, takes = "", testid, ...props }) {
  const node = makeButton(
    { ...props, className: "action act-button" },
    el("b", { textContent: label }),
    ...(takes ? [el("span", { textContent: takes })] : []),
  );
  node.dataset.testid = testid;
  return node;
}

/**
 * A debate the outlet invited the player to: Accept (the sitting comes on its day, where the
 * questions are answered) or Decline (the debate goes on without them). Once accepted, the
 * card says so and offers nothing more.
 */
export function debateCard({ words, debate, onAccept, onDecline }) {
  const button = (label, testid, onclick) => {
    const node = makeButton({ textContent: label, onclick });
    node.dataset.testid = testid;
    return node;
  };
  return listRow(
    "campaign",
    {},
    el("b", { textContent: `${words.title} · ${debate.date}` }),
    debate.accepted
      ? el("span", { textContent: words.accepted })
      : buttonRow(
          button(words.accept, "debate-accept", onAccept),
          button(words.decline, "debate-decline", onDecline),
        ),
  );
}
