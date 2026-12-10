import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { outsideAccountOf } from "../../../src/core2/budgets-treasury";
import tuition from "../../../src/core2/data/opening-private-tuition.json";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { worldPrivateTuitionAnnualUsd } from "../../../src/core2/opening-private-tuition";
import { tuitionPlans } from "../../../src/core2/private-tuition-reads";
import { reenrollPrivateTuition } from "../../../src/core2/private-tuition-reenroll";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

// Each family chooses private school again each August on what it holds
// (core-private-tuition-yearly-reenrollment).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const src = {
  tag: "ESTIMATED" as const,
  asOf: "2025-01-20",
  citation: "test",
  estimatedFrom: "test",
};

it(`a family that can no longer pay the year ahead stops paying tuition and one that now holds the years a family wants starts the next August, seed ${seed}`, () => {
  setBookkeeping(false);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const place = drawPlace(seed, `tuition:${attempt}`);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const state = core as CoreState;
    const to = (month: string, year: number) => makeIsoDate(`${year}-${month}`);
    // The first August: each full family chooses on what it holds.
    const year = Number(core.date.slice(0, 4));
    advanceCore(core, to(tuition.reenrollOn, year));
    advanceCore(core, to("08-02", year));
    const before = tuitionPlans(state);
    // Set the families' means just before the next August, so a year of wages
    // does not undo them.
    advanceCore(core, to("07-30", year + 1));
    // A family the engine ranks next August: children of school age then (the
    // opening's own ages) and an adult past them, living.
    const next = to("07-31", year + 1);
    const first = api.parameter("openingSchoolAgeFirst");
    const last = api.parameter("openingSchoolAgeLast");
    const family = (householdId: string) => {
      const home = state.households.get(householdId)!;
      const people = home.memberIds
        .map((id) => state.people.get(id)!)
        .filter((p) => p.alive);
      const age = (p: { birthDate: string }) =>
        ageOnDate(makeIsoDate(p.birthDate), next);
      const kids = people.filter((p) => age(p) >= first && age(p) <= last);
      const adults = people.filter((p) => age(p) > last);
      return kids.length && adults.length
        ? { adults, children: kids.length }
        : undefined;
    };
    const young = (householdId: string) => family(householdId)?.adults;
    const enrolled = [...before.keys()].find((id) => young(id));
    const town = enrolled ? state.households.get(enrolled)!.placeId : "";
    const other = [...state.households.values()].find(
      (home) =>
        home.placeId === town && !before.has(home.id) && family(home.id),
    );
    const outside = outsideAccountOf(api);
    if (!enrolled || !other || !outside) continue;
    const accounts = api.accounts();
    // The enrolled family loses everything it holds; the other comes to hold
    // twice the years of tuition a family wants in hand for its children.
    for (const adult of young(enrolled)!) {
      const held = state.people.get(adult.id)!.liquidMinor;
      if (held > 0)
        accounts.transfer({
          id: `test:drain:${adult.id}`,
          from: accounts.main(adult.id),
          to: accounts.main(outside),
          amountMinor: held,
          reasonKey: "test.drain",
          partial: true,
          source: src,
        });
    }
    const tuitionYear =
      worldPrivateTuitionAnnualUsd(core.seed) * api.parameter("minorPerDollar");
    const fund = Math.ceil(
      2 *
        api.parameter("privateSchoolCashYearsWanted") *
        tuitionYear *
        family(other.id)!.children +
        1_000_000,
    );
    accounts.transfer({
      id: `test:fund:${young(other.id)![0]!.id}`,
      from: accounts.main(outside),
      to: accounts.main(young(other.id)![0]!.id),
      amountMinor: fund,
      reasonKey: "test.fund",
      partial: true,
      source: src,
    });
    // The first of the month moves money out of the households' liquid cash
    // before the choice runs, so the choice is run directly on the cash set
    // above; the engine's own August run is what enrolled the first families.
    advanceCore(core, next);
    expect(core.date, `${place.name}: the year was played to July`).toBe(next);
    reenrollPrivateTuition(api);
    const after = tuitionPlans(state);
    const where = `${place.name} [${place.key}], seed ${seed}`;
    expect(
      after.has(other.id),
      `${where}: the family ${other.id} that now holds the years it wants starts paying tuition`,
    ).toBe(true);
    expect(
      after.has(enrolled),
      `${where}: the family ${enrolled} that lost its means stops`,
    ).toBe(false);
    expect(core.cashJournal.totals.grossDebitMinor).toBe(
      core.cashJournal.totals.grossCreditMinor,
    );
    return;
  }
  throw new Error(
    `no drawn town had a private school and two families (seed ${seed})`,
  );
}, 3_600_000); // up to eight towns, each built and played for two years
