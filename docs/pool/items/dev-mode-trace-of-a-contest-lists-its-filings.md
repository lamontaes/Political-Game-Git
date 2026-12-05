---
id: dev-mode-trace-of-a-contest-lists-its-filings
title: "Dev mode's Trace of a contest lists its result but not who filed for it, so a held race with no votes can't be read (Country Club, Florida)"
area: play
kind: wiring
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** Dev mode's Trace of a contest shows the contest's result and, when no one won, its empty-race row, but not who filed for it, so a held race with no counted votes cannot be read for its filers. Screens' S25 (comment 7436162162) found no dev route that lists a contest's filings while reading the November 7, 2028 race for the District 4 seat at Country Club, Florida (seed fea96702-2dd5-445f-bbb5-32b9a12a7a35): the race ended with no counted votes and the holder's own decision was not to run, and Screens could not say whether anyone else filed. The Government page's races list keeps only races not yet held and the results screen lists candidates from the counted totals, so neither answers it either. Seen: Screens reading the District 4 race at Country Club, Florida through the routes and finding no list of its filers.

**Cause.** Found in code: the contest branch of `reverseLinks` in src/bench/dev-trace.ts (lines 836-854; Reader read the rest of `reverseLinks`, to its end at line 1098, and found no filing there) adds the voting engine's `results` and `emptyRaces` rows for a contest and nothing else, while the seat branch just above it adds a child for every contest of the seat. The filings are kept in the elections engine's `filings` table, indexed `byContest` (`filingsInContest`, src/core2/modules/elections.ts:1625). `electionResults` in src/bench/results.ts (lines 118-126) builds a race's candidates from `result.totals`, so a filer with no counted votes does not appear. Reader read the trace by code and did not run it on that contest.

**Fix.** In the contest branch of `reverseLinks` (src/bench/dev-trace.ts), add one child per filing of the contest, read through `filingsInContest`, with `via` naming the filings table and the filing's status, the same way the seat branch lists a seat's contests. Add a Trace line to the contest's card that says how many filed and how many stood. Add no second list of filings and no new route.

**Time box.** 2 hours

**Rules.** Every effect can be triggered from the game's own code in dev mode and its effect seen and traced there: a contest's filings are the record the Trace should open. One engine per mechanic: the Trace reads the filings through the one filings read.

**Done when.** A second session opens dev mode's Trace on a held contest in a drawn place it names with its seed, and again at Country Club, Florida (seed fea96702-2dd5-445f-bbb5-32b9a12a7a35, the District 4 race of November 7, 2028), and sees one child per filing with its status, matching the filings table by record id.

**Waits on.** Nothing.

**Files.** src/bench/dev-trace.ts,src/core2/modules/elections.ts,tests/src/bench/dev-trace-every-id.test.ts

**Notes.** Filed by Reader, R39, Dec 5, from Screens' S25 (comment 7436162162). Twin search of docs/pool/items by file contents, no cut-off: the phrases who filed, filings in or of a contest, list of filings and dev route turned up 31 files, read by title and status, and the closest read in full: play-local-races-on-screen (done; the player's Campaigns block of the next races' filers, a player screen and not dev mode), gov-empty-ballot-stay-out-and-late-vacancy (done; an engine fix for an empty ballot); the dev-* item titles were listed and none names a contest's filings. No item asks dev mode's Trace to list a contest's filings.
