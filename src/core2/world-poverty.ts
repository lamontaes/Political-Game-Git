/**
 * Who is poor, from incomes: every household in a place (the named people's
 * and the counted residents', each counted record standing for its weight)
 * has a yearly cash income (pay, recorded awards and the welfare line's cash
 * assistance) and a poverty line for its size, its children and its eldest
 * member, made the way the official measure is made (three times what it
 * costs to feed the household) from this world's own pay and prices. A person is
 * poor when their household's income is under its line. World-metrics
 * records the share monthly; the outcome web reads that record. Unemployment
 * compensation counts as income, as in the Census official measure (money
 * income, which lists unemployment compensation among its sources).
 */
import line from "./data/world-metrics/poverty-line.json" with { type: "json" };
import basket from "./data/living-costs/basket.json" with { type: "json" };
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import { ageOn, type HouseholdKind } from "./counted-groups";
import { assistanceIncomeByHousehold } from "./modules/laws";
import {
  ssiIncomeByHousehold,
  veteransIncomeByHousehold,
} from "./modules/laws";
import { openClaims } from "./jobs-reads";
import { parameter, type Parameter } from "./parameters";
import { reachParameter } from "./law-reach/reach-parameters";
import { householdIncome, residentsRuntime } from "./residents-reads";
import { retirementClaims } from "./retirement-claims-runtime";
import { awardYearMinor, jobYearMinor } from "./household-income";
import { coreAPI } from "./state";
import { sinceOpeningIndex } from "./tax-index";
import { dollarsOfPayHours } from "./world-opening-scale";
import type { CoreState } from "./types";

const LINE = line as unknown as Readonly<Record<string, Parameter>>;
const at = (key: string) => parameter(key, LINE);

/** A year's food for one person, in points of the price index (the basket's food, one person). */
const ONE_PERSON_FOOD_UNITS = (
  basket.categories as unknown as Record<
    string,
    { annualPriceUnitsBySize: Record<string, number> }
  >
).food!.annualPriceUnitsBySize["1"]!;

/**
 * The line, in minor units a year, for a household in this world. One
 * person's line is the official measure's multiple of a year's food, the
 * basket's food turned into hours of this world's own pay on its first day
 * (`dollarsOfPayHours`, the century's opening month); a household's size, its children and an older householder
 * move it by the measure's shape (src/core2/data/world-metrics/poverty-line.json,
 * ratios only). `priceIndex` is how far this world's prices have moved since
 * it opened (`sinceOpeningIndex`, read once per pass), 1 on day one, so the
 * line moves with this world's economy.
 * stopgapId: SG-WORLD-tax-index-january
 */
export function povertyThresholdMinor(
  world: Pick<CoreState, "seed" | "startedAt">,
  size: number,
  children: number,
  eldestAge: number,
  priceIndex = 1,
): number {
  const people = Math.max(1, Math.min(size, at("povertyLargestSize")));
  const kids = Math.max(0, Math.min(children, size - 1));
  const elder =
    eldestAge >= at("povertyElderAgeFrom") &&
    kids === 0 &&
    size <= at("povertyElderMaxSize");
  const onePerson = dollarsOfPayHours(
    at("povertyFoodMultiple") *
      ONE_PERSON_FOOD_UNITS *
      at("povertyPayHoursPerPricePoint"),
    world.seed,
    world.startedAt,
  );
  const dollars =
    onePerson *
    (people <= 1 ? 1 : at(`povertySizeRatio${people}`)) *
    at("povertyRatioPerChild") ** kids *
    (elder ? at("povertyElderRatio") : 1);
  return Math.round(dollars * 100 * priceIndex);
}

export interface HouseholdPoverty {
  readonly householdId: string;
  readonly placeId: string;
  readonly named: boolean;
  readonly size: number;
  readonly children: number;
  readonly eldestAge: number;
  readonly kind: HouseholdKind;
  readonly incomeMinor: number;
  readonly thresholdMinor: number;
  readonly poor: boolean;
  /** Real households this record stands for. */
  readonly weight: number;
}

/**
 * What each household's open unemployment claims pay it over the coming year:
 * the weekly benefit times the weeks left on the claim, at most a year's weeks.
 * (Pay counts at its yearly rate and awards at theirs; a claim ends, so what it
 * still owes within the year is its yearly rate.) A counted claimant's claim
 * counts for their counted household by the same rule; the household record's
 * weight multiplies the count at the tally, as it does for pay.
 */
function claimIncome(core: CoreState): Map<string, number> {
  const out = new Map<string, number>();
  retirementClaimIncome(core, out);
  if (!core.modules.has("jobs")) return out;
  const rt = residentsRuntime(core);
  for (const claim of openClaims(coreAPI(core))) {
    const named = core.people.get(claim.personId)?.householdId;
    const m =
      named === undefined ? rt?.store.countedMember(claim.personId) : undefined;
    const household =
      named ??
      (m === undefined
        ? undefined
        : rt!.store.households[rt!.store.household[m]!]?.id);
    if (household === undefined) continue;
    out.set(
      household,
      (out.get(household) ?? 0) +
        claim.weeklyMinor *
          Math.min(
            reachParameter("weeksPerYear"),
            Math.max(0, claim.weeksLeft),
          ),
    );
  }
  return out;
}

