import type { GovernmentLevel } from "./government-level";
import bodyNames from "./data/offices/body-names.json" with { type: "json" };
/**
 * The local offices that cover a place: its city (council and mayor), its
 * town or township board where it has no city, and its county (governing
 * body, elected executive, elected row offices).
 *
 * Every size, title and term comes from the existing data readers over the
 * Census Bureau's 2025 government-units listing and the researched rule
 * tables; each office keeps the reader's basis, so a typical value is marked
 * as an estimate and a read one as sourced.
 */
import stateExecutiveGovernments from "../../data/research/local-government/state-executive-governments.json" with { type: "json" };
import countySchedule from "../../data/research/government/county-election-schedule-by-state.json" with { type: "json" };
import { corePlaceByKey } from "./place-lookup";
import { placeLocalGovernmentUnits } from "./gov-rules/local-governments";
import {
  localGoverningBodyName,
  localGoverningBodyRules,
} from "./gov-rules/local-governing-body-rules";
import {
  localChiefExecutiveRules,
  localViceMayorRules,
} from "./gov-rules/local-chief-executive-rules";
import type { VacancyRule } from "./offices-state";
import islandAreas from "./data/reference/island-area-governments.json" with { type: "json" };
import { countyElectedRowOffices } from "./gov-rules/county-row-offices";
import { councilElectionMethod } from "./gov-rules/council-election-method";
import {
  boardGoverningBodyRules,
  townshipBoardTerm,
} from "./gov-rules/township-governing-body-rules";
import type { GovernmentUnitIdentity } from "./reference/government-units";
import { countyDisplayName } from "./business-names";
import { governmentProperName } from "./government-proper-name";
import { placePopulation } from "./gov-rules/place-population";

/**
 * The place as its body's name says it: a town's, village's or city's class
 * word goes where the body's own name follows ("Town of Montville" seats the
 * "Montville Board of Selectmen"), a township's follows its name ("Township
 * of Ocean" seats the "Ocean Township Committee", and so does a charter
 * township's: "Charter Township of Green" seats the "Green Township Board"), and a Puerto Rico
 * municipio is said by its name alone ("Ciales Municipal Legislature").
 * Counties, parishes and boroughs keep theirs ("Example County Commission").
 * One rule in the name reader (Words lead, Nov 14), so the paper, the
 * meeting panel and every other view read one name from the office record.
 */
function placeOfBody(area: string): string {
  // A charter, civil or metro township is a township: the listing's extra word
  // is its legal form, which people leave out ("Charter Township of Green" is
  // "Green Township").
  const of =
    /^(Town|Village|City|Plantation|(?:Charter |Civil |Metro )?Township) of (.+)$/.exec(
      area,
    );
  if (of) return of[1]!.endsWith("Township") ? `${of[2]} Township` : of[2]!;
  return area.replace(/ Municipio$/, "");
}

/**
 * What a board of a county, parish or township is called: its government as
 * people say it plus the board's own name, without saying "County" twice.
 * "COUNTY OF POCAHONTAS" with "County Commission" is "Pocahontas County
 * Commission"; with "Board of County Commissioners" it is "Pocahontas County
 * Board of Commissioners", the kind said once; with "Board of Supervisors" it is
 * "Pocahontas County Board of Supervisors".
 */
export function boardBodyName(
  listed: string,
  bodyName: string,
  governmentId?: string,
): string {
  const area = placeOfBody(countyDisplayName(listed, governmentId));
  // A city and county is one government: its council is the city's, said
  // once ("Honolulu City Council"), never "City and County of Honolulu
  // County Council".
  const joint = /^City and County of (.+)$/.exec(area);
  if (joint) return `${joint[1]} ${bodyName.replace(/^County /, "City ")}`;
  const kind = area.split(" ").at(-1)!;
  if (bodyName.startsWith(`${kind} `))
    return `${area.slice(0, -kind.length)}${bodyName}`;
  // The board's own name says the place's kind once the place has said it:
  // "Board of Township Trustees" for Auglaize Township is the "Auglaize
  // Township Board of Trustees" (Words lead, Nov 14).
  const words = bodyName.split(" ");
  if (words.includes(kind))
    return `${area} ${words.filter((word) => word !== kind).join(" ")}`;
  return `${area} ${bodyName}`;
}

