---
id: elections-century-county-seats-counted-on-the-town
title: "The century counts every county office's past races on the town's voters, because its county lookup never matches"
area: core
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by:
pr: #11298
after:
blocked-on:
lead: governing
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-12-02T15:22:44.105Z
---

**What.** The century (src/core2/electorate-century.ts, openingLocal) sizes each county office's electorate by looking the county place up from the government's listed name, which never matches, so every county sheriff, clerk, prosecutor, treasurer, assessor and board is counted on the played town's voters. Past county races print a town-sized count that barely moves between two worlds of one seed, and the realistic-not-real row 44 guard goes red by draw wherever the drawn town has elected county offices. Seen: Enfield, New Hampshire, seed 8ec8767b1c3ae668, guard red on main and green on the fix, Guards: tests/src/core2/century-county-electorate.test.ts

**Cause.** Found in code: src/core2/electorate-century.ts:1280 (openingLocal) matches counties.find(place.id === county:<usps>|<governmentName>) where governmentName is the listing's words (COUNTY OF GRAFTON) and the place id is county:NH|Grafton County, so the lookup falls to ?? town. Measured: 300 drawn places across the states and territories, 0 of 1,568 elected county-office rows hit the old key and 1,541 hit governmentProperName(governmentName, jurisdiction, county); the 27 misses are consolidated governments (Honolulu, Louisville-Jefferson, Ponce, a Kenai Peninsula borough).

**Fix.** Read the county's electorate through the government's proper name (governmentProperName with kind county, the offices family's entry) instead of its listed words. Consolidated governments (a city and county, a metro government, a borough, a municipio) still fall back to the town; a follow-up gives them their own county row. Never loosen row 44's bound.

**Time box.** 2 hours

**Rules.** No dice; one rule, all 56 places; never name a place in logic; never loosen the guard; the century's results stay calibrated (re-election and day-zero checks).

**Done when.** A second session, on main, runs REALISTIC_SEED=8ec8767b1c3ae668 npx vitest run tests/src/core2/realistic-not-real.test.ts and sees it pass (Enfield, New Hampshire), then draws a place with an elected county office in a state it did not choose and sees the county sheriff's 2024 race count the county's voters, not the town's, in the news archive.

**Waits on.** Nothing.

**Files.** src/core2/electorate-century.ts, tests/src/core2/century-county-electorate.test.ts (new), tests/guards/families.json
