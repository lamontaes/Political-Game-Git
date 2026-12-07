/**
 * The union membership rate a place's unions open with, from the world's own law: the share of
 * the employed who belong where no right-to-work law stands, less the points a right-to-work law
 * takes off (Fortin, Lemieux and Lloyd, NBER 30098) where the world's century left one in force
 * in the state. Real data sets only those two relationships, never a state's published rate
 * (owner, Dec 7, 2026: "No real figures in my game"). Read by a union local's dues
 * (membership-dues.ts) and by the right-to-work law's reach (right-to-work-dues.ts).
 * stopgapId: SG-WORLD-business-union-base-rate — the base share is one national relationship;
 * replaced by membership the world's own organizing history grows.
 */
import businessParameters from "./data/business/parameters.json" with { type: "json" };
import { reachParameter } from "./law-reach/group-a-reads";
import type { Parameter } from "./parameters";
import { stopgap } from "./stopgaps";

const P = businessParameters as unknown as Readonly<Record<string, Parameter>>;

/** The policy question whose law in force ends the fees a union could require. */
export const RIGHT_TO_WORK_QUESTION =
  "us-policy-positions:labor-workforce.right-to-work";

/** The membership rate in percent, given whether a right-to-work law stood in the state at the opening. */
export function unionMembershipPct(rightToWorkAtOpening: boolean): number {
  stopgap("SG-WORLD-business-union-base-rate");
  return Math.max(
    0,
    P.businessUnionMembershipPct!.value -
      (rightToWorkAtOpening
        ? reachParameter("rightToWorkMembershipPoints")
        : 0),
  );
}