export type OfficeLevel = GovernmentLevel | "township";

/** An office: one title in one government, with how many seats it has. */
export interface OfficeInput {
  readonly id: string;
  readonly level: OfficeLevel;
  /** The government: "US", "US-XX", or a government-units id. */
  readonly jurisdiction: string;
  readonly governmentName: string;
  /** The collective body, distinct from a member’s office title. */
  readonly bodyName?: string;
  readonly kind: string;
  readonly title: string;
  readonly seats: number;
  readonly termYears: number | null;
  /**
   * False where the law elects every seat of the body at once (a "vote for
   * N" board); absent or true where the seats take turns over the term.
   */
  readonly staggered?: boolean;
  /** The next regular election for a single-seat office, where read. */
  readonly nextElectionYear?: number;
  /** An office created after the opening exists from this day: no one holds it before (its first election fills it). */
  readonly firstTermStart?: string;
  /** The month and day a new term starts (MM-DD), where read. */
  readonly termStarts?: string;
  readonly elected: boolean;
  /**
   * Whether the law has the body's candidates run under party labels, so each
   * seat on day one is held by the party the town's voters give it.
   */
  readonly byParty?: boolean;
  /** Seats elected by district, or at large. */
  readonly districted: boolean;
  /**
   * A council's seats chosen by part of town (the first `wardSeats` seats,
   * numbered 1 to n); its other seats are at large. Absent where none are.
   */
  readonly wardSeats?: number;
  /** What the place calls a part of town: "ward" only where its charter does. */
  readonly seatTerm?: "ward" | "district";
  /** Whether the method comes from the charter or is an estimate, and its source. */
  readonly method?: {
    readonly basis: "charter" | "estimated";
    readonly citation: string;
  };
  /** True when the office's seats represent the player's town. */
  readonly coversTown: boolean;
  /**
   * An executive office whose holder presides over the government's board (a commission
   * county's probate judge): the holder puts a bill before the board in their own name, as its
   * chair, instead of asking a member. From the place's own county data.
   */
  readonly presidesOverBody?: boolean;
  /**
   * Who fills the seat when it falls vacant, where the government's own law
   * says (a Guam village's, 5 GCA sec. 40110); absent, the state's municipal
   * rule applies.
   */
  readonly vacancyRule?: VacancyRule;
  readonly source: string;
  readonly estimate: boolean;
}

interface CountyScheduleRow {
  readonly stateUsps: string;
  readonly body?: {
    readonly termYears?: number;
    /** Whether the state's county boards are elected under party labels. */
    readonly partisan?: "partisan" | "nonpartisan";
  };
  readonly status: string;
  readonly citation?: string;
}

const scheduleByState = new Map(
  (countySchedule as { states: CountyScheduleRow[] }).states.map((row) => [
    row.stateUsps,
    row,
  ]),
);

/**
 * Local governments that are also the place's state-level government (the
 * District of Columbia): their offices are seated once, at the state level.
 */
const STATE_LEVEL_GOVERNMENTS = new Set(
  Object.keys(
    (stateExecutiveGovernments as { governments: Record<string, unknown> })
      .governments,
  ),
);

interface NamedBody {
  readonly value: string;
  /** What its members are called, where the name of the body does not say. */
  readonly member?: string;
}
/** The usual body of each kind of municipality, nationally and by state. */
const BODY_BY_KIND = bodyNames.municipalByKind as Readonly<
  Record<string, NamedBody>
>;
const BODY_BY_STATE = bodyNames.municipalByState as Readonly<
  Record<string, Readonly<Record<string, NamedBody>>>
>;

