/**
 * The places outside the town that vote in its races, and in the races it
 * only sees from afar, at a coarser level (owner, Oct 14, 2026): a county, a
 * U.S. House district, a state legislative district's share of its state.
 * Each is sized and placed on the lean scale from its real 2024 vote; it
 * votes on the counted residents' engine (`electorate.ts`), never a model of
 * its own. The figures here are inputs: how many eligible voters a place
 * holds (its 2024 two-party votes over its state's CPS citizen turnout) and
 * where it leans (its 2024 Republican two-party share, net of the holder's
 * incumbency where a holder carried the seat then).
 *
 * Realistic, not real (owner, Oct 27): every world opens on its own 2024. One
 * national swing and each state's own move every place's two-party share,
 * each state's votes cast move by the world's turnout, all once per world
 * from its seed. The town's adults and its citizen share come from its own
 * century (`town-century.ts`).
 * The eligible voters stay the people who live there, so a world's turnout
 * differs from the published one.
 */
import { shareValue } from "./shares";
import { seededUnit } from "./seeded";
import COUNTY_PRESIDENTIAL from "./data/county-presidential-2024.json" with { type: "json" };
import { placePopulation } from "./gov-rules/place-population";
import { stateTownsSummary, townCentury } from "./town-century";
import calibration from "../../data/source/electoral-calibration-2024/corpus.json" with { type: "json" };
import delegates from "../../data/research/elections/house-delegates-2024.json" with { type: "json" };
import { nationalParty, partySide } from "./appointments";
import { campaignParameter } from "./campaign-data";
import {
  LEGISLATIVE_RESULTS_CITATION,
  legislativeDistrictResult,
  legislativeSeatParts,
} from "./legislative-district-results";
import { parameter } from "./parameters";
import { corePlaceByKey, corePlaceStateIdentities } from "./place-lookup";
import { districtIdentityCatalog } from "../districts/catalog";
import { placeCountyPopulationShares, placeStateKey } from "./place-map";
import { lazyValue, readJsonData } from "./reference/lazy-data";
import { worldOffsetUnit } from "./world-draw";
import { centuryWorldKey } from "./century-opening";
import {
  centuryCongressRoster,
  centuryDistrictLean,
  centuryStateShare,
  centuryLegislatureRoster,
} from "./electorate-century";

