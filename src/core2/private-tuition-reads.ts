/**
 * Private school tuition as other engines read it: each household's tuition
 * now (`tuitionPlans`), the share of a place's children its public schools
 * teach (`publicShareOfChildren`) and the pupils a teacher had at the
 * opening (`openingPupilsPerTeacher`). Kept apart from the August choice
 * (private-tuition-reenroll.ts) so the school outcomes can read them without
 * an import cycle.
 */
import data from "./data/opening-private-tuition.json" with { type: "json" };
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import { countedSchoolFamilies } from "./resident-schooling";
import { countedTuitionPlans } from "./residents-reads";
import { worldPrivateTuitionAnnualUsd } from "./opening-private-tuition";
import type { CoreAPI, CoreState, PlaceId } from "./types";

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
