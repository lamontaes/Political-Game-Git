/**
 * Private school tuition at the opening. Each family with children aged 5-17
 * decides for itself whether to send them to the town's private school: it
 * enrolls when the cash it holds per child covers the years of tuition a
 * family wants in hand before it commits (`choosesPrivateSchool`), fewer
 * where its public school's students fall short. No share of the town is
 * filled; the town's private share is what its families chose. Each enrolled
 * child pays the world's private tuition, monthly. A town without a private
 * school pays none here (the spending stays with the household's other
 * costs).
 */
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import data from "./data/opening-private-tuition.json" with { type: "json" };
import { parameter as p } from "./parameters";
import { worldLevel } from "./world-draw";
import { stopgap } from "./stopgaps";
import type { FinanceContractInput } from "./finance-types";
import type { CoreInput, Source } from "./types";

/** The average private tuition this world's schools charge a year: the NCES average, scaled by one level drawn per world from its seed. */
export function worldPrivateTuitionAnnualUsd(seed: string): number {
  return worldLevel(
    p("openingPrivateTuitionAnnualUsd"),
    seed,
    "world-private-tuition",
    "worldTuitionSpreadShare",
  );
}

/**
 * Whether a family sends its children to private school this year, by its
 * own means and its public school: the years of a child's tuition the cash it
 * holds per child covers, against the years a family wants in hand before it
 * enrolls (`privateSchoolCashYearsWanted`), fewer the more of the public
 * school's students fall short (`privateSchoolQualityPull` times the share
 * not passing; no measure yet, no pull). A family already enrolled stays
 * while it can pay the year ahead. Pure.
 */
export function choosesPrivateSchool(
  cashPerChildMinor: number,
  tuitionYearMinor: number,
  enrolled: boolean,
  publicPassShare: number | null,
  parameter: (key: string) => number = p,
): boolean {
  if (!(tuitionYearMinor > 0)) return false;
  const years = cashPerChildMinor / tuitionYearMinor;
  if (enrolled) return years >= 1;
  const pull =
    publicPassShare === null
      ? 0
      : parameter("privateSchoolQualityPull") *
        (1 - Math.min(1, Math.max(0, publicPassShare)));
  return years >= parameter("privateSchoolCashYearsWanted") * (1 - pull);
}

export function withPrivateTuition(input: CoreInput): CoreInput {
  if (!input.finance) return input;
  const schools = input.organizations.filter(
    (row) => row.classification === data.supplierClassification,
  );
  if (!schools.length) return input;
  stopgap(data.stopgapId);
  const start = makeIsoDate(input.startedAt);
  const people = new Map(input.people.map((row) => [row.id, row]));
  const first = new Date(`${start}T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + 1, 1);
  const dueAt = makeIsoDate(first.toISOString().slice(0, 10));
  const perChildMonthly =
    (worldPrivateTuitionAnnualUsd(input.seed) * p("minorPerDollar")) /
    p("monthsPerYear");
  const tuitionYear =
    worldPrivateTuitionAnnualUsd(input.seed) * p("minorPerDollar");
  const contracts: FinanceContractInput[] = [];
  const sorted = [...schools].sort((a, b) => a.id.localeCompare(b.id));
  const town = new Set(schools.map((row) => row.placeId));
  const enrolled = new Map<string, number>();
  // Each town's families with school-age children and an adult to pay.
  const byTown = new Map<
    string,
    {
      home: CoreInput["households"][number];
      children: number;
      adults: string[];
      cashPerChild: number;
    }[]
  >();
  for (const home of input.households) {
    // Only the town's own families: relatives elsewhere use their own schools.
    if (!town.has(home.placeId)) continue;
    const members = home.memberIds.map((id) => people.get(id)!);
    const children = members.filter((row) => {
      const age = ageOnDate(makeIsoDate(row.birthDate), start);
      return (
        age >= p("openingSchoolAgeFirst") && age <= p("openingSchoolAgeLast")
      );
    }).length;
    const adults = members.filter(
      (row) =>
        ageOnDate(makeIsoDate(row.birthDate), start) >
        p("openingSchoolAgeLast"),
    );
    if (!children || !adults.length) continue;
    byTown.set(home.placeId, [
      ...(byTown.get(home.placeId) ?? []),
      {
        home,
        children,
        adults: adults.map((row) => row.id).sort(),
        cashPerChild:
          members.reduce((sum, row) => sum + row.liquidMinor, 0) / children,
      },
    ]);
  }
  let privatePupils = 0;
  for (const [placeId, families] of [...byTown].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const local = sorted.filter((row) => row.placeId === placeId);
    // The opening has no school measure yet: families weigh their means alone.
    for (const family of [...families].sort((a, b) =>
      a.home.id.localeCompare(b.home.id),
    )) {
      if (!choosesPrivateSchool(family.cashPerChild, tuitionYear, false, null))
        continue;
      privatePupils += family.children;
      const amountMinor = Math.round(family.children * perChildMonthly);
      if (amountMinor <= 0) continue;
      // Several private schools in town fill evenly: a family enrolls where the
      // fewest families are already enrolled (ties go to the lower school id).
      const school = local.reduce((fewest, row) =>
        (enrolled.get(row.id) ?? 0) < (enrolled.get(fewest.id) ?? 0)
          ? row
          : fewest,
      );
      enrolled.set(school.id, (enrolled.get(school.id) ?? 0) + 1);
      const source: Source = {
        tag: "ESTIMATED",
        asOf: start,
        citation: data.citation,
        estimatedFrom: `${family.children} children aged ${p("openingSchoolAgeFirst")}–${p("openingSchoolAgeLast")} at tuition $${Math.round(worldPrivateTuitionAnnualUsd(input.seed))} a year; the family holds ${(family.cashPerChild / tuitionYear).toFixed(1)} years of tuition per child, at least the ${p("privateSchoolCashYearsWanted")} a family wants in hand before it enrolls.`,
      };
      contracts.push({
        id: `opening-private-tuition:${family.home.id}:${school.id}`,
        householdId: family.home.id,
        payerIds: family.adults,
        payeeId: school.id,
        kind: data.contractKind,
        amountMinor,
        dueAt,
        periodMonths: 1,
        accruesArrears: false,
        marketAdjusted: false,
        salesReceipt: true,
        salesReceiptBudget: false,
        settlementPhaseId: data.settlementPhaseId,
        source,
      } as FinanceContractInput);
    }
  }
  return {
    ...input,
    // The children the town's families sent to private school at the
    // opening: the district's own pupils are the rest (school outcomes read
    // its opening class size from them).
    placeMetadata: {
      ...(input.placeMetadata ?? {}),
      openingPrivatePupils: String(privatePupils),
    },
    finance: {
      ...input.finance,
      contracts: [...input.finance.contracts, ...contracts],
    },
  };
}
