import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ageOnDate,
  makeIsoDate,
  addDays,
} from "../../../src/core2/kernel/dates";
import { enrichCivicInputs } from "../../../src/core2/civic-inputs";
import { initialFocusPeople } from "../../../src/core2/focus";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import variantFile from "../../../src/director/data/arc-variants.json" with { type: "json" };
import situationFile from "../../../src/director/data/situation-types.json" with { type: "json" };
import { createDirector } from "../../../src/director/ledger";
import { chooseVariant } from "../../../src/director/arc-variant";
import { type PurposeType } from "../../../src/director/scene-talk";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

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
const TYPES = (situationFile as unknown as { types: PurposeType[] }).types;
// A family is a purpose: the type that plays it (a reporter's call is the
// press-interview type, whose purpose is press-comment).
const typeOf = (family: string) =>
  TYPES.find((row) => row.key === family) ??
  TYPES.find((row) => row.purpose === family)!;
const played = (family: string, variant: string): PurposeType => {
  const type = typeOf(family);
  const purpose = FAMILIES[family]!.variants[variant]!.purpose;
  return purpose === type.purpose
    ? type
    : { ...type, purpose, family: type.purpose };
};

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

describe(`variants in a played year (seed ${seed})`, () => {
  setBookkeeping(false);
  const place = drawPlace(`${seed}:0`, "arc-variant");
  const where = `${place.name} (${place.key}), seed ${seed}:0`;
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(world.core);
  const me = world.playerId as PersonId;
  const { core: played, director: dir } = world;
  const residents = () =>
    townResidentsByCash(played, coreAPI(played)).filter(
      (row) =>
        row.alive &&
        row.tier !== "husk" &&
        row.id !== me &&
        row.birthDate <= "2000-01-01" &&
        row.livingCostDailyMinor > 0 &&
        row.liquidMinor > 0,
    );
  const entryOf = (eventId: string) =>
    dir.ledger.people
      .get(me)
      ?.schedule.find((row) => row.momentId.includes(eventId));
  const day = (days: number) =>
    advanceCore(played, addDays(makeIsoDate(played.date), days));
});
