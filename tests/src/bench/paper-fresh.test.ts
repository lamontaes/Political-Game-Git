import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { freshSince } from "../../../src/core2/modules/news";
import { coreAPI } from "../../../src/core2/state";
import { heardItems } from "../../../src/bench/calendar";
import { buildBenchWorld } from "../../../src/bench/world";

// The first paper prints only news fresh on its date, by the news engine's
// own window (newsMaxAgeDays); what the player heard before that stays in
// the archive (agreements/3-4.md; words-opening-paper-only-fresh-news).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`the first paper prints only stories still news on its date, in three drawn places (seed ${seed})`, () => {
  setBookkeeping(false);
  for (let draw = 0; draw < 3; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "paper-fresh");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const since = freshSince(coreAPI(core));
    const heard = heardItems(core, playerId!);
    // The paper, as the night's paper reads it: the fresh ones.
    const paper = heard.filter((row) => row.fresh);
    for (const row of paper)
      expect(
        row.date >= since && row.date <= core.date,
        `${where}: ${row.id} on ${row.date}`,
      ).toBe(true);
    // Every older story is kept for the archive, not lost.
    for (const row of heard.filter((item) => !item.fresh))
      expect(row.date < since, `${where}: ${row.id}`).toBe(true);
    // Kinds by the record each story reports (an archived story keeps its
    // record's kind).
    const kinds = new Set(
      paper.map((row) => String(row.facts?.recordKind ?? row.kind)),
    );
    console.log(
      `paper-fresh: ${where}, ${core.date}: ${paper.length} of ${heard.length} stories fresh (since ${since}), ${kinds.size} kinds (${[...kinds].join(", ")}); newest ${paper[0]?.id ?? "none"}`,
    );
  }
}, 1_200_000);
