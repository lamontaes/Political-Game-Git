---
id: world-counted-arrivals-from-abroad-go-to-the-small-towns
title: "Two small towns each took over 90 percent of their state's counted arrivals from abroad while holding under one percent of its people, and grew 64 and 84 percent in 60 weeks"
area: world
kind: bug
priority: 2
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: m0-m2
model: opus
effort: medium
root: none
source: Reader, R26, Dec 4 (Congress's C18, #10703 23:24 UTC; overnight row 62)
---

**What.** At two small towns, nearly all of their state's counted households arriving from abroad settled in the town, and the town's people count grew far past anything its own births and moves would give. Seen: Linville, Virginia and La France, South Carolina (`drawPlace("c18-1", "c18")` and `"c18-2"`), whose named plus counted people grew 84 and 64 percent in 60 weeks, each taking 96 and 92 percent of the households that arrived from abroad in its state's counted places while holding under one percent of their people; Bluffton, Indiana grew 0.7 percent, as posted by Congress's C18 (#10703, 23:24 UTC; overnight row 62). Its cause may differ from `world-counted-departures-under-arrivals`, which is about how fast departures come due against arrivals, so it is filed on its own with that item named in its Notes. Seen: the town's people count on the Metrics tab at Linville and La France.

**Cause.** Measured: Congress's C18 at the two places above: Linville, Virginia (seed `c18-1`) and La France, South Carolina (seed `c18-2`), by `drawPlace("c18-1", "c18")` and `drawPlace("c18-2", "c18")` (figures as posted, not re-measured here). Where it lives in code: src/core2/modules/counted-moves.ts (lines 1433 to 1438) draws a newcomer from abroad toward a place by `exp(workPullOf(conditionsAt(place).gap) + workPullOf(withoutWork.get(place)))`, and `workPullOf` multiplies "without work" points by `countedMovesUnemploymentPull`, 0.1 per point (src/core2/data/counted/parameters.json, line 124, TUNABLE). A town's `referencePopulation` is set once at the opening (src/core2/population.ts, line 1645) and the town then grows. What `openWorkers` counts is unread, so whether those points are unemployment points, and which term gives a place under one percent of the people over 90 percent of the arrivals, is not yet traced.

**Fix.** Needs cause. Print, at the two places and Bluffton, each counted place's people, its draw by term (the region's gap, the place's without-work points) and its share of its state's arrivals from abroad, and name the term that makes the share. Then size it as a relationship, not a level. Do not tune the 0.1 to hide it.

**Time box.** 4 hours for one Opus session at medium. When it runs out, post the trace.

**Rules.** Everything comes from the simulation: no real arrival share sets the result; real data only sets how strongly work moves a share. No dice. One rule, all 56 places: draw places, name those passed over.

**Done when.** In a played world at Linville, La France and Bluffton (`drawPlace("c18-1", "c18")`, `"c18-2"` and a third drawn place), the trace prints each place's people, its share of its state's arrivals from abroad and the term that set it, by record id, and the fix is filed as its own item built from it. A second session plays the same place for a year in the running game and reads the Metrics tab's people count against the trace.

**Waits on.** Nothing.

**Files.** src/core2/modules/counted-moves.ts, src/core2/data/counted/parameters.json, src/core2/population.ts

**Notes.** Filed by Reader, R26, Dec 4. Related: world-counted-departures-under-arrivals, a different mechanism (departures against arrivals); the trace here should also read it.
