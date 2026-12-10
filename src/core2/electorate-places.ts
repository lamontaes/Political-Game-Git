/**
 * The places outside the town that vote in its races, and in the races it
 * only sees from afar, at a coarser level (owner, Oct 14, 2026): a county, a
 * U.S. House district, a state legislative district's share of its state.
 * Each votes on the counted residents' engine (`electorate.ts`), never a
 * model of its own. Every figure is the world's own (owner, Dec 7: "no real
 * figures in my game"): a place's eligible voters are the adult citizens of
 * its towns (`town-century.ts`), where it leans is where the century from
 * 1925 left it (`electorate-century.ts`), and its votes are those voters at
 * its state's turnout in the century's last count.
 */
import { seededUnit } from "./seeded";
import { placePopulation } from "./gov-rules/place-population";
import {
  stateTownIds,
  stateTownsSummary,
  townAdults,
  townCentury,
} from "./town-century";
import { nationalParty, partySide } from "./appointments";
import partyCounts from "../../data/research/offices/legislature-party-counts-2026.json" with { type: "json" };
import { campaignParameter } from "./campaign-data";
import { parameter } from "./parameters";
import { corePlaceByKey, corePlaceStateIdentities } from "./place-lookup";
import electorsData from "./data/elections/electoral-votes.json" with { type: "json" };
import {
  placeCountyPopulationShares,
  placeParent,
  placesUnder,
  placeStateKey,
} from "./place-map";
import { lazyValue, readJsonData } from "./reference/lazy-data";
import {
  centuryCongressRoster,
  centuryDistrictEligible,
  centuryDistrictLean,
  centuryLegislatureRoster,
  centuryParameter,
  centuryStateEligible,
  centuryStateShare,
  centuryStateTurnout,
} from "./electorate-century";

/** A place counted coarsely: how many may vote there and where it leans. */
export interface ElectoratePlace {
  readonly id: string;
  readonly name: string;
  /** Eligible voters (adult citizens). */
  readonly eligible: number;
  /** The Republican two-party share its people stand at on the lean order. */
  readonly rightShare: number;
  /** Its two-party votes at the last count it is read from. */
  readonly votes: number;
  readonly source: string;
}

interface CpsRow {
  dimension: string;
  geographyName: string;
  group: string;
  recordId: string;
  metrics: Record<string, { value: { value?: number } }>;
}
// Read on first use; only the age and total rows this reads are kept, each
// with the three measures it uses (the full corpus carries evidence for every cell).
const CPS = lazyValue(() =>
  (
    readJsonData(
      new URL(
        "../../data/source/census-voting-registration/corpus.json",
        import.meta.url,
      ),
    ) as readonly CpsRow[]
  )
    .filter((row) => row.dimension === "age" || row.dimension === "total")
    .map((row): CpsRow => ({
      dimension: row.dimension,
      geographyName: row.geographyName,
      group: row.group,
      recordId: row.recordId,
      metrics: Object.fromEntries(
        [
          "votedCitizenPercent",
          "registeredCitizenPercent",
          "adultPopulation",
          "citizenAdultPopulation",
        ]
          .filter((key) => row.metrics[key] !== undefined)
          .map((key) => [key, { value: { ...row.metrics[key]!.value } }]),
      ),
    })),
);

export const CPS_AGE_BANDS: readonly [number, number, string][] = [
  [18, 25, "18 to 24 years"],
  [25, 35, "25 to 34 years"],
  [35, 45, "35 to 44 years"],
  [45, 65, "45 to 64 years"],
  [65, 200, "65 years and over"],
];

/** The CPS age band an age falls in. */
export function cpsAgeBand(age: number): string | undefined {
  return CPS_AGE_BANDS.find(([min, max]) => age >= min && age < max)?.[2];
}

const stateNames = new Map<string, string>();
function stateName(usps: string): string | undefined {
  if (!stateNames.size)
    for (const row of corePlaceStateIdentities())
      stateNames.set(row.usps, row.name);
  return stateNames.get(usps);
}

/**
 * A state's November 2024 CPS citizen turnout and citizen share of adults,
 * for one age band or all ages (the national row where the survey has no
 * state row, as for the island areas).
 */
