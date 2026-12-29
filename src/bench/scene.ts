import { talksWith } from "../director/talks";
import { schoolsAttended } from "../core2/past-school";
import { drawing, isPlacement } from "./placement";
import { historyOf } from "../core2/past";
import { officeById, servingTermsOf, termById } from "../core2/modules/offices";
import { atWork } from "../core2/at-work";
import { roleWord } from "./card";
import { hash as fnv, readRecipe } from "./appearance";
import { ageOnDate } from "../core2/kernel/dates";
import manifest from "../../art/backdrops/manifest.json" with { type: "json" };
import {
  hasBackdrop,
  homePlaceFor,
  workplacePlaceFor,
} from "./backdrop-places";
import { backdropStaging } from "./staging";
import { isOnShift } from "../director/shift";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import { coreAPI, fillInPerson, lookOf, personOrFillIn } from "../core2/state";
import { fullName } from "../english/said-as";
import { residentsRuntime } from "../core2/modules/residents";
import { HOUSING_MODULE_ID, dwellingKind } from "../core2/modules/housing";
import type { PlayerPacketV1 } from "../core2/player-v1";
import { workingNowV1 } from "../core2/player-v1";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import figureRules from "./data/whole-figures.json" with { type: "json" };
import { bustOf, type FigurePerson } from "./whole-figures";
import type { PersonBust } from "./bust";
import { plates } from "./mannequin-plates";
import { placeStateKey } from "../core2/place-map";

type Occupation = Parameters<typeof workplacePlaceFor>[0];

const BACKDROP_DIR = new URL("../../art/backdrops/", import.meta.url);
const ACTIONS = scenePlaces.actions as Record<string, readonly string[]>;
const ORG_KINDS = scenePlaces.organizationKinds as Record<string, string>;
const ORG_PLACES = scenePlaces.placesWithoutKind as unknown as Record<
  string,
  readonly string[]
>;

/** A classification's own picture for one organization, chosen by its id among the painted ones. */
function classPlace(classification: string, orgId: string): string | null {
  const options = ORG_PLACES[classification]?.filter?.(hasBackdrop) ?? [];
  return options.length ? pickFor(orgId, options) : null;
}

/** The bench's picture of where a person is and who is there with them. */
export interface BenchScene {
  place: string;
  why: string;
  backdrop: { file: string; variant: string; url: string };
  /** The people the strip of busts names. */
  people: BenchScenePerson[];
  /** How many more are there than the strip names. */
  more: number;
}
/**
 * Why a person stands in a room, from the records. Nobody is staged without
 * a recorded reason.
 */
export type StageReason =
  /** The person whose scene it is. */
  | "you"
  /** Lives in the household whose home this is. */
  | "household"
  /** Holds a job at the organization this place belongs to. */
  | "coworker"
  /** The other person in the act the player chose (a talk, a visit). */
  | "act"
  /** The moment the scene plays is about them: they opened it or it names them. */
  | "moment"
  /** The filing office's clerk on record. */
  | "clerk"
  /** A voter the campaign act reached, by its cause record. */
  | "reached"
  /** Holds the office or seat this room is for. */
  | "official"
  /** The person a card or portrait is of. */
  | "subject"
  /** The address or broadcast the scene shows names them. */
  | "named";

/** Someone in the room, as the strip of busts shows them. */
export interface BenchScenePerson {
  personId: string;
  name: string;
  reason: StageReason;
  face: PersonFace;
  /** The office the scene names them by, said under their name (an address's cutaway to officials). */
  role?: string;
}

export function orgPlace(
  core: CoreState,
  orgId: string | undefined,
): string | null {
  const org = orgId ? core.organizations.get(orgId) : undefined;
  const classification = org?.classification;
  if (!classification) return null;
  const own = classPlace(classification, org.id);
  if (own) return own;
  const kind =
    ORG_KINDS[classification] ??
    classification.slice(classification.indexOf(":") + 1);
  // Each business its own picture of its kind.
  return pictureFor(core, workplacePlaceFor(null, null, kind), org.id);
}

const RESIDENCES = scenePlaces.officialResidences as unknown as Record<
  string,
  Record<"living" | "kitchen" | "bedroom", readonly string[]>
>;
const OFFICE_WORK = scenePlaces.officeWorkplaces as unknown as Record<
  string,
  readonly string[]
>;

/** The kinds of office a person is serving in now. */
function servingOfficeKinds(core: CoreState, personId: string): string[] {
  const api = coreAPI(core);
  const known = core.modules.has(OFFICES);
  return servingTermsOf(api, personId).map(
    (term) =>
      (
        (known ? officeById(api, term.officeId) : undefined) as
          { kind?: string } | undefined
      )?.kind ?? "",
  );
}

const COURTHOUSES = scenePlaces.courthouseByState as unknown as Record<
  string,
  readonly string[]
