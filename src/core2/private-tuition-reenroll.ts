/**
 * Private school enrollment each August. The opening's families chose once
 * (opening-private-tuition.ts); on the first of August each family chooses
 * again with what it holds then and how its public school's students did
 * (`choosesPrivateSchool`): a family that no longer chooses it ends its
 * monthly tuition, one that newly does (or moved in) starts one, and one
 * whose children count changed pays the new amount. No share of the town is
 * filled; its private share is what its families chose.
 *
 * Counted families choose by the same rule, each record standing for the
 * households it weighs, and their tuition is the household's part of the school's
 * merged purchase flow (modules/residents.ts); filling a family in turns the
 * part into its own living-plan seller.
 */
import data from "./data/opening-private-tuition.json" with { type: "json" };
import { bookkeeping } from "./bookkeeping";
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import type { FinanceContractInput } from "./modules/finance";
import { setEverydayPurchase } from "./modules/business";
import { countedSchoolFamilies, setCountedTuition } from "./resident-schooling";
import { countedTuitionPlans } from "./residents-reads";
import {
  choosesPrivateSchool,
  worldPrivateTuitionAnnualUsd,
} from "./opening-private-tuition";
import { schoolMeasure } from "./school-measures";
import { SCHOOL_MEASURE } from "./school-outcomes";
import type { CoreAPI, CoreState, PlaceId, Source } from "./types";

/** The families the last August choice read, kept only while bookkeeping is on (tests and the bench read it). */
const rankingUsed = new WeakMap<
  CoreState,
  {
    id: string;
    placeId: string;
    cashPerChild: number;
    counted: boolean;
    /** Whether the family was paying a private school when it chose again. */
    wasEnrolled: boolean;
  }[]
>();

/** The families the last August choice read, with the cash per child each weighed; undefined unless bookkeeping was on. */
export function lastTuitionRanking(core: CoreState) {
  return rankingUsed.get(core);
}

/** Each household's tuition now: the private school its everyday-living plan pays and the monthly amount. */
export function tuitionPlans(
  core: CoreState,
): Map<string, { schoolId: string; monthlyMinor: number }> {
  const schools = new Set(
    [...core.organizations.values()]
      .filter((row) => row.classification === data.supplierClassification)
      .map((row) => row.id),
  );
  const out = new Map<string, { schoolId: string; monthlyMinor: number }>();
  for (const [householdId, plan] of core.finance.livingPlans)
    for (const [payeeId, monthlyMinor] of plan.sellers)
      if (schools.has(payeeId) && monthlyMinor > 0)
        out.set(householdId, { schoolId: payeeId, monthlyMinor });
  return out;
}