/**
 * A town's name and its body's, without saying a word twice where the town's
 * name ends with the body's first word: Tawas City and "City Council" is
 * "Tawas City Council".
 */
export function townAndBody(town: string, body: string): string {
  const first = body.split(" ")[0]!;
  return town.split(" ").at(-1) === first && body.includes(" ")
    ? `${town}${body.slice(first.length)}`
    : `${town} ${body}`;
}

/** The usual body of a town's kind of municipality in its state, or nationally; null where its name gives no kind. */
function usualBody(unit: GovernmentUnitIdentity): NamedBody | null {
  const words = unit.name.trim().split(" ");
  const kind = words[1] === "OF" ? words[0]!.toLowerCase() : "";
  return BODY_BY_STATE[unit.stateUsps]?.[kind] ?? BODY_BY_KIND[kind] ?? null;
}

/** The last word of a body's name, which says what it is or who sits on it. */
const bodyWord = (bodyName: string): string =>
  bodyName.trim().split(/\s+/).at(-1)!.toLowerCase();

/**
 * The title of one member of a body named for its members ("Trustee" for a
 * Board of Trustees); null for one named as a body ("City Council").
 */
export const titleInBodyName = (bodyName: string): string | null =>
  (bodyNames.membersNamed as Readonly<Record<string, string>>)[
    bodyWord(bodyName)
  ] ?? null;

/**
 * What a member of a town's body is called: as its state's law calls them
 * where that is on the body's row, else as the body's own name says it.
 */
function municipalMemberTitle(
  unit: GovernmentUnitIdentity,
  bodyName: string,
): string {
  const usual = localGoverningBodyName(unit) ? null : usualBody(unit);
  return (
    usual?.member ??
    titleInBodyName(bodyName) ??
    (bodyNames.memberOf as Readonly<Record<string, string>>)[
      bodyWord(bodyName)
    ] ??
    bodyNames.memberOf.council
  );
}

/**
 * The council's name: as its charter names it where the town's government is
 * compiled, else the usual body of its kind of municipality in its state
 * ("VILLAGE OF EOLIA" in a state whose villages elect a board of trustees is
 * "Eolia Board of Trustees"), else the generic municipal name, an ESTIMATED
 * row in `src/core2/data/offices/body-names.json`.
 */
function municipalBodyName(unit: GovernmentUnitIdentity): string {
  const charter = localGoverningBodyName(unit);
  if (charter) {
    // A charter's own name can leave the town out ("Board of Commissioners"):
    // the body is always said with whose it is, so a calendar that holds a
    // city's body and its county's tells them apart.
    const town = governmentProperName(unit.name, unit.id)
      .split(" ")
      .slice(2)
      .join(" ");
    return town && !charter.toLowerCase().includes(town.toLowerCase())
      ? townAndBody(town, charter)
      : charter;
  }
  const usual = usualBody(unit);
  // The town by its place record's own name ("McCall"), never the listing's
  // capitals recased ("Mccall").
  const proper = governmentProperName(unit.name, unit.id);
  if (usual)
    return townAndBody(proper.split(" ").slice(2).join(" "), usual.value);
  // A listing name that gives no kind: the estimated generic body name.
  return `${proper} ${bodyNames.municipal.value}`;
}

