/**
 * A town's population, where the game holds it: what this world's century
 * left there (town-century.ts), a year at a step from 1925 (owner, Dec 7:
 * "no real figures in my game. Every number comes from the world's own
 * simulation, run from 1925"). Every town on the map has one, never unknown,
 * and every engine that reads a town's size reads this.
 */
import groupQuartersProfile from "../data/people/group-quarters.json" with { type: "json" };

import { parameter as p } from "../parameters";
import {
  GROUP_QUARTERS_TYPES,
  type GroupQuartersType,
} from "../group-quarters-types";
import { placeRow } from "../place-map";
import { townCentury } from "../town-century";

export type PlacePopulationSource = "world-century";

/** True for a town: a place the map holds as one, or a Census place or island-area village id (all digits). */
function isTown(placeGeoid: string | undefined): placeGeoid is string {
  return (
    !!placeGeoid &&
    (/^\d{7,}$/.test(placeGeoid) || placeRow(placeGeoid)?.level === "town")
  );
}

/** This world's count of a town, or null for an id that names no town. */
export function placeReferencePopulation(
  placeGeoid: string,
  seed: string,
): { readonly value: number; readonly source: PlacePopulationSource } | null {
  return isTown(placeGeoid)
    ? {
        value: townCentury(placeGeoid, seed).population,
        source: "world-century",
      }
    : null;
}

/** This world's count of a town, or null for an id the map does not hold as a town. */
export function placePopulation(
  placeGeoid: string,
  seed: string,
): number | null {
  return placeReferencePopulation(placeGeoid, seed)?.value ?? null;
}

/** A place's group-quarters residents by type, from this world's century (see `placeGroupQuarters`). */
export interface PlaceGroupQuarters {
  readonly byType: Readonly<Record<GroupQuartersType, number>>;
  readonly total: number;
}

/**
 * The town's residents in group quarters (college housing, prisons,
 * juvenile facilities, nursing homes, other institutions, military quarters
 * and other noninstitutional quarters) on day one, as its century left them;
 * null for a place the map does not hold as a town.
 */
export function placeGroupQuarters(
  placeGeoid: string | undefined,
  seed: string,
): PlaceGroupQuarters | null {
  if (!isTown(placeGeoid)) return null;
  const byType = townCentury(placeGeoid, seed).groupQuarters;
  let total = p("zero");
  for (const type of GROUP_QUARTERS_TYPES) total += byType[type];
  return { byType, total };
}

/**
 * The share of a town's people who live in noninstitutional group quarters
 * (college housing, military quarters, other noninstitutional quarters): the
 * residents among people with earnings who live outside households, since
 * people in institutions mostly report none. Zero where it has none.
 */
export function placeNoninstitutionalQuartersShare(
  sourceGeoid: string | undefined,
  seed: string,
): number {
  const row = placeGroupQuarters(sourceGeoid, seed);
  const people = sourceGeoid ? placePopulation(sourceGeoid, seed) : null;
  if (!row || !(row.total > p("zero")) || !people || !(people > p("zero")))
    return p("zero");
  let earners = p("zero");
  for (const type of GROUP_QUARTERS_TYPES)
    if (!groupQuartersProfile.types[type].institutional)
      earners += row.byType[type];
  return earners / Math.max(people, row.total);
}

type GroupQuartersProfile =
  (typeof groupQuartersProfile.types)[keyof typeof groupQuartersProfile.types];

/** Who lives in a type of group quarters: its age bands, female share, and whether it is an institution and outside the civilian labor force. */
export function groupQuartersProfileOf(
  type: GroupQuartersType,
): GroupQuartersProfile {
  return groupQuartersProfile.types[type];
}

/** How long a type's residents stay and when its calendar admits and discharges them (TUNABLE, with a spread); none for a type whose stays end when the resident dies. */
export interface GroupQuartersStay {
  readonly years: number;
  readonly spread: { readonly low: number; readonly high: number };
  /** Months (1 to 12) the institution discharges in; absent means every month alike. */
  readonly leaveMonths?: readonly number[];
  /** Months it admits in; absent means a room refills as soon as it stands empty. */
  readonly intakeMonths?: readonly number[];
}

export function groupQuartersStayOf(
  type: GroupQuartersType,
): GroupQuartersStay | undefined {
  return (groupQuartersProfile.types[type] as { stay?: GroupQuartersStay })
    .stay;
}

/** People in institutions and in the armed forces are outside the civilian labor force: they neither hold nor seek a civilian job. */
export function outsideLaborForce(
  type: GroupQuartersType | undefined,
): boolean {
  return (
    type !== undefined &&
    groupQuartersProfile.types[type].laborForce === "outside"
  );
}
