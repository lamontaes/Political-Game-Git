import {
  openingEmploymentCohorts,
  openingEmploymentFromRecordedRoles,
  openingJobStart,
  openingTownJobs,
} from "./opening-employment";
import { createOpeningEmployerCapital } from "./opening-capital";
import {
  departmentGovernment,
  departmentLinkSource,
  departmentOwnersOf,
} from "./opening-department-pay";
import { openingHistoricalCountyOwnerFacts } from "./opening-public-owner";
import {
  prepareOpeningPublicPayAuthorities,
  type OpeningPublicEmployerIdentity,
} from "./opening-public-pay";
import { canonicalOpeningSchedules } from "./opening-work";
import { openingWorkCommitments } from "./modules/work";
import { openingWorkPayrollCalendars } from "./opening-payroll-calendar";
import coreContent from "./data/content.json" with { type: "json" };
import { realLocalities } from "./places";
import {
  characterHistoryContextPersonId,
  createCharacterHistoryContextPeople,
  type CharacterHistoryContextPersonInput,
} from "./opening-people";
import {
  addDays,
  ageOnDate,
  daysBetween,
  isoDateFromParts,
  makeIsoDate,
} from "./kernel/dates";
import {
  placeCountyLandShares,
  placeCountyPopulationShares,
} from "./place-map";
import {
  HOUSEHOLD_MIX_META,
  householdMixForJurisdiction,
  type HouseholdShape,
} from "./household-mix";
import { createStableId, pairKey, stableHash } from "./kernel/ids";
import {
  corePlaceByKey,
  corePlaceByJurisdictionId,
  coreStateJurisdiction,
  type CorePlace,
} from "./place-lookup";
import {
  worldMonthlyHouseholdLivingCosts,
  LIVING_COSTS_SOURCE,
} from "./reference/living-costs-data";
import { openingOrganizationProfiles } from "./opening-org-profiles";
import {
  nationalMedianAnnualWage,
  townJobRate,
  townPayPercentile,
  weeklyHoursOf,
} from "./town-pay";
import { TOWN_PAY_SHAPE_SOURCE } from "./reference/town-pay-shape";
import { dollarsOfPayHours } from "./world-opening-scale";
import { startingMinimumHourlyAt } from "./laws-in-force";
import { FAIR_RENT_SOURCE, hudRentRowFor } from "./hud-rents";
import { householdDailyCostMinor } from "./household-cost";
import {
  TOWN_RESIDENTS_VERSION,
  townHouseholdPeople,
  townHouseholdSkeleton,
  type TownHouseholdSkeleton,
  type TownPersonInput,
} from "./town-households";
import {
  placeGovernmentOrganizations,
  placeLocalGovernmentUnits,
} from "./modules/executive";
import {
  groupQuartersProfileOf,
  outsideLaborForce,
  placeGroupQuarters,
  placeReferencePopulation,
} from "./gov-rules/place-population";
import { PEOPLE_MIND_VERSION } from "./people-mind";
import {
  openingFamilyIndex,
  openingUpbringingTraits,
} from "./opening-upbringing";
import {
  householdOpeningCash,
  medianTransactionBalance,
} from "./starting-cash";
import { placeEarningsOf } from "./residents";
import { householdBalanceDraw } from "./household-balance-draw";
import { seedableTraits } from "./opening-trait-table";
import type { EntityId, IsoDate as WorldDate } from "./kernel/brands";
import {
  createOpeningDraft,
  takeSequence,
  type DraftHousehold,
  type DraftHouseholdLocation,
  type DraftHouseholdMembership,
  type DraftHouseholdMembershipState,
  type DraftKinship,
  type DraftPartnership,
  type DraftPartnershipState,
  type OpeningDraft,
} from "./opening-draft";
import { DEFAULT_CORPUS_VERSION } from "./gov-rules/names-data";
import { drawCanonicalNamedIdentity } from "./person-names";
import {
  defaultPronounsForGender,
  type GenderIdentityKey,
} from "./gov-rules/person-identity";
import { birthCohortGivenName } from "./gov-rules/given-name-cohorts";
import { inventedPersonBirthDate } from "./person-invented-age";
import { SeededRng } from "./kernel/rng";
import moverRates from "../../data/research/migration/mover-rates-acs-2024.json" with { type: "json" };
import { buildOpeningKin, OPENING_KIN } from "./opening-kin";
import {
  BIRTHPLACE_FACT,
  birthOrigin,
  birthplaceSource as bornSource,
  bornInStateShare,
  bornOutsideId,
} from "./person-birthplace";
import {
  partnerAgedHousehold,
  partnershipGeo,
  type Sex,
} from "./opening-partnership";
import { openingFirstBirth } from "./parent-ages";
import { spacedSiblingBirths } from "./sibling-births";
import { distinctSiblingGivenName } from "./sibling-names";
import { openingTemperaments } from "./opening-personality";
import { PARAMETERS, parameter as p } from "./parameters";
import { stopgap } from "./stopgaps";
import {
  GROUP_QUARTERS_TYPES,
  type CoreInput,
  type GroupQuartersType,
  type HouseholdInput,
  type JobInput,
  type OrganizationInput,
  type PersonInput,
  type HuskInput,
  type PersonId,
  type Source,
} from "./types";

export interface PopulationOptions {
  seed: string;
  placeKey?: string;
  startedAt: string;
  /**
   * The date the creator's age (`playerAge`) is read on, when the world is built before its start
   * date and run forward to it (src/core2/pre-start.ts): the player is the age they read on the start date.
   * Defaults to `startedAt`.
   */
  cohortsOn?: string;
  minimumPeople?: number;
  /** Opening generation only; false preserves the original canonical employment projection. */
  openingEmployment?: boolean;
  /** Independent schedule import switch; runtime can also disable scheduled work. */
  scheduledWork?: boolean;
  /**
   * The age the New game creator chose for the player. The opening may not
   * hold it (a hamlet's few households), and a grown resident lives in any
   * kind of household, so the search draws every shape the place shows.
   */
  playerAge?: number;
  /**
   * The gender the creator chose, when a woman or a man: the resident of the
   * chosen age is searched for among that sex, so the household beside them is
   * the place's own for it (a town with nobody of that age and sex draws more
   * households until one holds them, the way it does for the age).
   */
  playerGender?: string;
  /**
   * Households (by id) that get kin outside the home. Absent means
   * every household, as the opening has always built it; an empty list leaves
   * kin out, so the order of the opening can change (the entrant, the kept
   * set and the deep past are decided before kin are added).
   */
  kinHouseholdIds?: ReadonlySet<string>;
}

interface CountyContext {
  place: CorePlace;
  share: number;
}

interface HouseholdPlan {
  stableKey: string;
  id: EntityId;
  skeleton: TownHouseholdSkeleton;
  inputs: readonly CharacterHistoryContextPersonInput[];
  ids: readonly EntityId[];
  countyId?: EntityId;
  /** P15: members who are grown children of `grownChildParents` (opening-partnership.ts). */
  grownChildren?: readonly number[];
  grownChildParents?: readonly number[];
  /** A group-quarters room's type; absent for a household. */
  quarters?: GroupQuartersType;
}

/** Each [child, parent] member pair of a household: children under 18 with every adult, and a grown child with their parent. */
function parentChildMembers(plan: HouseholdPlan): [number, number][] {
  // Roommates in group quarters are not family.
  if (plan.quarters) return [];
  // The household's parents: its adults other than grown children living at
  // home, and old enough to have had the child (a grown sibling is not a
  // parent of the younger children).
  const members = plan.skeleton.members;
  const adults = members.flatMap((member, index) =>
    member.role === "adult" && !plan.grownChildren?.includes(index)
      ? [index]
      : [],
  );
  const pairs = members.flatMap((member, child) =>
    member.role === "child"
      ? adults
          .filter(
            (parent) =>
              members[parent]!.age - member.age >= p("minimumParentAgeAtBirth"),
          )
          .map((parent) => [child, parent] as [number, number])
      : [],
  );
  for (const child of plan.grownChildren ?? [])
    for (const parent of plan.grownChildParents ?? [])
      pairs.push([child, parent]);
  return pairs;
}

type FamilyLink = NonNullable<CoreInput["familyLinks"]>[number];

export const POPULATION_VERSION = "p8-population-v1";
const GENERATED_PROVENANCE = {
  kind: "generated" as const,
  generatorKey: TOWN_RESIDENTS_VERSION,
};

/** Geography is distinct from government: a county area need not have a county council. */
function countyContexts(place: CorePlace): readonly CountyContext[] {
  const population = place.sourceGeoid
    ? placeCountyPopulationShares(place.sourceGeoid)
    : [];
  const land = place.sourceGeoid
    ? new Map(placeCountyLandShares(place.sourceGeoid))
    : new Map<string, number>();
  const rows: CountyContext[] = [];
  for (const [geoid, populationShare] of population) {
    const county = corePlaceByKey(`county:${geoid}`);
    if (county)
      rows.push({
        place: county,
        share: populationShare ?? land.get(geoid) ?? p("zero"),
      });
  }
  if (rows.length > p("zero")) return rows;
  // Declared county equivalents use the same identity loader; this also admits municipios.
  for (const unit of placeLocalGovernmentUnits(place).counties) {
    const county = unit.countyGeoid
      ? corePlaceByKey(`county:${unit.countyGeoid}`)
      : null;
    if (county && !rows.some((row) => row.place.key === county.key))
      rows.push({ place: county, share: p("one") });
  }
  return rows;
}

/**
 * The counties a place lies in, by their names, as the world records them on
 * its metadata (`countyNames`); empty where the place has none or is unknown.
 */
