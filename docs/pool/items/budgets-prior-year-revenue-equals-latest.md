---
id: budgets-prior-year-revenue-equals-latest
title: "A government's prior-year budget shows the same revenue as the latest, to the cent, while spending differs"
area: gov
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: money
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** In the owner's replay (Renee Okafor, Marietta OH, seed 1117fda4-bda6-451d-b6af-caf93261e250) the City of Marietta's 2024 and 2025 budget lines both show revenue 6,593,439,514 minor units while spending is 6,137,050,958 and 6,163,018,759. Metrics and Budgets read the same record, so they agree; the world's own prior year is the question. Seen: the Budgets screen's Last year column beside Revenue, and Metrics' budget revenue trend.

**Cause.** Measured: place 3947628 (Marietta OH), seed 1117fda4-bda6-451d-b6af-caf93261e250, loading save life-1796160224962 in the bench and reading GET /api/budget (City of Marietta, latest and prior revenueMinor) and GET /api/metrics (budget.revenue history); the prior-year row is not yet traced to the writer that makes it (budgetHistory in src/core2/modules/budgets.ts takes the opening budget back at a published growth, which would scale revenue too).

**Fix.** Trace which writer makes the 2024 budget row and why its revenue is not scaled or re-earned; make the prior year's revenue come from what the engine collected that year, or the same scaled history as spending, never a copy of the latest. Then the Metrics and Budgets trend shows a real change.

**Time box.** 2 hours

**Rules.** everything-comes-from-the-simulation; wire-to-the-world

**Done when.** A second session loads a drawn place at a seed nobody chose (named in the check), reads the Budgets screen's Last year column and Metrics' budget revenue, and the two years' revenue differ by a reason a record names.

**Waits on.** Nothing.

**Files.** src/core2/modules/budgets.ts, src/bench/budget.ts

**Notes.** Reader, Dec 2: found auditing Metrics against Budgets (the 60-minute default of the CTO? asked at 12:41 AM ET on the crew thread); the two screens agree, so this is the world's number.