function cityOffices(
  unit: GovernmentUnitIdentity,
  seed: string,
): OfficeInput[] {
  const offices: OfficeInput[] = [];
  const body = localGoverningBodyRules(unit);
  if (
    body?.researchedGovernmentKey &&
    STATE_LEVEL_GOVERNMENTS.has(body.researchedGovernmentKey)
  )
    return [];
  // A government whose law gives it no council (a Guam village: a mayor
  // alone) reads zero seats and seats none.
  const seats = body?.seats?.value ? body.seats : null;
  const method = seats ? councilElectionMethod(unit) : null;
  const councilLaw = islandTerritory(unit)?.councilVacancy ?? null;
  const bodyName = municipalBodyName(unit);
  if (body && seats)
    offices.push({
      id: `office:${unit.id}:council`,
      level: "city",
      jurisdiction: unit.id,
      governmentName: unit.name,
      bodyName,
      kind: "council",
      title: municipalMemberTitle(unit, bodyName),
      seats: seats.value,
      termYears: body.termYears?.value ?? null,
      elected: true,
      districted: (method?.wardSeats ?? 0) > 0,
      ...(method && method.wardSeats > 0
        ? { wardSeats: method.wardSeats, seatTerm: method.seatTerm }
        : {}),
      ...(method
        ? { method: { basis: method.basis, citation: method.citation } }
        : {}),
      coversTown: true,
      source: body.researchedGovernmentKey
        ? `Municipal reading ${body.researchedGovernmentKey}`
        : "ICMA municipal form of government survey: the national typical council size and term",
      estimate: seats.basis !== "read",
      // A territory's own law says who fills a council seat (CNMI Const.
      // art. VI sec. 6(b): the Mayor appoints).
      ...(councilLaw
        ? {
            vacancyRule: {
              method: "appointment" as const,
              appointedBy: councilLaw.appointedBy,
              citation: councilLaw.citation,
              estimate: false,
            },
          }
        : {}),
    });
  const chief = localChiefExecutiveRules(unit, (geoid) =>
    placePopulation(geoid, seed),
  );
  const vice = chief ? localViceMayorRules(unit) : null;
  const law = islandVacancyLaw(unit);
  if (chief)
    offices.push({
      id: `office:${unit.id}:mayor`,
      level: "city",
      jurisdiction: unit.id,
      governmentName: unit.name,
      kind: "mayor",
      title: chief.title.value,
      seats: 1,
      termYears: chief.termYears.value,
      elected: chief.directlyElected.value,
      districted: false,
      coversTown: true,
      source: chief.researchedGovernmentKey
        ? `Municipal reading ${chief.researchedGovernmentKey}`
        : "ICMA municipal form of government survey: whether the typical town elects its mayor directly",
      estimate: chief.directlyElected.basis !== "read",
      // The vice mayor takes a vacated mayor's seat where the law has one.
      ...(law
        ? {
            vacancyRule:
              vice && law.viceMayorSucceeds
                ? {
                    method: "successor" as const,
                    successor: "vice-mayor",
                    appointedBy: law.appointedBy,
                    citation: law.citation,
                    estimate: false,
                  }
                : law.method === "special-election"
                  ? // stopgapId: SG-GOV-island-mayor-late-vacancy
                    {
                      method: "special-election" as const,
                      citation: law.citation,
                      estimate: false,
                    }
                  : {
                      method: "appointment" as const,
                      appointedBy: law.appointedBy,
                      citation: law.citation,
                      estimate: false,
                    },
          }
        : {}),
    });
  // A second elected executive the government's reading names, elected
  // apart from the mayor on the same calendar (5 GCA secs. 40101, 40103).
  if (chief && vice)
    offices.push({
      id: `office:${unit.id}:vice-mayor`,
      level: "city",
      jurisdiction: unit.id,
      governmentName: unit.name,
      kind: "vice-mayor",
      title: vice.title,
      seats: 1,
      termYears: vice.termYears,
      elected: true,
      districted: false,
      coversTown: true,
      source: `Municipal reading ${chief.researchedGovernmentKey}`,
      estimate: false,
      ...(law
        ? {
            vacancyRule: {
              method: "appointment" as const,
              appointedBy: law.appointedBy,
              citation: law.citation,
              estimate: false,
            },
          }
        : {}),
    });
  return offices;
}

/** An Island Area government's own vacancy law, from its territory's row; null for every other town. */
interface IslandVacancyLaw {
  /** How a vacated Mayor's seat is filled: appointment unless the law calls a special election. */
  readonly method?: "special-election";
  readonly appointedBy?: string;
  readonly viceMayorSucceeds: boolean;
  readonly citation: string;
}

