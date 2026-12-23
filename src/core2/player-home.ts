/**
 * The home the player lives in never falls behind (owner, Dec 23, 2026; it
 * replaces the ruling of Oct 14). Food and medicine come first, then its bills
 * (player-home-money.ts); what the home can't cover isn't owed. Nobody there gets a notice, a
 * hearing, an eviction or a foreclosure. Every other home still can.
 *
 * This file is the one rule. It is asked fresh each time from where the player
 * lives today, so a new home is covered the day they move in and the old one
 * stops being. Which bills it covers is data (housing.json, `playerHome`):
 * take "mortgage" off that list and a mortgage falls behind like any other.
 */
import housingData from "./data/housing/housing.json" with { type: "json" };
import type { CoreState } from "./types";

type HomeBill = "lease" | "mortgage" | "property-tax";

const COVERED: ReadonlySet<string> = new Set(
  housingData.playerHome.billsNeverBehind,
);

/** The household whose home the player lives in, if there is a player. */
export function playerHomeId(
  core: Pick<CoreState, "playerId" | "people">,
): string | undefined {
  return core.playerId && core.people.get(core.playerId)?.householdId;
}

/** Whether this household's bill of this kind is on the player's home, which never falls behind. */
export function playerHomeCovers(
  core: Pick<CoreState, "playerId" | "people">,
  householdId: string | undefined,
  bill: HomeBill,
): boolean {
  return (
    householdId !== undefined &&
    COVERED.has(bill) &&
    householdId === playerHomeId(core)
  );
}

/** The same question of a standing bill: the home engines' contracts are named `lease:` and `mortgage:`. */
export function isPlayerHomeBill(
  core: Pick<CoreState, "playerId" | "people">,
  contract: { readonly id: string; readonly householdId?: string },
): boolean {
  const kind = contract.id.slice(0, contract.id.indexOf(":"));
  return (
    (kind === "lease" || kind === "mortgage") &&
    playerHomeCovers(core, contract.householdId, kind)
  );
}
