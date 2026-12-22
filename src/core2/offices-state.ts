/**
 * The federal and state offices that cover a place: president and vice
 * president; the state's U.S. senators and the House seat (or delegate) that
 * covers the town; the governor and every statewide elected office; both
 * chambers of the legislature with the town's own districts.
 *
 * Structures come from `data/research/offices/state-offices.json` (constitutions,
 * statutes, legislature and secretary of state pages); district geography from
 * the Census Gazetteer relationship files (`src/districts`); how many members
 * each district elects and which ballots carry party labels from
 * `data/research/offices/seats-and-ballots.json`. No seat holds a party here:
 * each world's history from 1925 seats them (electorate-century.ts, read by
 * modules/offices.ts `worldParties`).
 */
import { corePlaceStateIdentities } from "./place-lookup";
import representation from "./data/offices/federal-representation.json" with { type: "json" };
import stateOfficeResearch from "../../data/research/offices/state-offices.json" with { type: "json" };
import seatsAndBallots from "../../data/research/offices/seats-and-ballots.json" with { type: "json" };
import filingResearch from "../../data/research/elections/filing-requirements.json" with { type: "json" };
import succession from "../../data/research/offices/presidential-succession.json" with { type: "json" };
import senateClasses from "../../data/research/offices/senate-classes-2026.json" with { type: "json" };
import { districtIdentityCatalog } from "../districts/catalog";
import { placeDistrictJoin } from "../districts/place-membership";
import { largestPopulationShareDistrict } from "../districts/place-population-share";
import type { DistrictChamber, DistrictIdentity } from "../districts/types";
import type { OfficeInput } from "./offices-local";
import { stopgap } from "./stopgaps";

/** A state's name as people write it, from its jurisdiction key (US-KS). */
function stateNameOf(stateKey: string): string {
  return (
    corePlaceStateIdentities().find((row) => row.jurisdictionKey === stateKey)
      ?.name ?? stateKey
  );
}

export interface VacancyRule {
  readonly method:
    | "special-election"
    | "appointment"
    | "appointment-then-special"
    | "successor"
    | "remains-vacant";
  readonly appointedBy?: string;
  readonly successor?: string;
  readonly citation?: string;
  readonly source?: string;
  readonly estimate: boolean;
}

/** A seat of an office: one person's place in it. */
export interface SeatInput {
  readonly id: string;
  readonly officeId: string;
  /** The district the seat represents, or null for an at-large or single seat. */
  readonly district: string | null;
  /**
   * The district's name as its record gives it: the Census's ("State Senate
   * District 4", "1st Barnstable District", "Ward 1"), or the roster's where
   * the Census names none.
   */
  readonly districtName?: string;
  readonly index: number;
  readonly coversTown: boolean;
  /** The seat's next regular election year, where it differs from the office's. */
  readonly electionYear?: number;
  /**
   * The party holding the seat: none here, where only the seat's structure is
   * read; each world's century seats the parties (modules/offices.ts
   * `worldParties`).
   */
  readonly party: string | null;
}

export interface OfficeWithSeats {
  readonly office: OfficeInput & { readonly vacancyRule: VacancyRule };
  readonly seats: readonly SeatInput[];
}

interface ResearchVacancy extends Omit<Partial<VacancyRule>, "method"> {
  readonly method?: string;
  readonly sourceRetrieved?: boolean;
}
interface ResearchChamber {
  readonly chamber: "upper" | "lower" | "unicameral";
  readonly staggered?: boolean;
  readonly name?: string;
  /** The title the chamber's members hold ("State Senator", "Delegate", "Senator"). */
  readonly memberTitle?: string;
  readonly seats?: number;
  readonly termYears?: number;
  readonly vacancyRule?: ResearchVacancy;
  readonly source?: string;
  readonly citation?: string;
  readonly estimate?: boolean;
  readonly sourceRetrieved?: boolean;
}
interface ResearchExecutive {
  readonly key: string;
  readonly title: string;
  readonly seats?: number;
  readonly staggered?: boolean;
  readonly termYears?: number;
  readonly nextRegularElectionYear?: number;
  /** The first day of the office's first term, for an office created after the game opens. */
  readonly firstTermStart?: string;
  readonly vacancyRule?: ResearchVacancy;
  readonly source?: string;
  readonly citation?: string;
  readonly estimate?: boolean;
  readonly sourceRetrieved?: boolean;
}
interface ResearchPlace {
  readonly legislature?: {
    readonly name?: string;
    readonly chambers?: readonly ResearchChamber[];
  };
  readonly executives?: readonly ResearchExecutive[];
  readonly usSenateVacancy?: ResearchVacancy;
}