>;
/** The county courthouse in its state's usual style. */
function courthouseOf(core: CoreState): string | null {
  const state =
    placeStateKey(core.placeMetadata?.placeKey)?.slice("US-".length) ?? "";
  const style = Object.entries(COURTHOUSES).find(
    ([place, states]) =>
      place !== "about" && place !== "default" && states.includes(state),
  )?.[0];
  return (
    [...(style ? [style] : []), ...COURTHOUSES.default!].find(hasBackdrop) ??
    null
  );
}

/** The first painted picture in the first list that has one ('@courthouse' is the state's style). */
function firstPainted(
  core: CoreState,
  lists: readonly (readonly string[] | undefined)[],
) {
  for (const list of lists) {
    const place = list
      ?.map((row) => (row === "@courthouse" ? courthouseOf(core) : row))
      .find((row): row is string => !!row && hasBackdrop(row));
    if (place) return place;
  }
  return null;
}

/**
 * The room a person serving in a full-time office works in, by the kind of
 * office on their record (the Oval Office, the governor's office); null for
 * anyone else. Story scenes staged "in the office" read this.
 */
export function officeWorkplace(core: CoreState, personId: string) {
  return firstPainted(
    core,
    servingOfficeKinds(core, personId).map((kind) => OFFICE_WORK[kind]),
  );
}

/** The offices a person is serving in now, by id. */
export function servingOfficeIds(core: CoreState, personId: string): string[] {
  return servingTermsOf(coreAPI(core), personId).map((term) => term.officeId);
}

export function workplaceOf(core: CoreState, person: PersonState): string {
  // An officeholder works where the office sits: the president in the Oval
  // Office, a governor in the governor's office.
  const office = firstPainted(
    core,
    servingOfficeKinds(core, person.id).map((kind) => OFFICE_WORK[kind]),
  );
  if (office) return office;
  const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
  if (!job) return "office";
  const org = core.organizations.get(job.organizationId);
  const classification = org?.classification;
  const own = classification ? classPlace(classification, org!.id) : null;
  if (own) return own;
  const kind = classification
    ? (ORG_KINDS[classification] ??
      classification.slice(classification.indexOf(":") + 1))
    : null;
  // Each employer its own picture of its kind.
  return pictureFor(
    core,
    workplacePlaceFor(
      (job.occupationClassification ?? null) as Occupation,
      null,
      kind,
    ),
    job.organizationId,
  );
}

const SCHOOL_FRONTS = scenePlaces.schoolFronts;

/** Work and school's own pictures: the latest school attended, and where they work now; null where no record gives one. */
export function lifePictures(
  core: CoreState,
  personId: string,
  minuteOfDay: number,
): { school: string | null; work: string | null } {
  const person = core.people.get(personId as PersonId);
  if (!person) throw new Error("No such person.");
  const url = (place: string | null) =>
    place ? backdropFor(core, place, minuteOfDay, personId).url : null;
  const school = schoolsAttended(core, personId).at(-1);
  return {
    school: url(
      school
        ? firstPainted(core, [
            SCHOOL_FRONTS[school.stage === "high" ? "high" : "other"],
          ])
        : null,
    ),
    work: url(
      person.jobId || servingOfficeKinds(core, personId).length
        ? workplaceOf(core, person)
        : null,
    ),
  };
}

/** The place's state (USPS code), from the core's place records. */
type Room = "living" | "kitchen" | "bedroom";
type Third = "low" | "middle" | "high";
interface DwellingPictures {
  living: Record<Third, readonly string[]>;
  kitchen: readonly string[];
  bedroom: readonly string[];
}
const DWELLINGS = scenePlaces.dwellingPlaces as unknown as Record<
  string,
  DwellingPictures
>;
const ROOM_BY_HOUR = scenePlaces.homeRoomByHour as {
  fromHour: number;
  room: Room;
}[];
const TEEN_BEDROOM = scenePlaces.teenBedroom;

interface DwellingRow {
  householdId: string;
  tenure?: "own" | "rent";
  kind?: string;
  valueMinor?: number;
  rentMinor?: number;
}

/**
 * Each household's third (low, middle, high) among the town's homes of the
 * same kind and tenure: owners by value, renters by rent (OPUS-WORLD housing).
 * Read once a day.
 */
const thirds = new WeakMap<
  CoreState,
  { date: string; of: Map<string, Third>; renters: Set<string> }