export function cpsTurnout(
  usps: string,
  band?: string,
): {
  readonly turnout: number;
  readonly citizenShare: number;
  readonly recordId: string;
  readonly national: boolean;
} | null {
  const name = stateName(usps)?.toUpperCase();
  const find = (geography: string) =>
    CPS().find(
      (row) =>
        row.geographyName === geography &&
        (band
          ? row.dimension === "age" && row.group === band
          : row.dimension === "total"),
    );
  const row = (name ? find(name) : undefined) ?? find("UNITED STATES");
  const voted = row?.metrics.votedCitizenPercent?.value.value;
  if (!row || voted === undefined) return null;
  const adults = row.metrics.adultPopulation?.value.value,
    citizens = row.metrics.citizenAdultPopulation?.value.value;
  return {
    turnout: voted / 100,
    citizenShare:
      adults && citizens !== undefined ? Math.min(1, citizens / adults) : 1,
    recordId: row.recordId,
    national: row.geographyName !== name,
  };
}

/**
 * The share of a state's citizens registered to vote in November 2024 (CPS
 * table 4c), for one age band or all ages; the national row where the
 * survey has no state row.
 */
export function cpsRegistered(usps: string, band?: string): number | null {
  const name = stateName(usps)?.toUpperCase();
  const find = (geography: string) =>
    CPS().find(
      (row) =>
        row.geographyName === geography &&
        (band
          ? row.dimension === "age" && row.group === band
          : row.dimension === "total"),
    );
  const row = (name ? find(name) : undefined) ?? find("UNITED STATES");
  const registered = row?.metrics.registeredCitizenPercent?.value.value;
  return registered === undefined ? null : registered / 100;
}

/**
 * The town's citizen share of adults, as its own century left it: who
 * arrived from abroad, who was born there and who naturalized
 * (`town-century.ts`). Outside a town, its state's towns together.
 */
export function citizenShareOf(
  placeKey: string | undefined,
  usps: string,
  seed: string,
): number {
  const geoid = placeKey ? corePlaceByKey(placeKey)?.sourceGeoid : undefined;
  if (geoid && placePopulation(geoid, seed) !== null)
    return townCentury(geoid, seed).adultCitizenShare;
  return stateTownsSummary(`US-${usps}`, seed)?.adultCitizenShare ?? 1;
}

/**
 * The town's eligible voters: its adults at its citizen share, both from its
 * own century. Null where the place is no town.
 */
export function townEligibleVoters(
  placeKey: string,
  usps: string,
  seed: string,
): number | null {
  const geoid = corePlaceByKey(placeKey)?.sourceGeoid;
  if (!geoid || placePopulation(geoid, seed) === null) return null;
  const town = townCentury(geoid, seed);
  return town.adults * citizenShareOf(placeKey, usps, seed);
}

/** A county area of a state (or a territory with no counties, whole) and the world's adult citizens in it. */
export interface CountySize {
  readonly id: string;
  readonly name: string;
  readonly eligible: number;
}

const countySizes = new Map<string, readonly CountySize[]>();
/**
 * A state's county areas, each sized by the world's own people: the adult citizens of every town
 * on the map, counted in the county area the map puts the town under (`town-century.ts`). A
 * territory the map gives no counties is one place. The century sizes each state's voters from
 * these while it runs; nothing here reads a past vote.
 */
// stopgapId: SG-HIST-century-county-sizes
export function worldCountySizes(
  usps: string,
  seed: string,
): readonly CountySize[] {
  const key = `${seed}|${usps}`;
  const known = countySizes.get(key);
  if (known) return known;
  const byCounty = new Map<string, { name: string; eligible: number }>();
  for (const id of stateTownIds(`US-${usps}`)) {
    const town = townAdults(id, seed);
    const eligible = town.adults * town.adultCitizenShare;
    if (!(eligible > 0)) continue;
    const parent = placeParent(id);
    const county = parent?.level === "county" ? parent : null;
    const countyId = county ? county.id : `state:${usps}`;
    const row = byCounty.get(countyId) ?? {
      name: county?.name ?? stateName(usps) ?? usps,
      eligible: 0,
    };
    row.eligible += eligible;
    byCounty.set(countyId, row);
  }
  const sizes = [...byCounty]
    .map(([id, row]) => ({
      id,
      name: row.name,
      eligible: Math.round(row.eligible),
    }))
    .filter((row) => row.eligible > 0)
    .sort((a, b) => a.id.localeCompare(b.id));
  countySizes.set(key, sizes);
  return sizes;
}

