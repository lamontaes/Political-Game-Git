/**
 * Business names (owner, Oct 14): each kind of employer's name styles, from
 * data: a local family's, the town's or the county's name with
 * the words Americans use on that kind of door. No real brands; a business
 * with other locations carries its first location's name, so chains grow
 * from local names. Read-only and pure.
 */
import { stableHash } from "./kernel/ids";
import { governmentProperName } from "./government-proper-name";
import names from "./data/business/names.json" with { type: "json" };
import { corePlaceByJurisdictionId } from "./place-lookup";
import { countyGovernmentUnitsForPlace } from "./reference/government-units";

export interface BusinessNameContext {
  readonly town: string;
  readonly state: string;
  /** The founder's family, or a family of the town's. */
  readonly family: string;
  /** The founder's first name. */
  readonly first: string;
  /** The county's name, such as "Humphreys County". */
  readonly county: string;
}

const KINDS = names.kinds as Readonly<Record<string, readonly string[]>>;

/** A kind's name styles, its usual name first; none for a kind with no styles. */
export function businessNameStyles(kind: string): readonly string[] {
  return KINDS[kind] ?? [];
}

/** One style filled in for a business. */
export function fillBusinessName(
  style: string,
  context: BusinessNameContext,
): string {
  return style
    .replaceAll("{first}", context.first)
    .replaceAll("{family}", context.family)
    .replaceAll("{town}", context.town)
    .replaceAll("{county}", context.county)
    .replaceAll("{state}", context.state);
}

/** The first and last words of a name, the two a street is full of when names repeat. */
const beginning = (name: string) =>
  name.slice(0, name.indexOf(" ") >>> 0).toLowerCase();
const ending = (name: string) =>
  name.slice(name.lastIndexOf(" ") + 1).toLowerCase();

/** Kinds that carry the county's name because of what they are: they don't count toward the limit. */
const COUNTY_WIDE = [
  "utility",
  "information",
  "regional-office",
  "county-clerk",
];
/** The most private businesses in a town whose names start with the county's. */
const COUNTY_NAMED_LIMIT = 2;

/** Whether a town already has as many private county-named businesses as it may. */
function countyNamesFull(
  context: BusinessNameContext,
  taken: ReadonlySet<string>,
): boolean {
  const wide = new Set(
    COUNTY_WIDE.flatMap((kind) =>
      businessNameStyles(kind).map((style) => fillBusinessName(style, context)),
    ),
  );
  return (
    [...taken].filter(
      (name) => name.startsWith(`${context.county} `) && !wide.has(name),
    ).length >= COUNTY_NAMED_LIMIT
  );
}

/**
 * A new business's name. Each business tries its kind's styles in its own
 * order, fixed by its id, so one world always gives the same names. Of the
 * names no business in town carries, it takes the one whose first and last
 * words the town has used least, and on a tie one that does not start with the
 * county's name; a town takes no more than two private county names. When
 * every style's name is taken, it takes its first choice.
 */
// stopgapId: SG-CORE-business-names-temporary
export function businessName(
  kind: string,
  context: BusinessNameContext,
  taken: ReadonlySet<string>,
  businessId: string,
): string | undefined {
  const rank = (style: string) =>
    stableHash(`business-name:${businessId}:${style}`);
  const inOwnOrder = [...businessNameStyles(kind)]
    .sort((a, b) => rank(a).localeCompare(rank(b)))
    .map((style) => fillBusinessName(style, context));
  const count = (words: (name: string) => string) => {
    const uses = new Map<string, number>();
    for (const name of taken)
      uses.set(words(name), (uses.get(words(name)) ?? 0) + 1);
    return (name: string) => uses.get(words(name)) ?? 0;
  };
  const starts = count(beginning);
  const ends = count(ending);
  const countyNamed = (name: string) => name.startsWith(`${context.county} `);
  const free = inOwnOrder.filter((name) => !taken.has(name));
  const allowed =
    !COUNTY_WIDE.includes(kind) && countyNamesFull(context, taken)
      ? free.filter((name) => !countyNamed(name))
      : free;
  return (
    [...(allowed.length ? allowed : free)].sort(
      (a, b) =>
        starts(a) + ends(a) - (starts(b) + ends(b)) ||
        ends(a) - ends(b) ||
        Number(countyNamed(a)) - Number(countyNamed(b)),
    )[0] ?? inOwnOrder[0]
  );
}

/**
 * A county government's listed name as people say it: "COUNTY OF DEKALB" is
 * "DeKalb County", "PARISH OF ST JAMES" is "St. James Parish". With the
 * government's id the name is its place record's own (`governmentProperName`);
 * without one, the listing's words by the one display rule.
 */
export function countyDisplayName(
  listed: string,
  governmentId?: string,
): string {
  return governmentProperName(listed, governmentId ?? "", "county");
}

/** The names a business in a place is named from, for a family. */
export function businessNameContext(
  placeId: string,
  family: string,
  first: string,
): BusinessNameContext {
  const place = corePlaceByJurisdictionId(placeId as never);
  const [town = family, state = ""] = (place?.displayName ?? "")
    .split(",")
    .map((part) => part.trim());
  const unit = place?.sourceGeoid
    ? countyGovernmentUnitsForPlace(place.sourceGeoid)[0]?.unit
    : undefined;
  return {
    town,
    state,
    family,
    first,
    county: unit ? countyDisplayName(unit.name, unit.id) : town,
  };
}