/** A place counted coarsely: how many may vote there and where it leans. */
export interface ElectoratePlace {
  readonly id: string;
  readonly name: string;
  /** Eligible voters (adult citizens). */
  readonly eligible: number;
  /** The Republican two-party share its people stand at on the lean order. */
  readonly rightShare: number;
  /** Its 2024 two-party votes. */
  readonly votes2024: number;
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
const CPS_CITATION =
  "U.S. Census Bureau, Current Population Survey, November 2024 Voting and Registration Supplement, table 4c";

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

/**
 * This world's swing in a state's Republican two-party share from 2024: the
 * world's national swing and the state's own, each drawn once from the seed
 * (realistic, not real; owner, Oct 27). Positive toward the Republicans.
 *
 * Each draw keeps its floor away from zero, and so does their sum: where the
 * state's own draw would cancel the national one to within its own floor, it
 * moves with the national swing instead, so no state opens on its published
 * share (CTO, Nov 17; Agugulu, American Samoa, seed 108d24aa2670d324 drew a
 * New Hampshire swing of 9e-10). History's century shares replace this path.
 */
export function worldSwing(seed: string, usps: string): number {
  const national =
    worldOffsetUnit(seed, "politics:national-swing") *
    parameter("worldNationalSwingSpreadShare");
  const own =
    worldOffsetUnit(seed, `politics:state-swing:${usps}`) *
    parameter("worldStateSwingSpreadShare");
  const floor =
    parameter("worldDrawOffsetFloorShare") *
    parameter("worldStateSwingSpreadShare");
  return Math.abs(national + own) < floor
    ? national + Math.sign(national) * Math.abs(own)
    : national + own;
}

/** This world's votes cast, as a share of the published, in a state's 2024 races. */
function worldTurnoutFactor(seed: string, usps: string): number {
  return (
    parameter("one") +
    worldOffsetUnit(seed, `politics:turnout:${usps}`) *
      parameter("worldTurnoutSpreadShare")
  );
}

/** Eligible voters behind a place's 2024 votes, at its state's citizen turnout. */
function eligibleFor(usps: string, votes: number): number {
  const turnout = cpsTurnout(usps)?.turnout;
  return Math.round(turnout ? votes / turnout : votes);
}

function makePlace(
  seed: string,
  id: string,
  name: string,
  usps: string,
  dem: number,
  rep: number,
  source: string,
  holderSide = 0,
): ElectoratePlace | null {
  if (dem + rep <= 0) return null;
  // This world's 2024: the published share moved by the world's swing.
  const target = Math.max(
    0,
    Math.min(1, rep / (dem + rep) + worldSwing(seed, usps)),
  );
  return {
    id,
    name,
    // The people who could vote there; the world's turnout moves the votes.
    eligible: eligibleFor(usps, dem + rep),
    // The holder's incumbency carried part of the 2024 vote; the place's
    // people stand where the rest of it puts them.
    rightShare: Math.max(
      0,
      Math.min(1, target - holderSide * campaignParameter("incumbencyShare")),
    ),
    votes2024: (dem + rep) * worldTurnoutFactor(seed, usps),
    source: `${source}; ${CPS_CITATION}; this world's swing and turnout`,
  };
}

const COUNTY_ROWS = COUNTY_PRESIDENTIAL.byStateCounty as unknown as Record<
  string,
  [number, number]
>;
const COUNTY_CITATION = COUNTY_PRESIDENTIAL.citation;
const COUNTIES_BY_STATE = (() => {
  const byState = new Map<string, [string, [number, number]][]>();
  for (const [name, row] of Object.entries(COUNTY_ROWS)) {
    const usps = name.slice(0, name.indexOf("|"));
    byState.set(usps, [...(byState.get(usps) ?? []), [name, row]]);
  }
  return byState;
})();
const CAL = calibration as unknown as {
  presidentialByState: {
    stateUsps: string;
    totalsByParty: Record<string, number>;
  }[];
  house: {
    stateUsps: string;
    districtCode: string;
    districtGeoid: string;
    certifiedWinnerParty: string | null;
    candidateTotalsByParty: Record<string, number>;
  }[];
};
const CLERK =
  "Clerk of the U.S. House, Statistics of the Presidential and Congressional Election of November 5, 2024";
const DELEGATES = (
  delegates as unknown as {
    places: Record<
      string,
      {
        democraticPercent: number;
        republicanPercent: number;
        votesCast?: { value: number; tag: string; source: string };
      }
    >;
  }
).places;

/** Whether a state's voters choose the President: the 50 states and the District do; the territories do not. */
export function choosesPresident(stateKey: string): boolean {
  const usps = stateKey.replace(/^US-/, "");
  return CAL.presidentialByState.some((s) => s.stateUsps === usps);
}

const statePlaceCache = new Map<string, readonly ElectoratePlace[]>();
/**
 * A state's places: its counties' 2024 presidential vote, or the state's
 * whole vote where no county is recorded; a territory with no presidential
 * vote is one place at its 2024 delegate race's lean, sized by the caller
 * (its eligible voters).
 */
export function statePlaces(
  usps: string,
  seed: string,
  territoryEligible?: number,
): readonly ElectoratePlace[] {
  const published = publishedStatePlaces(usps, seed, territoryEligible);
  // The state stands where the century's last count left it: every place moves by one shift,
  // keeping how its places differ from each other.
  const target = centuryStateShare(seed, usps);
  if (target === undefined || !published.length) return published;
  const key = `${seed}|${usps}|${territoryEligible ?? ""}`;
  const hit = centuryPlaceCache.get(key);
  if (hit) return hit;
  const votes = published.reduce((sum, p) => sum + p.votes2024, 0);
  const weight = (p: ElectoratePlace) =>
    votes > 0 ? p.votes2024 : 1 / published.length;
  const total = votes > 0 ? votes : 1;
  const at = (shift: number, p: ElectoratePlace) =>
    Math.max(0, Math.min(1, p.rightShare + shift));
  const meanAt = (shift: number) =>
    published.reduce((sum, p) => sum + weight(p) * at(shift, p), 0) / total;
  // The one shift that puts the state's mean on the century's share (the mean rises with it).
  let low = -1,
    high = 1;
  for (let i = 0; i < 60; i += 1) {
    const mid = (low + high) / 2;
    if (meanAt(mid) < target) low = mid;
    else high = mid;
  }
  const shift = (low + high) / 2;
  const places = published.map((p) => ({
    ...p,
    rightShare: at(shift, p),
    source: `${p.source}; where its state stands: the century's last count (src/core2/electorate-century.ts)`,
  }));
  centuryPlaceCache.set(key, places);
  return places;
}
const centuryPlaceCache = new Map<string, readonly ElectoratePlace[]>();

/**
 * A state's places as published (its counties' 2024 presidential vote), before a world's history
 * moves them: the century sizes each state's voters from these while it runs.
 */
export function publishedStatePlaces(
  usps: string,
  seed: string,
  territoryEligible?: number,
): readonly ElectoratePlace[] {
  const key = `${seed}|${usps}|${territoryEligible ?? ""}`;
  const hit = statePlaceCache.get(key);
  if (hit) return hit;
  const places: ElectoratePlace[] = [];
  for (const [name, [dem, rep]] of COUNTIES_BY_STATE.get(usps) ?? []) {
    const place = makePlace(
      seed,
      `county:${name}`,
      name.slice(usps.length + 1),
      usps,
      dem,
      rep,
      COUNTY_CITATION,
    );
    if (place) places.push(place);
  }
  if (!places.length) {
    const state = CAL.presidentialByState.find((s) => s.stateUsps === usps);
    const delegate = DELEGATES[usps];
    const place = state
      ? makePlace(
          seed,
          `state:${usps}`,
          usps,
          usps,
          state.totalsByParty.democratic ?? 0,
          state.totalsByParty.republican ?? 0,
          CLERK,
        )
      : delegate && territoryEligible
        ? {
            id: `state:${usps}`,
            name: usps,
            // The race's votes cast, at the citizen turnout, size its voters;
            // a territory with none on record keeps the caller's size.
            eligible: delegate.votesCast
              ? eligibleFor(usps, delegate.votesCast.value)
              : territoryEligible,
            rightShare: Math.max(
              0,
              Math.min(
                1,
                delegate.republicanPercent /
                  (delegate.democraticPercent + delegate.republicanPercent) +
                  worldSwing(seed, usps),
              ),
            ),
            votes2024: delegate.votesCast
              ? delegate.votesCast.value * worldTurnoutFactor(seed, usps)
              : 0,
            source: delegate.votesCast
              ? `2024 delegate race (data/research/elections/house-delegates-2024.json), ${delegate.votesCast.tag}: ${delegate.votesCast.value} votes cast, ${delegate.votesCast.source}`
              : "2024 delegate race (data/research/elections/house-delegates-2024.json), sized from the place's own eligible voters",
          }
        : null;
    if (place) places.push(place);
  }
  statePlaceCache.set(key, places);
  return places;
}

/** A state's two-party presidential votes in 2024. */
export function stateTwoPartyVotes(usps: string, seed: string): number {
  const key = `${seed}|${usps}`;
  let votes = stateVotesCache.get(key);
  if (votes === undefined) {
    votes = statePlaces(usps, seed).reduce((sum, b) => sum + b.votes2024, 0);
    stateVotesCache.set(key, votes);
  }
  return votes;
}
const stateVotesCache = new Map<string, number>();

/** A state's whole Republican two-party share in 2024. */
export function stateRightShare(usps: string, seed: string): number | null {
  const places = statePlaces(usps, seed);
  const votes = places.reduce((s, b) => s + b.votes2024, 0);
  return votes
    ? places.reduce((s, b) => s + b.votes2024 * b.rightShare, 0) / votes
    : null;
}

/**
 * A U.S. House district: its 2024 House vote, net of the incumbency the 2024
 * winner carried, so that the same holder standing again with the opening's
 * inputs lands on 2024. A seat no one contested in 2024 leans like its
 * state's typical district toward the winner by the typical margin, sized as
 * the state's average district. It stands where the century left it
 * (`fromCentury`).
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
      fromCentury(
        readHousePlace(usps, code, seed),
        centuryDistrictLean(seed, { usps, houseCode: code }),
      ),
    );
  return houseCache.get(key)!;
}
const houseCache = new Map<string, ElectoratePlace | null>();
function readHousePlace(
  usps: string,
  code: string,
  seed: string,
): ElectoratePlace | null {
  const row = CAL.house.find(
    (h) => h.stateUsps === usps && h.districtCode === code,
  );
  const winner = row?.certifiedWinnerParty;
  // The one place the game decides a party's side: the party-sides data.
  const side = partySide(winner);
  const dem = row?.candidateTotalsByParty.democratic ?? 0;
  const rep = row?.candidateTotalsByParty.republican ?? 0;
  if (row && dem > 0 && rep > 0)
    return makePlace(
      seed,
      `district:${row.districtGeoid}`,
      `${usps}-${code}`,
      usps,
      dem,
      rep,
      CLERK,
      side,
    );
  const districts = CAL.house.filter((h) => h.stateUsps === usps).length || 1;
  const votes = stateTwoPartyVotes(usps, seed) / districts;
  if (!votes) return null;
  const share =
    shareValue("evenSplit") + side * campaignParameter("legislativeSeatMargin");
  return makePlace(
    seed,
    `district:${row?.districtGeoid ?? `${usps}${code}`}`,
    `${usps}-${code}`,
    usps,
    votes * (1 - share),
    votes * share,
    `${CLERK} (uncontested in 2024: the holder's party at the typical margin)`,
    side,
  );
}

/** A U.S. House district by its district identity (GEOID). */
export function housePlaceByGeoid(
  usps: string,
  geoid: string | null,
  seed: string,
): ElectoratePlace | null {
  const row = geoid
    ? CAL.house.find((h) => h.districtGeoid === geoid)
    : undefined;
  if (row) return housePlace(row.stateUsps, row.districtCode, seed);
  // An at-large seat: the state's one district.
  const only = CAL.house.filter((h) => h.stateUsps === usps);
  return only.length === 1
    ? housePlace(usps, only[0]!.districtCode, seed)
    : null;
}

/**
 * A state legislative district: its own 2024 vote where the source has one
 * with both parties contesting it, else the state's two-party vote over its
 * districts leaning like the town's own county where the town votes in it,
 * else toward its holder's party at the typical margin; net of the holder's
 * incumbency. In a world whose day one is the century's, it stands where the
 * century left it (`fromCentury`).
 */
export function legislativePlace(
  usps: string,
  seatKey: string,
  districts: number,
  holderSide: number,
  ownRightShare: number | null,
  seed: string,
): ElectoratePlace | null {
  const votes = stateTwoPartyVotes(usps, seed) / Math.max(1, districts);
  if (!votes) return null;
  const parts = legislativeSeatParts(seatKey);
  const own = parts
    ? legislativeDistrictResult(usps, parts.chamber, parts.district)
    : null;
  const share = own
    ? own.republican / (own.democratic + own.republican)
    : (ownRightShare ??
      0.5 + holderSide * campaignParameter("legislativeSeatMargin"));
  const place = makePlace(
    seed,
    `legislative:${seatKey}`,
    seatKey,
    usps,
    votes * (1 - share),
    votes * share,
    own
      ? `${LEGISLATIVE_RESULTS_CITATION} (the district's own 2024 vote)`
      : ownRightShare === null
        ? `${CLERK} (state two-party vote over its districts; the holder's party at the typical margin)`
        : `${CLERK} (state two-party vote over its districts; the town's county's 2024 lean)`,
    holderSide,
  );
  return fromCentury(place, centuryDistrictLean(seed, { seatId: seatKey }));
}

/**
 * A district where the century counted it stands where the century left it (CTO line 6935086070
 * on #9747: day one is whatever that history produced), not at its 2024 result; its people and
 * their turnout stay the place's.
 */
function fromCentury(
  place: ElectoratePlace | null,
  lean: number | undefined,
): ElectoratePlace | null {
  return place && lean !== undefined
    ? {
        ...place,
        rightShare: lean,
        source: `${place.source}; where it stands: the century's count (src/core2/electorate-century.ts)`,
      }
    : place;
}

/** The county place a town's counties fall in, from its recorded county names. */
export function countyPlaceIdOf(
  countyNames: string | undefined,
  usps: string,
): string | null {
  if (!countyNames) return null;
  const stateName = countyNames.split(", ").at(-1)!;
  for (const name of countyNames
    .slice(0, countyNames.length - stateName.length)
    .split(/;\s*|,\s*/)
    .map((part) => part.trim())
    .filter(Boolean))
    if (COUNTY_ROWS[`${usps}|${name}`]) return `county:${usps}|${name}`;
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
 * seats (who exists, not what anyone decides), each under its side's national
 * party. Null for every seat where no lean is known.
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
    parties[index] = nationalParty(rank < right ? 1 : -1);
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

/** The places that send members to Congress (the states, the District and the territories), in key order. */
export function congressStateKeys(): readonly string[] {
  return corePlaceStateIdentities()
    .map((row) => row.jurisdictionKey)
    .sort();
}

const seatKeys = new Map<string, readonly string[]>();
/**
 * A place's House seats keyed by district number ("0" for an at-large seat or a delegate), from
 * the Census's congressional districts: which seats exist, never who holds them.
 */
export function congressSeatKeys(stateKey: string): readonly string[] {
  const known = seatKeys.get(stateKey);
  if (known) return known;
  const usps = stateKey.slice(3);
  const keys = new Set<string>();
  for (const d of districtIdentityCatalog()) {
    if (d.chamber !== "congressional" || d.stateUsps !== usps) continue;
    if (d.isUnassignedResidual) continue;
    const code = Number(d.districtCode);
    if (!Number.isFinite(code)) continue;
    // The Census codes an at-large seat 00 and a delegate 98.
    keys.add(code === 0 || code === 98 ? "0" : String(code));
  }
  // A territory the Census draws no district for elects its delegate at large.
  if (!keys.size) keys.add("0");
  const list = [...keys].sort((a, b) => Number(a) - Number(b));
  seatKeys.set(stateKey, list);
  return list;
}

/** Who holds the legislatures and Congress in a world: each chamber's members by party, each seat in Congress by holder's party. */
export interface WorldRoster {
  readonly places: Readonly<
    Record<
      string,
      Readonly<
        Record<
          string,
          {
            readonly members: number;
            readonly parties: Readonly<Record<string, number>>;
          }
        >
      >
    >
  >;
  readonly congress: Readonly<
    Record<string, Readonly<Record<string, readonly string[]>>>
  >;
}
const rosters = new Map<string, WorldRoster>();

/**
 * This world's roster of the legislatures and Congress, as its century from 1925 left them on
 * day one (electorate-century.ts): the chambers it elects on party ballots and every seat in
 * Congress. A chamber elected without party labels has no party count. Built once per world: two
 * towns on one seed have their own legislatures.
 */
export function worldRoster(seed: string): WorldRoster {
  const key = centuryWorldKey(seed);
  const known = rosters.get(key);
  if (known) return known;
  const world = {
    places: centuryLegislatureRoster(seed),
    congress: centuryCongressRoster(seed),
  };
  rosters.set(key, world);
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