interface IslandTerritory {
  readonly vacancy?: IslandVacancyLaw;
  readonly councilVacancy?: {
    readonly appointedBy: string;
    readonly citation: string;
  };
}

function islandTerritory(unit: GovernmentUnitIdentity): IslandTerritory | null {
  if (!unit.id.startsWith("island:")) return null;
  return (
    (islandAreas.territories as Record<string, IslandTerritory | undefined>)[
      unit.stateUsps
    ] ?? null
  );
}

function islandVacancyLaw(
  unit: GovernmentUnitIdentity,
): IslandVacancyLaw | null {
  return islandTerritory(unit)?.vacancy ?? null;
}

function boardOffices(
  unit: GovernmentUnitIdentity,
  level: "county" | "township",
  seed: string,
): OfficeInput[] {
  const offices: OfficeInput[] = [];
  const board = boardGoverningBodyRules(unit, seed);
  const schedule = scheduleByState.get(unit.stateUsps);
  // A county's term from its state's schedule; a town's or township's from
  // its state's statute (`townshipBoardTerm`), with whether its seats take
  // turns. Without a term every seat would come up at every election.
  const townTerm = level === "township" ? townshipBoardTerm(unit) : null;
  const termYears =
    level === "county"
      ? (schedule?.body?.termYears ?? null)
      : (townTerm?.years ?? null);
  if (board) {
    offices.push({
      id: `office:${unit.id}:board`,
      level,
      jurisdiction: unit.id,
      governmentName: unit.name,
      bodyName: boardBodyName(unit.name, board.bodyName, unit.id),
      kind: level === "county" ? "county-board" : "township-board",
      title: board.memberTitle,
      seats: board.seats,
      termYears,
      ...(townTerm && !townTerm.staggered ? { staggered: false } : {}),
      elected: true,
      // A county board whose state's law elects it under party labels.
      ...(level === "county" && schedule?.body?.partisan === "partisan"
        ? { byParty: true }
        : {}),
      districted: level === "county",
      coversTown: true,
      source: [board.citation, board.url, townTerm?.citation, townTerm?.url]
        .filter(Boolean)
        .join(" "),
      estimate: board.basis === "estimated" || townTerm?.basis === "estimated",
    });
    if (board.executive.kind === "elected" && board.executive.title)
      offices.push({
        id: `office:${unit.id}:executive`,
        level,
        jurisdiction: unit.id,
        governmentName: unit.name,
        kind: "county-executive",
        title: board.executive.title,
        seats: 1,
        termYears,
        elected: true,
        districted: false,
        coversTown: true,
        ...(board.executive.presidesOverBody ? { presidesOverBody: true } : {}),
        source: `${board.citation} ${board.url}`.trim(),
        estimate: board.executive.status !== "SOURCED",
      });
  }
  if (level === "county")
    for (const row of countyElectedRowOffices(unit))
      offices.push({
        id: `office:${unit.id}:${row.office}`,
        level,
        jurisdiction: unit.id,
        governmentName: unit.name,
        kind: `county-${row.office}`,
        title: row.title,
        seats: 1,
        termYears: row.termYears ?? termYears,
        elected: row.elected,
        districted: false,
        coversTown: true,
        source: row.source,
        estimate: row.basis !== "read",
      });
  return offices;
}

/** Every local office whose seats cover the place; the town's size, which
 * decides how a large city's mayor is chosen, a town or township's, which
 * sets its board's seats, and a municipio's, which sets its assembly's
 * seats, are the world's own (seed). */
export function localOfficesForPlace(
  placeKey: string,
  seed: string,
): readonly OfficeInput[] {
  const place = corePlaceByKey(placeKey);
  const units = placeLocalGovernmentUnits(place);
  return [
    ...units.municipal.flatMap((unit) => cityOffices(unit, seed)),
    ...units.townships
      .slice(0, 1)
      .flatMap((unit) => boardOffices(unit, "township", seed)),
    ...units.counties
      .slice(0, 1)
      .flatMap((unit) => boardOffices(unit, "county", seed)),
  ];
}
