import type { CoreAPI } from "../core2/types";
import { treasuryMonthsOf } from "../core2/budgets-treasury";
import {
  governmentOfJurisdiction,
  spendingPaymentsOf,
} from "../core2/modules/budgets";
import { contractsOf } from "../core2/modules/contracts";
import { billJurisdiction, type BillRow } from "../core2/modules/legislature";
import { appliedTo } from "../core2/law-reach/applied";
import { organizationName } from "../core2/past";

// A public bill number alone is not unique. Start with this treasury's settled
// transfers, excluding the base payment to the same payee on the same day.
export function highwayReceipts(api: CoreAPI, bill: BillRow) {
  if (
    !bill.passedOn ||
    !["enacted", "signed", "overridden"].includes(bill.status) ||
    !bill.provisions.some(
      (p) => p.kind === "budget-line" && p.line === "highways" && p.value > 0,
    )
  )
    return;
  const gov = governmentOfJurisdiction(api, billJurisdiction(api, bill));
  if (!gov) return;
  const paid = new Map<string, string>();
  for (const m of treasuryMonthsOf(api, gov.id)) {
    if (m.date < bill.passedOn) continue;
    for (const id of m.paymentIds) {
      if (
        id.includes(":" + gov.id + ":budget-line:highways:") &&
        id.endsWith(":" + bill.number + ":" + m.date)
      )
        paid.set(id, m.date);
    }
  }
  if (!paid.size) return;
  const amounts = new Map<string, { name: string; amountMinor: number }>();
  const used = new Set<string>();
  const add = (key: string, name: string, amountMinor: number) => {
    amounts.set(key, {
      name,
      amountMinor: amountMinor + (amounts.get(key)?.amountMinor ?? 0),
    });
  };
  for (const row of spendingPaymentsOf(api, gov.id)) {
    if (
      row.line !== "highways" ||
      paid.get(row.id) !== row.date ||
      used.has(row.id)
    )
      continue;
    used.add(row.id);
    add(row.payeeId, row.payeeName, row.amountMinor);
  }
  // Contracts include base payments. Read the attributable amount only from
  // the matching budget engine record, once per firm across awards.
  const firms = new Map<string, Set<string>>();
  for (const award of contractsOf(api, gov.id)) {
    if (award.line !== "highways") continue;
    for (const id of award.paymentIds) {
      const date = paid.get(id);
      if (!date) continue;
      const days = firms.get(award.organizationId) ?? new Set<string>();
      days.add(date);
      firms.set(award.organizationId, days);
      used.add(id);
    }
  }
  if (used.size !== paid.size) return;
  for (const [id, days] of firms) {
    const name = organizationName(api.state, id);
    const rows = appliedTo(api, id).filter(
      (r) =>
        r.key === "budget-line:highways" &&
        r.what === "budget-line-paid" &&
        r.lawId === bill.number,
    );
    const row = rows[0];
    if (
      !name ||
      rows.length !== 1 ||
      !row ||
      !days.has(row.since) ||
      !days.has(row.lastOn) ||
      row.times !== days.size
    )
      return;
    add(id, name, row.amountMinor);
  }
  const recipients = [...amounts.values()].sort(
    (a, b) => b.amountMinor - a.amountMinor,
  );
  const dates = [...paid.values()].sort();
  return {
    from: dates[0]!,
    through: dates[dates.length - 1]!,
    recipients,
    amountMinor: recipients.reduce((n, r) => n + r.amountMinor, 0),
  };
}