const research = (
  stateOfficeResearch as unknown as { places: Record<string, ResearchPlace> }
).places;
type RosterChamber = "upper" | "lower" | "legislature";
/** How each place's chambers seat their members and which ballots carry party labels. */
const SEATS_AND_BALLOTS = (
  seatsAndBallots as unknown as {
    places: Record<
      string,
      {
        sideLabels?: Record<string, string>;
        chambers?: Partial<
          Record<
            RosterChamber,
            {
              partisanBallot: boolean;
              districtSeats: Record<string, number>;
            }
          >
        >;
        partisanExecutives?: string[];
      }
    >;
  }
).places;

/** The chamber of `seats-and-ballots.json` a legislature office's kind names. */
function rosterChamberOf(officeKind: string): RosterChamber | undefined {
  if (officeKind === "legislature-unicameral") return "legislature";
  if (officeKind === "legislature-upper") return "upper";
  if (officeKind === "legislature-lower") return "lower";
  return undefined;
}

/**
 * Whether an office of a place is elected on a ballot that carries party
 * labels: every federal office and every governor's; a legislature's by its
 * chamber, another statewide office by its own ballot
 * (data/research/offices/seats-and-ballots.json). Which offices parties
 * contest, never who holds them.
 */
export function partisanBallot(stateKey: string, officeKind: string): boolean {
  const place = SEATS_AND_BALLOTS[stateKey];
  const chamber = rosterChamberOf(officeKind);
  if (chamber) return place?.chambers?.[chamber]?.partisanBallot ?? true;
  if (
    officeKind === "governor" ||
    officeKind === "president" ||
    officeKind === "vice-president" ||
    officeKind.startsWith("us-")
  )
    return true;
  return place?.partisanExecutives?.includes(officeKind) ?? false;
}

/**
 * The name a place's own affiliate of a national side goes by on its ballot
 * (Minnesota's Democratic-Farmer-Labor, Puerto Rico's two status parties),
 * where it has one (data/research/offices/seats-and-ballots.json).
 */
export function placeSideLabel(
  stateKey: string,
  side: number,
): string | undefined {
  return SEATS_AND_BALLOTS[stateKey]?.sideLabels?.[String(Math.sign(side))];
}
/** Places represented in Congress differently from a state (data, never a name in logic). */
const REPRESENTATION = (
  representation as unknown as {
    places: Record<
      string,
      {
        houseMember: string;
        termYears: number;
        senators: number;
        presidentialElectors: boolean;
        citation: string;
      }
    >;
  }
).places;

const METHODS: Readonly<Record<string, VacancyRule["method"]>> = {
  "special-election": "special-election",
  appointment: "appointment",
  "appointment-then-special": "appointment-then-special",
  succession: "successor",
  successor: "successor",
  "remains-vacant": "remains-vacant",
};

/**
 * A researched vacancy rule. A rule whose citation wasn't checked against a
 * page fetched when it was read counts as an estimate.
 */
function rule(
  read: ResearchVacancy | undefined,
  fallback: VacancyRule,
): VacancyRule {
  const method = read?.method ? METHODS[read.method] : undefined;
  if (!read || !method) return fallback;
  return {
    method,
    ...(read.appointedBy ? { appointedBy: read.appointedBy } : {}),
    ...(read.successor ? { successor: read.successor } : {}),
    ...(read.citation ? { citation: read.citation } : {}),
    ...(read.source ? { source: read.source } : {}),
    estimate: (read.estimate ?? false) || read.sourceRetrieved === false,
  };
}

let catalog: readonly DistrictIdentity[] | null = null;
function districts(stateUsps: string, chamber: DistrictChamber) {
  catalog ??= districtIdentityCatalog();
  return catalog.filter(
    (d) =>
      d.stateUsps === stateUsps &&
      d.chamber === chamber &&
      !d.isUnassignedResidual,
  );
}