/**
 * How a place's people grew over the world's century: each year's people from 1925 over day one's,
 * oldest first, for the played town (`placeKey`) or, with `countyId`, every town the map puts under
 * that county. A local seat's electorate is day one's times its year's share, so a 1925 school board
 * race is counted among the town's 1925 voters, not today's (`town-century.ts` populationByYear).
 */
export function placeGrowth(
  seed: string,
  usps: string,
  placeKey: string,
  countyId?: string,
): { readonly firstYear: number; readonly shares: readonly number[] } | null {
  const ids = countyId
    ? stateTownIds(`US-${usps}`).filter(
        (id) => placeParent(id)?.id === countyId,
      )
    : [placeKey];
  let firstYear: number | undefined;
  let today = 0;
  const totals: number[] = [];
  for (const id of ids) {
    const town = townCentury(id, seed);
    if (!(town.population > 0)) continue;
    firstYear ??= town.firstYear;
    if (town.firstYear !== firstYear) continue;
    today += town.population;
    town.populationByYear.forEach((people, at) => {
      totals[at] = (totals[at] ?? 0) + people;
    });
  }
  if (firstYear === undefined || !(today > 0)) return null;
  return { firstYear, shares: totals.map((people) => people / today) };
}

const PLACES_SOURCE =
  "this world's adult citizens (src/core2/town-century.ts) at its state's turnout in the century's last count; where it stands: the century's last count and the county's own opening shift (src/core2/electorate-century.ts)";

/** Whether a state's voters choose the President: the 50 states and the District do; the territories do not. */
export function choosesPresident(stateKey: string): boolean {
  return Object.hasOwn(
    (electorsData as unknown as { states: Record<string, number> }).states,
    stateKey,
  );
}

const statePlaceCache = new Map<string, readonly ElectoratePlace[]>();
/**
 * A state's places: its county areas with the world's own voters in them, standing where the
 * century's last count left the state, each county apart from the rest by its own seeded opening
 * shift (`centuryCountyLeanSpread`); a territory with no counties is one place.
 */
/** A county's own opening lean, apart from its state, before the state's one shift. */
function countyOwnLean(
  seed: string,
  countyId: string,
  half: number,
  spread: number,
): number {
  return half + (2 * seededUnit(seed, `century:lean:${countyId}`) - 1) * spread;
}

// stopgapId: SG-HIST-century-county-leans
export function statePlaces(
  usps: string,
  seed: string,
): readonly ElectoratePlace[] {
  const key = `${seed}|${usps}`;
  const hit = statePlaceCache.get(key);
  if (hit) return hit;
  const sizes = worldCountySizes(usps, seed);
  const half = parameter("half");
  const spread = centuryParameter("centuryCountyLeanSpread");
  const own = sizes.map((size) => countyOwnLean(seed, size.id, half, spread));
  const eligible = sizes.reduce((sum, size) => sum + size.eligible, 0);
  const at = (shift: number, i: number) =>
    Math.max(0, Math.min(1, own[i]! + shift));
  const meanAt = (shift: number) =>
    eligible > 0
      ? sizes.reduce((sum, size, i) => sum + size.eligible * at(shift, i), 0) /
        eligible
      : half;
  // The one shift that puts the state's mean on the century's share (the mean rises with it).
  const target = centuryStateShare(seed, usps) ?? half;
  let low = -1,
    high = 1;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (meanAt(mid) < target) low = mid;
    else high = mid;
  }
  const shift = (low + high) / 2;
  const turnout = centuryStateTurnout(seed, usps) ?? 0;
  const places = sizes.map((size, i) => ({
    id: size.id,
    name: size.name,
    eligible: size.eligible,
    rightShare: at(shift, i),
    votes: size.eligible * turnout,
    source: PLACES_SOURCE,
  }));
  statePlaceCache.set(key, places);
  return places;
}

