import { placeStateKey } from "./place-map";
import countyPoints from "./data/places/county-points.json" with { type: "json" };
import regions from "./data/regional/regions.json" with { type: "json" };
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import { renewalParameter } from "./births-parameters";
import { birthCircumstances, type BirthCouple } from "./births-plan";
import { lawChain, lawInForce, stateLawInForce } from "./modules/laws";
import { milesBetween } from "./modules/press";
import type { CoreAPI } from "./types";

export const ABORTION_LAW_SERIES =
  "us-policy-positions:civil-family-community.restrict-abortion";

const POINTS = (
  countyPoints as unknown as {
    points: Readonly<Record<string, readonly [number, number]>>;
  }
).points;

/** Each state's key by its two-digit code, from the regions the map is cut into. */
const STATE_OF_FIPS: ReadonlyMap<string, string> = new Map(
  (
    regions as unknown as {
      regions: readonly { stateFips: string; stateUsps: string }[];
    }
  ).regions.map((row) => [row.stateFips, `US-${row.stateUsps}`]),
);

/** Every county point on the map, with the state it lies in. */
const COUNTIES: readonly {
  readonly geoid: string;
  readonly stateKey: string;
  readonly point: readonly [number, number];
}[] = Object.entries(POINTS).flatMap(([geoid, point]) => {
  const stateKey = STATE_OF_FIPS.get(geoid.slice(0, 2));
  return stateKey ? [{ geoid, stateKey, point }] : [];
});

/** Where a place's trip starts: its first county's point, or its state's first county. */
function homePoint(
  api: CoreAPI,
  stateKey: string,
): readonly [number, number] | null {
  const chain = lawChain(api);
  if (chain.stateKey === stateKey)
    for (const geoid of chain.countyGeoids)
      if (POINTS[geoid]) return POINTS[geoid]!;
  return COUNTIES.find((county) => county.stateKey === stateKey)?.point ?? null;
}

interface ReachDay {
  readonly asOf: string;
  readonly open: ReadonlySet<string>;
  readonly nearest: Map<string, number>;
}

const reachCache = new WeakMap<object, ReachDay>();

/** The day's reach: the states whose own law in force does not restrict abortion. */
function reachOn(api: CoreAPI, asOf: string): ReachDay {
  const kept = reachCache.get(api.state);
  if (kept?.asOf === asOf) return kept;
  const open = new Set<string>();
  for (const stateKey of new Set(COUNTIES.map((county) => county.stateKey))) {
    let restricted = false;
    try {
      restricted =
        (stateLawInForce(api, stateKey, ABORTION_LAW_SERIES, asOf).value ?? 0) >
        0;
    } catch {
      // No laws engine in this world: nothing restricts.
      restricted = false;
    }
    if (!restricted) open.add(stateKey);
  }
  const day = { asOf, open, nearest: new Map<string, number>() };
  reachCache.set(api.state, day);
  return day;
}

/**
 * Miles to the nearest abortion provider for the state or territory where she
 * lives, from the map and the world's own laws. Where her own state's law in
 * force allows it, the trip is the local drive to a provider
 * (renewalProviderLocalMiles). Where it restricts, she drives to the nearest
 * county of a state whose law in force allows it: the straight-line miles on
 * the map times how much longer roads run than a straight line
 * (renewalRoadCircuity), plus that local drive. Where no state's law allows
 * it, the trip is out of the country (renewalProviderAbroadMiles). Every
 * state's law is the world's own, so the trip lengthens as states restrict
 * and shortens as they repeal.
 */
export function providerMiles(
  api: CoreAPI,
  placeId: string,
  restricted: boolean,
  asOf: string = api.state.date,
): { miles: number; stateKey: string } {
  // A town's own households keep their governing unit's id, which the place
  // lookup may not know: they live in the world's own place's state.
  const stateKey =
    placeStateKey(placeId) ?? placeStateKey(api.state.placeMetadata?.placeKey);
  if (!stateKey) throw new Error(`No state recorded for place ${placeId}`);
  // stopgapId: SG-PEOPLE-unplanned-provider-distance
  api.stopgap("SG-PEOPLE-unplanned-provider-distance");
  const local = renewalParameter(api, "renewalProviderLocalMiles");
  if (!restricted) return { miles: local, stateKey };
  const day = reachOn(api, asOf);
  let straight = day.nearest.get(stateKey);
  if (straight === undefined) {
    straight = Infinity;
    const from = homePoint(api, stateKey);
    if (from)
      for (const county of COUNTIES)
        if (county.stateKey !== stateKey && day.open.has(county.stateKey))
          straight = Math.min(straight, milesBetween(from, county.point));
    day.nearest.set(stateKey, straight);
  }
  const drive = Number.isFinite(straight)
    ? straight * renewalParameter(api, "renewalRoadCircuity")
    : renewalParameter(api, "renewalProviderAbroadMiles");
  return { miles: Math.round(local + drive), stateKey };
}