export function placeCountyNames(placeKey: string): string {
  const place = corePlaceByKey(placeKey);
  return place
    ? countyContexts(place)
        .map((county) => county.place.displayName)
        .join("; ")
    : "";
}

/** The minimum wage in force on a date at a place, from the starting law, in dollars an hour; null where none is recorded. */

/** An initialization identity choice among real records, never a behavioral roll. */
function selectedPlace(
  options: PopulationOptions,
  minimumPeople: number,
): CorePlace {
  if (options.placeKey !== undefined) {
    const place = corePlaceByKey(options.placeKey);
    if (!place || place.scope !== "locality")
      throw new Error(
        `Population requires a recorded locality: ${options.placeKey}`,
      );
    return place;
  }
  let selected: CorePlace | undefined;
  let selectedHash: string | undefined;
  for (const place of realLocalities()) {
    if (place.scope !== "locality" || !place.sourceGeoid) continue;
    if (
      (placeReferencePopulation(place.sourceGeoid, options.seed)?.value ??
        p("zero")) < minimumPeople
    )
      continue;
    if (countyContexts(place).length !== p("one")) continue;
    const hash = stableHash(
      `${POPULATION_VERSION}:place:${options.seed}:${place.key}`,
    );
    if (selectedHash === undefined || hash < selectedHash) {
      selected = place;
      selectedHash = hash;
    }
  }
  if (!selected)
    throw new Error(
      "No real locality with a sourced county context fits the requested opening cohort.",
    );
  return selected;
}

/**
 * Whole counts for shares of a total: each part's floor, then one more to
 * the parts with the largest remainders (the first of equals first) until
 * the parts sum to the rounded total. No draw decides who gets one.
 */
function wholeShares(exact: readonly number[]): number[] {
  const whole = exact.map((value) => Math.floor(value));
  let left =
    Math.round(exact.reduce((sum, value) => sum + value, p("zero"))) -
    whole.reduce((sum, value) => sum + value, p("zero"));
  const order = exact
    .map((_, i) => i)
    .sort((a, b) => exact[b]! - whole[b]! - (exact[a]! - whole[a]!) || a - b);
  for (const i of order) {
    if (left <= p("zero")) break;
    whole[i]! += p("one");
    left -= p("one");
  }
  return whole;
}

/**
 * Each group-quarters type's residents in the opening's sample of `sample`
 * people: this world's count of the type in the town (its century,
 * town-century.ts) in the sample's proportion of the town's people. Empty
 * where the town has none.
 */
function groupQuartersSample(
  place: CorePlace,
  sample: number,
  seed: string,
): [GroupQuartersType, number][] {
  const row = placeGroupQuarters(place.sourceGeoid, seed);
  const people = place.sourceGeoid
    ? placeReferencePopulation(place.sourceGeoid, seed)?.value
    : undefined;
  if (!row || !(row.total > p("zero")) || !people || !(people > p("zero")))
    return [];
  const whole = wholeShares(
    GROUP_QUARTERS_TYPES.map(
      (type) => (row.byType[type] * sample) / Math.max(people, row.total),
    ),
  );
  return GROUP_QUARTERS_TYPES.flatMap((type, i) =>
    whole[i]! > p("zero")
      ? [[type, whole[i]!] as [GroupQuartersType, number]]
      : [],
  );
}

/**
 * What the opening leaves for later wherever a type of group quarters
 * opens: the engines that read room records as households, one marker each.
 */
function groupQuartersStopgaps(type: GroupQuartersType): void {
  stopgap("SG-GQ-crime-exposure");
  stopgap("SG-GQ-home-backdrop");
  if (type === "juvenile") stopgap("SG-GQ-juvenile-school");
  if (type === "military") stopgap("SG-GQ-military-pay");
}

function estimatedSource(
  startedAt: string,
  citation: string,
  estimatedFrom: string,
): Source {
  return { tag: "ESTIMATED", citation, asOf: startedAt, estimatedFrom };
}

function pair(left: EntityId, right: EntityId): readonly [EntityId, EntityId] {
  return left < right ? [left, right] : [right, left];
}

function yearsBefore(date: WorldDate, years: number): WorldDate {
  const [year, month, day] = date.split("-").map(Number);
  try {
    return isoDateFromParts(year! - years, month!, day!);
  } catch {
    // The only valid source date that becomes invalid in another year is leap day.
    return isoDateFromParts(year! - years, month!, day! - p("one"));
  }
}

/**
 * The town's households, locations, memberships, partnerships and kinships,
 * appended to the draft once as whole tables, in the order and with the ids
 * the old engine's family writer gave them.
 */
function withFamilyContext(
  draft: OpeningDraft,
  plans: readonly HouseholdPlan[],
): OpeningDraft {
  const households: DraftHousehold[] = [];
  const locations: DraftHouseholdLocation[] = [];
  const memberships: DraftHouseholdMembership[] = [];
  const membershipStates: DraftHouseholdMembershipState[] = [];
  const kinships: DraftKinship[] = [];
  const partnerships: DraftPartnership[] = [];
  const partnershipStates: DraftPartnershipState[] = [];
  const nextSequence = () => takeSequence(draft);
  for (const plan of plans) {
    const provenance = GENERATED_PROVENANCE;
    const today = draft.currentDate;
    const label = plan.inputs[p("zero")]!.familyName;
    households.push({
      id: plan.id,
      stableKey: plan.stableKey,
      sequence: nextSequence(),
      formedAt: today,
      label,
      provenance,
    });
    const locationKey = `${plan.stableKey}:location`;
    const home = plan.inputs[p("zero")]!.homeJurisdictionId;
    locations.push({
      id: createStableId("household-location", `${draft.id}:${locationKey}`),
      stableKey: locationKey,
      sequence: nextSequence(),
      householdId: plan.id,
      effectiveAt: today,
      jurisdictionId: home,
      label:
        corePlaceByJurisdictionId(home)?.displayName ??
        draft.jurisdictions[home]!.name,
      kind: "residence:home",
      provenance,
      supersedesLocationId: null,
    });
    plan.ids.forEach((personId, member) => {
      const key = `${plan.stableKey}:membership:${member}`;
      const id = createStableId("household-membership", `${draft.id}:${key}`);
      memberships.push({
        id,
        stableKey: key,
        sequence: nextSequence(),
        personId,
        householdId: plan.id,
        startedAt: today,
        provenance,
      });
      const stateKey = `${key}:state:initial`;
      membershipStates.push({
        id: createStableId(
          "household-membership-state",
          `${draft.id}:${stateKey}`,
        ),
        stableKey: stateKey,
        sequence: nextSequence(),
        membershipId: id,
        effectiveAt: today,
        status: "resident",
        residenceRole: "primary",
        kind:
          plan.skeleton.members[member]!.role === "child" ||
          plan.grownChildren?.includes(member)
            ? "resident:child"
            : plan.skeleton.shape === "housemates"
              ? "resident:roommate"
              : member === p("one")
                ? "resident:spouse"
                : "resident:member",
        provenance,
        supersedesStateId: null,
      });
    });
    const adults = plan.skeleton.members
      .map((member, index) => ({ ...member, index }))
      .filter((member) => member.role === "adult");
    if (
      plan.skeleton.shape === "couple" ||
      plan.skeleton.shape === "couple-with-children"
    ) {
      const key = `${plan.stableKey}:partnership`;
      const id = createStableId("partnership", `${draft.id}:${key}`);
      const startedAt = yearsBefore(
        today,
        Math.max(
          p("zero"),
          Math.min(...adults.map((adult) => adult.age)) -
            p("marriageReferenceAge"),
        ),
      );
      partnerships.push({
        id,
        stableKey: key,
        sequence: nextSequence(),
        personIds: pair(plan.ids[p("zero")]!, plan.ids[p("one")]!),
        startedAt,
        kind: "legal:marriage",
        provenance,
      });
      const stateKey = `${key}:state:initial`;
      partnershipStates.push({
        id: createStableId("partnership-state", `${draft.id}:${stateKey}`),
        stableKey: stateKey,
        sequence: nextSequence(),
        partnershipId: id,
        effectiveAt: startedAt,
        status: "active",
        provenance,
        supersedesStateId: null,
      });
    }
    for (const [child, parent] of parentChildMembers(plan)) {
      const key = `${plan.stableKey}:kinship:${child}:${parent}`;
      kinships.push({
        id: createStableId("kinship", `${draft.id}:${key}`),
        stableKey: key,
        sequence: nextSequence(),
        personIds: pair(plan.ids[child]!, plan.ids[parent]!),
        establishedAt: plan.inputs[child]!.birthDate,
        kind: "lineal:parent-child",
        provenance,
      });
    }
  }
  draft.history.households.push(...households);
  draft.history.householdLocations.push(...locations);
  draft.history.householdMemberships.push(...memberships);
  draft.history.householdMembershipStates.push(...membershipStates);
  draft.history.kinshipRelationships.push(...kinships);
  draft.history.partnerships.push(...partnerships);
  draft.history.partnershipStates.push(...partnershipStates);
  return draft;
}

/** One-time legacy-source importer; no legacy clock, world generation or advance. */
/**
 * Whether a person lives in a household, not in group quarters (a dormitory,
 * a cell, a barracks or a nursing-home room): the player starts in a
 * household, as every resident did before group quarters were counted.
 */
export function inHousehold(
  input: Pick<CoreInput, "households">,
): (person: { householdId?: string }) => boolean {
  const rooms = new Set(
    (input.households ?? [])
      .filter((home) => home.quarters)
      .map((home) => home.id),
  );
  return (person) =>
    !rooms.size || !person.householdId || !rooms.has(person.householdId);
}

