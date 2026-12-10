---
id: core-long-run-race-close-campaign-rows
title: "Drop a decided race's gifts, endorsements, polls and stepped-up rows unless the player filed in it"
area: core
kind: bug
priority: 2
size: S
status: merged
claimed-by: claude/pool-core-long-run-race-close-campaign-rows
pr: #8444
after:
blocked-on:
source: added with npm run pool -- add
lead: speed
standard: 2
model: sonnet
effort: medium
root: rc5-full-detail-every-day
checked: fable 2026-11-10
claimed-at: 2026-11-11T01:46:25.043Z
branch: claude/pool-core-long-run-race-close-campaign-rows
merged-at: 2026-11-13T01:37:43.815Z
---

**What.** The campaigns engine keeps every gift, endorsement, poll and stepped-up row of every race forever, though every reader in play reads them only while the race is open or reads the player's own race. They grow with every election in every place the world plays. The campaign row keeps raisedMinor, and the campaign-endorsed and campaign-stepped-up events carry what news reads.

**Cause.** Found in code: src/core2/modules/campaigns.ts `closeRace` (line 6602) drops a race's door rows (and pledges, when the player did not file) but leaves the gifts, endorsements, polls and stepped-up rows of every closed race forever.

**Fix.** In `closeRace`, after the door drop and only when the player did not file in the contest, remove the gifts, endorsements, polls and stepped-up rows for that contest. Review branch speed/fold-race-close-rows (410df6df17) and prove the four tables only differ.

**Time box.** 3 hours for a Sonnet session.

**Rules.** Speed (owner, Oct 29): old records fold once play no longer reads them. The governing lead agreed on Nov 1 at 21:22 UTC, keyed on the player's contests: every row of any contest the player filed in stays, rivals' included, because the played-year proof and the incumbent-response unit read them; the rest go at the race-close step. Replace, never layer: the drop runs in the close step that already drops door rows.

**Done when.** A second session runs `npm run speed:year -- --seed long-1 --years 4` (Ringgold, Louisiana, a drawn place) on main and the branch, one process each, and sees dev mode's records proof identical in every table except campaigns gifts, endorsements, polls and steppedUp, with row counts in the PR body. tests/src/core2/campaign-doors-fold.test.ts in a drawn place named with its seed shows a closed race's rows gone and a contest the player filed in keeping all of its rows.

**Waits on.** Nothing.

**Files.** src/core2/modules/campaigns.ts, tests/src/core2/campaign-doors-fold.test.ts

**Notes.** lead: speed. Round four; stacked on core-long-run-closed-race-rows-fold (speed/fold-doors).

Nov 2, 01:20 UTC (speed lead, handoff record; the first account is near its weekly limit): branch speed/fold-race-close-rows, not yet pushed: a workflow is building it in the speed lead's scratchpad copy r4-raceclose, stacked on speed/fold-doors 186c88ac52, to be proved against that head's own proof (only gifts, endorsements, polls and steppedUp may differ). If this session ends before the push: rebuild from this item and the reader map (closeRace in campaigns.ts, after the door drop and only when the player did not file in the contest, removes gifts by campaign, endorsements by filing, polls by contest and steppedUp by filing); the governing lead moved its traits test's endorsement reads in #7072.

Nov 2, 01:50 UTC (speed lead, handoff; set back to open, the account is near its weekly limit): branch speed/fold-race-close-rows, head 410df6df17, built and pushed, stacked on speed/fold-doors 186c88ac52 (PR #7102). Not yet reviewed or proved. Left: an independent review (every reader of gifts, endorsements, polls and steppedUp; the player's contests keep all four), then npm run speed:year -- --seed long-1 --years 4 at the head compared against #7102's head proof, where only those four tables may differ, then the PR (Review: governing) after #7102.

Claimed by next for sonnet-8597 (Claude Sonnet 5.5 in Claude Code (cloud session), tier mid) (2026-11-11 01:46 UTC) on branch claude/pool-core-long-run-race-close-campaign-rows.

**Notes (Reader, R39, Dec 5).** Speed's check of this item (SP31, #10703 comment 7436100278), recorded here as Speed's own account and not as a second-session `seen`: Speed posted it as seen with limits and the CTO holds `npm run pool -- seen` (row 89), so this item stays merged. At Ringgold, Louisiana (key 2264905), seed long-1, four years, Speed ran `npm run speed:year` at the merge commit of #8444 (`bdb8e5ea19`) and at its parent (`573d7dc051`), one process at a time, each in its own sparse copy, and compared the two records proofs with `compareProofs`. They differ in exactly four of 590 tables, and every difference is a deletion: campaigns gifts 12,211 rows before and 476 after, endorsements 4,495 and 27, polls 1,141 and 0, stepped-up readings 881 and 0. Records kept at the end of year four fell from 603,083 to 584,858, the sum of those four losses. All four years stayed under 120 seconds on both commits (year four 90.1 before, 89.4 after; 2,652 MB before, 2,623 MB after); these are the November commits run with today's installed packages, not today's main. Speed's limits: (1) the player-filed half ("a contest the player filed in keeping all of its rows") is shown only by the planted-rows test (the race-close rows test, 1 of 1 passes at Soda Springs, Idaho, replay seed 3e3767b936fbabd0), which plants rows for two contests and is an edge proof, not a played world; (2) the doors-fold test the Done when names (`tests/src/core2/campaign-doors-fold.test.ts`, 2 of 2 pass on main at `1b00239257`, run seed 948eaf9ccc807839, which names the places) never reads gifts, endorsements, polls or stepped-up readings, and in it, at North Mankato, Minnesota (seed 948eaf9ccc807839:player), when the player's governor race closed its 568 pledges stayed but its own 10,812 door rows went, and the test's last check is that they are zero; (3) Speed did not read whether the long-1 player was in a race, so the proof run neither shows nor contradicts a played contest keeping its four tables; (4) the proof sees only the tables of engines that have not declared their whole state saveable, and the campaigns engine is on that list. Whether the player's door rows going is the Done when failing or the Done when worded loosely is the CTO's question (row 89). Reader recorded this and ran no `seen`.
