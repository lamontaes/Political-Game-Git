import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { enrichCivicInputs } from "../../../src/core2/civic-inputs";
import { initialFocusPeople } from "../../../src/core2/focus";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import variantFile from "../../../src/director/data/arc-variants.json" with { type: "json" };
import { createDirector } from "../../../src/director/ledger";
import { chooseVariant } from "../../../src/director/arc-variant";

// One kind of scene, several arcs (owner, Nov 8, 9:50 voice note): the
// variants of the corruption scenes, picked from the records by one engine.
// The first half composes every variant from a generic fixture; the second
// plays a world drawn from all 56 places on a seed the builder did not
// choose, where different causes in one played year give different variants.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

type Row = { purpose: string; pull?: readonly string[] };
const FAMILIES = (
  variantFile as unknown as {
    families: Record<string, { variants: Record<string, Row> }>;
  }
).families;

const base = enrichCivicInputs(
  buildPopulation({
    seed: "arc-variant-fixture",
    startedAt: "2021-01-01",
    minimumPeople: 300,
  }),
);
const age = (birth: string) =>
  ageOnDate(makeIsoDate(birth), makeIsoDate(base.startedAt));
const adults = base.people.filter(
  (person) => person.tier !== "husk" && age(person.birthDate) >= 25,
);
const input = { ...base, playerId: adults[0]!.id };
const director = createDirector({ watch: [...initialFocusPeople(input)] });
const core = createLifeCore(input, { modules: [director.module] });
director.start(core);
advanceCore(core, "2021-01-03");
const askerId = adults[1]!.id;
const askedId = adults[0]!.id;

describe("a kind with several arcs", () => {
  it("gives each corruption kind at least three variants besides its plain arc", () => {
    for (const family of [
      "bribe-offer",
      "bribe-pressed",
      "donor-ask",
      "press-comment",
    ]) {
      const names = Object.keys(FAMILIES[family]!.variants);
      expect(names.length, family).toBeGreaterThanOrEqual(4);
      expect(names).toContain("plain");
    }
  });

  it("reads no kind's name: a kind without a row plays its one arc", () => {
    expect(
      chooseVariant(core, {
        family: "confirm-vote",
        askerId,
        askedId,
        cause: { id: "x", date: core.date, facts: {} },
      }),
    ).toBeNull();
  });
});