export function buildPopulation(options: PopulationOptions): CoreInput {
  const target = options.minimumPeople ?? p("targetPopulation");
  if (!Number.isSafeInteger(target) || target < p("one"))
    throw new Error("Opening population must be a positive whole count.");
  const startedAt = makeIsoDate(options.startedAt);
  const cohortsOn = makeIsoDate(options.cohortsOn ?? options.startedAt);
  const place = selectedPlace(options, target);
  // Record the draw before whole households, the player's age and the
  // warm-up can change the headcount. A custom size is its own request.
  const real = place.sourceGeoid
    ? placeReferencePopulation(place.sourceGeoid, options.seed)?.value
    : undefined;
  const wholeTown =
    options.minimumPeople === undefined &&
    real !== undefined &&
    real >= p("one") &&
    real <= target;
  const minimumPeople = wholeTown ? real : target;
  const town = place.context.jurisdiction.id;
  // The floor the opening's pay rests on is the minimum wage the starting law
  // gives on the start date (dollars an hour), not a later year's rate.
  const startMinimumHourly = startingMinimumHourlyAt(
    options.seed,
    place.key,
    startedAt,
  );
  const counties = countyContexts(place);
  const jurisdictions = new Map([[town, place.context.jurisdiction]]);
  if (place.stateJurisdictionKey) {
    const state = coreStateJurisdiction(place.stateJurisdictionKey);
    if (state) jurisdictions.set(state.id, state);
  }
  for (const county of counties)
    jurisdictions.set(
      county.place.context.jurisdiction.id,
      county.place.context.jurisdiction,
    );
  const seedWorld = createOpeningDraft({
    seed: `${POPULATION_VERSION}:${options.seed}:${place.key}`,
    currentDate: startedAt,
    jurisdictions: [...jurisdictions.values()],
  });
  const mix = householdMixForJurisdiction(town, options.seed);
  const source = estimatedSource(
    startedAt,
    `${HOUSEHOLD_MIX_META.source} ${TOWN_RESIDENTS_VERSION}; ${place.context.jurisdiction.provenance.source ?? "recorded locality identity"}; ${LIVING_COSTS_SOURCE}; ${FAIR_RENT_SOURCE}; Federal Reserve SCF 2022 Tables 1/6; src/core2/opening-upbringing.ts.`,
    `Generated opening cohort at ${startedAt}; household mix from the town's own century (${mix.basis}), identities from existing Gazetteer/territory provider. This is not an observed census roster. Opening money is a household SCF reserve or labeled expense buffer, apportioned among adults; costs are CES categories plus a hypothetical HUD shelter budget, not observed bills.`,
  );
  stopgap("SG-P8-family-network-coverage");
  const gaps = new Set<string>([
    `Opening vintage: ${startedAt} household and population estimates are calibrated from the latest source vintages, which calibrate the world without dating it.`,
    "Deep past: schools, faith, losses, earlier residences and earlier jobs are absent unless the canonical opening generator establishes them; no event inferred from a trait.",
    "Labor context: no school enrollment, primary care responsibility, pensions, business books or funded public staffing imported; canonical matcher reads the records actually present.",
    "Money: CES nonhousing categories and a hypothetical HUD shelter budget exclude actual tenure, debts, taxes, insurance contracts and medical service bills; no housing contract is invented.",
  ]);
  if (counties.length === p("zero"))
    gaps.add(
      `County context absent from existing geographic/county-equivalent records for ${place.displayName}; no county authority invented.`,
    );
  if (counties.length > p("one"))
    gaps.add(
      "County allocation keeps whole households by largest population-share deficit; existing job and pay sources retain their own multi-county blend/first-area semantics.",
    );
  const plans: HouseholdPlan[] = [];
  const inputs: CharacterHistoryContextPersonInput[] = [];
  const allocated = new Map(
    counties.map((county) => [county.place.key, p("zero")]),
  );
  const totalShare = counties.reduce(
    (sum, county) => sum + county.share,
    p("zero"),
  );
  // P15: members are aged from the place's records by household type, and
  // some housemates are a parent and grown child (opening-partnership.ts).
  // Then the household's children, minor and grown, are born months apart.
  const drawHousehold = (index: number, shape?: HouseholdShape) =>
    distinctHouseholdNames(spaceSiblings(drawAged(index, shape)));
  // No two people in a household carry one full name (a father and his grown
  // son both "Andrew Yarbrough"): a repeat takes another given name.
  const distinctHouseholdNames = (drawn: ReturnType<typeof drawAged>) => {
    const taken: string[] = [];
    const seen = new Set<string>();
    const people = drawn.people.map((person) => {
      const key = `${person.givenName}|${person.familyName}`.toLowerCase();
      const givenName = seen.has(key)
        ? distinctSiblingGivenName(
            seedWorld.seed,
            person.stableKey,
            { ...person, gender: person.identity?.gender },
            [...taken, person.givenName],
          )
        : person.givenName;
      taken.push(givenName);
      seen.add(`${givenName}|${person.familyName}`.toLowerCase());
      return givenName === person.givenName ? person : { ...person, givenName };
    });
    return people.every((person, n) => person === drawn.people[n])
      ? drawn
      : { ...drawn, people };
  };
  const spaceSiblings = (drawn: ReturnType<typeof drawAged>) => {
    const siblings = drawn.skeleton.members.flatMap((member, n) =>
      member.role === "child" || drawn.grownChildren.includes(n) ? [n] : [],
    );
    if (!siblings.length) return drawn;
    const people = [...drawn.people];
    const parents = drawn.skeleton.members.flatMap((member, n) =>
      member.role === "adult" && !drawn.grownChildren.includes(n) ? [n] : [],
    );
    const firstBirth = () =>
      openingFirstBirth(
        cohortsOn,
        parents.map((n) => people[n]!.birthDate),
      );
    // Parents a year of age apart on the opening day are two apart on the day
    // the player's age is read, where the older has a birthday in between:
    // where a child needs them near in age, that birthday falls after it.
    const oldestChild = siblings.map((n) => people[n]!.birthDate).sort()[0]!;
    if (parents.length > p("one") && oldestChild < firstBirth()) {
      const older = parents.reduce((a, b) =>
        people[a]!.birthDate <= people[b]!.birthDate ? a : b,
      );
      const born = makeIsoDate(people[older]!.birthDate);
      const age = ageOnDate(born, startedAt);
      if (ageOnDate(born, cohortsOn) > age)
        people[older] = {
          ...people[older]!,
          birthDate: addDays(yearsBefore(cohortsOn, age + p("one")), p("one")),
        };
    }
    const earliest = parents.length ? firstBirth() : undefined;
    const births = spacedSiblingBirths(
      startedAt,
      siblings.map((n) => drawn.people[n]!.birthDate),
      siblings.map(() => earliest),
    );
    const members = [...drawn.skeleton.members];
    const siblingNames: string[] = [];
    siblings.forEach((n, i) => {
      const person = people[n]!;
      const givenName = distinctSiblingGivenName(
        seedWorld.seed,
        person.stableKey,
        { ...person, gender: person.identity?.gender },
        siblingNames,
      );
      siblingNames.push(givenName);
      people[n] = { ...person, givenName, birthDate: births[i]! };
      members[n] = {
        ...members[n]!,
        age: ageOnDate(makeIsoDate(births[i]!), startedAt),
      };
    });
    return { ...drawn, people, skeleton: { ...drawn.skeleton, members } };
  };
  // A resident the opening adds by stable key, sex and age: a household's new
  // member (P15) or a group-quarters resident.
  const addPerson = (
    key: string,
    sex: Sex,
    age: number,
    familyName?: string,
  ): TownPersonInput => {
    const identity = {
      gender: sex,
      pronouns: defaultPronounsForGender(sex),
    };
    const named = drawCanonicalNamedIdentity(
      new SeededRng(seedWorld.seed).fork(key).fork("name"),
      identity,
      { corpusVersion: DEFAULT_CORPUS_VERSION },
    );
    const birthDate = inventedPersonBirthDate(
      new SeededRng(seedWorld.seed).fork(`${key}:p15-birth`),
      {
        role: "household-member",
        referenceDate: startedAt,
        age,
        placement: "drawn-exact",
      },
    );
    const surname = familyName ?? named.familyName;
    return {
      stableKey: key,
      givenName: birthCohortGivenName(seedWorld.seed, key, {
        givenName: named.givenName,
        familyName: surname,
        birthDate,
        gender: sex,
      }),
      familyName: surname,
      identity,
      birthDate,
      homeJurisdictionId: town,
    };
  };
  const drawAged = (index: number, shape?: HouseholdShape) =>
    partnerAgedHousehold({
      seed: options.seed,
      geo: partnershipGeo(corePlaceByJurisdictionId(town)?.sourceGeoid),
      skeleton: townHouseholdSkeleton(
        seedWorld.seed,
        town,
        index,
        shape,
        options.seed,
      ),
      people: townHouseholdPeople(
        {
          seed: seedWorld.seed,
          startedAt: seedWorld.startedAt,
          worldSeed: options.seed,
        },
        town,
        index,
        shape,
      ),
      rebirth: (person, age, sex) => {
        const birthDate = inventedPersonBirthDate(
          new SeededRng(seedWorld.seed).fork(`${person.stableKey}:p15-birth`),
          {
            role: "household-member",
            referenceDate: startedAt,
            age,
            placement: "drawn-exact",
          },
        );
        // A sex drawn with age brings its own pronouns and first name.
        const identity =
          sex && sex !== person.identity?.gender
            ? { gender: sex, pronouns: defaultPronounsForGender(sex) }
            : person.identity;
        const drawnName =
          identity === person.identity || !identity
            ? person.givenName
            : drawCanonicalNamedIdentity(
                new SeededRng(seedWorld.seed)
                  .fork(`${person.stableKey}:p15-sex`)
                  .fork("name"),
                identity,
                { corpusVersion: DEFAULT_CORPUS_VERSION },
              ).givenName;
        const gender = identity?.gender as GenderIdentityKey | undefined;
        return {
          ...person,
          birthDate,
          ...(identity ? { identity } : {}),
          givenName: gender
            ? birthCohortGivenName(seedWorld.seed, person.stableKey, {
                givenName: drawnName,
                familyName: person.familyName,
                birthDate,
                gender,
              })
            : drawnName,
        };
      },
      addPerson,
    });
  const addPlan = (
    stableKey: string,
    {
      skeleton,
      people: householdPeople,
      grownChildren,
      grownChildParents,
    }: ReturnType<typeof drawHousehold>,
    quarters?: GroupQuartersType,
  ) => {
    const county = [...counties].sort((left, right) => {
      const gap = (row: CountyContext) =>
        (totalShare > p("zero")
          ? row.share / totalShare
          : p("one") / counties.length) *
          (inputs.length + householdPeople.length) -
        allocated.get(row.place.key)!;
      return (
        gap(right) - gap(left) || left.place.key.localeCompare(right.place.key)
      );
    })[p("zero")];
    if (county)
      allocated.set(
        county.place.key,
        allocated.get(county.place.key)! + householdPeople.length,
      );
    plans.push({
      stableKey,
      id: createStableId("household", `${seedWorld.id}:${stableKey}`),
      skeleton,
      inputs: householdPeople,
      ids: householdPeople.map((person) =>
        characterHistoryContextPersonId(seedWorld, person.stableKey),
      ),
      ...(county ? { countyId: county.place.context.jurisdiction.id } : {}),
      ...(grownChildren.length ? { grownChildren, grownChildParents } : {}),
      ...(quarters ? { quarters } : {}),
    });
    inputs.push(...householdPeople);
  };
  const addHousehold = (
    index: number,
    drawn: ReturnType<typeof drawHousehold>,
  ) => addPlan(`${TOWN_RESIDENTS_VERSION}:${town}:household:${index}`, drawn);
  // Group quarters (CTO, Nov 1): the place's Census count of residents in
  // college housing, prisons, nursing homes, barracks and other quarters is
  // part of its population, so their share of the sample is carved out of
  // the same draw, and households are drawn for the rest only.
  const quartersSample = groupQuartersSample(
    place,
    minimumPeople,
    options.seed,
  );
  const quartersPeople = quartersSample.reduce(
    (sum, [, count]) => sum + count,
    p("zero"),
  );
  let index = p("zero");
  for (; inputs.length < minimumPeople - quartersPeople; index += p("one"))
    addHousehold(index, drawHousehold(index));
  // The age the New game creator chose (`playerAge`): a town whose own
  // households hold nobody that age draws its next households, in the
  // place's own split of every kind of household (the nation's where the
  // place shows none), and the first holding a person that age moves in,
  // every member aged from the place's records as above, so the player is a
  // resident who lived that age's life. A town may go without, and a town
  // with no household of its own (every resident in group quarters: a
  // colony, a dormitory, a barracks) gets none for the player; a new game
  // passes it over (src/bench/world.ts `passOver`).
  const everyShape = mix.shares.some(([, share]) => share > p("zero"))
    ? mix.shares.filter(([, share]) => share > p("zero"))
    : householdMixForJurisdiction(null, options.seed).shares;
  const playerAge = options.playerAge;
  const playerSex =
    options.playerGender === "female" || options.playerGender === "male"
      ? options.playerGender
      : undefined;
  const ofPlayerAge = (person: CharacterHistoryContextPersonInput) =>
    ageOnDate(makeIsoDate(person.birthDate), cohortsOn) === playerAge &&
    (!playerSex || person.identity?.gender === playerSex);
  if (playerAge !== undefined && inputs.length && !inputs.some(ofPlayerAge)) {
    const total = everyShape.reduce((sum, [, share]) => sum + share, p("zero"));
    // Searched no further than as many households again as the town has, and
    // never fewer than the floor: a town of a few people has a few households.
    const last =
      index + Math.max(plans.length, p("cohortSearchMinimumHouseholds"));
    for (; index <= last; index += p("one")) {
      let point =
        new SeededRng(seedWorld.seed)
          .fork(`${TOWN_RESIDENTS_VERSION}:${town}:household:${index}:cohort`)
          .next() * total;
      const shape =
        everyShape.find(([, share]) => (point -= share) < p("zero"))?.[0] ??
        everyShape.at(-1)![0];
      const drawn = drawHousehold(index, shape);
      if (drawn.people.some(ofPlayerAge)) {
        addHousehold(index, drawn);
        index += p("one");
        break;
      }
    }
  }
  // The group-quarters rooms, after the player's age is found, so a
  // resident of group quarters never stands in for the player.
  const roomMembers = p("groupQuartersRoomMembers");
  for (const [type, count] of quartersSample) {
    groupQuartersStopgaps(type);
    // Each age band and sex holds its share of the type's residents, whole
    // by largest remainder, and their ages spread evenly across the band:
    // who lives here is generated, never rolled.
    stopgap("SG-GQ-ages-by-type");
    const profile = groupQuartersProfileOf(type);
    const shares = profile.ages.reduce(
      (sum, [, , share]) => sum + share!,
      p("zero"),
    );
    const cells = profile.ages.flatMap(([low, high, share]) =>
      (["female", "male"] as const).map((sex) => ({
        low: low!,
        high: high!,
        sex,
        exact:
          (count *
            share! *
            (sex === "female"
              ? profile.female.share
              : p("one") - profile.female.share)) /
          shares,
      })),
    );
    const residents: { sex: Sex; age: number }[] = [];
    wholeShares(cells.map((cell) => cell.exact)).forEach((n, i) => {
      const { low, high, sex } = cells[i]!;
      const span = high - low + p("one");
      for (let k = p("zero"); k < n; k += p("one"))
        residents.push({
          sex,
          age: low + Math.floor(((k + p("half")) * span) / n),
        });
    });
    // Residents of the same sex share a room in age order, this many at a
    // time (TUNABLE).
    stopgap("SG-GQ-room-size");
    let room = p("zero");
    for (const sex of ["female", "male"] as const) {
      const ofSex = residents.filter((row) => row.sex === sex);
      for (let at = p("zero"); at < ofSex.length; at += roomMembers) {
        const stableKey = `${TOWN_RESIDENTS_VERSION}:${town}:quarters:${type}:${room}`;
        const people = ofSex
          .slice(at, at + roomMembers)
          .reverse()
          .map((row, member) =>
            addPerson(`${stableKey}:${member}`, sex, row.age),
          );
        addPlan(
          stableKey,
          {
            skeleton: {
              index: room,
              shape: "housemates",
              members: people.map((person) => {
                const age = ageOnDate(makeIsoDate(person.birthDate), startedAt);
                return {
                  age,
                  role:
                    age < p("votingAge")
                      ? ("child" as const)
                      : ("adult" as const),
                };
              }),
            },
            people,
            grownChildren: [],
            grownChildParents: [],
          },
          type,
        );
        room += p("one");
      }
    }
  }
  // People in institutions and in the armed forces hold and seek no
  // civilian job (the same rule as a person in custody).
  const outsideLaborForceIds = new Set(
    plans.flatMap((plan) => (outsideLaborForce(plan.quarters) ? plan.ids : [])),
  );
  const world = withFamilyContext(
    createCharacterHistoryContextPeople(seedWorld, inputs),
    plans,
  );
  const countyGeoidByPerson = new Map<string, string>();
  // A place with no county of its own (an island area's) groups its workers
  // under its state-equivalent.
  const stateEquivalentRow = place.sourceGeoid?.slice(0, 2) || undefined;
  for (const plan of plans) {
    const county = counties.find(
      (row) => row.place.context.jurisdiction.id === plan.countyId,
    );
    const geoid = county?.place.sourceGeoid ?? stateEquivalentRow;
    if (geoid) for (const id of plan.ids) countyGeoidByPerson.set(id, geoid);
  }
  stopgap("SG-P8-authored-job-mix");
  // The town's own jobs hire toward the employment the world has on its first
  // day, the same cohorts the second pass fills toward.
  const cohorts = openingEmploymentCohorts(
    world,
    options.seed,
    countyGeoidByPerson,
    undefined,
    outsideLaborForceIds,
  );
  openingTownJobs(
    world,
    {
      id: town,
      ...(place.sourceGeoid ? { sourceGeoid: place.sourceGeoid } : {}),
    },
    placeGovernmentOrganizations(place, startedAt),
    {
      employmentTarget: cohorts.employmentTarget,
      cohortOf: cohorts.quotaByPerson,
      cohortTargets: new Map(
        [...cohorts.ageTargets].map(([key, row]) => [key, row.target]),
      ),
    },
    outsideLaborForceIds,
  );
  const employmentSource = estimatedSource(
    startedAt,
    "src/core2/data/jobs/industry-growth.json src/core2/opening-town-jobs.ts",
    "Existing deterministic matcher and authored workplace/role mix, interpreted as an opening estimate; employment vintages are not observed opening-day jobs.",
  );
  const roles = new Map(
    world.history.workRoles
      .filter((role) => role.effectiveAt <= startedAt)
      .map((role) => [role.workRelationshipId, role]),
  );
  const workById = new Map(
    world.history.workRelationships.map((relationship) => [
      relationship.id,
      relationship,
    ]),
  );
  const openingStatuses = new Map(
    world.history.workStatuses
      .filter((row) => row.effectiveAt <= startedAt)
      .map((row) => [row.workRelationshipId, row.status]),
  );
  const jobs: JobInput[] = [];
  const jobByPerson = new Map<string, JobInput>();
  for (const relationship of world.history.workRelationships) {
    const role = roles.get(relationship.id);
    if (
      !role ||
      !relationship.organizationId ||
      relationship.startedAt > startedAt ||
      openingStatuses.get(relationship.id) !== "active" ||
      relationship.compensation !== "paid"
    )
      continue;
    const hoursDaily = weeklyHoursOf(role) / p("daysPerWeek");
    const percentile = townPayPercentile(
      daysBetween(relationship.startedAt, startedAt) / p("daysPerMeanYear"),
    );
    const payWorld = { seed: options.seed, startedAt: options.startedAt };
    const rate = townJobRate(
      role.occupationClassification,
      percentile,
      startMinimumHourly,
      payWorld,
    );
    const fallbackAnnual = role.occupationClassification
      ? nationalMedianAnnualWage(role.occupationClassification, payWorld)
      : null;
    // A role with no occupation the pay relationship knows is paid a year of the world's own
    // median pay.
    const hourlyMinor =
      rate?.hourlyMinor ??
      ((fallbackAnnual ??
        dollarsOfPayHours(
          p("annualWorkHours") * p("medianPayShareOfAverage"),
          options.seed,
          options.startedAt,
        )) *
        p("minorPerDollar")) /
        p("annualWorkHours");
    if (!rate)
      gaps.add(
        `Estimated pay fallback for ${role.occupationClassification ?? role.title}; retained recorded job, no measured local wage claimed.`,
      );
    const wageCitation = TOWN_PAY_SHAPE_SOURCE;
    const job: JobInput = {
      id: relationship.id,
      personId: relationship.personId,
      organizationId: relationship.organizationId,
      title: role.title,
      ...(role.occupationClassification
        ? { occupationClassification: role.occupationClassification }
        : {}),
      hoursDaily,
      hourlyMinor: Math.round(hourlyMinor),
      wageDailyMinor: Math.round(hourlyMinor * hoursDaily),
      source: estimatedSource(
        startedAt,
        `${wageCitation} ${employmentSource.citation}`,
        `${rate ? `SOC ${rate.soc}, percentile ${rate.percentile}, the nation's pay for the work` : "National same-occupation median or registered missing-occupation fallback"}; weekly hours from the generated role; calendar-day average. Job tenure, wage and minimum floor are opening proxies, not historical contracts.`,
      ),
    };
    jobs.push(job);
    jobByPerson.set(job.personId, job);
  }
  const openingAllocation =
    options.openingEmployment === false
      ? {
          jobs: [],
          startedAtByJob: new Map<string, WorldDate>(),
          templateJobIdByJob: new Map<string, string>(),
          receipt: { enabled: false, omitted: [], ageTargets: [] },
        }
      : openingEmploymentFromRecordedRoles(
          world,
          town,
          options.seed,
          undefined,
          countyGeoidByPerson,
          undefined,
          startMinimumHourly ?? undefined,
          outsideLaborForceIds,
        );
  for (const job of openingAllocation.jobs) {
    jobs.push(job);
    jobByPerson.set(job.personId, job);
  }
  // When each opening job was taken, by one rule (openingJobStart): the
  // opening's own hires carry it from the allocation; a relationship the
  // world wrote is estimated the same way (its own start is the old median
  // estimate). The person's history and their tenure (the work commitment's
  // heldSince) read the same date.
  const formedAtByOrganization = new Map(
    world.history.organizations.map((row) => [row.id, row.formedAt]),
  );
  const openingStartOf = (jobId: string): WorldDate => {
    const allocated = openingAllocation.startedAtByJob.get(jobId);
    if (allocated) return allocated;
    const relationship = workById.get(jobId as EntityId);
    const person = relationship && world.people[relationship.personId];
    if (!relationship || !person)
      throw new Error("Opening job has no admitted source start date.");
    return openingJobStart({
      seed: options.seed,
      personId: relationship.personId,
      birthDate: person.birthDate,
      ...(relationship.organizationId &&
      formedAtByOrganization.get(relationship.organizationId)
        ? {
            formedAt: formedAtByOrganization.get(relationship.organizationId)!,
          }
        : {}),
      currentDate: world.currentDate,
    });
  };

  if (openingAllocation.receipt.omitted.length)
    gaps.add(
      "Unsupported opening workplace/occupation shares remain omitted; unassigned actors are not declared unemployed.",
    );
  if (openingAllocation.receipt.ageTargets.length)
    gaps.add(
      "Opening employment reads the nation's age pattern at this world's own employment; no place has a rate of its own until the world's regional economy gives it one.",
    );
  const publicPayIdentities: OpeningPublicEmployerIdentity[] = [];
  const departmentOwners = departmentOwnersOf(place);
  const historicalCountyPayingOwnerIds: Record<string, string> = {};
  const profiles = openingOrganizationProfiles(world);
  const organizations: OrganizationInput[] = world.history.organizations.map(
    (organization) => {
      const profile = profiles.get(organization.id)!;
      const publicOwner = openingHistoricalCountyOwnerFacts({
        organizationId: organization.id,
        organizationStableKey: organization.stableKey,
        worldId: world.id,
        name: profile.name,
        classification: profile.classification,
        placeId: profile.locationJurisdictionId ?? town,
        startedAt,
      });
      for (const gap of publicOwner.gaps) gaps.add(gap);
      const department = publicOwner.governmentFacts
        ? undefined
        : departmentGovernment(profile.classification, departmentOwners);
      if (publicOwner.governmentFacts && publicOwner.identitySource) {
        const governmentKey = publicOwner.governmentFacts.governmentKey!;
        const priorOwnerId = historicalCountyPayingOwnerIds[governmentKey];
        if (priorOwnerId !== undefined && priorOwnerId !== organization.id)
          throw new Error(
            `Ambiguous actual historical county account: ${governmentKey}`,
          );
        historicalCountyPayingOwnerIds[governmentKey] = organization.id;
        publicPayIdentities.push({
          organizationId: organization.id,
          identity: {
            kind: "local-government",
            governmentKey: publicOwner.governmentFacts.governmentKey!,
            jurisdictionId: publicOwner.governmentFacts
              .governmentJurisdictionId! as EntityId,
          },
          basisRecordIds: [
            publicOwner.governmentFacts["openingPublicOwner.recordId"]!,
          ],
          source: publicOwner.identitySource,
        });
      } else if (!profile.publicGovernmentIdentity && department) {
        stopgap("SG-WORLD-department-government");
        publicPayIdentities.push({
          organizationId: organization.id,
          identity: department.identity,
          basisRecordIds: [profile.id],
          source: departmentLinkSource(employmentSource, profile.id),
        });
      } else if (profile.publicGovernmentIdentity) {
        publicPayIdentities.push({
          organizationId: organization.id,
          identity: profile.publicGovernmentIdentity,
          basisRecordIds: [profile.id],
          source: {
            ...employmentSource,
            citation: `${employmentSource.citation} Actual saved organization profile ${profile.id}, effective ${profile.effectiveAt}; government identity is an owner link, not appropriation.`,
          },
        });
      }
      return {
        id: organization.id,
        placeId: profile.locationJurisdictionId ?? town,
        name: profile.name,
        kind: "employer",
        classification: profile.classification,
        governmentFacts:
          publicOwner.governmentFacts ??
          department?.governmentFacts ??
          (profile.publicGovernmentIdentity
            ? {
                governmentKind: profile.publicGovernmentIdentity.kind,
                governmentJurisdictionId:
                  profile.publicGovernmentIdentity.jurisdictionId,
                ...("governmentKey" in profile.publicGovernmentIdentity
                  ? {
                      governmentKey:
                        profile.publicGovernmentIdentity.governmentKey,
                    }
                  : {}),
              }
            : undefined),
        // Fresh opening stocks are bound after the actual schedule plans below.
        liquidMinor: p("zero"),
        source: employmentSource,
      };
    },
  );
  const households: HouseholdInput[] = plans.map((plan) => ({
    id: plan.id,
    placeId: town,
    memberIds: plan.ids,
    source,
    ...(plan.quarters
      ? { quarters: plan.quarters }
      : { shape: plan.skeleton.shape }),
  }));
  const familyLinks: FamilyLink[] = [];
  const familyPast = new Map<
    string,
    NonNullable<PersonInput["pastFacts"]>[number][]
  >();
  const partnershipsById = new Map(
    world.history.partnerships.map((partnership) => [
      partnership.id,
      partnership,
    ]),
  );
  const recordFamilyPast = (
    personId: EntityId,
    otherId: EntityId,
    id: string,
    date: WorldDate,
    relation: string,
  ) => {
    const other = world.people[otherId]!;
    const rows = familyPast.get(personId) ?? [];
    rows.push({
      id: `${id}:past:${personId}`,
      date,
      kind: `family:${relation}`,
      summary: `${other.givenName} ${other.familyName} is recorded as this person's ${relation} in the generated opening household.`,
      source,
      // M0-06: the relative's own record, not only their name in the summary.
      facts: { otherPersonId: otherId },
    });
    familyPast.set(personId, rows);
  };
  const familyByPerson = new Map<string, Set<string>>();
  const knownByPerson = new Map<string, readonly string[]>();
  const link = (left: EntityId, right: EntityId) => {
    const leftFamily = familyByPerson.get(left) ?? new Set<string>();
    leftFamily.add(right);
    familyByPerson.set(left, leftFamily);
    const rightFamily = familyByPerson.get(right) ?? new Set<string>();
    rightFamily.add(left);
    familyByPerson.set(right, rightFamily);
  };
  const living = new Map<string, number>();
  const cash = new Map<string, number>();
  const rent = hudRentRowFor(town, options.seed, startedAt);
  if (!rent)
    gaps.add(
      `No HUD shelter budget covers ${place.displayName}; only sourced nonhousing categories retained.`,
    );
  for (const plan of plans) {
    const adults = plan.ids.filter(
      (_, member) => plan.skeleton.members[member]!.role === "adult",
    );
    const children = plan.ids.filter(
      (_, member) => plan.skeleton.members[member]!.role === "child",
    );
    if (
      plan.skeleton.shape === "couple" ||
      plan.skeleton.shape === "couple-with-children"
    ) {
      const id = createStableId(
        "partnership",
        `${world.id}:${plan.stableKey}:partnership`,
      );
      familyLinks.push({
        id,
        kind: "partner",
        personIds: [adults[p("zero")]!, adults[p("one")]!],
      });
      link(adults[p("zero")]!, adults[p("one")]!);
      recordFamilyPast(
        adults[p("zero")]!,
        adults[p("one")]!,
        id,
        partnershipsById.get(id)!.startedAt,
        "partner",
      );
      recordFamilyPast(
        adults[p("one")]!,
        adults[p("zero")]!,
        id,
        partnershipsById.get(id)!.startedAt,
        "partner",
      );
    }
    for (const [childMember, parentMember] of parentChildMembers(plan)) {
      const child = plan.ids[childMember]!;
      const parent = plan.ids[parentMember]!;
      const id = createStableId(
        "kinship",
        `${world.id}:${plan.stableKey}:kinship:${childMember}:${parentMember}`,
      );
      familyLinks.push({
        id,
        kind: "parent-child",
        personIds: [parent, child],
      });
      link(parent, child);
      recordFamilyPast(
        child,
        parent,
        id,
        world.people[child]!.birthDate,
        "parent",
      );
      recordFamilyPast(
        parent,
        child,
        id,
        world.people[child]!.birthDate,
        "child",
      );
    }
    // Children at home, minors and grown, are each other's siblings
    // (roommates in group quarters are not).
    const siblings = plan.quarters
      ? []
      : [
          ...children,
          ...(plan.grownChildren ?? []).map((member) => plan.ids[member]!),
        ];
    for (const child of siblings) {
      for (const sibling of siblings) {
        if (sibling === child) continue;
        link(child, sibling);
        const born = [
          world.people[child]!.birthDate,
          world.people[sibling]!.birthDate,
        ].sort();
        recordFamilyPast(
          child,
          sibling,
          `${plan.stableKey}:sibling:${pairKey(child, sibling)}`,
          born[p("one")]!,
          "sibling",
        );
      }
    }
    for (const id of plan.ids)
      knownByPerson.set(
        id,
        plan.ids.filter((member) => member !== id),
      );
    // Group quarters: the institution houses its residents, so a room has no
    // shelter cost; an institution's residents spend nothing in town, and
    // the others keep one person's nonhousing costs each.
    const profile = plan.quarters
      ? groupQuartersProfileOf(plan.quarters)
      : undefined;
    if (profile) stopgap("SG-GQ-institution-costs");
    const costs = profile
      ? {
          monthlyMinor: profile.institutional
            ? p("zero")
            : plan.ids.length *
              worldMonthlyHouseholdLivingCosts(
                options.seed,
                startedAt,
                p("one"),
              ).monthlyMinor,
        }
      : worldMonthlyHouseholdLivingCosts(
          options.seed,
          startedAt,
          plan.ids.length,
        );
    const householdDailyCost = householdDailyCostMinor({
      seed: options.seed,
      startedAt,
      size: plan.ids.length,
      rent: plan.quarters ? undefined : rent,
      everydayMonthlyMinor: costs.monthlyMinor,
      parameter: p,
    });
    const dailyPay = plan.ids.reduce(
      (sum, id) => sum + (jobByPerson.get(id)?.wageDailyMinor ?? p("zero")),
      p("zero"),
    );
    // Its median balance (or, with no pay, its cushion of days) times its own
    // savings draw, fixed by its id (household-balance-draw.ts).
    const draw = householdBalanceDraw(options.seed, plan.id);
    const reserve =
      dailyPay > p("zero")
        ? Math.round(
            draw *
              medianTransactionBalance(
                (dailyPay * p("daysPerMeanYear")) / p("minorPerDollar"),
                { seed: options.seed, startedAt: options.startedAt },
                // The head is the household's oldest adult.
                Math.max(
                  ...adults.map((id) =>
                    ageOnDate(
                      makeIsoDate(world.people[id]!.birthDate),
                      startedAt,
                    ),
                  ),
                ),
              ) *
              p("minorPerDollar"),
          )
        : Math.round(draw * householdDailyCost * p("moneyBufferDays"));
    for (const id of plan.ids) {
      const adultIndex = adults.indexOf(id);
      const share = (total: number) =>
        Math.floor(total / adults.length) +
        (adultIndex < total % adults.length ? p("one") : p("zero"));
      living.set(
        id,
        adultIndex >= p("zero") ? share(householdDailyCost) : p("zero"),
      );
      cash.set(id, adultIndex >= p("zero") ? share(reserve) : p("zero"));
    }
  }
  const planByPerson = new Map(
    plans.flatMap((plan) => plan.ids.map((id) => [id, plan] as const)),
  );
  const registry = seedableTraits();
  const familyIndex = openingFamilyIndex(world);
  const people: PersonInput[] = world.personOrder.map((id) => {
    const person = world.people[id]!;
    const plan = planByPerson.get(id)!;
    const job = jobByPerson.get(id);
    const pastFacts = [
      ...(person.establishedFacts ?? []).map((fact) => ({
        id: fact.id,
        date: fact.occurredAt,
        kind: fact.kind,
        summary: fact.summary,
        source,
        facts: {
          ...(fact.jurisdictionId ? { placeId: fact.jurisdictionId } : {}),
          ...("endedAt" in fact && fact.endedAt
            ? { endedAt: fact.endedAt }
            : {}),
        },
      })),
      ...(familyPast.get(id) ?? []),
    ];
    if (job) {
      const workStartedAt = openingStartOf(job.id);
      pastFacts.push({
        id: `${job.id}:past:opening`,
        date: workStartedAt,
        kind: "work:opening",
        summary: `The generated opening job as ${job.title} has an estimated start on ${workStartedAt}.`,
        source: job.source,
      });
    }
    return {
      id,
      givenName: person.givenName,
      familyName: person.familyName,
      birthDate: person.birthDate,
      placeId: town,
      ...(plan.countyId ? { countyId: plan.countyId } : {}),
      householdId: plan.id,
      tier: coreContent.openingTier,
      ...openingUpbringingTraits(world, familyIndex, id, registry, source),
      liquidMinor: cash.get(id)!,
      livingCostDailyMinor: living.get(id)!,
      source,
      familyIds: [...(familyByPerson.get(id) ?? [])].sort(),
      knownIds: knownByPerson.get(id)!,
      ...(job ? { jobId: job.id } : {}),
      looks: {
        ...(person.identity
          ? {
              gender: person.identity.gender,
              pronouns: person.identity.pronouns,
            }
          : {}),
        ...(person.appearance
          ? {
              appearanceSeed: person.appearance.seed,
              recipeVersion: person.appearance.recipeVersion,
            }
          : {}),
      },
      pastFacts,
    };
  });
  const plannedCommitments = openingWorkCommitments(
    jobs,
    organizations,
    startedAt,
    undefined,
    undefined,
    canonicalOpeningSchedules(
      world,
      jobs,
      openingAllocation.templateJobIdByJob,
    ),
  ).map((row) => ({ ...row, heldSince: openingStartOf(row.jobId) }));
  // A job states the week its schedule runs: the hourly rate (the occupation's
  // market rate) is paid for those minutes, so the stated hours and daily pay
  // follow them, and a hire that copies the job copies the same week.
  const scheduledMinutes = new Map(
    plannedCommitments.map((row) => [row.jobId, row.expectedWeeklyMinutes]),
  );
  for (const [index, job] of jobs.entries()) {
    const minutes = scheduledMinutes.get(job.id);
    if (minutes === undefined || !(minutes > p("zero"))) continue;
    const hoursDaily = minutes / p("minutesPerHour") / p("daysPerWeek");
    if (hoursDaily === job.hoursDaily) continue;
    const hourlyMinor =
      job.hourlyMinor ?? Math.round(job.wageDailyMinor / job.hoursDaily);
    jobs[index] = {
      ...job,
      hoursDaily,
      wageDailyMinor: Math.round(hourlyMinor * hoursDaily),
    };
  }
  const openingCapital = createOpeningEmployerCapital(
    {
      seed: options.seed,
      startedAt,
      people,
      jobs,
      organizations,
      workCommitments: plannedCommitments,
    },
    new Set(organizations.map((organization) => organization.id)),
  );
  const publicPay = prepareOpeningPublicPayAuthorities(
    {
      startedAt,
      people,
      jobs,
      organizations: openingCapital.organizations,
      workCommitments:
        options.scheduledWork === false ? [] : plannedCommitments,
    },
    publicPayIdentities,
    { ownerIdByGovernmentKey: historicalCountyPayingOwnerIds },
  );
  const payroll = openingWorkPayrollCalendars({
    seed: options.seed,
    startedAt,
    people,
    jobs,
    organizations: publicPay.organizations,
    workCommitments: publicPay.workCommitments,
  });
  const family = openingFamilies({
    seed: options.seed,
    world,
    town,
    stateId: place.stateJurisdictionKey
      ? coreStateJurisdiction(place.stateJurisdictionKey)?.id
      : undefined,
    stateKey: place.stateJurisdictionKey ?? undefined,
    // One worker's earnings at the town, as the county's sampled households read them.
    earnings: placeEarningsOf(place.key, options.seed, options.startedAt),
    placeKey: place.key,
    startedAt,
    agesOn: cohortsOn,
    plans: options.kinHouseholdIds
      ? plans.filter((plan) => options.kinHouseholdIds!.has(plan.id))
      : plans,
    people,
    source,
  });
  stopgap("SG-P15-kin-generation");
  return {
    seed: options.seed,
    startedAt,
    people: family.people,
    households: [...households, ...family.households],
    jobs,
    organizations: publicPay.organizations,
    workCommitments: payroll.workCommitments,
    workPayrollCalendars: payroll.calendars,
    familyLinks: [...familyLinks, ...family.familyLinks],
    ...(family.husks.length ? { husks: family.husks } : {}),
    focusPersonIds: [],
    focusPlaceIds: [],
    visiblePlaceIds: [
      town,
      ...counties.map((county) => county.place.context.jurisdiction.id),
    ],
    calendarDates: [],
    gaps: [...gaps, ...openingCapital.gaps, ...publicPay.gaps, ...payroll.gaps],
    placeMetadata: {
      openingEmploymentReceipt: JSON.stringify(openingAllocation.receipt),
      openingPayrollCalendarReceipt: JSON.stringify({
        status: "MODELED_PAY_CALENDARS_ONLY_NO_EARNINGS_OR_CASH",
        estimates: payroll.estimates,
        gaps: payroll.gaps,
      }),
      openingPublicPayReceipt: JSON.stringify({
        status: "MODELED_ZERO_STOCK_DUE_FLOW_LINKS_ONLY",
        authorities: publicPay.authorities,
        outsideOwnerIds: publicPay.outsideOwnerIds,
        gaps: publicPay.gaps,
      }),
      openingEmployerCashReceipt: JSON.stringify({
        estimates: openingCapital.estimates,
        scheduleBasis:
          options.scheduledWork === false
            ? "Generated opening plans used for stock estimation; runtime work commitments disabled."
            : "Returned recorded opening work commitments; no future attendance or payment assumed.",
      }),
      placeKey: place.key,
      placeName: place.displayName,
      countyNames: placeCountyNames(place.key),
      countyBasis: counties.length
        ? "recorded-geography-or-declared-county-equivalent"
        : "not-established",
      householdMixBasis: mix.basis,
      ...(wholeTown ? { wholeTownPlaceId: town } : {}),
      referencePopulation: String(
        place.sourceGeoid
          ? (placeReferencePopulation(place.sourceGeoid, options.seed)?.value ??
              "not-held")
          : "not-held",
      ),
      referencePopulationSource: place.sourceGeoid
        ? (placeReferencePopulation(place.sourceGeoid, options.seed)?.source ??
          "not-held")
        : "not-held",
      livingCostSource: `${LIVING_COSTS_SOURCE}; ${FAIR_RENT_SOURCE}`,
      cashSource:
        "Federal Reserve SCF 2022 tables 1/6, families holding transaction accounts; src/core2/starting-cash.ts. No-job household reserve is an explicit expense-buffer estimate.",
      temporaryWorld:
        "The opening's draft (src/core2/opening-draft.ts): one person batch, one family-table batch and one town jobs batch; never advanced or returned.",
    },
  };
}

