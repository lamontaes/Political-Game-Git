---
id: elections-century-town-electorate-follows-the-world-population
title: "The century sizes a town's and county's voters from the published population, not the world's own drawn population"
area: core
kind: bug
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: governing
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** The century's local seats take their electorate from townEligibleVoters (the published place population times a world citizen share that barely moves) and the published county eligible count, while the world draws its own town population per seed (the town's population, audit row 28). So one town has two sizes in one world, and every past local race's votes cast is pegged to the published figure to within a fraction of a percent. This is a pin under the Nov 16 ruling that real data sets only a relationship's strength. Seen: Enfield, New Hampshire, seed 8ec8767b1c3ae668, two worlds with one electorate and two populations, Guards: tests/src/core2/electorate-century.test.ts

**Cause.** Measured: Enfield, New Hampshire (3324260), seed 8ec8767b1c3ae668, worlds a and b: the century's town electorate is 1756.77 and 1756.28 (published population 1764 times a citizen share of 0.9959 and 0.9956) while the world's drawn referencePopulation is 2040 and 2044; the county races after the county-key fix print 47268 and 47391 votes. Code: src/core2/electorate-places.ts:236 (townEligibleVoters) and src/core2/electorate-century.ts:1276 (openingLocal) read the published count; worldRate in citizenShareOf scales by the room to the nearer bound, which is tiny when the share is near one.

**Fix.** Size the century's town electorate from the world's own drawn town population (placeReferencePopulation) times the citizen share, and the county's from the world's county population, so a past race's votes cast moves with the world's own people; then re-measure the century's results (re-election totals, day-zero) in drawn places. Never loosen row 44's bound.

**Time box.** 3 hours

**Rules.** No dice; everything comes from the simulation (Nov 16); one rule, all 56 places; no new system; century results stay calibrated.

**Done when.** A second session draws a place nobody chose, builds two worlds of it, and finds the century's town electorate follows each world's own drawn town population (the ratio of electorate to population is the same relationship in both, the electorates differ as the populations do), and the re-election totals and day-zero checks still pass; names the place and seed.

**Waits on.** Nothing.

**Files.** src/core2/electorate-places.ts, src/core2/electorate-century.ts, tests/src/core2/electorate-century.test.ts