/** The district of one chamber covering most of the town's residents. */
export function townDistrict(
  placeGeoid: string,
  stateUsps: string,
  chamber: DistrictChamber,
  date: string,
): DistrictIdentity | null {
  const all = districts(stateUsps, chamber);
  const join = placeDistrictJoin(placeGeoid, chamber, date);
  // A place the Census join does not know reads its estimated district as a
  // whole place (SG-OFFICE-place-district-from-county).
  if (join.kind === "whole-place" || join.kind === "estimated")
    return all.find((d) => d.geoid === join.districtGeoid) ?? null;
  if (join.kind === "split") {
    const candidates = all.filter((d) =>
      (join.candidateDistrictGeoids ?? []).includes(d.geoid),
    );
    return (
      largestPopulationShareDistrict(placeGeoid, chamber, candidates)
        ?.identity ??
      candidates[0] ??
      null
    );
  }
  return null;
}

/**
 * A district's name or code reduced to comparable words, by one rule for
 * every place: the Census's "Subdistrict 1A" and the roster's "1A", "01A"
 * and "1A", "Berkshire-Hampden-Franklin" and "Berkshire, Hampden and
 * Franklin", "South East" and "Southeast" are each one district.
 */
function districtKey(text: string, sorted = true): string {
  const words = text
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th)\b/g, "$1")
    .replace(/\b(north|south)\s+(east|west)\b/g, "$1$2")
    .replace(
      /\b(state|house|senate|senatorial|assembly|legislative|district|subdistrict|of|the|and)\b/g,
      " ",
    )
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/^0+(?=\d)/, ""));
  return (sorted ? words.sort() : words).join(" ");
}

/** A chamber's districts as the chamber names them, each with the members it elects. */
type Roster = Readonly<Record<string, number>>;

function roster(stateKey: string, chamber: RosterChamber): Roster {
  return SEATS_AND_BALLOTS[stateKey]?.chambers?.[chamber]?.districtSeats ?? {};
}

/**
 * Each roster's district names with their keys in both word orders, worked
 * out once: the rosters are the research's own rows and never change.
 */
const rosterKeys = new WeakMap<
  Roster,
  {
    readonly names: readonly string[];
    readonly plain: readonly string[];
    readonly sorted: readonly string[];
  }
>();

function keyedRoster(rows: Roster) {
  const hit = rosterKeys.get(rows);
  if (hit) return hit;
  const names = Object.keys(rows);
  const keyed = {
    names,
    plain: names.map((name) => districtKey(name, false)),
    sorted: names.map((name) => districtKey(name, true)),
  };
  rosterKeys.set(rows, keyed);
  return keyed;
}

/**
 * The roster districts a Census district is, by code or by name. A district
 * whose members are elected in lettered seats (Idaho's "10A" and "10B" in one
 * district 10) matches every lettered seat of its number, in letter order, so
 * its roster has all its members.
 */
function rosterDistricts(rows: Roster, d: DistrictIdentity): string[] {
  const { names, plain, sorted: sortedKeys } = keyedRoster(rows);
  // The name in its own word order first: "Middlesex and Norfolk" and
  // "Norfolk and Middlesex" are two districts. Sorted words match a name the
  // sources only order differently.
  for (const sorted of [false, true]) {
    const keys = new Set([
      districtKey(d.districtCode, sorted),
      districtKey(d.sourceName ?? "", sorted),
    ]);
    const nameKeys = sorted ? sortedKeys : plain;
    const exact = names.filter((_, i) => keys.has(nameKeys[i]!));
    if (exact.length) return exact.slice(0, 1);
  }
  const keys = new Set([
    districtKey(d.districtCode),
    districtKey(d.sourceName ?? ""),
  ]);
  const numbers = [...keys].filter((key) => /^\d+$/.test(key));
  return names
    .filter((name) => {
      const lettered = /^0*(\d+)[A-Za-z]$/.exec(name.trim());
      return lettered !== null && numbers.includes(lettered[1]!);
    })
    .sort();
}

/** Whether the place holds this family's regular election in the start year, and if not, when next. */
/** The year the filing research describes (its `offeredIn2026` flags). */
const FILING_RESEARCH_YEAR = 2026;