/** The restriction law in force where she lives on a day: its record id, or none recorded. */
export function restrictionRead(
  api: CoreAPI,
  asOf: string = api.state.date,
): {
  restricted: boolean;
  lawId: string | null;
} {
  let answer;
  try {
    answer = lawInForce(api, ABORTION_LAW_SERIES, asOf);
  } catch {
    // No laws engine in this world: nothing restricts, and no record is cited.
    return { restricted: false, lawId: null };
  }
  const governing = answer.governing;
  return {
    restricted: (answer.value ?? 0) > 0,
    lawId: governing ? governing.id : null,
  };
}

/**
 * Exposure a couple that chose to wait adds at a review: the mother's age
 * curve times how little cushion the household has (cash against its costs),
 * a sliding scale with no cutoff. A whole unit of carried exposure is one
 * unplanned pregnancy, so rates check totals and never pick a couple.
 */
export function unplannedExposure(
  api: CoreAPI,
  couple: BirthCouple,
  asOf = api.state.date,
): number {
  const p = (key: string) => renewalParameter(api, key);
  const mother = api.state.people.get(couple.motherId)!;
  const age = ageOnDate(makeIsoDate(mother.birthDate), makeIsoDate(asOf));
  const distance = (age - p("renewalAgeCenter")) / p("renewalAgeSpread");
  const members = api.state.households
    .get(mother.householdId)!
    .memberIds.map((id) => api.state.people.get(id)!)
    .filter((person) => person.alive);
  const cash = members.reduce((sum, person) => sum + person.liquidMinor, 0);
  const costs = members.reduce(
    (sum, person) => sum + person.livingCostDailyMinor,
    0,
  );
  const cushion = cash / (cash + costs * p("moneyBufferDays") + p("one"));
  // stopgapId: SG-PEOPLE-unplanned-calibration
  api.stopgap("SG-PEOPLE-unplanned-calibration");
  return (
    p("renewalUnplannedExposure") *
    Math.exp(-distance * distance) *
    (p("one") - cushion)
  );
}

export interface UnplannedDecision {
  continues: boolean;
  restricted: boolean;
  lawId: string | null;
  miles: number;
  travelMinor: number;
  /** The share of the trip that the restriction added: none where the law in force does not restrict. */
  lawShare: number;
  /** The household's cash she weighed the trip against, the day she decided. */
  cashMinor: number;
  scores: { continue: number; end: number };
  reasons: Record<string, number>;
}

/**
 * The mother weighs carrying the pregnancy against ending it. Carrying weighs
 * what a planned birth weighs (her records now) plus the pull of a pregnancy
 * already begun; ending weighs its own weight and the trip to a provider,
 * which the law in force where she lives lengthens and her cash shortens.
 * The same rule serves a full person and a counted household: each brings its
 * own reasons for raising a child and its own cash.
 */
export function weighUnplanned(
  api: CoreAPI,
  placeId: string,
  circumstances: Readonly<Record<string, number>>,
  cash: number,
  asOf: string,
): UnplannedDecision {
  const p = (key: string) => renewalParameter(api, key);
  const raising = Object.values(circumstances).reduce((sum, v) => sum + v, 0);
  const law = restrictionRead(api, asOf);
  const { miles } = providerMiles(api, placeId, law.restricted, asOf);
  const travelMinor = Math.round(miles * p("renewalTravelCostPerMileMinor"));
  // What the law added to the trip: the miles with it against the miles the
  // same place would have without it.
  const lawShare =
    law.restricted && miles > 0
      ? Math.max(0, 1 - providerMiles(api, placeId, false, asOf).miles / miles)
      : 0;
  // Distance and money both hold her back, each on a smooth curve.
  // stopgapId: SG-PEOPLE-unplanned-calibration
  api.stopgap("SG-PEOPLE-unplanned-calibration");
  const far = miles / (miles + p("renewalTravelHalfMiles"));
  const unaffordable = travelMinor / (travelMinor + cash + p("one"));
  const travel = (-p("renewalTravelWeight") * (far + unaffordable)) / p("two");
  const accepted = p("renewalUnplannedAcceptance");
  const reasons = {
    ...circumstances,
    accepted,
    ending: -p("renewalEndingBase"),
    travel,
  };
  const carry = raising + accepted;
  const end = -p("renewalEndingBase") + travel;
  // A trip her household's cash cannot pay is not taken: the cash weighed is
  // the cash that pays it, so ending is never free.
  const canPay = cash >= travelMinor;
  return {
    continues: carry >= end || !canPay,
    restricted: law.restricted,
    lawId: law.lawId,
    miles,
    travelMinor,
    lawShare,
    cashMinor: cash,
    scores: { continue: carry, end },
    reasons,
  };
}

/** A full couple's mother weighs an unplanned pregnancy from her records. */
export function decideUnplanned(
  api: CoreAPI,
  couple: BirthCouple,
  asOf = api.state.date,
): UnplannedDecision {
  const mother = api.state.people.get(couple.motherId)!;
  const cash = api.state.households
    .get(mother.householdId)!
    .memberIds.map((id) => api.state.people.get(id)!)
    .filter((person) => person.alive)
    .reduce((sum, person) => sum + person.liquidMinor, 0);
  return weighUnplanned(
    api,
    mother.placeId,
    birthCircumstances(api, mother, couple, asOf),
    cash,
    asOf,
  );
}
