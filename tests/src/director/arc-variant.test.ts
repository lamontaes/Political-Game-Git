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
import {
  BRIBE_OFFERED,
  considerBribe,
} from "../../../src/core2/modules/corruption";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import variantFile from "../../../src/director/data/arc-variants.json" with { type: "json" };
import { createDirector } from "../../../src/director/ledger";
import { chooseVariant } from "../../../src/director/arc-variant";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// One kind of scene, several arcs (owner, Nov 8, 9:50 voice note): the
// variants of the corruption scenes, picked from the records by one engine.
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

  it("gives different causes in one season different variants, each from its own records", () => {
    if (!dir.ledger.people.has(me)) dir.watch(played, me);
    const all = residents();
    const picks = [
      { row: all[0]!, stake: 600_000_000, hours: 0 },
      { row: all[1]!, stake: 300_000, hours: 0 },
      { row: all[2]!, stake: 1_500_000, hours: 400 },
      { row: all.at(-1)!, stake: 600_000_000, hours: 0 },
      { row: all.at(-2)!, stake: 300_000, hours: 0 },
    ];
    const crimes: { id: string; offerer: PersonId }[] = [];
    for (const [index, pick] of picks.entries()) {
      if (pick.hours)
        api.relationship(pick.row.id, me, "contact", pick.hours, undefined, {
          cause: "arc-variant-test",
          sourceId: pick.row.id,
        });
      const record = considerBribe(api, {
        offererId: pick.row.id,
        officialId: me,
        stakeMinor: pick.stake,
        subjectId: `contract:arc-variant-${index}:highways:2025-01-01`,
        pick: { offer: true },
      });
      if (record?.pending) crimes.push({ id: record.id, offerer: pick.row.id });
    }
    expect(crimes.length, `${where}: offers to the player`).toBeGreaterThan(2);
    day(2);
    const variants = new Map<string, string>();
    for (const crime of crimes) {
      const entry = entryOf(`${BRIBE_OFFERED}:${crime.id}`);
      expect(entry, `${where}: a moment for ${crime.id}`).toBeTruthy();
      const cause = played.durableLog.get(`${BRIBE_OFFERED}:${crime.id}`)!;
      const choice = chooseVariant(played, {
        family: "bribe-offer",
        askerId: crime.offerer,
        askedId: me,
        cause: { id: cause.id, date: cause.date, facts: cause.facts ?? {} },
      });
      expect(choice?.recordIds, where).toContain(crime.id);
      variants.set(crime.id, choice!.variant);
    }
    expect(
      new Set(variants.values()).size,
      `${where}: ${[...variants.values()].join(",")}`,
    ).toBeGreaterThan(1);
  }, 1_800_000);
});