/**
 * The first year at or after `year` that a state holds an election for an
 * office family, read from the filing research's own year: offered that
 * year, or its next regular election, stepped by the family's cycle
 * (`period`) to the earliest one not before `year`.
 */
function offered(
  stateKey: string,
  family: string,
  year: number,
  period = 2,
): number {
  const row = (
    filingResearch as unknown as {
      places: Record<
        string,
        Record<
          string,
          { offeredIn2026?: boolean; nextRegularElection?: string | null }
        >
      >;
    }
  ).places[stateKey]?.[family];
  if (!row) return year;
  // A family with no 2026 election and no next year in the filing research
  // (Puerto Rico, which elects in presidential years) goes by the state's own
  // next general election in the offices research.
  const general = (
    stateOfficeResearch as unknown as {
      places: Record<
        string,
        { generalElectionDate2026?: { nextGeneralElection?: string } }
      >;
    }
  ).places[stateKey]?.generalElectionDate2026?.nextGeneralElection;
  const anchor =
    row.offeredIn2026 === false
      ? row.nextRegularElection
        ? Number(row.nextRegularElection)
        : general
          ? Number(general.slice(0, 4))
          : FILING_RESEARCH_YEAR
      : FILING_RESEARCH_YEAR;
  return firstCycleYear(anchor, period, year);
}

/** The earliest year of a recurring cycle through `anchor` not before `year`. */
function firstCycleYear(anchor: number, period: number, year: number): number {
  let first = anchor;
  while (first - period >= year) first -= period;
  while (first < year) first += period;
  return first;
}

/**
 * A legislative seat's next regular election year: a chamber with no 2026
 * election goes in its next regular year; two-year chambers every two years
 * from there; a four-year chamber elected all at once goes with the
 * governor's cycle; a staggered four-year chamber splits its seats across the
 * two cycles by district number (estimated: SG-GOV-term-end-estimate).
 */
function seatElectionYear(
  stateKey: string,
  chamber: ResearchChamber | undefined,
  district: string,
  year: number,
): number {
  const termYears = chamber?.termYears ?? 2;
  // A chamber elected all at once holds its election once a term; otherwise
  // the state's legislative elections come every two years.
  const first = offered(
    stateKey,
    "stateLegislative",
    year,
    termYears > 2 && !chamber?.staggered ? termYears : 2,
  );
  if (termYears <= 2) return first;
  if (chamber?.staggered)
    return (
      first + ((Number(district.replace(/\D/g, "")) || 0) % 2 === 0 ? 0 : 2)
    );
  if (first !== year) return first;
  return offered(stateKey, "statewideExecutive", year, 4) === year
    ? year
    : year + 2;
}

/** What a state's or territory's member of each house of Congress is called ("Delegate", "Resident Commissioner"). */
export const congressTitle = (
  stateKey: string,
  body: "us-senate" | "us-house",
): string =>
  body === "us-senate"
    ? "U.S. Senator"
    : (REPRESENTATION[stateKey]?.houseMember ?? "U.S. Representative");

/** The title of the President's cabinet post a seat is ("seat:cabinet:US:state:0": "Secretary of State"), by the law that lists them. */
export const cabinetSeatTitle = (seatId: string): string | undefined => {
  const key = /^seat:cabinet:US:([^:]+):/.exec(seatId)?.[1];
  return succession.line.find(
    (row) => row.kind === "cabinet" && row.key === key,
  )?.title;
};

