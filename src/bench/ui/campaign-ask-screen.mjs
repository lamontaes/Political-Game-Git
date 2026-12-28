/* global URLSearchParams */
// The small pages inside Campaign: how much to spend, a debate's invitation, and everyone in a row
// the page had no room for. Each goes back to Campaign on x.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { numberBox } from "./fields.mjs";
import { dollars } from "./campaign-acts.mjs";
import { stripSection } from "./strips.mjs";
import { bold } from "./text.mjs";
import { dateWords } from "../../english/plain-words.mjs";

const page = (ctx, { race, title, aside, nodes }) =>
  ctx.openInsidePage({
    title,
    aside,
    back: () => ctx.backToCampaign(race.filing.id),
    build: async () => [
      el(
        "div",
        { className: "campaign-inside strip-screen strip-board strips" },
        el(
          "div",
          { className: "board-cols" },
          el("div", { className: "mx3col" }, ...nodes),
        ),
      ),
    ],
  });

/** How much to put into `kind`: never more than there is, and what each one costs where it is bought by the piece. */
export function amountPage(
  ctx,
  { race, aside, kind, haveMinor, eachMinor, onSpend },
) {
  const T = ctx.controls.campaignBoard;
  const title = ctx.controls.campaignActs[kind];
  const box = numberBox({
    value: 0,
    min: 0,
    step: 1,
    label: `${title}, ${T.dollars}`,
  });
  const send = makeButton({
    className: "action primary",
    // The page is named for what is bought by the piece, so its button only buys.
    textContent: eachMinor ? T.buy : title,
    disabled: true,
  });
  send.dataset.testid = `campaign-${kind}`;
  const minor = () => Math.round(Number(box.value) * 100);
  box.addEventListener("input", () => {
    send.disabled = !(minor() >= (eachMinor ?? 1) && minor() <= haveMinor);
  });
  send.addEventListener("click", () => onSpend(minor()));
  return page(ctx, {
    race,
    aside,
    title,
    nodes: [
      stripSection(
        1,
        {
          name: T.howMuch,
          note: T.have.replace("{amount}", dollars(haveMinor)),
        },
        buttonRow(
          bold("$"),
          box,
          send,
          ...(eachMinor
            ? [
                el("span", {
                  textContent: T.each.replace("{price}", dollars(eachMinor)),
                }),
              ]
            : []),
        ),
      ),
    ],
  });
}

/** A debate an outlet invited the player to: yes puts the sitting on its day, no lets it go on without them. */
export function debatePage(ctx, { race, aside, debate }) {
  const words = ctx.controls.debate;
  const button = (label, testid, path, params) => {
    const node = makeButton({
      className: "action",
      textContent: label,
      onclick: async () => {
        await ctx.post(
          `${path}?${new URLSearchParams({ debateId: debate.id, ...params })}`,
        );
        ctx.backToCampaign(race.filing.id);
      },
    });
    node.dataset.testid = testid;
    return node;
  };
  return page(ctx, {
    race,
    aside,
    title: words.title,
    nodes: [
      stripSection(
        1,
        {
          name: debate.outlet
            ? debate.outlet[0].toUpperCase() + debate.outlet.slice(1)
            : ctx.controls.campaignBoard.debateOnNoOutlet,
          note: dateWords(debate.date, { year: false }),
        },
        ...debate.questions.map((question) => {
          const asked = race.stands.find(
            (stand) => stand.question === question,
          );
          return el("p", {
            className: "debate-question",
            textContent: asked.said,
          });
        }),
        buttonRow(
          button(
            words.accept,
            "debate-accept",
            "/api/campaign/debate/accept",
            {},
          ),
          button(words.decline, "debate-decline", "/api/campaign/debate", {
            answers: "[]",
          }),
        ),
      ),
    ],
  });
}

/** Everyone in a row of the page: their cards, or the page's own nodes. */
export function everyonePage(ctx, { race, aside, title, cards, nodes }) {
  return page(ctx, {
    race,
    aside,
    title,
    nodes: nodes ?? [el("div", { className: "people-grid" }, ...cards)],
  });
}