>();
function thirdOf(core: CoreState, householdId: string): Third {
  let cached = thirds.get(core);
  if (!cached || cached.date !== core.date) {
    const of = new Map<string, Third>();
    const renters = new Set<string>();
    if (core.modules.has(HOUSING_MODULE_ID)) {
      const groups = new Map<string, DwellingRow[]>();
      for (const row of coreAPI(core)
        .moduleState(HOUSING_MODULE_ID)
        .table("dwellings")
        .rows() as unknown as DwellingRow[]) {
        const key = `${row.kind ?? "house"}:${row.tenure ?? ""}`;
        if (row.tenure === "rent") renters.add(row.householdId);
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      for (const rows of groups.values()) {
        const amount = (row: DwellingRow) =>
          (row.tenure === "rent" ? row.rentMinor : row.valueMinor) ?? 0;
        rows.sort(
          (a, b) =>
            amount(a) - amount(b) || a.householdId.localeCompare(b.householdId),
        );
        rows.forEach((row, i) =>
          of.set(
            row.householdId,
            i * 3 < rows.length
              ? "low"
              : i * 3 < rows.length * 2
                ? "middle"
                : "high",
          ),
        );
      }
    }
    cached = { date: core.date, of, renters };
    thirds.set(core, cached);
  }
  return cached.of.get(householdId) ?? "middle";
}

const CONDITION = scenePlaces.roomCondition;

/**
 * How kept a household's rooms look, most wanted first, from its records: a
 * renter in the town's cheapest third of rents lives with the landlord's
 * neglect (rundown); a household in the top third with few enough people
 * keeps the room as painted (no condition); every other home is lived-in.
 * stopgapId: SG-PLAY-room-condition-rule
 */
export function roomCondition(core: CoreState, personId: string): string[] {
  const household = core.people.get(personId)?.householdId;
  if (!household) return [];
  const third = thirdOf(core, household);
  const renting = thirds.get(core)?.renters.has(household) ?? false;
  if (third === "low" && renting) return ["rundown", "lived-in"];
  const members = core.households.get(household)?.memberIds.length ?? 1;
  if (third === "high" && members <= CONDITION.tidyAtMostMembers) return [];
  return ["lived-in"];
}

const REGIONS = scenePlaces.regionalVariants as unknown as Record<
  string,
  readonly string[]
>;
/** The town's regional rebuilds of a place (region-new-england, region-alaska), from its state. stopgapId: SG-PLAY-region-states */
function regionVariants(core: CoreState): string[] {
  const state =
    placeStateKey(core.placeMetadata?.placeKey)?.slice("US-".length) ?? "";
  return Object.entries(REGIONS)
    .filter(
      ([variant, states]) => variant !== "about" && states.includes(state),
    )
    .map(([variant]) => variant);
}

/**
 * The picture for a place in this world: the town's regional rebuild of it
 * where one is painted, and at the person's home, the household's condition.
 */
export function backdropFor(
  core: CoreState,
  place: string,
  minuteOfDay: number,
  personId?: string,
) {
  if (place === "public-library") return drawing("Beloit-Help");
  return backdropFile(place, minuteOfDay, [
    ...(personId && homeRooms(core, personId).has(place)
      ? homeCondition(core, personId)
      : []),
    ...regionVariants(core),
  ]);
}

/**
 * The one condition every room of a home is shown in: the most wanted of the
 * household's conditions that each of its rooms is painted in, so the living
 * room and the kitchen of one dwelling match (owner, Oct 28 sitting: a
 * run-down living room beside a clean kitchen). With none painted for every
 * room, every room is shown as painted.
 */
function homeCondition(core: CoreState, personId: string): string[] {
  const rooms = [...homeRooms(core, personId)];
  const shared = roomCondition(core, personId).find((condition) =>
    rooms.every((room) =>
      manifest.backdrops.some(
        (row) => row.place === room && row.variant === condition,
      ),
    ),
  );
  return shared ? [shared] : [];
}

/** Which room of the home a person is in at this minute of the day. */
function roomAt(minuteOfDay: number): Room {
  const hour = Math.floor(minuteOfDay / 60);
  let room: Room = "living";
  for (const row of ROOM_BY_HOUR) if (hour >= row.fromHour) room = row.room;
  return room;
}

/** A stable pick from a list by an id, so the same home always looks the same. */
function pickFor(id: string, options: readonly string[]): string {
  const hash = fnv(id);
  return options[hash % options.length]!;
}

/**
 * The person's home picture: the room they are in at this minute, in the kind
 * of dwelling their household lives in (OPUS-WORLD housing), as fine as the
 * household's standing among the town's homes of that kind.
 */
export function homeOf(
  core: CoreState,
  personId: string,
  minuteOfDay = 12 * 60,
): string {
  const person = core.people.get(personId);
  const household = person?.householdId ?? "";
  // A household without a dwelling record reads as a house.
  const kind = (household && dwellingKind(coreAPI(core), household)) || "house";
  const pictures = DWELLINGS[kind] ?? DWELLINGS.house!;
  const room = roomAt(minuteOfDay);
  // A sitting president lives in the White House, a governor in the
  // governor's residence, in place of their own dwelling.
  // The residences' own rooms aren't painted yet: the outside of the
  // residence stands in by day and the large house's room at night.
  // stopgapId: SG-LOC-residence-rooms
  const residence = firstPainted(
    core,
    servingOfficeKinds(core, personId).map((kind) => RESIDENCES[kind]?.[room]),
  );
  if (residence) return residence;
  const age = person ? ageOnDate(person.birthDate, core.date) : 30;
  const living = () => {
    const state =
      placeStateKey(core.placeMetadata?.placeKey)?.slice("US-".length) ?? "";
    const regional = Object.entries(
      scenePlaces.regionalHouses as unknown as Record<
        string,
        readonly string[]
      >,
    )
      .filter(([place, states]) => place !== "about" && states.includes(state))
      .map(([place]) => place);
    return [
      ...pictures.living[thirdOf(core, household)],
      ...(kind === "house" ? regional : []),
    ];
  };
  const tries =
    room === "bedroom"
      ? [
          age >= TEEN_BEDROOM.fromAge && age < TEEN_BEDROOM.underAge
            ? TEEN_BEDROOM.places
            : pictures.bedroom,
          pictures.bedroom,
          living(),
        ]
      : room === "kitchen"
        ? [pictures.kitchen, living()]
        : [living()];
  for (const list of tries) {
    const options = list.filter(hasBackdrop);
    // A room people are drawn in comes first, in every light alike, until
    // every room the home can show has its plate (people-home-plates).
    // stopgapId: SG-PLAY-home-plated-room-first
    const staged = options.filter((place) => PLATED.has(place));
    // One picture per room for each household, the bedroom per person.
    if (options.length)
      return pickFor(
        room === "bedroom" ? personId : `${household}:${room}`,
        staged.length ? staged : options,
      );
  }
  return homePlaceFor(null);
}

const BEDROOMS = new Set(
  Object.values(DWELLINGS).flatMap((row) => row.bedroom ?? []),
);
for (const place of TEEN_BEDROOM.places) BEDROOMS.add(place);
const isBedroom = (place: string) => BEDROOMS.has(place);

/** Every room of the person's home, for telling whether a scene is at home. */
export function homeRooms(core: CoreState, personId: string): Set<string> {
  return new Set(
    ROOM_BY_HOUR.map((row) => homeOf(core, personId, row.fromHour * 60)),
  );
}

/** What the person is doing right now, from the open pause or their last act. */
function doing(
  core: CoreState,
  personId: string,
  packet: PlayerPacketV1 | undefined,
): { actionId: string; targetId?: string } | undefined {
  if (workingNowV1(core, personId)) return { actionId: "work-shift" };
  if (packet?.kind === "choice" && packet.choiceKind === "committed")
    return { actionId: "work-shift" };
  const ids = historyOf(
    core,
    { person: personId as PersonId },
    { kinds: ["person.acted"], from: "played" },
  ).map((event) => event.id);
  for (let i = ids.length - 1; i >= 0; i--) {
    const row = core.durableLog.get(ids[i]! as never) as
      | {
          kind: string;
          date: string;
          actorId?: string;
          actionId?: string;
          targetId?: string;
        }
      | undefined;
    if (row?.kind === "person.acted" && row.actorId === personId) {
      if (row.date !== core.date) return undefined;
      return { actionId: row.actionId ?? "", targetId: row.targetId };
    }
  }
  return undefined;
}

export function scenePlace(
  core: CoreState,
  personId: string,
  packet?: PlayerPacketV1,
  minuteOfDay = packet?.at.minuteOfDay ?? 12 * 60,
  atHome = false,
): { place: string; why: string; targetId?: string } {
  const person = core.people.get(personId)!;
  // The opening's day ends at home after the address (owner, Oct 14, 2026).
  const act = atHome ? undefined : doing(core, personId, packet);
  const tries = act ? (ACTIONS[act.actionId] ?? ["@home"]) : ["@home"];
  for (const step of tries) {
    const place =
      step === "@home"
        ? homeOf(core, personId, minuteOfDay)
        : step === "@workplace"
          ? workplaceOf(core, person)
          : step === "@target"
            ? orgPlace(core, act?.targetId)
            : step;
    if (place && hasBackdrop(place))
      return {
        place: pictureFor(core, place, act?.targetId ?? step, minuteOfDay),
        why: act ? `${act.actionId}` : "at home",
        ...(act?.targetId ? { targetId: act.targetId } : {}),
      };
  }
  return { place: homeOf(core, personId, minuteOfDay), why: "at home" };
}

/** The light a picture is painted in at this minute of the day (morning, midday, night). */
function lightAt(minuteOfDay: number): string {
  const hour = Math.floor(minuteOfDay / 60);
  let wanted = "midday";
  for (const row of scenePlaces.variantByHour)
    if (hour >= row.fromHour) wanted = row.variant;
  return wanted;
}

const FAMILIES = new Map<string, readonly string[]>();
for (const family of scenePlaces.pictureFamilies.families)
  for (const place of family) FAMILIES.set(place, family);
const LIGHTS = new Map<string, Set<string>>();
for (const row of manifest.backdrops) {
  if (!LIGHTS.has(row.place)) LIGHTS.set(row.place, new Set());
  LIGHTS.get(row.place)!.add(row.variant);
}

/**
 * The picture for a place a scene names: any picture of its family
 * (data/scene-places.json pictureFamilies), chosen for this town and this
 * business or situation (`key`) so the same place looks the same every time
 * and two towns differ. At an hour whose light the town's choice is not
 * painted in, the next of the family in the town's order that is.
 */
export function pictureFor(
  core: CoreState,
  place: string,
  key: string,
  minuteOfDay?: number,
): string {
  const family = FAMILIES.get(place)?.filter(hasBackdrop);
  if (!family?.length) return place;
  const town = core.placeMetadata?.placeKey ?? "";
  const first = family.indexOf(pickFor(`${town}:${key}:${family[0]}`, family));
  const order = [...family.slice(first), ...family.slice(0, first)];
  if (minuteOfDay === undefined) return order[0]!;
  const light = lightAt(minuteOfDay);
  return order.find((row) => LIGHTS.get(row)?.has(light)) ?? order[0]!;
}

export function backdropFile(
  place: string,
  minuteOfDay: number,
  /** Conditions the room may be painted in (lived-in, rundown), most wanted first. */
  conditions: readonly string[] = [],
) {
  const wanted = lightAt(minuteOfDay);
  const rows = manifest.backdrops.filter((row) => row.place === place);
  // Choose an exact condition and light before the single-light paintings.
  const litCondition = conditions
    .map((c) => rows.find((r) => r.variant === `${c}-${wanted}`))
    .find((r) => r !== undefined);
  // A plain condition is painted in midday light: by another light the room is
  // shown in that light when it has one, in its condition when it doesn't.
  const condition =
    wanted === "midday" || !rows.some((r) => r.variant === wanted)
      ? conditions
          .map((c) => rows.find((r) => r.variant === c))
          .find((r) => r !== undefined)
      : undefined;
  const row =
    litCondition ??
    condition ??
    rows.find((r) => r.variant === wanted) ??
    rows.find((r) => r.variant === "midday") ??
    rows[0]!;
  // stopgapId: SG-BENCH-painted-tv-rooms-checked
  // The table's rows are the number arrays; its `about` note is a string.
  const screen = Object.entries(scenePlaces.paintedScreens).find(
    (entry): entry is [string, number[]] =>
      entry[0] === place && Array.isArray(entry[1]),
  )?.[1];
  return {
    file: row.file,
    variant: row.variant,
    url: `/art/backdrops/${row.file}`,
    /** The glass of a television this picture paints, in percent of the picture. */
    ...(screen ? { screen } : {}),
  };
}

/**
 * Who works at an organization: its full people with an open job (living,
 * sorted) and the counted residents still in the counts whose job is there,
 * not filled in yet. The one reader of a workplace's staff for scenes and
 * the town's places.
 */
export function workersAt(core: CoreState, organizationId: string) {
  const full = [...core.jobs.values()]
    .filter((row) => row.organizationId === organizationId && !row.endsAt)
    .map((row) => row.personId)
    .filter((id) => core.people.get(id)?.alive);
  const counted = [...(residentsRuntime(core)?.jobs.values() ?? [])]
    .filter((row) => row.organizationId === organizationId)
    .map((row) => row.personId)
    .filter((id) => !core.people.has(id));
  return { full: full.sort(), counted: counted.sort() };
}

/** Counted staff whose own schedule has them at this workplace at this minute, read without meeting them. */
export function countedOnShift(
  core: CoreState,
  organizationId: string,
  counted: readonly string[],
  minute: number,
): string[] {
  const rt = residentsRuntime(core);
  return counted.filter((id) =>
    rt?.households
      .get(rt.householdOfPerson.get(id) ?? "")
      ?.workCommitments.some(
        (row) =>
          row.personId === id &&
          row.organizationId === organizationId &&
          atWork(row, core.date, minute),
      ),
  );
}

/**
 * Who is on shift at a workplace at this minute: its full people, then counted
 * staff on shift, met now and so filled in, while the room has a spot. Picking
 * the staff to meet before reading their schedules left a store with sixteen
 * workers looking empty.
 */
export function staffOnShift(
  core: CoreState,
  organizationId: string,
  minute: number,
  spots: number,
  but: string,
): string[] {
  const { full, counted } = workersAt(core, organizationId);
  const working = (id: string) =>
    id !== but && isOnShift(core, id, minute, organizationId);
  const here = full.filter(working);
  const met = countedOnShift(core, organizationId, counted, minute).slice(
    0,
    Math.max(spots - here.length, 0),
  );
  for (const id of met) fillInPerson(core, id);
  return [
    ...here,
    ...met.filter((id) => core.people.get(id)?.alive && working(id)),
  ];
}

/** Whether what puts the player somewhere is a shift at their job. */
export const isWorkShift = (why: string) =>
  why === "work-shift" || why === "attend-scheduled-work-date-segment";

/** Who is there: the household at home, coworkers at work, else the act's other person. */
export function presentIds(
  core: CoreState,
  personId: string,
  place: string,
  why: string,
  targetId: string | undefined,
  /** The minute the scene is drawn at: a household member on a shift then is at work, not at home. */
  atMinute: number,
): string[] {
  const person = core.people.get(personId)!;
  const alive = (id: string) => core.people.get(id)?.alive === true;
  if (isWorkShift(why)) {
    const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
    if (!job) return [];
    return staffOnShift(
      core,
      job.organizationId,
      atMinute,
      (backdropStaging(place)?.spots.length ?? 1) - 1,
      personId,
    );
  }
  // A bedroom is someone's own room: nobody is drawn in it unless the records
  // put them there, and an act's target is not placed by the room's picture.
  if (isBedroom(place)) return [];
  if (
    targetId &&
    targetId !== personId &&
    core.people.has(targetId) &&
    alive(targetId)
  )
    return [targetId];
  // At home the household is there, except whoever is on a shift just now.
  if (homeRooms(core, personId).has(place))
    return (core.households.get(person.householdId)?.memberIds ?? [])
      .filter((id) => id !== personId)
      .filter(alive)
      .filter((id) => !isOnShift(core, id, atMinute));
  return [];
}

/** Who a figure is: a resident, or an official known only by their term record. */
interface Looks {
  id: string;
  birthDate: string;
  gender?: string;
  /** Where the person's family comes from (looks.origin), when recorded. */
  origin?: string;
  /** The seed of the person's appearance record, when it holds one. */
  seed?: string;
  /** The look chosen in the creator (the player), when there is one. */
  look?: FigurePerson["look"];
}
/**
 * A look saved by the creator, checked against the bust bank as the creator
 * checks it (`readRecipe`): the person, hair and facial hair, and the clothes
 * chosen in its Everyday and Formal tabs. None where the record holds no
 * readable one.
 */
function chosenLook(text: string | undefined): FigurePerson["look"] {
  if (!text) return undefined;
  try {
    return readRecipe(text);
  } catch {
    return undefined;
  }
}
const OFFICES = "core2-offices-v1";
/** How someone is drawn, from the look their record stores. */
function looksFrom(
  id: string,
  birthDate: string,
  stored: PersonState["looks"],
): Looks {
  const look = chosenLook(stored?.recipe);
  return {
    id,
    birthDate,
    ...(stored?.gender ? { gender: stored.gender } : {}),
    ...(stored?.origin ? { origin: stored.origin } : {}),
    ...(stored?.appearanceSeed ? { seed: stored.appearanceSeed } : {}),
    ...(look ? { look } : {}),
  };
}

export function looksOf(core: CoreState, id: string): Looks | null {
  const person = core.people.get(id);
  if (person) return looksFrom(person.id, person.birthDate, person.looks);
  const term = termById(coreAPI(core), id) as
    | {
        identity?: { birthDate: string; gender: string };
      }
    | undefined;
  return term?.identity
    ? { id, birthDate: term.identity.birthDate, gender: term.identity.gender }
    : null;
}

/** An official: someone known only by their term, or a resident holding a seat. */
function isOfficial(core: CoreState, id: string): boolean {
  return !core.people.has(id) || servingTermsOf(coreAPI(core), id).length > 0;
}

/** The place a backdrop file paints (`<place>__<variant>.jpg`). */
export const placeOfBackdrop = (file: string) => file.split("__")[0]!;
/** The places a mannequin plate stages people in. */
const PLATED = new Set(
  plates().map((plate) => placeOfBackdrop(plate.backdrop)),
);

/** How many people the who's-here strip names before it counts the rest (src/bench/data/whole-figures.json). */
const HERE_SHOWN = figureRules.here.shown;
/** The reasons that put someone first in the strip: the scene is about them. */
const FRONT: ReadonlySet<StageReason> = new Set(["act", "moment", "clerk"]);

/**
 * Who is in the room, as the strip of busts shows them (owner, Nov 11, 2026:
 * "I do like this strip"): everyone the records give a reason to be there,
 * each a name and a bust dressed for the place. The player is not listed. A
 * room of more than `here.shown` people names the speaker and the people the
 * scene is about, then the people the player knows, then whoever else until
 * the strip is full, and counts the rest (`more`). Nobody is listed without a
 * recorded reason, and a person the bank cannot draw yet (a child) is left out.
 */
export function peopleHere(
  core: CoreState,
  /** The backdrop file the scene shows: people are dressed for its place. */
  backdropFile: string,
  ids: readonly {
    id: string;
    name: string;
    reason: StageReason;
    role?: string;
    /** The occasion is a formal one for them (the address names them by their office): they wear formal clothes. */
    formal?: boolean;
  }[],
  /** Whose speech it is: first in the strip. */
  speaker?: string,
  attendedShift = false,
): { people: BenchScenePerson[]; more: number } {
  const place = placeOfBackdrop(backdropFile);
  const viewer = ids.find((entry) => entry.reason === "you")?.id;
  const known = viewer ? core.people.get(viewer)?.knownIds : undefined;
  const seen = new Set<string>();
  const present = ids.flatMap(({ id, name, reason, role, formal }) => {
    if (!reason || reason === "you" || seen.has(id)) return [];
    seen.add(id);
    const face = faceOf(core, id, place, formal);
    // Under their name: the office the scene names them by, else their tie to the
    // viewer or the office they serve in now (mock C).
    const under = role ?? roleWord(core, viewer ?? "", id);
    return face
      ? [
          {
            personId: id,
            name,
            reason,
            face,
            ...(under ? { role: under } : {}),
          },
        ]
      : [];
  });
  // First whoever speaks and whoever the scene is about, then the people the
  // player knows, then the rest, each group in the order the records gave.
  const rank = (person: BenchScenePerson) =>
    person.personId === speaker || FRONT.has(person.reason)
      ? 0
      : known?.has(person.personId)
        ? 1
        : 2;
  const ordered = [0, 1, 2].flatMap((group) =>
    present.filter((person) => rank(person) === group),
  );
  const people = ordered.slice(0, HERE_SHOWN);
  // A full strip of familiar faces can hide every new coworker. Reserve
  // the last spot on an attended shift. This never starts a conversation.
  if (
    attendedShift &&
    viewer &&
    !speaker &&
    people.length === HERE_SHOWN &&
    people.every((p) => p.reason === "coworker" && known?.has(p.personId)) &&
    workingNowV1(core, viewer)
  ) {
    const stranger = ordered.find(
      (p) => p.reason === "coworker" && !known?.has(p.personId),
    );
    if (stranger) people[people.length - 1] = stranger;
  }
  // Keep the person asked about this exact opening reachable on the
  // first shift, only when already in the on-duty cast. Preserve a new face.
  if (
    attendedShift &&
    viewer &&
    !speaker &&
    people.length === HERE_SHOWN &&
    workingNowV1(core, viewer)
  ) {
    const job = core.people.get(viewer)?.jobId;
    const returning = ordered.find((p) => {
      if (p.reason !== "coworker") return false;
      const row = talksWith(core, viewer, p.personId);
      return (
        row?.workReply?.startsWith("A001:") &&
        job === `job:${row.workRecord}:${viewer}` &&
        [...(core.work.commitmentsByPerson.get(viewer) ?? [])].some((id) => {
          const c = core.work.commitments.get(id);
          return c?.jobId === job && c?.startsAt === core.date;
        })
      );
    });
    if (returning && !people.includes(returning))
      people[people.length - 2] = returning;
  }
  return { people, more: ordered.length - people.length };
}

type Who = FigurePerson;
/** A person as the figures read them: age, sex, seed, chosen look and office. */
function whoOf(core: CoreState, id: string, looks: Looks): Who {
  return {
    id,
    birthDate: looks.birthDate,
    ...(looks.gender ? { gender: looks.gender } : {}),
    ...(looks.origin ? { origin: looks.origin } : {}),
    official: isOfficial(core, id),
    // The world's seed with their appearance record's seed (their id where
    // they have none): the same person looks the same all through one world
    // and differs between worlds, even an official whose appearance seed is
    // drawn from their office's term id, the same in every world.
    seed: `${core.seed}:${looks.seed ?? id}`,
    ...(looks.look ? { look: looks.look } : {}),
  };
}

/** A person's face for a menu, a list or the talk box: their bust (bust.ts). */
export interface PersonFace {
  bust: PersonBust;
}
/**
 * The face of someone drawn but not yet recorded as a person (an applicant for a post where an
 * out-of-town office sits), from the same identity they will be recorded with.
 */
export function faceOfIdentity(
  core: CoreState,
  identity: { id: string; birthDate: string; gender?: string },
  place: string,
): PersonFace | null {
  // The look their record will store when they are hired, so the face does not change then.
  const looks = looksFrom(identity.id, identity.birthDate, {
    ...(identity.gender ? { gender: identity.gender } : {}),
    ...lookOf(core, identity.id),
  });
  const bust = bustOf(
    core,
    { ...whoOf(core, identity.id, looks), official: false },
    place,
  );
  return bust ? { bust } : null;
}

/** The person as a bust, dressed as they would be in `place`; null for a child. */
export function faceOf(
  core: CoreState,
  id: string,
  place: string,
  /** A formal occasion dresses anyone formally, an officeholder or not (P10). */
  formal = false,
): PersonFace | null {
  const looks = looksOf(core, id);
  if (!looks) return null;
  const who = whoOf(core, id, looks);
  const bust = bustOf(core, formal ? { ...who, official: true } : who, place);
  return bust ? { bust } : null;
}

/**
 * Who is in the room with the player now, the same people the scene draws:
 * the one read a talk is handed as its room (words composer, the telling).
 */
export function roomIds(
  core: CoreState,
  personId: string,
  packet?: PlayerPacketV1,
  /** The opening day: home after the address, by rule (owner, Oct 14, 2026). */
  openingEvening?: number,
): string[] {
  const minute = packet?.at.minuteOfDay ?? openingEvening ?? 12 * 60;
  const { place, why, targetId } = scenePlace(
    core,
    personId,
    packet,
    minute,
    openingEvening !== undefined,
  );
  return presentIds(core, personId, place, why, targetId, minute);
}

export function benchScene(
  core: CoreState,
  personId: string,
  packet?: PlayerPacketV1,
  /** The opening day: home after the address, by rule (owner, Oct 14, 2026). */
  openingEvening?: number,
): BenchScene {
  const minute = packet?.at.minuteOfDay ?? openingEvening ?? 12 * 60;
  const { place, why, targetId } = scenePlace(
    core,
    personId,
    packet,
    minute,
    openingEvening !== undefined,
  );
  const working = isWorkShift(why);
  const ids = [personId, ...roomIds(core, personId, packet, openingEvening)];
  // A scheduled span alone never turns an errand into a work scene.
  const jobId = working ? core.people.get(personId)?.jobId : undefined;
  const job = jobId ? core.jobs.get(jobId) : undefined;
  const employer =
    job && !job.endsAt && isOnShift(core, personId, minute, job.organizationId)
      ? core.organizations.get(job.organizationId)?.classification
      : undefined;
  const backdrop =
    employer === "enterprise:manufacturing" &&
    place === "factory-floor" &&
    job?.occupationClassification === "occupation:production-worker"
      ? drawing("McLeod-Line")
      : employer === "enterprise:food-service" &&
          job?.occupationClassification === "occupation:cook" &&
          ["diner", "diner-counter"].includes(place) &&
          minute >= 660 &&
          minute < 840
        ? drawing("Harris-Lunch")
        : employer === "enterprise:lodging" &&
            place === orgPlace(core, job?.organizationId) &&
            job?.occupationClassification === "occupation:hotel-clerk"
          ? drawing("Inn-Desk")
          : employer === "enterprise:manufacturing" &&
              job?.occupationClassification === "trade:machinist" &&
              place === "factory-floor"
            ? drawing("Machine-Shop")
            : employer === "enterprise:building-services" &&
                !officeWorkplace(core, personId)
              ? drawing("Peck-Services")
              : backdropFor(core, place, minute, personId);
  const { people, more } = peopleHere(
    core,
    backdrop.file,
    ids.map((id) => {
      const person = core.people.get(id)!;
      // The same reasons presentIds draws them by.
      const reason: StageReason =
        id === personId
          ? "you"
          : working
            ? "coworker"
            : id === targetId
              ? "act"
              : "household";
      return { id, name: `${person.givenName} ${person.familyName}`, reason };
    }),
    undefined,
    working,
  );
  return {
    place,
    why,
    backdrop,
    people,
    more,
  };
}

/** The officeholder's own office while a duty waits on them, with the people the duty is with. */
export function dutyScene(
  core: CoreState,
  personId: string,
  waiting: readonly string[],
  minuteOfDay: number,
): BenchScene {
  const place = workplaceOf(core, core.people.get(personId)!);
  const backdrop = backdropFor(core, place, minuteOfDay, personId);
  return {
    place,
    why: "office-duty",
    backdrop,
    ...peopleHere(core, backdrop.file, [
      { id: personId, name: "", reason: "you" },
      ...waiting.map((id) => {
        // Someone still in the counts is filled in the moment they are met.
        const person = personOrFillIn(core, id);
        if (!person) throw new Error(`No record holds ${id}, who is waiting.`);
        return { id, name: fullName(person), reason: "moment" as const };
      }),
    ]),
  };
}

export function backdropPath(file: string): URL {
  if (isPlacement(file)) return new URL(file, BACKDROP_DIR);
  if (!/^[a-z0-9-]+__[a-z-]+\.jpg$/.test(file))
    throw new Error("Unknown backdrop.");
  return new URL(file, BACKDROP_DIR);
}
