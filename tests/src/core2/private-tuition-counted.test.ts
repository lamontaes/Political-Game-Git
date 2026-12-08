import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import tuition from "../../../src/core2/data/opening-private-tuition.json";
import { gameStartDate } from "../../../src/core2/game-start";
import { setJournalTrace } from "../../../src/core2/journal-state";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  countedSchoolFamilies,
  countedTuitionPlans,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { worldPrivateTuitionAnnualUsd } from "../../../src/core2/opening-private-tuition";
import { parameter as p } from "../../../src/core2/parameters";
import { tuitionPlans } from "../../../src/core2/private-tuition-reads";
import { lastTuitionRanking } from "../../../src/core2/private-tuition-reenroll";
import { fillInPerson } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

// Counted families enroll by the same yearly rule as full ones
// (core-private-tuition-counted).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`counted families are ranked with full ones each August, pay the school as a purchase, and keep their tuition when filled in, seed ${seed}`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const place = drawPlace(seed, `tuition-counted:${attempt}`);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const state = core as CoreState;
    const startDate = core.date;
    const rt = residentsRuntime(state)!;
    const where = `${place.name} [${place.key}], seed ${seed}`;
    const schools = [...state.organizations.values()].filter(
      (row) => row.classification === tuition.supplierClassification,
    );
    tried.push(where);
    if (!schools.length) continue;
    const schoolIds = new Set(schools.map((row) => row.id));
    const towns = new Set(schools.map((row) => row.placeId));
    const year = Number(core.date.slice(0, 4));
    // The ranking reads what families hold on the day it runs, so the test
    // keeps the list the engine ordered (kept while bookkeeping is on).
    setBookkeeping(true);
    advanceCore(core, addDays(makeIsoDate(`${year}-${tuition.reenrollOn}`), 1));
    setBookkeeping(false);
    const families = countedSchoolFamilies(
      state,
      towns,
      p("openingSchoolAgeFirst"),
      p("openingSchoolAgeLast"),
    );
    const plans = countedTuitionPlans(state, schoolIds, tuition.contractKind);
    const enrolled = families.filter((row) => plans.has(row.householdId));
    const out = families.filter((row) => !plans.has(row.householdId));
    if (!enrolled.length || !out.length) continue;
    // The best-off per child enroll: the enrolled families hold more per
    // child than the ones left out, as full families do.
    const median = (rows: typeof families) =>
      rows.map((row) => row.cashPerChild).sort((a, b) => a - b)[
        Math.floor(rows.length / 2)
      ]!;
    expect(
      median(enrolled),
      `${where}: enrolled hold more per child`,
    ).toBeGreaterThanOrEqual(median(out));
    // A full and a counted household are ranked on one list by cash per
    // child, so they enroll or stay out together: in a town, no full family
    // that holds more per child than an enrolled counted one is out, and no
    // counted family that holds more than an enrolled full one is out.
    const ranking = lastTuitionRanking(state);
    expect(ranking, `${where}: the August ranking was kept`).toBeDefined();
    // A full family pays the school through its living plan or, with no plan,
    // through a tuition contract.
    const fullPaying = new Set(tuitionPlans(state).keys());
    for (const contract of state.finance.contracts.values())
      if (
        !contract.endedAt &&
        contract.kind === tuition.contractKind &&
        schoolIds.has(contract.payeeId) &&
        contract.amountMinor > 0 &&
        contract.householdId
      )
        fullPaying.add(contract.householdId);
    const fullFamilies = ranking!
      .filter((row) => !row.counted)
      .map((row) => ({
        id: row.id,
        placeId: row.placeId,
        cash: row.cashPerChild,
        wasEnrolled: row.wasEnrolled,
      }));
    // A household that left the counts that day (moved, died, filled in)
    // cannot start a contract, so it is not a pair.
    const stillCounted = (id: string) => {
      const ix = rt.store.householdOf.get(id);
      return ix !== undefined && !rt.store.households[ix]!.gone;
    };
    const rankedCounted = ranking!
      .filter((row) => row.counted && stillCounted(row.id))
      .map((row) => ({
        householdId: row.id,
        placeId: row.placeId,
        cashPerChild: row.cashPerChild,
        wasEnrolled: row.wasEnrolled,
      }));
    const pairs: {
      fullId: string;
      countedId: string;
      gap: number;
      together: boolean;
    }[] = [];
    for (const full of fullFamilies)
      for (const counted of rankedCounted) {
        if (counted.placeId !== full.placeId) continue;
        const fullIn = fullPaying.has(full.id),
          countedIn = plans.has(counted.householdId);
        // Each family chooses by one rule from its cash per child, the
        // town's tuition and its school's results, and a family already
        // enrolled stays on less than a new one needs. So of two families in
        // one town that came to August alike (both enrolled or both not), the
        // one holding more per child is in whenever the other is, full or
        // counted. (The rule used to fill a published share from the top of
        // one list; with that quota gone, a family's own standing decides.)
        if (full.wasEnrolled !== counted.wasEnrolled) continue;
        const fullFirst = full.cash >= counted.cashPerChild;
        const [firstIn, lastIn] = fullFirst
          ? [fullIn, countedIn]
          : [countedIn, fullIn];
        if (lastIn)
          expect(
            firstIn,
            `${where}: ${full.id} (${full.cash}) and ${counted.householdId} (${counted.cashPerChild}) came to August alike and choose by one rule, so the one holding more per child is in when the other is`,
          ).toBe(true);
        pairs.push({
          fullId: full.id,
          countedId: counted.householdId,
          gap: Math.abs(full.cash - counted.cashPerChild),
          together: fullIn === countedIn,
        });
      }
    // A full and a counted household in one town holding the same cash per
    // child, who came to August alike, make the same choice by the rule above
    // whenever the world holds such a pair; the closest pairs below show the
    // rule at work whether or not one holds exactly the same.
    const exact = pairs.find((row) => row.gap === 0);
    if (exact) expect(exact.together, `${where}: an exact pair`).toBe(true);
    // The closest pair of one full and one counted household that enrolled
    // together and the closest that stayed out together both exist.
    const nearest = (enrolledTogether: boolean) =>
      pairs
        .filter(
          (row) =>
            row.together && plans.has(row.countedId) === enrolledTogether,
        )
        .sort((a, b) => a.gap - b.gap)[0];
    const inPair = nearest(true),
      outPair = nearest(false);
    // How many enroll is each family's own choice now, not a share filled
    // from a list, so a small town can have no full family enrolled beside a
    // counted one (East Bernstadt, Kentucky, seed 0b8c902fe118781b). Such a
    // town is passed over and named; the draw
    // goes on until a town shows both.
    if (!inPair || !outPair) {
      tried[tried.length - 1] +=
        ` (no full and counted household ${inPair ? "stayed out" : "enrolled"} together)`;
      continue;
    }
    if (exact)
      process.stdout.write(
        `${where}: exact pair full ${exact.fullId} and counted ${exact.countedId} with the same cash per child ${plans.has(exact.countedId) ? "enrolled" : "stayed out"} together\n`,
      );
    process.stdout.write(
      `${where}: full ${inPair!.fullId} and counted ${inPair!.countedId} enrolled together (gap ${inPair!.gap.toFixed(2)} minor per child); full ${outPair!.fullId} and counted ${outPair!.countedId} stayed out together (gap ${outPair!.gap.toFixed(2)})\n`,
    );
    // Each pays a child's tuition (the world's own) times its children, as a part of the school's flow.
    const perChild = Math.round(
      (worldPrivateTuitionAnnualUsd(core.seed) * p("minorPerDollar")) /
        p("monthsPerYear"),
    );
    for (const family of enrolled)
      expect(plans.get(family.householdId)!.monthlyMinor, where).toBe(
        family.children * perChild,
      );
    // The tuition is paid to the school from the counted groups.
    const school = plans.get(enrolled[0]!.householdId)!.schoolId;
    const flow = [...rt.flows.values()].find(
      (row) =>
        row.payeeId === school &&
        row.financeKind === tuition.contractKind &&
        !row.endedAt,
    )!;
    // Every journal entry this tuition flow's settlements post in the year.
    const settlements: {
      journalId: string;
      postings: { accountId: string; deltaMinor: number }[];
    }[] = [];
    setJournalTrace((entry) => {
      if (entry.sourceRef.id.startsWith(`${flow.id}@`))
        settlements.push({
          journalId: entry.id,
          postings: [...entry.postings],
        });
    });
    // The rest of the year, a day at a time as the game runs it: 365 days from the start.
    try {
      advanceCore(core, addDays(makeIsoDate(startDate), 365));
    } finally {
      setJournalTrace(null);
    }
    expect(core.date, where).toBe(addDays(makeIsoDate(startDate), 365));
    expect(
      flow.lastPaidMinor ?? 0,
      `${where}: ${flow.id} was paid`,
    ).toBeGreaterThan(0);
    // The tuition reached the school as a journal entry of this flow's own
    // settlement: a debit from a counted group's fund and a credit to the
    // school's account.
    const funds = new Set(rt.funds.values());
    const schoolAccount = state.cashJournal.residualAccountByOwner.get(school);
    expect(schoolAccount, `${where}: the school's account`).toBeDefined();
    const paid = settlements.find(
      (entry) =>
        entry.postings.some(
          (line) => funds.has(line.accountId) && line.deltaMinor < 0,
        ) &&
        entry.postings.some(
          (line) => line.accountId === schoolAccount && line.deltaMinor > 0,
        ),
    );
    expect(
      paid,
      `${where}: a settlement of ${flow.id} debiting a counted fund and crediting the school (${settlements.length} settlement entries)`,
    ).toBeDefined();
    const fundLine = paid!.postings.find(
      (line) => funds.has(line.accountId) && line.deltaMinor < 0,
    )!;
    const schoolLine = paid!.postings.find(
      (line) => line.accountId === schoolAccount && line.deltaMinor > 0,
    )!;
    process.stdout.write(
      `${where}: ${flow.id} paid school ${school} in journal ${paid!.journalId}: ${-fundLine.deltaMinor} from fund ${fundLine.accountId}, ${schoolLine.deltaMinor} to ${schoolAccount}\n`,
    );
    // Filling a family in leaves its enrollment and its tuition as they were.
    const plansNow = countedTuitionPlans(
      state,
      schoolIds,
      tuition.contractKind,
    );
    const kept = enrolled.find((row) => plansNow.has(row.householdId));
    // A school can close in the year (its tuition flow ends "payee-closed")
    // and, with no other private school in town, its families have nowhere
    // to go. That town has no enrolled family left to fill in, so the next
    // drawn town is tried; any other loss of enrollment fails below.
    const closedSchool = (householdId: string) =>
      [...rt.flows.values()].some(
        (f) =>
          f.endedReason === "payee-closed" &&
          f.financeKind === tuition.contractKind &&
          (f.amountByContract?.[`hh:${householdId}`] ?? 0) > 0,
      );
    if (!kept && enrolled.every((row) => closedSchool(row.householdId))) {
      tried[tried.length - 1] +=
        " (its private school closed in the year; no enrolled family left to fill in)";
      continue;
    }
    expect(
      kept,
      `${where}: an enrolled counted family is still counted and enrolled at the year's end`,
    ).toBeDefined();
    const before = plansNow.get(kept!.householdId)!;
    const record =
      rt.store.households[rt.store.householdOf.get(kept!.householdId)!]!;
    fillInPerson(state, rt.store.ids[rt.store.countedMembers(record)[0]!]!);
    // Its part became what its own living plan pays that school.
    const own = tuitionPlans(state).get(kept!.householdId);
    expect(own, `${where}: the filled-in family pays the school`).toEqual(
      before,
    );
    expect(
      countedTuitionPlans(state, schoolIds, tuition.contractKind).has(
        kept!.householdId,
      ),
      `${where}: its part left the merged flow`,
    ).toBe(false);
    process.stdout.write(
      `${where}: filled in ${kept!.householdId}; its tuition stays ${own!.monthlyMinor} minor a month to ${own!.schoolId}\n`,
    );
    expect(core.cashJournal.totals.grossDebitMinor).toBe(
      core.cashJournal.totals.grossCreditMinor,
    );
    return;
  }
  throw new Error(
    `no drawn town had a private school with enrolled and unenrolled counted families (${tried.join("; ")})`,
  );
}, 1_800_000);