/** Federal offices covering the town. */
export function federalOffices(
  stateKey: string,
  placeGeoid: string,
  date: string,
): readonly OfficeWithSeats[] {
  const usps = stateKey.slice(3);
  const offices: OfficeWithSeats[] = [];
  const executive = (kind: string, title: string): OfficeWithSeats => ({
    office: {
      id: `office:US:${kind}`,
      level: "federal",
      jurisdiction: "US",
      governmentName: "United States",
      kind,
      title,
      seats: 1,
      termYears: 4,
      nextElectionYear: 2028,
      termStarts: "01-20",
      elected: true,
      districted: false,
      coversTown: REPRESENTATION[stateKey]?.presidentialElectors ?? true,
      source: "U.S. Const. art. II, § 1; amend. XXII; amend. XXV",
      estimate: false,
      vacancyRule: {
        method: "successor",
        successor:
          kind === "president"
            ? "vice-president"
            : "nominated by the president, confirmed by both houses",
        citation: "U.S. Const. amend. XXV",
        estimate: false,
      },
    },
    seats: [
      {
        id: `seat:US:${kind}`,
        officeId: `office:US:${kind}`,
        district: null,
        index: 0,
        coversTown: REPRESENTATION[stateKey]?.presidentialElectors ?? true,
        party: null,
      },
    ],
  });
  offices.push(
    executive("president", "President"),
    executive("vice-president", "Vice President"),
  );
  if ((REPRESENTATION[stateKey]?.senators ?? 2) > 0) {
    const id = `office:${stateKey}:us-senate`;
    offices.push({
      office: {
        id,
        level: "federal",
        jurisdiction: stateKey,
        governmentName: "United States Senate",
        bodyName: "United States Senate",
        kind: "us-senate",
        title: congressTitle(stateKey, "us-senate"),
        seats: 2,
        termYears: 6,
        termStarts: "01-03",
        elected: true,
        districted: false,
        coversTown: true,
        source: "U.S. Const. art. I, § 3; amend. XVII",
        estimate: false,
        vacancyRule: rule(research[stateKey]?.usSenateVacancy, {
          method: "appointment-then-special",
          appointedBy: "governor",
          citation: "U.S. Const. amend. XVII",
          estimate: true,
        }),
      },
      seats: senateSeats(stateKey).map(({ index, electionYear }) => ({
        id: `seat:${stateKey}:us-senate:${index}`,
        officeId: id,
        district: null,
        index,
        coversTown: true,
        party: null,
        ...(electionYear !== undefined ? { electionYear } : {}),
      })),
    });
  }
  const house = districts(usps, "congressional");
  const mine = townDistrict(placeGeoid, usps, "congressional", date);
  const id = `office:${stateKey}:us-house`;
  const special = REPRESENTATION[stateKey];
  const delegate = special !== undefined;
  const houseTerm = special?.termYears ?? 2;
  offices.push({
    office: {
      id,
      level: "federal",
      jurisdiction: stateKey,
      governmentName: "United States House of Representatives",
      bodyName: "United States House of Representatives",
      kind: delegate ? "us-house-delegate" : "us-house",
      title: congressTitle(stateKey, "us-house"),
      seats: Math.max(house.length, 1),
      termYears: houseTerm,
      // Every seat is up together: terms end at noon on January 3 of an odd
      // year (U.S. Const. amend. XX, § 1); a four-year member is elected with
      // the presidency.
      nextElectionYear: congressionalElectionYear(date, houseTerm),
      termStarts: "01-03",
      elected: true,
      districted: !delegate,
      coversTown: true,
      source:
        "U.S. Const. art. I, § 2; 48 U.S.C. §§ 1711, 1751, 1731; 2 U.S.C. § 25a; 48 U.S.C. § 891",
      estimate: false,
      vacancyRule: {
        method: "special-election",
        citation: "U.S. Const. art. I, § 2, cl. 4",
        estimate: false,
      },
    },
    seats: (house.length ? house : [null]).map((d, index) => ({
      id: `seat:${stateKey}:us-house:${d?.districtCode ?? "at-large"}`,
      officeId: id,
      district: d?.districtCode ?? null,
      index,
      coversTown: d === null || d.geoid === mine?.geoid,
      party: null,
    })),
  });
  return offices;
}

