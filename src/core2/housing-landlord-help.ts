/**
 * A government's help with a household's rent, paid to its landlord. The
 * payment clears rent the household already owes, then stands against the next
 * month's (at most one month ahead), so it can never go to another bill first.
 * A full household's lease carries both; a counted household's are its
 * group's (`arrears`, below zero when rent is paid ahead).
 */
import { transferCash } from "./budgets-treasury";
import type { Tenant } from "./housing-occupancy";
import { residentsRuntime } from "./residents-reads";
import type { CoreAPI, CoreState, Source } from "./types";

/** The renting households each counted group stands for: what a group owes is spread over them. */
export function rentersByGroup(
  api: CoreAPI,
  all: readonly Tenant[],
): ReadonlyMap<number, number> {
  const out = new Map<number, number>();
  for (const row of all)
    if (row.tier === "counted") {
      const group = groupOf(api, row);
      out.set(group, (out.get(group) ?? 0) + row.weight);
    }
  return out;
}

function groupOf(api: CoreAPI, tenant: Tenant): number {
  const rt = residentsRuntime(api.state as CoreState);
  const house = rt?.store.liveHousehold(tenant.id);
  if (!house) throw new Error(`No counted household ${tenant.id}`);
  return house.group;
}

/** The most help one household's rent can take: what it owes, and the next month's rent not yet paid ahead. */
export function rentToCover(
  api: CoreAPI,
  tenant: Tenant,
  renters: ReadonlyMap<number, number>,
): number {
  if (tenant.tier === "counted") {
    const rt = residentsRuntime(api.state as CoreState)!;
    const group = groupOf(api, tenant);
    // Below zero when the group's rent is paid ahead.
    const owed = (rt.arrears.get(group) ?? 0) / renters.get(group)!;
    return Math.max(0, tenant.rentMinor + owed);
  }
  const lease = (api.state as CoreState).finance.contracts.get(tenant.leaseId)!;
  return (
    lease.arrearsMinor +
    Math.max(0, tenant.rentMinor - (lease.paidAheadMinor ?? 0))
  );
}

/** Pay a household's landlord; returns what moved, for all the households the tenant stands for. */
export function payLandlordFor(
  api: CoreAPI,
  input: {
    readonly id: string;
    readonly payerId: string;
    readonly tenant: Tenant;
    /** For one household. */
    readonly amountMinor: number;
    readonly source: Source;
  },
): number {
  const { tenant } = input;
  const paid = transferCash(
    api,
    input.id,
    input.payerId,
    tenant.landlordId,
    Math.floor(input.amountMinor * tenant.weight),
    input.source,
  );
  if (paid <= 0) return 0;
  const c = api.state as CoreState;
  if (tenant.tier === "counted") {
    const rt = residentsRuntime(c)!;
    const group = groupOf(api, tenant);
    rt.arrears.set(group, (rt.arrears.get(group) ?? 0) - paid);
    return paid;
  }
  const owed = Math.min(
    paid,
    c.finance.contracts.get(tenant.leaseId)!.arrearsMinor,
  );
  if (owed > 0) api.reduceStandingArrears(tenant.leaseId, owed);
  if (paid > owed) api.payStandingAhead(tenant.leaseId, paid - owed);
  return paid;
}
