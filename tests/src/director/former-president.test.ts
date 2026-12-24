import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { centuryRace } from "../../../src/core2/modules/elections";
import { officialsIn } from "../../../src/core2/modules/officials";
import { pastTown } from "../../../src/core2/past-bodies";
import { buildPriorElections } from "../../../src/core2/past-elections";
import { coreAPI } from "../../../src/core2/state";
import { inauguralFacts } from "../../../src/director/inaugural-facts";
import { inauguralSpeech } from "../../../src/director/inaugural-speech";

// The President's opening speech says who held the office until today, by the
// same name the past race on record gives them (the owner asked why it never
// said it, Dec 23).
const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** A drawn world whose century ran the last two presidential races this way. */
function worldWhere(kind: "beat" | "second") {
  const date = gameStartDate();
  const year = Number(date.slice(0, 4)) - 1;
  for (let at = 0; at < 200; at += 1) {
    const place = drawPlace(`${SEED}:${kind}:${at}`, "former-president");
    const now = centuryRace(place.seed, date, year)!;
    const fits =
      kind === "beat"
        ? now.incumbentRan && now.personTerms === 1
        : now.personTerms > 1;
    if (!fits) continue;
    const where = `${place.name} (${place.key}), seed ${SEED}:${kind}:${at}`;
    const { core } = buildBenchWorld(place.seed, date, {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const official = officialsIn(api, "US:president")[0]!;
    const president = core.people.get(official.id)!;
    return { core, api, official, president, where };
  }
  throw new Error(`no ${kind} world in 200 draws of seed ${SEED}`);
}

describe("the President who just left", () => {
  it("is named as the past race names them", () => {
    const { core, api, official, president, where } = worldWhere("beat");
    const name = inauguralFacts(core, president, official).fills.former!;
    // The past's own writer of the races, read again: it draws the same names.
    const race = buildPriorElections(api, pastTown(api, core.seed)).find(
      (row) => row.officeId === "office:US:president",
    )!;
    const loser = race.candidates[1]!.name;
    console.log(`${where}: beat ${loser}`);
    expect(loser.endsWith(` ${name}`), `${where}: ${loser} / ${name}`).toBe(
      true,
    );
    for (const seat of ["US:president", "US:vice-president"])
      for (const row of officialsIn(api, seat))
        expect(name, where).not.toBe(core.people.get(row.id)!.familyName);
    const said = inauguralSpeech(core, president, official)
      .sentences.map((row) => row.text)
      .join(" ");
    expect(said, where).toContain(`President ${name}`);
    expect(said, where).not.toMatch(/\{|\}|President who (?:leaves|just)/);
  }, 120_000);

  it("is not thanked by a President starting a second term", () => {
    const { core, official, president, where } = worldWhere("second");
    const facts = inauguralFacts(core, president, official);
    expect(facts.fills.former, where).toBeUndefined();
    expect(facts.holds.has("former"), where).toBe(false);
    const said = inauguralSpeech(core, president, official)
      .sentences.map((row) => row.text)
      .join(" ");
    console.log(`${where}: second term`);
    expect(said, where).not.toMatch(/[{}]/);
  }, 120_000);
});