/** A state's statewide elected office (the governor, another executive, or a multi-seat board) with its seats. */
function executiveOffice(
  stateKey: string,
  date: string,
  executive: ResearchExecutive,
): OfficeWithSeats {
  const id = `office:${stateKey}:${executive.key}`;
  const count = executive.seats ?? 1;
  const termYears = executive.termYears ?? 4;
  const startYear = Number(date.slice(0, 4));
  const staggered = count > 1 && executive.staggered === true;
  // The research's next election, as of its own date, moved to the
  // first one of the same cycle not before the start. A staggered
  // multi-seat board holds elections every two years across its seats.
  const nextElectionYear = executive.nextRegularElectionYear
    ? firstCycleYear(
        executive.nextRegularElectionYear,
        staggered ? 2 : termYears,
        startYear,
      )
    : undefined;
  const cycles = Math.floor(termYears / 2);
  if (staggered && nextElectionYear !== undefined) {
    // stopgapId: SG-GOV-statewide-board-century-and-stagger
    stopgap("SG-GOV-statewide-board-century-and-stagger");
  }
  const seats: SeatInput[] = Array.from({ length: count }, (_, index) => ({
    id:
      count === 1
        ? `seat:${stateKey}:${executive.key}`
        : `seat:${stateKey}:${executive.key}:${index}`,
    officeId: id,
    district: null,
    index,
    coversTown: true,
    ...(staggered && nextElectionYear !== undefined
      ? { electionYear: nextElectionYear + (index % cycles) * 2 }
      : {}),
    party: null,
  }));
  return {
    office: {
      id,
      level: "state",
      jurisdiction: stateKey,
      governmentName: stateNameOf(stateKey),
      kind: executive.key,
      title: executive.title,
      seats: count,
      ...(executive.staggered !== undefined
        ? { staggered: executive.staggered }
        : {}),
      termYears: executive.termYears ?? null,
      ...(nextElectionYear !== undefined ? { nextElectionYear } : {}),
      elected: true,
      districted: false,
      coversTown: true,
      ...(executive.firstTermStart
        ? { firstTermStart: executive.firstTermStart }
        : {}),
      source: [executive.citation, executive.source].filter(Boolean).join(" "),
      estimate:
        (executive.estimate ?? false) || executive.sourceRetrieved === false,
      vacancyRule: rule(executive.vacancyRule, {
        method: "appointment",
        appointedBy: "governor",
        estimate: true,
      }),
    },
    seats,
  };
}

/** One legislative chamber of a state (its office and every seat), or undefined where nothing is read for it. */
function chamberOffice(
  stateKey: string,
  placeGeoid: string,
  date: string,
  place: ResearchPlace,
  key: string,
  chamber: DistrictChamber | null,
  rosterChamber: RosterChamber,
): OfficeWithSeats | undefined {
  const usps = stateKey.slice(3);
  const chamberRead = place.legislature?.chambers?.find(
    (c) => c.chamber === key,
  );
  const geography = chamber ? districts(usps, chamber) : [];
  if (!chamberRead && geography.length === 0) return undefined;
  const mine = chamber ? townDistrict(placeGeoid, usps, chamber, date) : null;
  const id = `office:${stateKey}:legislature-${key}`;
  // One seat per member each district elects (a multi-member district holds
  // several), at least one. Districts with no district geography (Puerto
  // Rico's at-large members) are elected by the whole state, the town
  // included.
  const rows = roster(stateKey, rosterChamber);
  const matched = new Set<string>();
  const seats: SeatInput[] = [];
  const add = (
    district: string,
    members: number,
    covers: boolean,
    name: string = district,
  ) => {
    for (let member = 0; member < members; member++)
      seats.push({
        id: `seat:${stateKey}:${key}:${district}:${member}`,
        officeId: id,
        district,
        districtName: name,
        index: seats.length,
        coversTown: covers,
        electionYear: seatElectionYear(
          stateKey,
          chamberRead,
          district,
          Number(date.slice(0, 4)),
        ),
        party: null,
      });
  };
  for (const d of geography) {
    const names = rosterDistricts(rows, d);
    for (const name of names) matched.add(name);
    const members = names.reduce((sum, name) => sum + rows[name]!, 0);
    add(
      d.districtCode,
      Math.max(members, 1),
      d.geoid === mine?.geoid,
      d.sourceName ?? d.districtCode,
    );
  }
  // Roster districts the Census geography doesn't name (New Hampshire's
  // floterial and county-numbered districts, Maryland's and Vermont's
  // sub-districts, a tribe's delegate in Maine) still seat their sitting
  // members, elected by their own district: none covers the town. An
  // at-large seat is elected by the whole state, the town included.
  // A chamber with no district geography at all (a territory's, whose
  // roster names its districts but no place in them) is elected by the
  // whole territory until the districts are read, as with no roster below:
  // otherwise no seat would cover any of its towns.
  const unplaced = geography.length === 0;
  if (unplaced && Object.keys(rows).length)
    stopgap("SG-GOV-territory-legislature-districts");
  for (const [name, members] of Object.entries(rows))
    if (!matched.has(name)) add(name, members, unplaced || /large/i.test(name));
  // A chamber with a recorded size but no district geography or roster (a
  // territory's legislature): its seats are elected by the whole territory
  // until the districts are read, so the body can meet and vote.
  if (!seats.length && chamberRead?.seats) {
    stopgap("SG-GOV-territory-legislature-districts");
    add("At-large", chamberRead.seats, true);
  }
  // A one-chamber legislature is called by the legislature's own name
  // ("Legislature of the Virgin Islands"); a chamber of two, by its own.
  const chamberName =
    key === "unicameral"
      ? (place.legislature?.name ?? chamberRead?.name)
      : chamberRead?.name;
  return {
    office: {
      id,
      level: "state",
      jurisdiction: stateKey,
      governmentName: chamberName ?? stateNameOf(stateKey),
      bodyName: chamberName ?? stateNameOf(stateKey),
      kind: `legislature-${key}`,
      // The members' title as the place's records name it.
      title:
        chamberRead?.memberTitle ??
        (key === "lower" ? "State Representative" : "State Senator"),
      seats: seats.length,
      termYears: chamberRead?.termYears ?? null,
      elected: true,
      districted: true,
      coversTown: seats.some((s) => s.coversTown),
      source: [
        chamberRead?.citation,
        chamberRead?.source,
        "Census Gazetteer 2025 legislative districts",
      ]
        .filter(Boolean)
        .join(" "),
      estimate:
        (chamberRead?.estimate ?? chamberRead === undefined) ||
        chamberRead?.sourceRetrieved === false,
      vacancyRule: rule(chamberRead?.vacancyRule, {
        method: "special-election",
        estimate: true,
      }),
    },
    seats,
  };
}

