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

**Notes (Reader, R47, Dec 5).** Not recorded as seen; the record is held for the CTO (deputy row 98's bridge), and this item stays `merged` with its Done when as written. Reader built this item (#11298), so the check is Elections' E43 (#10703 comment 7439787374), read-only, main `a0a4af0980`. The first clause passed: `REALISTIC_SEED=8ec8767b1c3ae668 npx vitest run tests/src/core2/realistic-not-real.test.ts` ran unchanged, 17 of 17 passed in 55 seconds, with Enfield, New Hampshire as the named place. The second clause, a county sheriff's 2024 race counted on the county's voters in the news archive, was not reached as written: Elections read the archive through the game's own news route for the player, because no screen shows back issues (#11439 is not merged), and the News screen's first outlet showed none of these stories. Navajo County's 2024 sheriff race (50,370 ballots in a rebuild of the same world) was not printed, the assessor and supervisor races were; in the rebuilds for Marshall County (West Virginia), Liberty County (Florida), Trumbull County (Ohio), Russell County (Kansas) and Bottineau County (North Dakota) the last sheriff race was 2022, not 2024; and county-level races printed at 2 of the 17 drawn places read (Kramer, North Dakota, and White Rock, South Dakota, whose 611 ballots Elections did not check against a rebuild). What Elections did read were county races counted on the county's voters. Jeddito, Arizona (key 0436150, seed e43-seed-world-0, Navajo County): a county assessor race of November 5, 2024 with 51,323 ballots, against 81,417 eligible in the county and 198 in the town. Kramer, North Dakota (key 3843500, seed e43-w16-world-0, Bottineau County): three county-board races of 2024 with 420, 418 and 418 ballots, against 4,723 eligible in the county, 675 per board district and 20 in the town. Moundsville, West Virginia (key 5456020, seed e43-seed-world-0, Marshall County): a District 3 commissioner race with 4,504 ballots, below the town's 6,354 eligible, so only the rebuild's district figure of 7,280 separates county from town there. The eligible counts are from rebuilds of the same worlds (a test, not the screen). Elections' draws came from the seed `e43-seed`, starting at draw 1 and passing over draw 0 (Whittier, Alaska) on an unchecked belief that it has no county sheriff. Two side finds from the same post are filed apart: `elections-past-elections-county-ballots-looked-up-under-the-listed-words` and `elections-century-results-are-cached-by-seed-alone`.
