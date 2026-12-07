/**
 * The shapes a town's households are drawn in. A leaf with no imports, so the
 * core's types and the household mix (a node project file) both name it
 * without either importing the other.
 */
export type HouseholdShape =
  | "alone"
  | "couple"
  | "couple-with-children"
  | "parent-with-children"
  | "housemates";
