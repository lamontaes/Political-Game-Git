import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { openingAmountRows } from "../../../src/core2/laws-starting";
import { NEWS_MODULE_ID } from "../../../src/core2/modules/news";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { placeLocalities } from "../../../src/core2/places";
import { coreAPI } from "../../../src/core2/state";
import { buildBenchWorld } from "../../../src/bench/world";
import "../../../src/core2/electorate-century";

// A place whose opening law, as its world's century left it, records that it has no such tax
// (terms system "none") has no story of that law taking effect on day one's News.
const PURPOSE = "words-no-wage-tax-story";
const states = corePlaceStateIdentities().map((s) => s.jurisdictionKey);
/** The series a state opens with no tax for, in the world this seed builds. */
const noTax = (seed: string, state: string) =>
  new Set(
    openingAmountRows(seed, state, gameStartDate())
      .filter((row) => row.terms?.system === "none")
      .map((row) => row.series),
  );

/** Draws until a world's century left some state without such a tax, then a place in one. */
function drawWithout(salt: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const tag = attempt ? `${salt}-${attempt}` : salt;
    const { seed } = drawPlace(tag, PURPOSE);
    const without = states.filter((state) => noTax(seed, state).size > 0);
    if (!without.length) continue;
    const keys = new Set(
      without.flatMap((j) => placeLocalities(j).map((p) => p.key)),
    );
    return drawPlace(tag, PURPOSE, (key) => keys.has(key));
  }
  throw new Error(`No drawn world left a state without such a tax (${salt})`);
}

describe.each(["no-such-tax-a", "no-such-tax-b"])("(%s)", (salt) => {
  const place = drawWithout(salt);
  it(`tells no law taking effect for a tax the place does not have (${place.name}, ${place.key}, seed ${place.seed})`, () => {
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const none = noTax(place.seed, place.state);
    expect(none.size, "the place's state records a no-tax row").toBeGreaterThan(
      0,
    );
    const stories = coreAPI(world.core)
      .moduleState(NEWS_MODULE_ID)
      .table("stories")
      .rows() as unknown as { id: string; facts: Record<string, string> }[];
    const told = stories.filter(
      (row) =>
        row.facts.recordKind === "law-took-effect" &&
        row.facts.jurisdiction === place.state &&
        none.has(row.facts.series ?? ""),
    );
    expect(told.map((row) => row.id)).toEqual([]);
  }, 120_000);
});