interface OpeningFamilyInput {
  seed: string;
  world: OpeningDraft;
  town: EntityId;
  stateId?: string;
  /** The state's USPS jurisdiction key ("US-CA"), for its ACS leaving rates. */
  stateKey?: string;
  /** A year's earnings of one worker of the town, which the relatives' opening cash reads. */
  earnings: number;
  /** The town's place key, for its citizen share (src/core2/person-birthplace.ts). */
  placeKey: string;
  startedAt: WorldDate;
  agesOn: WorldDate;
  plans: readonly HouseholdPlan[];
  people: readonly PersonInput[];
  source: Source;
}

/**
 * P15: every resident's kin outside the household as husk-tier people, and the
 * five temperament dimensions spread to real norms for residents and kin alike.
 */
function openingFamilies(input: OpeningFamilyInput): {
  people: PersonInput[];
  households: HouseholdInput[];
  familyLinks: FamilyLink[];
  husks: HuskInput[];
} {
  const { world, startedAt, source } = input;
  const kin = buildOpeningKin(
    input.plans.map((plan) => ({
      id: plan.id,
      stableKey: plan.stableKey,
      couple:
        plan.skeleton.shape === "couple" ||
        plan.skeleton.shape === "couple-with-children",
      ...(plan.countyId ? { countyId: plan.countyId } : {}),
      members: plan.ids.map((id, member) => ({
        id,
        // A grown child at home is their parent's child in the kin model.
        // Someone in group quarters is nobody's child there, whatever their
        // age: their family is their own, elsewhere.
        role: plan.quarters
          ? ("adult" as const)
          : plan.grownChildren?.includes(member)
            ? ("child" as const)
            : plan.skeleton.members[member]!.role,
        birthDate: world.people[id]!.birthDate,
        ...(world.people[id]!.identity
          ? { gender: world.people[id]!.identity!.gender }
          : {}),
        familyName: world.people[id]!.familyName,
        givenName: world.people[id]!.givenName,
      })),
    })),
    {
      seed: input.seed,
      worldId: world.id,
      startedAt,
      agesOn: input.agesOn,
      townId: input.town,
      ...(input.stateId ? { stateId: input.stateId } : {}),
      departurePerYearByAge: (
        moverRates.places[input.stateKey as keyof typeof moverRates.places] ??
        moverRates.national
      ).departurePerYearByAge,
      ...(input.stateKey
        ? {
            bornInStateShare: bornInStateShare({
              seed: input.seed,
              placeKey: input.placeKey,
              usps: input.stateKey!.slice("US-".length),
            }),
            bornOutside: (adultId: PersonId) =>
              bornOutsideId(
                birthOrigin({
                  seed: input.seed,
                  personId: adultId,
                  placeKey: input.placeKey,
                  usps: input.stateKey!.slice("US-".length),
                }),
              ),
          }
        : {}),
      name: ({
        stableKey,
        gender,
        birthDate,
        familyName,
        takenGivenNames = [],
      }) => {
        const key = gender as GenderIdentityKey;
        const named = drawCanonicalNamedIdentity(
          new SeededRng(world.seed).fork(stableKey).fork("name"),
          { gender: key, pronouns: defaultPronounsForGender(key) },
          { corpusVersion: DEFAULT_CORPUS_VERSION },
        );
        const surname = familyName ?? named.familyName;
        return {
          familyName: surname,
          givenName: distinctSiblingGivenName(
            world.seed,
            stableKey,
            {
              givenName: birthCohortGivenName(world.seed, stableKey, {
                givenName: named.givenName,
                familyName: surname,
                birthDate: makeIsoDate(birthDate),
                gender: key,
              }),
              familyName: surname,
              birthDate,
              gender: key,
            },
            takenGivenNames,
          ),
        };
      },
    },
  );
  const names = new Map<string, string>();
  for (const person of input.people)
    names.set(person.id, `${person.givenName} ${person.familyName}`);
  for (const person of kin.people)
    names.set(person.id, `${person.givenName} ${person.familyName}`);
  const byPerson = new Map<string, typeof kin.relations>();
  for (const row of kin.relations) {
    const rows = byPerson.get(row.personId) ?? [];
    rows.push(row);
    byPerson.set(row.personId, rows);
  }
  const kinSource: Source = {
    ...source,
    // Kin sources only; the town's housing and money sources stay on the households.
    citation: `${OPENING_KIN.householdBasis} ${OPENING_KIN.completedFertility.citation} ${OPENING_KIN.fertilityByAge.citation} ${OPENING_KIN.firstBirthAge.citation} SSA cohort life tables by birth year (Actuarial Study No. 120).`,
    estimatedFrom:
      "Generated opening kin: who exists follows the life table and Census fertility by cohort and age; relatives outside the household are husk-tier records, not observed people.",
  };
  // A parent who died in the year before day one is a dated fact on the
  // resident who survives them; the news archive reports it.
  const diedOf = new Map<string, typeof kin.deaths>();
  for (const death of kin.deaths)
    diedOf.set(death.survivorId, [
      ...(diedOf.get(death.survivorId) ?? []),
      death,
    ]);
  const familyFacts = (personId: string) => {
    const relations = byPerson.get(personId) ?? [];
    const pastFacts: NonNullable<PersonInput["pastFacts"]>[number][] = [
      ...(diedOf.get(personId) ?? []).map((death) => ({
        id: `${personId}:family-died:${death.relation}`,
        date: death.date,
        kind: "family:parent-died",
        summary: `${death.givenName} ${death.familyName}, this person's ${death.relation}, died.`,
        source: kinSource,
        facts: {
          otherPersonId: death.personId,
          relation: death.relation,
          givenName: death.givenName,
          familyName: death.familyName,
          birthDate: death.birthDate,
        },
      })),
      ...relations.map((row) => ({
        id: `${personId}:family:${row.otherId}`,
        date: row.date,
        kind: `family:${row.relation}`,
        summary: `${names.get(row.otherId)} is recorded as this person's ${row.relation} in the generated opening family.`,
        source: kinSource,
        facts: { otherPersonId: row.otherId },
      })),
    ];
    const knownIdSources = Object.fromEntries(
      relations.map((row) => [
        row.otherId,
        {
          sourceFactId: `${personId}:family:${row.otherId}`,
          learnedAt: row.date,
        },
      ]),
    );
    return {
      ids: relations.map((row) => row.otherId),
      pastFacts,
      knownIdSources,
    };
  };
  const residentTraits = new Map(
    input.people.map((person) => [person.id, person.traits] as const),
  );
  const temperament = openingTemperaments(
    [
      ...input.people.map((person) => ({
        id: person.id,
        birthDate: person.birthDate,
        ...(person.looks?.gender ? { gender: person.looks.gender } : {}),
        parents: kin.parentsOf.get(person.id) ?? [],
        upbringing: Object.fromEntries(
          Object.entries(residentTraits.get(person.id) ?? {})
            .filter(([key]) => key.startsWith(`${PEOPLE_MIND_VERSION}:`))
            .map(([key, value]) => [
              key.slice(PEOPLE_MIND_VERSION.length + p("one")),
              value,
            ]),
        ),
      })),
      ...kin.people.map((person) => ({
        id: person.id,
        birthDate: person.birthDate,
        gender: person.gender,
        parents: kin.parentsOf.get(person.id) ?? [],
      })),
    ],
    { seed: input.seed, startedAt },
  );
  const temperamentSource: Source = {
    ...source,
    citation: `${OPENING_KIN.householdBasis} ${OPENING_KIN.personality.citation} ${PARAMETERS.personalityHeritability!.citation}`,
    estimatedFrom:
      "Generated opening temperament: sourced facet age and sex differences, an inherited share from parents, a small upbringing shift and a person's own part, cut at the owner-accepted 10/20/40/20/10 spread.",
  };
  const withTemperament = (
    id: string,
    traits: Record<string, number>,
    traitSources: Record<string, Source> | undefined,
    sharedTraitSource: Source | undefined,
  ) => {
    const core = temperament.get(id) ?? {};
    // A recorded facet from upbringing shifts the generated level by its
    // recorded value (within the -2..2 levels), so the record counts and a
    // person can still sit low; the five temperament dimensions always come
    // from the temperament model.
    const recorded = Object.fromEntries(
      Object.entries(traits)
        .filter(([key]) => !key.startsWith(`${PEOPLE_MIND_VERSION}:`))
        .map(([key, value]) => [
          key,
          Math.max(
            -p("two"),
            Math.min(p("two"), (core[key] ?? p("zero")) + value),
          ),
        ]),
    );
    // Facets are notable-only (the trait registry): a facet at the middle
    // level is not recorded, so no record reads as unknown, never as average.
    const all: Record<string, number> = {};
    for (const row of [traits, core, recorded])
      for (const key in row) {
        const value = row[key]!;
        if (value === p("zero") && !key.startsWith(`${PEOPLE_MIND_VERSION}:`))
          delete all[key];
        else all[key] = value;
      }
    const sources: Record<string, Source> = {
      ...(sharedTraitSource
        ? Object.fromEntries(
            Object.keys(recorded).map((key) => [key, sharedTraitSource]),
          )
        : {}),
      ...(traitSources ?? {}),
      ...Object.fromEntries(
        Object.keys(core)
          .filter((key) => key.startsWith(`${PEOPLE_MIND_VERSION}:`))
          .map((key) => [key, temperamentSource]),
      ),
    };
    for (const key of Object.keys(sources))
      if (!(key in all)) delete sources[key];
    return {
      traits: all,
      traitSources: sources,
      sharedTraitSource: temperamentSource,
    };
  };
  // Where each grown resident was born, once (src/core2/person-birthplace.ts);
  // a child's is written from where their parent lived that day, once the
  // moves before the start are run.
  const birthplaceSource = bornSource(startedAt);
  const residents = input.people.map((person) => {
    const facts = familyFacts(person.id);
    const born = kin.birthplaces.get(person.id as PersonId);
    if (born)
      facts.pastFacts.push({
        id: createStableId("fact", `${person.id}:birthplace`),
        date: person.birthDate,
        kind: BIRTHPLACE_FACT,
        summary: `${names.get(person.id)}'s birthplace is established.`,
        source: birthplaceSource,
        facts: { placeId: born },
      });
    return {
      ...person,
      ...withTemperament(
        person.id,
        person.traits,
        person.traitSources,
        person.sharedTraitSource,
      ),
      familyIds: [...new Set([...person.familyIds, ...facts.ids])].sort(),
      knownIds: [...new Set([...person.knownIds, ...facts.ids])],
      ...(facts.ids.length
        ? {
            knownIdSources: {
              ...(person.knownIdSources ?? {}),
              ...facts.knownIdSources,
            },
          }
        : {}),
      pastFacts: [...(person.pastFacts ?? []), ...facts.pastFacts],
    };
  });
  // A relative's household outside the town spends like any household: the
  // region's Consumer Expenditure basket for its size plus a HUD shelter
  // budget, shared among its adults. Counted in the two-level world, these
  // households earn (unplaced pay) and must spend; with no cost they were a
  // one-way source of money (Ripley, TN: 18,650 counted households, $352
  // million a year of pay, no spending).
  // stopgapId: SG-P15-kin-living-cost-region: the region and shelter row are the town's, not the relative's own place's.
  stopgap("SG-P15-kin-living-cost-region");
  const kinRent = hudRentRowFor(input.town, input.seed, startedAt);
  const kinBirth = new Map(kin.people.map((row) => [row.id, row.birthDate]));
  const kinLiving = new Map<string, number>();
  // Its opening cash: the survey's median balance at one earner's pay, shared
  // among its adults, by the rule the county's sampled households open by
  // (a relative has no recorded job; its pay comes from the place's work once
  // play starts).
  const kinCash = new Map<string, number>();
  for (const row of kin.households) {
    const adults = row.memberIds.filter(
      (id) =>
        ageOnDate(makeIsoDate(kinBirth.get(id)!), startedAt) >= p("votingAge"),
    );
    if (!adults.length) continue;
    const cash = householdOpeningCash(
      input.earnings,
      p("zero"),
      adults.length,
      input.seed,
      startedAt,
      householdBalanceDraw(input.seed, row.id),
      // The head is the household's oldest adult.
      Math.max(
        ...adults.map((id) =>
          ageOnDate(makeIsoDate(kinBirth.get(id)!), startedAt),
        ),
      ),
    );
    adults.forEach((id, index) => kinCash.set(id, cash[index]!));
    const daily = householdDailyCostMinor({
      seed: input.seed,
      startedAt,
      size: row.memberIds.length,
      rent: kinRent,
      parameter: p,
    });
    adults.forEach((id, index) =>
      kinLiving.set(
        id,
        Math.floor(daily / adults.length) +
          (index < daily % adults.length ? p("one") : p("zero")),
      ),
    );
  }
  const relatives: PersonInput[] = kin.people.map((person) => {
    const facts = familyFacts(person.id);
    const ids = [...new Set(facts.ids)];
    return {
      id: person.id,
      givenName: person.givenName,
      familyName: person.familyName,
      birthDate: person.birthDate,
      placeId: person.placeId,
      ...(person.countyId ? { countyId: person.countyId } : {}),
      householdId: person.householdId,
      tier: OPENING_KIN.kinTier,
      // One shared source for the relative's temperament, not one per trait.
      traits: { ...(temperament.get(person.id) ?? {}) },
      sharedTraitSource: temperamentSource,
      liquidMinor: kinCash.get(person.id) ?? p("zero"),
      livingCostDailyMinor: kinLiving.get(person.id) ?? p("zero"),
      source: kinSource,
      familyIds: [...ids].sort(),
      knownIds: ids,
      ...(ids.length ? { knownIdSources: facts.knownIdSources } : {}),
      looks: {
        gender: person.gender,
        pronouns: defaultPronounsForGender(person.gender as GenderIdentityKey),
      },
      pastFacts: facts.pastFacts,
    };
  });
  // A parent who died before day one is a named record with a date of death:
  // a husk (the tier people loops never count), never filled in.
  const residentById = new Map(residents.map((row) => [row.id, row] as const));
  const dead: HuskInput[] = kin.deaths.map((death) => {
    const survivor = residentById.get(death.survivorId)!;
    return {
      id: death.personId,
      givenName: death.givenName,
      familyName: death.familyName,
      placeId: survivor.placeId,
      ...(survivor.countyId ? { countyId: survivor.countyId } : {}),
      looks: {
        gender: death.gender,
        pronouns: defaultPronounsForGender(death.gender as GenderIdentityKey),
      },
      said: [],
      birthDate: death.birthDate,
      diedOn: death.date,
      source: kinSource,
    };
  });
  return {
    people: [...residents, ...relatives],
    husks: dead,
    households: kin.households.map((row) => ({
      id: row.id,
      placeId: row.placeId,
      memberIds: row.memberIds,
      source: kinSource,
    })),
    familyLinks: [
      ...kin.parentChildLinks.map((row) => ({
        id: row.id,
        kind: "parent-child" as const,
        personIds: [row.parentId, row.childId] as const,
      })),
      ...kin.partnerLinks.map((row) => ({
        id: row.id,
        kind: "partner" as const,
        personIds: row.personIds,
      })),
    ],
  };
}