/** Each family with school-age children chooses again, and its tuition contract follows its choice. */
export function reenrollPrivateTuition(api: CoreAPI): void {
  const core = api.state as CoreState;
  const p = (key: string) => api.parameter(key);
  const schools = [...core.organizations.values()]
    .filter((row) => row.classification === data.supplierClassification)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (!schools.length) return;
  const date = makeIsoDate(core.date);
  const towns = new Set(schools.map((row) => row.placeId));
  const perChildMonthly = Math.round(
    (worldPrivateTuitionAnnualUsd(core.seed) * p("minorPerDollar")) /
      p("monthsPerYear"),
  );
  const families = new Map<
    string,
    {
      id: string;
      children: number;
      adults: string[];
      cashPerChild: number;
      /** Real households the record stands for (a counted record's weight). */
      weight: number;
      counted?: boolean;
    }[]
  >();
  for (const home of core.households.values()) {
    if (!towns.has(home.placeId)) continue;
    const members = home.memberIds
      .map((id) => core.people.get(id))
      .filter((row) => row?.alive);
    const age = (birth: string) => ageOnDate(makeIsoDate(birth), date);
    const children = members.filter(
      (row) =>
        age(row!.birthDate) >= p("openingSchoolAgeFirst") &&
        age(row!.birthDate) <= p("openingSchoolAgeLast"),
    ).length;
    const adults = members
      .filter((row) => age(row!.birthDate) > p("openingSchoolAgeLast"))
      .map((row) => row!.id)
      .sort();
    if (!children || !adults.length) continue;
    const list = families.get(home.placeId) ?? [];
    list.push({
      id: home.id,
      children,
      adults,
      cashPerChild:
        members.reduce((sum, row) => sum + row!.liquidMinor, 0) / children,
      weight: 1,
    });
    families.set(home.placeId, list);
  }
  // Counted families choose by the same rule, each record standing for the
  // households it weighs.
  const firstAge = p("openingSchoolAgeFirst"),
    lastAge = p("openingSchoolAgeLast");
  for (const family of countedSchoolFamilies(core, towns, firstAge, lastAge)) {
    const list = families.get(family.placeId) ?? [];
    list.push({
      id: family.householdId,
      children: family.children,
      adults: [],
      cashPerChild: family.cashPerChild,
      weight: family.weight,
      counted: true,
    });
    families.set(family.placeId, list);
  }
  const now = tuitionPlans(core);
  const countedNow = countedTuitionPlans(
    core,
    new Set(schools.map((row) => row.id)),
    data.contractKind,
  );
  if (bookkeeping())
    rankingUsed.set(
      core,
      [...families].flatMap(([placeId, list]) =>
        list.map((row) => ({
          id: row.id,
          placeId,
          cashPerChild: row.cashPerChild,
          counted: row.counted === true,
          wasEnrolled: (row.counted ? countedNow : now).has(row.id),
        })),
      ),
    );
  const wanted = new Map<
    string,
    { children: number; adults: string[]; schoolId: string; counted?: boolean }
  >();
  const enrolled = new Map<string, number>();
  const tuitionYear = perChildMonthly * p("monthsPerYear");
  for (const [placeId, list] of [...families].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    // How the district's students did: the share passing math, the latest
    // year the school engine kept; none yet, no pull.
    const math = schoolMeasure(api, placeId, SCHOOL_MEASURE.math);
    const passShare = math ? math.value / p("percent") : null;
    const local = schools.filter((row) => row.placeId === placeId);
    for (const family of [...list].sort((a, b) => a.id.localeCompare(b.id))) {
      const current = family.counted
        ? countedNow.get(family.id)
        : now.get(family.id);
      if (
        !choosesPrivateSchool(
          family.cashPerChild,
          tuitionYear,
          current !== undefined,
          passShare,
          p,
        )
      )
        continue;
      // A family already enrolled keeps its school; a new one goes where the fewest are.
      const kept = local.find((row) => row.id === current?.schoolId);
      const school =
        kept ??
        local.reduce((fewest, row) =>
          (enrolled.get(row.id) ?? 0) < (enrolled.get(fewest.id) ?? 0)
            ? row
            : fewest,
        );
      enrolled.set(school.id, (enrolled.get(school.id) ?? 0) + family.weight);
      wanted.set(family.id, {
        children: family.children,
        adults: family.adults,
        schoolId: school.id,
        ...(family.counted ? { counted: true } : {}),
      });
    }
  }
  const first = new Date(`${date}T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + 1, 1);
  const dueAt = makeIsoDate(first.toISOString().slice(0, 10));
  // A family that no longer chooses private school stops paying; one whose children changed pays the new amount.
  for (const [householdId, current] of now) {
    if (!towns.has(core.households.get(householdId)?.placeId ?? "")) continue;
    const want = wanted.get(householdId);
    setEverydayPurchase(
      core,
      householdId,
      current.schoolId,
      want ? want.children * perChildMonthly : 0,
    );
  }
  // A counted family's tuition is its part of the school's merged flow.
  const countedSource: Source = {
    tag: "ESTIMATED",
    asOf: date,
    citation: data.citation,
    estimatedFrom: `Counted families with children aged ${firstAge}–${lastAge} at tuition $${Math.round(worldPrivateTuitionAnnualUsd(core.seed))} a year whose cash per child covers the ${p("privateSchoolCashYearsWanted")} years of tuition a family wants in hand, fewer where the public school's students fall short.`,
  };
  const schoolOf = new Map(schools.map((row) => [row.id, row]));
  for (const [householdId, current] of countedNow) {
    const want = wanted.get(householdId);
    setCountedTuition(
      core,
      householdId,
      schoolOf.get(current.schoolId)!,
      want ? want.children * perChildMonthly : 0,
      { financeKind: data.contractKind, source: countedSource },
    );
  }
  for (const [householdId, want] of wanted) {
    if (!want.counted || countedNow.has(householdId)) continue;
    setCountedTuition(
      core,
      householdId,
      schoolOf.get(want.schoolId)!,
      want.children * perChildMonthly,
      { financeKind: data.contractKind, source: countedSource },
    );
  }
  for (const [householdId, want] of wanted) {
    if (want.counted || now.has(householdId)) continue;
    const monthlyMinor = want.children * perChildMonthly;
    // A household with a living plan takes the school as a seller; one without opens its plan with it.
    if (setEverydayPurchase(core, householdId, want.schoolId, monthlyMinor))
      continue;
    const source: Source = {
      tag: "ESTIMATED",
      asOf: date,
      citation: data.citation,
      estimatedFrom: `${want.children} children aged ${p("openingSchoolAgeFirst")}–${p("openingSchoolAgeLast")} at tuition $${Math.round(worldPrivateTuitionAnnualUsd(core.seed))} a year; the family's cash per child covers the years of tuition it wants in hand before it enrolls.`,
    };
    api.addFinanceContract({
      id: `private-tuition:${householdId}:${date}`,
      householdId,
      payerIds: want.adults,
      payeeId: want.schoolId,
      kind: data.contractKind,
      amountMinor: monthlyMinor,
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

/**
 * The share of a place's school-age children its public schools teach, as
 * the world's own families chose: every child aged 5 to 17 living there
 * (full people one each, counted families by the households they stand
 * for), less those whose families pay a private school's tuition (a
 * family's monthly tuition over a child's). One where the place has no
 * child or no private school.
 */
export function publicShareOfChildren(api: CoreAPI, placeId: string): number {
  const core = api.state as CoreState;
  const p = (key: string) => api.parameter(key);
  const date = makeIsoDate(core.date);
  const first = p("openingSchoolAgeFirst"),
    last = p("openingSchoolAgeLast");
  const schools = [...core.organizations.values()].filter(
    (row) =>
      row.placeId === placeId &&
      row.classification === data.supplierClassification,
  );
  if (!schools.length) return 1;
  const perChildMonthly = Math.round(
    (worldPrivateTuitionAnnualUsd(core.seed) * p("minorPerDollar")) /
      p("monthsPerYear"),
  );
  if (!(perChildMonthly > 0)) return 1;
  let children = 0;
  for (const id of core.peopleByPlace.get(placeId) ?? []) {
    const person = core.people.get(id);
    if (!person?.alive) continue;
    const age = ageOnDate(makeIsoDate(person.birthDate), date);
    if (age >= first && age <= last) children += 1;
  }
  const counted = countedSchoolFamilies(
    core,
    new Set([placeId as PlaceId]),
    first,
    last,
  );
  const weight = new Map(counted.map((row) => [row.householdId, row.weight]));
  for (const row of counted)
    if (!core.households.has(row.householdId))
      children += row.children * row.weight;
  if (!(children > 0)) return 1;
  let inPrivate = 0;
  for (const [householdId, plan] of tuitionPlans(core))
    if (core.households.get(householdId)?.placeId === placeId)
      inPrivate += plan.monthlyMinor / perChildMonthly;
  const ids = new Set(schools.map((row) => row.id));
  for (const [householdId, plan] of countedTuitionPlans(
    core,
    ids,
    data.contractKind,
  ))
    inPrivate +=
      (plan.monthlyMinor / perChildMonthly) * (weight.get(householdId) ?? 0);
  return Math.max(0, 1 - inPrivate / children);
}

/**
 * The pupils each public school teacher had on the day the world opened: the
 * town's school-age children less those its families sent to private school,
 * over the district's teachers, as the opening recorded them. A world whose
 * opening kept no district reads the ratio it is given (no change since).
 */
export function openingPupilsPerTeacher(api: CoreAPI, now: number): number {
  const meta = (api.state as CoreState).placeMetadata ?? {};
  const receipt = meta.openingPublicSchools
    ? (JSON.parse(meta.openingPublicSchools) as {
        schoolAgeChildren?: number;
        teachers?: number;
      })
    : undefined;
  const teachers = receipt?.teachers ?? 0;
  if (!(teachers > 0)) return now;
  const pupils = Math.max(
    0,
    (receipt?.schoolAgeChildren ?? 0) - Number(meta.openingPrivatePupils ?? 0),
  );
  return pupils / teachers;
}