/** A state's two-party votes for President at the century's last count (a territory's, its delegate's). */
export function stateTwoPartyVotes(usps: string, seed: string): number {
  return statePlaces(usps, seed).reduce((sum, place) => sum + place.votes, 0);
}

/** A state's whole Republican two-party share where the century's last count left it. */
export function stateRightShare(usps: string, seed: string): number | null {
  const places = statePlaces(usps, seed);
  const votes = places.reduce((s, b) => s + b.votes, 0);
  return votes
    ? places.reduce((s, b) => s + b.votes * b.rightShare, 0) / votes
    : null;
}

/** A district the century counts, sized as the century sizes it and standing where it left it. */
function districtPlace(
  seed: string,
  usps: string,
  id: string,
  name: string,
  district:
    | { readonly usps: string; readonly houseCode: string }
    | { readonly seatId: string },
): ElectoratePlace | null {
  const eligible = centuryDistrictEligible(seed, district);
  const lean = centuryDistrictLean(seed, district);
  if (!eligible || lean === undefined) return null;
  return {
    id,
    name,
    eligible: Math.round(eligible),
    rightShare: lean,
    votes: eligible * (centuryStateTurnout(seed, usps) ?? 0),
    source:
      "this world's adult citizens over its districts, each its own seeded size, at its state's turnout; where it stands: the century's count (src/core2/electorate-century.ts)",
  };
}

/**
 * A U.S. House district: its share of the state's voters as the century sizes it, standing where
 * the century's last count left it.
 */
export function housePlace(
  usps: string,
  code: string,
  seed: string,
): ElectoratePlace | null {
  const key = `${seed}|${usps}-${code}`;
  if (!houseCache.has(key))
    houseCache.set(
      key,
      districtPlace(seed, usps, `district:${usps}-${code}`, `${usps}-${code}`, {
        usps,
        houseCode: code,
      }),
    );
  return houseCache.get(key)!;
}
const houseCache = new Map<string, ElectoratePlace | null>();

/** A U.S. House district by its district identity (GEOID: the state's FIPS and the district's two digits). */
export function housePlaceByGeoid(
  usps: string,
  geoid: string | null,
  seed: string,
): ElectoratePlace | null {
  const code = geoid && /^\d{4}$/.test(geoid) ? geoid.slice(2) : null;
  if (code && !["00", "98", "99"].includes(code))
    return housePlace(usps, code, seed);
  // An at-large seat: the state's one district.
  return congressSeatKeys(`US-${usps}`).length === 1
    ? housePlace(usps, "00", seed)
    : null;
}

/**
 * A state legislative district: its share of the state's voters as the century sizes it, standing
 * where the century's last count left it; where the century has no such seat, the state's voters
 * over its districts, leaning like the town's own county where the town votes in it, else toward
 * its holder's party at the typical margin.
 */
export function legislativePlace(
  usps: string,
  seatKey: string,
  districts: number,
  holderSide: number,
  ownRightShare: number | null,
  seed: string,
): ElectoratePlace | null {
  const counted = districtPlace(seed, usps, `legislative:${seatKey}`, seatKey, {
    seatId: seatKey,
  });
  if (counted) return counted;
  const eligible = centuryStateEligible(seed, usps) / Math.max(1, districts);
  if (!(eligible > 0)) return null;
  return {
    id: `legislative:${seatKey}`,
    name: seatKey,
    eligible: Math.round(eligible),
    rightShare:
      ownRightShare ??
      parameter("half") +
        holderSide * campaignParameter("legislativeSeatMargin"),
    votes: eligible * (centuryStateTurnout(seed, usps) ?? 0),
    source:
      ownRightShare === null
        ? "this world's adult citizens over the state's districts; the holder's party at the typical margin"
        : "this world's adult citizens over the state's districts; the town's county's lean",
  };
}

