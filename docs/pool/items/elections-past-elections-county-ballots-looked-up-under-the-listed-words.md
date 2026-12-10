---
id: elections-past-elections-county-ballots-looked-up-under-the-listed-words
title: "A county seat's past races in past-elections.ts look the county up under the listed words, so the lookup never matches and the town's ballots are used"
area: core
kind: bug
priority: 3
size: S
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

**What.** A county office's past races are given a ballot count by a lookup that never matches, so they fall back to the town's ballots. In src/core2/past-elections.ts, the county case of the electorate function reads `COUNTY.byStateCounty[`${town.usps}|${office.governmentName}`]` (line 273). The data file src/core2/data/county-presidential-2024.json keys its rows like `AL|Autauga County`; `office.governmentName` is the government's listed words, in capitals (`COUNTY OF GRAFTON`), so the key never matches and `townBallots` is used. Found by Elections' E43 (#10703 comment 7439787374) by reading the code; Elections did not see it in clean play. Seen: Elections reading src/core2/past-elections.ts line 273 and the county data's keys; not seen in clean play.

**Cause.** Found in code: src/core2/past-elections.ts:273 builds the county key from `office.governmentName`, the listing's words, while src/core2/data/county-presidential-2024.json keys rows by the place record's name (`AL|Autauga County`), the same mismatch #11298 fixed at src/core2/electorate-century.ts:1280-1282, where the lookup now reads `governmentProperName(office.governmentName, office.jurisdiction, "county")`. Reader read both files and the data's key shape; Reader did not run this path. Reader's reading of when it is reached: in the loop at past-elections.ts:481-494 the electorate function supplies the center only when the seat has no recorded `real?.total`, and a race the century counted keeps its own votes cast, so it matters for a county seat the century holds no race for in that year. Elections reports a 142-ballot county assessor race at Jeddito, Arizona in a scan that built several worlds under one seed, which Elections reads as this fallback reached because the shared cache left the century with no race for the seat (see `elections-century-results-are-cached-by-seed-alone`); that scan was not clean play, and Reader did not reproduce it.

**Fix.** Read the county's row through the government's proper name, as electorate-century.ts does after #11298 (governmentProperName with the county kind), and one name function for both files; a consolidated government (a city and county, a metro government, a borough, a municipio) still falls back to the town as it does there.

**Time box.** 2 hours

**Rules.** One engine per mechanic: the county's electorate is read one way in both files. One rule, all 56 places: no place named in logic. Never loosen row 44's bound.

**Done when.** A second session, on main, draws a place with an elected county office in a state it did not choose, builds its world, and shows that a county seat the century holds no race for in a year takes its ballot count from the county's row, not the town's, by record id; or shows that the case cannot occur.

**Waits on.** Nothing.

**Files.** src/core2/past-elections.ts,src/core2/electorate-century.ts,tests/src/core2/century-county-electorate.test.ts

**Notes.** Filed by Reader, R47, Dec 5, from Elections' E43 (comment 7439787374) and the deputy's row 98. Twin searches of docs/pool/items by file contents: byStateCounty (0 files), county-presidential (1 file, core-opening-past-race-repeats-a-real-vote-count, a made-up 2024 race with the same count in two worlds, a different fault), governmentName (3 files: elections-century-county-seats-counted-on-the-town, play-government-screen-capitals and play-governor-chambers-are-named-plain-senate-and-house) and COUNTY OF (3 files: the first of those, play-menus-budgets-to-mock and play-government-screen-capitals), town's ballots (2 files: core-past-election-tie-small-town, done, a tie in a tiny town, and elections-stopgap-past-elections-missing-data, open, a territory's ballots), falls back to the town (0 files) and 142 ballots (0 files); and past-elections (9 files, read by file name: tests-realistic-past-races-share-counts-in-territory-at-large, realistic-elections-per-world, wire-opening-and-home, core-opening-past-race-repeats-a-real-vote-count, play-government-screen-capitals, history-congress-from-the-century, core-past-election-tie-small-town, elections-stopgap-past-elections-generated-identity and nation-opening-approval-same-every-world; the first two read by title and What, a guard red by draw in a territory and the 2024 county vote drawn per world, neither about this lookup). The nearest is elections-century-county-seats-counted-on-the-town (merged, #11298), the same fault in electorate-century.ts:1280; it names no other file, and its Files line does not list past-elections.ts. So this is the same cause in a second file, filed apart from a merged item whose Done when is held for the CTO and is not reworded.