/** The governor, every statewide elected office, and both legislative chambers. */
export function stateOffices(
  stateKey: string,
  placeGeoid: string,
  date: string,
): readonly OfficeWithSeats[] {
  const place = research[stateKey] ?? {};
  const offices: OfficeWithSeats[] = (place.executives ?? []).map((executive) =>
    executiveOffice(stateKey, date, executive),
  );
  const read = (chamber: string) =>
    place.legislature?.chambers?.find((c) => c.chamber === chamber);
  const unicameral =
    read("unicameral") !== undefined ||
    SEATS_AND_BALLOTS[stateKey]?.chambers?.legislature !== undefined;
  const chambers: [string, DistrictChamber | null, RosterChamber][] = unicameral
    ? [["unicameral", "state-upper", "legislature"]]
    : [
        ["upper", "state-upper", "upper"],
        ["lower", "state-lower", "lower"],
      ];
  for (const [key, chamber, rosterChamber] of chambers) {
    const office = chamberOffice(
      stateKey,
      placeGeoid,
      date,
      place,
      key,
      chamber,
      rosterChamber,
    );
    if (office) offices.push(office);
  }
  return offices;
}

const senateClassRows = (
  senateClasses as unknown as {
    states: Record<string, { class: number; nextElection: number }[]>;
  }
).states;

/**
 * A state's two Senate seats with each one's next regular (or special)
 * election from its class: the first seat holds the class elected first, the
 * second the next, as the century seats them (electorate-century.ts
 * `openingSeats`).
 */
export function senateSeats(
  stateKey: string,
): { index: number; electionYear?: number; senateClass?: number }[] {
  const classes = [...(senateClassRows[stateKey] ?? [])]
    .sort((a, b) => a.nextElection - b.nextElection)
    .slice(0, 2);
  return [0, 1].map((index) => {
    const cls = classes[index];
    return cls
      ? { index, electionYear: cls.nextElection, senateClass: cls.class }
      : { index };
  });
}

/**
 * The next November a federal seat elected every `cycle` years is up: an
 * even year (every four from 2024 for a four-year cycle), this year until
 * November, else the next one.
 */
function congressionalElectionYear(date: string, cycle: number): number {
  let year = Number(date.slice(0, 4));
  // Election day falls November 2 to 8.
  if (date.slice(5) > "11-08") year += 1;
  while (year % 2 !== 0 || (cycle === 4 && (year - 2024) % 4 !== 0)) year += 1;
  return year;
}