/** The county area a town's recorded county names fall in, by the map's county names in its state. */
export function countyPlaceIdOf(
  countyNames: string | undefined,
  usps: string,
): string | null {
  if (!countyNames) return null;
  const stateName = countyNames.split(", ").at(-1)!;
  const counties = placesUnder(`US-${usps}`).filter(
    (row) => row.level === "county",
  );
  for (const name of countyNames
    .slice(0, countyNames.length - stateName.length)
    .split(/;\s*|,\s*/)
    .map((part) => part.trim())
    .filter(Boolean)) {
    const county = counties.find((row) => row.name === name);
    if (county) return county.id;
  }
  return null;
}

/** The county the town lies in, if the world records one. */
export function countyOf(input: {
  seed: string;
  placeMetadata?: Readonly<Record<string, unknown>>;
}) {
  const placeKey = input.placeMetadata?.placeKey as string | undefined;
  const town = placeKey ? corePlaceByKey(placeKey) : null;
  const usps = placeStateKey(placeKey ?? "")?.slice(3);
  if (!town?.sourceGeoid || !usps) return null;
  const countyName = countyPlaceIdOf(
    input.placeMetadata?.countyNames as string | undefined,
    usps,
  );
  if (!countyName) return null;
  const electorate = statePlaces(usps, input.seed).find(
    (row) => row.id === countyName,
  );
  const shares = placeCountyPopulationShares(town.sourceGeoid);
  const geoid = [...shares].sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0];
  const county = geoid ? corePlaceByKey(`county:${geoid}`) : null;
  if (!electorate || !geoid || !county) return null;
  return {
    usps,
    geoid,
    placeKey: placeKey!,
    eligible: electorate.eligible,
    jurisdictionId: county.context.jurisdiction.id as string,
  };
}

/** The place (jurisdiction id) of the town's county, where the world records one. */
export function countyPlaceOfWorld(world: {
  seed: string;
  placeMetadata?: Readonly<Record<string, unknown>>;
}): string | null {
  return countyOf(world)?.jurisdictionId ?? null;
}

/**
 * The party holding each seat of a by-party town body on day one, from the
 * town's own lean (`rightShare`, its county's row in the same count the state
 * places read; the state's where the world records no county). The body splits
 * as the town's voters do: the right party takes the seats in the proportion
 * the lean says, rounded to whole seats, so the mix slides with the lean and no
 * seat flips at a line. Which seat each party holds is a seeded order of the
 * seats (who exists, not what anyone decides). The roster's own names for the
 * two sides, as `heldInWorld` names them. Null for every seat where no lean is
 * known.
 */
export function townBodyParties(
  seed: string,
  rightShare: number | null,
  seatIds: readonly string[],
): (string | null)[] {
  if (rightShare === null) return seatIds.map(() => null);
  const right = Math.round(rightShare * seatIds.length);
  const order = seatIds
    .map((id, index) => ({
      index,
      key: seededUnit(seed, `${id}:town-party-order`),
    }))
    .sort((x, y) => x.key - y.key || x.index - y.index);
  const parties: (string | null)[] = seatIds.map(() => null);
  order.forEach(({ index }, rank) => {
    parties[index] = rosterLabel(rank < right ? 1 : -1);
  });
  return parties;
}

/** The right-party share of the county a town lies in, else its state's; null where neither is read. */
export function townRightShare(input: {
  seed: string;
  placeMetadata?: Readonly<Record<string, unknown>>;
}): number | null {
  const placeKey = input.placeMetadata?.placeKey as string | undefined;
  const usps = placeStateKey(placeKey ?? "")?.slice(3);
  if (!usps) return null;
  const countyId = countyPlaceIdOf(
    input.placeMetadata?.countyNames as string | undefined,
    usps,
  );
  const county = countyId
    ? statePlaces(usps, input.seed).find((row) => row.id === countyId)
    : undefined;
  return county?.rightShare ?? stateRightShare(usps, input.seed);
}

/**
 * The name the published roster gives a side's national party (its most
 * common label for that side), so a seat that changes hands is counted under
 * the roster's own name for the party; the national party where the roster
 * has none.
 */
