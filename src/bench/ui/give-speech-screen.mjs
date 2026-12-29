/* global URLSearchParams */
// Give a speech: a page inside Campaign. The player picks one of the stands they have set and
// where they give it; the speech is about that one stand from start to end.
import { el } from "./dom.mjs";
import { makeButton, buttonRow } from "./button.mjs";
import { pickRow } from "./list-row.mjs";
import { stripSection } from "./strips.mjs";
import { standsSet, standWords } from "./where-i-stand-screen.mjs";

/** A list the player picks one of: `options` [{ value, label }]; `chosen()` gives the value lit. */
function pickOne(options, className) {
  let chosen = options[0].value;
  const rows = options.map(({ value, label }) => {
    const row = pickRow({ label });
    row.dataset.value = value;
    row.addEventListener("click", () => {
      chosen = value;
      mark();
    });
    return row;
  });
  const mark = () => {
    for (const row of rows)
      row.setAttribute("aria-pressed", String(row.dataset.value === chosen));
  };
  mark();
  return {
    list: el("div", { className: `pick-list ${className}` }, ...rows),
    chosen: () => chosen,
  };
}

/** `race` is one row of `/api/campaign`, with at least one stand set; `venues` the places a speech is given. */
export async function giveSpeechPage(ctx, { race, venues, aside }) {
  const words = ctx.controls.speech;
  const filingId = race.filing.id;
  // A first speech is offered only on the stands and places with words written.
  const written = race.firstSpeech;
  const offered = standsSet(race).filter(
    ({ stand }) => !written || written.questions.includes(stand.question),
  );
  if (!offered.length || !(written?.venues ?? venues)?.length)
    return ctx.backToCampaign(filingId);
  const about = pickOne(
    offered.map(({ stand, position }) => ({
      value: stand.question,
      label: standWords(ctx, stand, position),
    })),
    "speech-about",
  );
  const where = pickOne(
    (written?.venues ?? venues).map((venue) => ({
      value: venue,
      label: ctx.controls.venues[venue],
    })),
    "speech-where",
  );
  const give = makeButton({
    className: "action primary",
    textContent: words.give,
  });
  give.dataset.testid = "speech-give";
  give.addEventListener("click", async () => {
    if (give.disabled) return;
    give.disabled = true;
    let result;
    try {
      result = await ctx.post(
        `/api/campaign/speech?${new URLSearchParams({ filingId, question: about.chosen(), venue: where.chosen(), page: written ? "B008c-square-v2" : "B008c-square-v3" })}`,
      );
    } catch (error) {
      give.disabled = false;
      throw error;
    }
    ctx.campaignFrom = filingId;
    ctx.campaignResult = [
      ctx.controls.campaignBoard.speech,
      ...(Number.isFinite(result.reached)
        ? [ctx.controls.campaignResults.reached.replace("{n}", result.reached)]
        : []),
    ].join(" · ");
    // A speech with words is seen where it was given. With none, there is no
    // empty picture: what it did shows on the Campaign page.
    if (!result.reaction) return ctx.backToCampaign(filingId);
    ctx.closeSheet();
    ctx.showSquare(result.reaction);
  });
  await ctx.openInsidePage({
    title: ctx.controls.campaignBoard.speech,
    aside,
    back: () => {
      if (!give.disabled) return ctx.backToCampaign(filingId);
    },
    build: async () => [
      el(
        "div",
        { className: "give-speech strip-screen strips" },
        stripSection(1, words.about, about.list),
        stripSection(2, words.venue, where.list),
        buttonRow(give),
      ),
    ],
  });
}
