// The small pages inside Campaign: how much to spend, and everyone in a row
// the page had no room for. Each goes back to Campaign on x.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { numberBox } from "./fields.mjs";
import { dollars } from "./campaign-acts.mjs";
import { stripSection } from "./strips.mjs";
import { bold } from "./text.mjs";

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

/** How much to put into `kind`: never more than there is. */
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
    label: `${title}, ${ctx.controls.campaignContribute.dollars}`,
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
        `${ctx.controls.campaignAsks.amount}, ${T.have.replace("{amount}", dollars(haveMinor))}`,
        buttonRow(bold("$"), box, send),
      ),
    ],
  });
}

/** Everyone in a row of the page. */
export function everyonePage(ctx, { race, aside, title, cards }) {
  return page(ctx, {
    race,
    aside,
    title,
    nodes: [el("div", { className: "campaign-everyone" }, ...cards())],
  });
}