export function rosterLabel(side: number): string {
  if (!rosterLabels) {
    const counts = new Map<string, number>();
    const add = (label: string, n: number) =>
      counts.set(label, (counts.get(label) ?? 0) + n);
    for (const chambers of Object.values(ROSTER.places))
      for (const chamber of Object.values(chambers))
        for (const [label, n] of Object.entries(chamber.parties)) add(label, n);
    for (const seats of Object.values(ROSTER.congress))
      for (const holders of Object.values(seats))
        for (const label of holders) add(label, 1);
    rosterLabels = new Map();
    for (const [label] of [...counts].sort(
      (x, y) => y[1] - x[1] || x[0].localeCompare(y[0]),
    )) {
      const own = partySide(label);
      if (own && !rosterLabels.has(own)) rosterLabels.set(own, label);
    }
  }
  return rosterLabels.get(Math.sign(side)) ?? nationalParty(side);
}
let rosterLabels: Map<number, string> | undefined;

type RosterChamber = {
  readonly members: number;
  readonly parties: Readonly<Record<string, number>>;
  readonly seatParties?: Readonly<Record<string, readonly string[]>>;
};
/** The roster of who holds the legislatures and Congress (the published one, read only here). */
const ROSTER = partyCounts as unknown as {
  readonly places: Readonly<
    Record<string, Readonly<Record<string, RosterChamber>>>
  >;
  readonly congress: Readonly<
    Record<string, Readonly<Record<string, readonly string[]>>>
  >;
};
const rosters = new Map<string, typeof ROSTER>();

/**
 * A state's Senate seats as the published roster holds them, seat by seat:
 * which seat is which (its class pairs with it by this party), never who holds
 * it in a world (`worldRoster`).
 */
export function publishedSenateSeats(stateKey: string): readonly string[] {
  return ROSTER.congress[stateKey]?.senate ?? [];
}

/** The places that send members to Congress (the states, the District and the territories), in key order. */
export function congressStateKeys(): readonly string[] {
  return Object.keys(ROSTER.congress).sort();
}

/**
 * A place's House seats as the roster keys them (the district number, "0" for an at-large seat or
 * a delegate): the roster's seats and every district the state's apportionment gives it (its
 * electors less its two senators) that the roster leaves vacant. Which seats exist, never who
 * holds them.
 */
export function congressSeatKeys(stateKey: string): readonly string[] {
  const keys = new Set(
    Object.keys(ROSTER.congress[stateKey] ?? {}).filter((k) => k !== "senate"),
  );
  const electors = (
    electorsData as unknown as { states: Record<string, number> }
  ).states[stateKey];
  // Electors less the two senators: a place the roster seats no senators for (the District)
  // chooses electors but is apportioned no districts.
  const districts = ROSTER.congress[stateKey]?.senate ? (electors ?? 0) - 2 : 0;
  if (districts > 1)
    for (let district = 1; district <= districts; district += 1)
      keys.add(String(district));
  return [...keys].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
}

/**
 * This world's roster of the legislatures and Congress: Congress and every chamber the century
 * ran are the century's (electorate-century.ts); a chamber it did not run keeps the roster's
 * holders. Built once per world.
 */
export function worldRoster(seed: string): typeof ROSTER {
  const known = rosters.get(seed);
  if (known) return known;
  const legislatures = centuryLegislatureRoster(seed);
  const world = {
    places: Object.fromEntries(
      Object.entries(ROSTER.places).map(([stateKey, chambers]) => [
        stateKey,
        Object.fromEntries(
          Object.entries(chambers).map(([key, chamber]) => {
            const counted = legislatures?.[stateKey]?.[key];
            return [
              key,
              counted
                ? { members: counted.members, parties: counted.parties }
                : chamber,
            ];
          }),
        ),
      ]),
    ),
    congress: centuryCongressRoster(seed) ?? ROSTER.congress,
  };
  rosters.set(seed, world);
  return world;
}

/** The U.S. Senate's members' party sides, seat by seat. */
export function senateSides(seed: string): readonly number[] {
  // Who holds each Senate seat in this world (realistic, not real).
  const congress = worldRoster(seed).congress;
  return Object.values(congress).flatMap((seats) =>
    (seats.senate ?? []).map((p) => partySide(p)),
  );
}
