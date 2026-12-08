/**
 * A union local's members, from the world's own local: a local lives on the dues its members pay
 * (membership-dues.ts), so its members are as many as its own payroll needs, each paying the
 * dues share of the place's median wage. The local's staff and their pay are the world's
 * workplaces and pay; the dues share is the only relationship real data sets (owner, Dec 7, 2026:
 * "No real figures in my game"). Read by a union local's dues (membership-dues.ts) and by the
 * right-to-work law's reach (right-to-work-dues.ts).
 */
import businessParameters from "./data/business/parameters.json" with { type: "json" };
import type { Parameter } from "./parameters";

const P = businessParameters as unknown as Readonly<Record<string, Parameter>>;

/** The policy question whose law in force ends the fees a union could require. */
export const RIGHT_TO_WORK_QUESTION =
  "us-policy-positions:labor-workforce.right-to-work";

/** The members whose dues carry a local's daily payroll, at the place's median daily wage. */
export function unionMembersFromPayroll(
  localDailyPayrollMinor: number,
  placeMedianDailyMinor: number,
): number {
  const perMember = placeMedianDailyMinor * P.businessUnionDuesShare!.value;
  return perMember > 0 ? Math.round(localDailyPayrollMinor / perMember) : 0;
}

/** The median of a list of daily wages, the lower middle for an even count. */
export function medianDailyMinor(wages: readonly number[]): number {
  if (!wages.length) return 0;
  const sorted = [...wages].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}