/**
 * Social Security claimed in play is money income the Census counts (its
 * money income lists Social Security among its sources): each open claim's
 * monthly award, a year's worth, for the claimant's household, named or
 * counted. Awards written at the opening are income contracts, counted
 * above for named households and in the counted household's own income.
 */
function retirementClaimIncome(
  core: CoreState,
  out: Map<string, number>,
): void {
  const claims = retirementClaims(core);
  if (!claims.size) return;
  const accounts = coreAPI(core).accounts();
  const rt = residentsRuntime(core);
  for (const [personId, claim] of claims) {
    // A full claimant is paid by an obligation; a counted one by a monthly
    // residents flow under the same id, which the line rerates the same way.
    let monthlyMinor = 0;
    if (claim.counted) {
      const flow = rt?.flows.get(claim.obligationId);
      if (!flow || flow.endedAt) continue;
      monthlyMinor =
        flow.amountByContract?.[claim.obligationId] ?? flow.amountMinor;
    } else {
      const obligation = accounts.obligation(claim.obligationId);
      if (!obligation || obligation.endedAt) continue;
      monthlyMinor = obligation.amountMinor;
    }
    const named = core.people.get(personId)?.householdId;
    const m =
      named === undefined ? rt?.store.countedMember(personId) : undefined;
    const household =
      named ??
      (m === undefined
        ? undefined
        : rt!.store.households[rt!.store.household[m]!]?.id);
    if (household === undefined) continue;
    out.set(household, (out.get(household) ?? 0) + monthlyMinor * 12);
  }
}

/** Every household's income against its line today, named and counted. */
export function householdPoverty(core: CoreState): HouseholdPoverty[] {
  const out: HouseholdPoverty[] = [];
  const date = makeIsoDate(core.date);
  const claims = claimIncome(core);
  const priceIndex = sinceOpeningIndex(coreAPI(core), "prices");
  const add = (
    householdId: string,
    placeId: string,
    named: boolean,
    ages: readonly number[],
    annualMinor: number,
    weight: number,
  ) => {
    if (!ages.length) return;
    // A household's income is kept in whole minor units: a counted household's
    // share of its place's workers' pay is a fraction of a worker, and a sum of
    // fractions is not a whole number of cents.
    const incomeMinor = Math.round(annualMinor);
    const children = ages.filter((a) => a < at("povertyAdultAgeFrom")).length;
    const eldestAge = Math.max(...ages);
    const adults = ages.length - children;
    const thresholdMinor = povertyThresholdMinor(
      core,
      ages.length,
      children,
      eldestAge,
      priceIndex,
    );
    out.push({
      householdId,
      placeId,
      named,
      size: ages.length,
      children,
      eldestAge,
      kind:
        children > 0 ? "with-children" : adults <= 1 ? "one-adult" : "adults",
      incomeMinor,
      thresholdMinor,
      poor: incomeMinor < thresholdMinor,
      weight,
    });
  };
  // Named households: their members' jobs and the awards paid to them.
  const awards = new Map<string, number>();
  for (const contract of core.finance.contracts.values()) {
    if (contract.endedAt || !contract.recipientIncome) continue;
    const id = contract.recipientIncome.householdId;
    awards.set(id, (awards.get(id) ?? 0) + awardYearMinor(contract));
  }
  // The welfare line's cash assistance is public assistance, which the
  // Census counts in the income poverty status is computed from.
  const assistance = assistanceIncomeByHousehold(core);
  // Veterans' payments and Supplemental Security Income, which the Census
  // counts too (SSI by the same record for named and counted households).
  const veterans = veteransIncomeByHousehold(core);
  const ssi = ssiIncomeByHousehold(core);
  for (const household of core.households.values()) {
    const ages: number[] = [];
    let income =
      (awards.get(household.id) ?? 0) +
      (assistance.get(household.id) ?? 0) +
      (veterans.get(household.id) ?? 0) +
      (ssi.get(household.id) ?? 0) +
      (claims.get(household.id) ?? 0);
    for (const id of household.memberIds) {
      const person = core.people.get(id);
      if (!person?.alive) continue;
      ages.push(ageOnDate(makeIsoDate(person.birthDate), date));
      const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
      if (job && job.endsAt === undefined) income += jobYearMinor(job);
    }
    add(household.id, household.placeId, true, ages, income, 1);
  }
  // Counted residents: the same line on each record, times its weight. The
  // Census poverty universe leaves out institutional residents, military
  // quarters and college dormitories, so a group-quarters room is no household
  // here (it has no income of its own to measure).
  const rt = residentsRuntime(core);
  if (rt)
    for (const h of rt.store.liveHouseholds()) {
      if (h.quarters) continue;
      const ages = rt.store
        .countedMembers(h)
        .map((m) => ageOn(rt.store.born[m]!, core.date));
      add(
        h.id,
        h.placeId,
        false,
        ages,
        householdIncome(rt, h) + (claims.get(h.id) ?? 0) + (ssi.get(h.id) ?? 0),
        rt.store.weightOf(h),
      );
    }
  return out;
}

/** Each place's share of people living in a household under its line. */
export function povertyByPlace(
  core: CoreState,
): Map<string, { people: number; poor: number }> {
  const out = new Map<string, { people: number; poor: number }>();
  for (const row of householdPoverty(core)) {
    const at = out.get(row.placeId) ?? { people: 0, poor: 0 };
    at.people += row.size * row.weight;
    if (row.poor) at.poor += row.size * row.weight;
    out.set(row.placeId, at);
  }
  return out;
}
