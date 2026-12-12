---
id: world-mortgage-payment-pays-oldest-month
title: "A mortgage payment on a loan that's behind pays the oldest month owed, and a month paid in full counts no new missed month"
area: world
kind: bug
priority: 1
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: money
model: opus
effort: medium
root: none
source: the CTO, Dec 11, 2026, 8:22 PM on #10703 ("File a pool item for the rule, with a source"), from #11732's Hiddenite table
checked:
---

**What.** A mortgage with any arrears at month's end pays no principal and counts another missed month, even in a month the household paid in full and more. At Hiddenite (#11732), `household_64ffe4e1f05edbcd`'s arrears fell from $1,060 to $790 between July 19 and August 18, yet August counted as missed and its foreclosure was filed September 6. `household_650651e1f06400b2`'s arrears fell from $3,314 to $2,310 the same month. Seen: a household that is catching up on its mortgage is foreclosed as if it had stopped paying.

**Cause.** Found in code: the month-end loop in `src/core2/modules/housing.ts` (on main at lines 1322-1329) treats any arrears as late (`bill.arrearsMinor > 0`, or the own flow's `arrears > 0`). A late loan adds one to `missedMonths` and skips the principal, whatever was paid that month.

**How a lender applies a payment (source).** The standard mortgage and deed of trust clause "Application of Payments or Proceeds" says each payment goes to interest due, then principal due, and is "applied to each Periodic Payment, if any, in the order in which it became due" (the clause as filed in mortgage contracts, quoted at https://www.lawinsider.com/clause/application-of-payments-or-proceeds/_3; I did not read the uniform instrument itself). Fannie Mae's Servicing Guide applies a payment "in the order specified in the security instrument" (C-1.1-01, https://guide-servicing.fanniemae.com/svc/c-1.1-01/servicer-responsibilities-processing-mortgage-loan-payments). On a fixed-rate first lien it figures that month's interest as "30 days' interest on the UPB as of the LPI date", the last paid installment, and applies interest, then principal, then escrow (F-1-09, https://guide-servicing.fanniemae.com/svc/f-1-09/processing-mortgage-loan-payments-and-payoffs). What that settles:

- **Which month a full payment covers:** the oldest month owed. It moves the last paid installment forward one month.
- **Whether months behind rise in a month paid in full:** no. That month adds one installment owed and pays one, so the count holds. It rises only in a month that pays less than one installment, and falls for each installment paid beyond the month's own.
- **Whether paying an old month lowers principal:** yes, by that old month's principal share, figured from the balance as of the last paid installment.

These are rules of the contract, not figures; no number comes from them.

**Fix.** At month's end, count the installments the month's payments covered (whole installments only, a partial one held as arrears) against the one that fell due. Move the loan's months behind by the difference, never below zero, and pay down principal by each covered installment's principal share. The lender's patience reads months behind, not whether any arrears remain. No line changes.

**Time box.** 3 hours for one session.

**Rules.** No dice. One rule, all 56 places: the test draws its places. No real figures.

**Done when.** A second session, in the running game on main (dev mode allowed), finds a household behind on its mortgage in a drawn place, writes down the place and seed, and sees that a month it paid at least one installment counts no new missed month, and that its balance falls by that installment's principal. In a played world, a loan behind whose household pays in full holds its months behind and lowers its principal, and one that pays less than an installment counts a missed month (a test that draws places and names each passed over).

**Waits on.** Nothing.

**Files.** src/core2/modules/housing.ts, src/core2/housing-past.ts

**Notes.** #11732 extends the month-end rule to met households and waits on this item and `world-counted-living-costs-above-income` (the CTO's 8:22 PM post). If this changes the rule, #11732's test change follows it.
