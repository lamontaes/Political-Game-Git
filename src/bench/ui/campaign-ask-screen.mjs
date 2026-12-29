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
    value: "",
    min: 0,
    step: 0.01,
    label: `${title}, ${ctx.controls.campaignContribute.dollars}`,
  });
  const send = makeButton({
    className: "action primary",
    // The page is named for what is bought by the piece, so its button only buys.
    textContent: eachMinor ? T.buy : title,
    disabled: true,
  });
  send.dataset.testid = `campaign-${kind}`;
  // The zero is a hint. A click to its left must not multiply the first entry by ten.
  box.placeholder = "0";
  box.max = String(haveMinor / 100);
  const minor = () => Math.round(box.valueAsNumber * 100);
  const valid = () =>
    box.validity.valid && minor() >= (eachMinor ?? 1) && minor() <= haveMinor;
  box.addEventListener("input", () => {
    send.disabled = !valid();
  });
  send.addEventListener("click", async () => {
    if (send.disabled || !valid()) return;
    // A second click while the board redraws must not post another purchase.
    send.disabled = box.disabled = true;
    try {
      await onSpend(minor());
    } catch (error) {
      box.disabled = false;
      send.disabled = !valid();
      throw error;
    }
  });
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
