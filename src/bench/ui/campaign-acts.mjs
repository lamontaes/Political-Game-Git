/* global URLSearchParams */
// The two campaign acts the player answers from the Campaign tab, built from the shared
// parts: a debate's invitation (accept or decline) and a speech (the parts said so far
// as talk lines, the four on offer as numbered replies). Screens call these and never draw
// their own selects, paragraphs or reply lists.
import { el, viewHeight } from "./dom.mjs";
import { pager } from "./pager.mjs";
import { buttonRow, makeButton } from "./button.mjs";
import { listRow } from "./list-row.mjs";
import { talkLine, talkReply, talkSheet } from "./talk-box.mjs";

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

/**
 * The speech as it stands: nothing begun (one button), four parts on offer after what is
 * already said, or finished and ready to give at `venue` (a select the screen supplies).
 */
export function speechCard({ words, state, venue, onBegin, onPick, onGive }) {
  if (!state)
    return el(
      "div",
      {},
      makeButton({ textContent: words.begin, onclick: onBegin }),
    );
  const said = state.picked.map((part) =>
    talkLine({ kind: "speech", text: part.text }),
  );
  if (state.done)
    return el(
      "div",
      {},
      talkSheet({ lines: said, replies: [] }),
      el("label", { textContent: words.venue }, venue),
      makeButton({ textContent: words.give, onclick: onGive }),
    );
  return el(
    "div",
    {},
    talkSheet({
      lines: said,
      replies: state.choices.map((choice) =>
        talkReply(choice, choice.text, () => onPick(choice)),
      ),
    }),
  );
}

/**
 * The player's platform: one row for each question the seat takes up, For and Against beside
 * its name, the side held pressed. Pressing the held side takes the stand off. The stands are
 * the campaign's own record; the page sets them and nowhere else does.
 */
export function platformCard({ ctx, filing, campaign, stands }) {
  const held = new Map(
    (campaign.platform ?? []).map((stand) => [stand.question, stand.position]),
  );
  const words = ctx.controls.meeting ?? {};
  const set = async (question, position) => {
    await ctx.post(
      `/api/campaign/platform?${new URLSearchParams({ filingId: filing.id, question, position: String(position) })}`,
    );
    ctx.reopenTrail(filing.id);
  };
  const side = (question, position, label) => {
    const node = makeButton({
      className: "action small",
      textContent: label,
      onclick: () =>
        set(question, held.get(question) === position ? 0 : position),
    });
    node.setAttribute("aria-pressed", String(held.get(question) === position));
    node.dataset.testid = `platform-${position > 0 ? "for" : "against"}`;
    return node;
  };
  const rows = (stands ?? []).map((question) =>
    listRow(
      "campaign",
      { "data-question": question },
      el("b", { textContent: ctx.policyLabel(question) }),
      buttonRow(
        side(question, 1, words.for ?? ""),
        side(question, -1, words.against ?? ""),
      ),
    ),
  );
  // Many questions page inside one box; the sheet itself never scrolls.
  return el(
    "div",
    { className: "platform-card" },
    pager({
      items: rows,
      render: (node) => node,
      rows: Math.max(3, Math.floor((viewHeight() - 300) / 88)),
      columns: 1,
      rowHeight: 80,
      gap: 8,
      growRows: true,
      wholeRows: true,
      className: "platform-pager",
    }),
  );
}
