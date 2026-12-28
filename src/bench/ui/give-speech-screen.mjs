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
  const about = pickOne(
    standsSet(race).map(({ stand, position }) => ({
      value: stand.question,
      label: standWords(ctx, stand, position),
    })),
    "speech-about",
  );
  const where = pickOne(
    venues.map((venue) => ({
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
    give.disabled = true;
    let result;
    try {
      result = await ctx.post(
        `/api/campaign/speech?${new URLSearchParams({ filingId, question: about.chosen(), venue: where.chosen() })}`,
      );
    } finally {
      give.disabled = false;
    }
    ctx.campaignFrom = filingId;
    // The night came first, and the player didn't live to give it.
    if (result.packet) ctx.renderPacket(result.packet);
    if (!result.scene) return;
    // A speech is seen where it was given: the people it reached are standing there, under how
    // many stopped to listen, nobody included.
    ctx.closeSheet();
    ctx.setBackdrop(result.scene.backdrop);
    ctx.drawHere(
      {
        ...result.scene,
        count: { label: ctx.controls.speech.heard, n: result.reached },
      },
      (p) => ctx.talkTo(p.personId),
    );
  });
  await ctx.openInsidePage({
    title: ctx.controls.campaignBoard.speech,
    aside,
    back: () => ctx.backToCampaign(filingId),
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
