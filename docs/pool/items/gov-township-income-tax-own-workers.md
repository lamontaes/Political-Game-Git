---
id: gov-township-income-tax-own-workers
title: "A township's income tax is withheld only from its town's own counted workers"
area: gov
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: backlog
pr: #11748
after:
blocked-on:
lead: legislation
model: opus
effort: medium
root: none
source: the CTO, Dec 11, 2026, 8:32 PM on #10703 ("the township fix lands on its own"), from #11415 (Notre Dame, Indiana)
checked:
claimed-at: 2026-12-12
branch: claude/township-tax-own-workers
merged-at: 2026-12-12T04:02:45.211Z
---

**What.** Payday withholds a township's income tax from every counted worker group in the county, not only the town's. At Newport Center, Vermont (5049000), 45 groups outside the town paid the township's income tax in the first 35 days. At Notre Dame, Indiana (#11415) the township's treasury took about fifty times its plan. Seen: a town's treasury collects far more income tax than its own workers earn.

**Cause.** Found in code: `groupWithholding` (src/core2/counted-money.ts) skips a city's income-tax line for a group outside the town, but not a township's, so a township's line is taken from every group the payday pays.

**Fix.** The same check skips a township's line for a group outside the town. Engine only; no data or line changes.

**Time box.** 1 hour for one session.

**Rules.** One rule, all 56 places: the test draws its places. No real figures: the rates are the world's own law.

**Done when.** A second session, in the running game on main, starts a life in a drawn place with a township over it (dev mode allowed), writes down the place and seed, runs a month, and sees in the town's treasury that its township's income tax came only from the town's own workers. In a played world, no city or township income tax is withheld from a counted group outside the town (tests/src/core2/town-income-tax-own-workers.test.ts: fails on main, passes with the fix, at a drawn place whose township takes an income tax from its town's workers; draws with none are passed over and named).

**Waits on.** Nothing.

**Files.** src/core2/counted-money.ts, tests/src/core2/town-income-tax-own-workers.test.ts

**Notes.** The town plan rule in #11415 waits on gov-town-plan-vs-payers (CTO, Dec 11, 8:32 PM). Seed `township1` lands Newport Center, Vermont on its first draw: on main the test fails with 45 groups outside the town; with the fix the town's own workers paid $14,758.92 of township income tax and the groups outside it none.
