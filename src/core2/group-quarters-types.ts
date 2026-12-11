// A leaf module, so the place-population rules (in the node typecheck project)
// read the types without importing the engine through types.ts.
/**
 * The seven major kinds of group quarters, in the Census's P5 cell order;
 * each town's century fills them (`town-century.ts`).
 */
export const GROUP_QUARTERS_TYPES = [
  "adultCorrectional",
  "juvenile",
  "nursing",
  "otherInstitutional",
  "college",
  "military",
  "otherNoninstitutional",
] as const;
export type GroupQuartersType = (typeof GROUP_QUARTERS_TYPES)[number];

/**
 * The Census's institutional group quarters: people an institution houses and
 * cares for or holds (a prison, a juvenile facility, a nursing home, a
 * hospital ward), as against college, military and other noninstitutional
 * quarters.
 */
export const INSTITUTIONAL_QUARTERS: ReadonlySet<GroupQuartersType> = new Set([
  "adultCorrectional",
  "juvenile",
  "nursing",
  "otherInstitutional",
]);
