/**
 * The interest groups' rows as other engines read them: a group's row, the
 * module that keeps it, what a group stands for, and the groups kept in the
 * town. A leaf the interest-group engine (`interest-groups.ts`) and its readers
 * (the candidacy engine's group ask) both import, so a reader never imports
 * the engine and closes a ring through it.
 */
import type { CoreAPI } from "../types";

export const INTEREST_GROUPS_MODULE_ID = "core2-interest-groups-v1";

export interface GroupRow {
  readonly id: string;
  readonly organizationId: string;
  readonly interest: string;
  readonly formedOn: string;
  readonly formedOver: string;
  readonly memberOrganizationIds: readonly string[];
  /** The residents who joined a residents' group. */
  readonly memberPersonIds?: readonly string[];
  readonly lobbyistId: string | null;
}

/** Every group kept in the town. */
export function groupsHere(api: CoreAPI): readonly GroupRow[] {
  return api
    .moduleState(INTEREST_GROUPS_MODULE_ID)
    .table("groups")
    .rows() as unknown as GroupRow[];
}

/**
 * What a group stands for, as positions on policy questions (read-only, for
 * the engines that weigh a group's backing, such as a campaign's
 * endorsements): a residents' group its question on its own side, an
 * employers' group against the policy that binds its members. An employers'
 * group formed over a wage bill keeps no question on its row, so it states
 * none.
 */
export function groupStance(
  group: Readonly<GroupRow>,
): readonly { readonly question: string; readonly position: number }[] {
  if (group.interest.startsWith("employers:"))
    return [
      { question: group.interest.slice("employers:".length), position: -1 },
    ];
  if (group.id.endsWith(":for"))
    return [{ question: group.interest, position: 1 }];
  if (group.id.endsWith(":against"))
    return [{ question: group.interest, position: -1 }];
  return [];
}
