import type { EntityId } from "../core2/kernel/brands";
import {
  followersOf,
  setFollow,
  outletsHere,
  townOutlet,
  type OutletRow,
} from "../core2/modules/press";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";

/** The paper each kind of outlet prints in: a paper's columns, or a station's page. */
const LAYOUTS: Readonly<Record<string, string>> = {
  newspaper: "broadsheet",
  "national-paper": "broadsheet",
  magazine: "modern",
  online: "modern",
  television: "modern",
  cable: "modern",
  radio: "modern",
};

/** An outlet as News draws it: its record id, name and the layout of its kind. */
export function outletOf(
  core: CoreState,
  outletId: string,
): { id: string; name: string; layout: string } | undefined {
  const organization = core.organizations.get(outletId as EntityId);
  if (!organization) return undefined;
  const kind = outletId.split(":")[2] ?? "";
  return {
    id: organization.id,
    name: organization.name,
    layout: LAYOUTS[kind] ?? "broadsheet",
  };
}

/**
 * The player's own outlets: the local press of the town they live in, which
 * News shows from the first day, before they print. The ones the player
 * follows first (the press engine's followersOf: News lists what they heard,
 * and they hear what they follow), newspapers before the rest; then the
 * town's paper of record (townOutlet, which carries the public record); then
 * the other local outlets, newspapers first, in the order the press recorded
 * them.
 */
// stopgapId: SG-SCREENS-news-opens-on-town-paper
export function homePapers(
  core: CoreState,
  personId: string,
): {
  id: string;
  name: string;
  layout: string;
  home: true;
  /** Why it is the player's: they follow it, it is the paper of record, or it is local. */
  why: "follows" | "record" | "local";
}[] {
  const placeId = core.people.get(personId as EntityId)?.placeId;
  if (!placeId) return [];
  const api = coreAPI(core);
  const record = townOutlet(api)?.organizationId;
  const paper = (row: OutletRow) => (row.kind === "newspaper" ? 0 : 1);
  const rank = (row: OutletRow) =>
    followersOf(api, row.id).includes(personId)
      ? paper(row)
      : row.organizationId === record
        ? 2
        : 3 + paper(row);
  return outletsHere(api)
    .filter((row) => row.tier === "local" && row.placeId === placeId)
    .map((row) => ({ row, rank: rank(row) }))
    .sort((a, b) => a.rank - b.rank)
    .flatMap(({ row, rank }) => {
      const outlet = outletOf(core, row.organizationId);
      const why = rank < 2 ? "follows" : rank === 2 ? "record" : "local";
      return outlet ? [{ ...outlet, home: true as const, why }] : [];
    });
}

/**
 * Whether the player follows any outlet at all, local, state or national (the
 * press engine's followersOf), so an empty News page can say they follow none.
 */
export function followsAnyOutlet(core: CoreState, personId: string): boolean {
  const api = coreAPI(core);
  return outletsHere(api).some((row) =>
    followersOf(api, row.id).includes(personId),
  );
}

/**
 * The press outlets a player can follow, each with whether they do: the
 * press engine's followersOf, so News's Follow control and the paper the
 * household reads are the one record.
 */
export function followChoices(
  core: CoreState,
  personId: string,
): { id: string; follows: boolean }[] {
  const api = coreAPI(core);
  return outletsHere(api).map((row) => ({
    id: row.organizationId,
    follows: followersOf(api, row.id).includes(personId),
  }));
}

/** The player follows an outlet, or stops (the press engine's setFollow). */
export function followOutlet(
  core: CoreState,
  personId: string,
  organizationId: string,
  follows: boolean,
): boolean {
  const api = coreAPI(core);
  const row = outletsHere(api).find((o) => o.organizationId === organizationId);
  if (!row || !core.people.has(personId as EntityId)) return false;
  setFollow(api, personId, row.id, follows);
  return true;
}
