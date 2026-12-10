---
id: world-hazard-levels-own
title: "Each county's flood, storm and wildfire level is the world's own, not FEMA's 2000-2026 county counts"
area: world
kind: stopgap
priority: 2
size: M
status: blocked
standard: 2
claimed-by:
pr:
blocked-on: parked by the owner, Dec 10, 3:44 p.m. ET ("save this for later this looks like too much"); nobody builds it until he takes it up again
after:
lead: world
model: opus
effort: medium
root: rc1-world-outside-town
source: "CTO line on #10703, Dec 10, 2026, 3:36 p.m. ET: the county FEMA counts go (owner, Dec 7: simulated disasters replace the real FEMA ones)"
---

**What.** Every world's disasters already start on its own dates, but how often each county is struck, in which season and how hard, is still FEMA's declarations from 2000 to 2026, county by county, so every world has the same hazard map. That rate would change if FEMA's counts changed, which makes it a real figure (audit row 41, docs/reports/real-statistics-in-play-2026-10-27.md). Seen: dev mode's national disasters list and the town's disaster scene, where a county's storms and floods follow FEMA's counts in every world.

**Cause.** Found in code: `recordedHazardRate`, `hazardIntensity` and `countiesWithHazards` in src/core2/modules/climate.ts read src/core2/data/climate/hazard-history.json (FEMA declaration counts for 3,221 counties by hazard and season); src/core2/modules/disasters.ts and src/core2/modules/national-events.ts grow each county's exposure by `hazardRate` from it.

**Fix.** Each county's level for each hazard and season is made by the world, by the way the CTO picks from the plan on #10703 (comment 7599756267): a hazard map the world draws from its seed over the county positions, or physical facts about the land with researched strengths. FEMA checks only each hazard's national total a year. `hazardIntensity` reads the county's own level against the country's mean; `countyProneness` and `seasonConcentration` in src/core2/data/disasters/damage.json are refit or become tunables. hazard-history.json is deleted, and row 41 leaves `NOT_YET` in tests/src/core2/realistic-not-real.test.ts with a two-world check that each world's county levels differ.

**Time box.** 8 hours.

**Rules.** No real figures: no per-county count copied or fitted (CTO, Dec 10: a formula on county positions fitted to FEMA's county counts is the same table in new units). One rule, all 56 places. No dice: a disaster begins when the exposure crosses a whole one. Replace, never layer: the county record is deleted in the same change.

**Done when.** A second session plays two drawn places for two years each in two worlds (`buildBenchWorld`, places and seeds named), sees each world's county hazard levels and disasters differ, traced in dev mode to the exposure rows, and finds no read of hazard-history.json in the repository.

**Waits on.** The owner, who parked it on Dec 10 at 3:44 p.m. ET: "save this for later this looks like too much" (CTO, #10703). Then his pick between the two plans on #10703 (comment 7599756267).

**Files.** src/core2/modules/climate.ts, src/core2/modules/disasters.ts, src/core2/modules/national-events.ts, src/core2/data/climate/hazard-history.json, src/core2/data/disasters/damage.json, tests/src/core2/realistic-not-real.test.ts, tests/src/core2/climate-levels.test.ts

**Notes.** Dec 10 (Duet): row 41's replay of FEMA's declarations ended with #11598; this item is what is left of the row. Dec 10, 3:44 p.m. ET: parked by the owner; the population reads in the disaster and carbon paths (regions.json in national-events.ts, population2024 in climate.ts) wait with it (CTO, #10703).
