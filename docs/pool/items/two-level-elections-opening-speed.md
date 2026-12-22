---
id: two-level-elections-opening-speed
title: "Opening a two-level world's offices takes 12 to 17 s a case; bring each two-level-elections case back to 10 s locally"
area: core
kind: bug
priority: 2
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: speed
model: opus
effort: high
root: none
source: CTO, Dec 10 5:46 PM ET on #10703 (step 3 of the two-level-elections ruling); filed by Duet, Dec 11
---

**What.** Each case of tests/src/core2/two-level-elections.test.ts builds a place, collapses it to two levels and opens laws, offices, elections, campaigns, parties and voting before it plays to Nov 4, 2026. On Nov 16 the cases took 9 to 10 s locally (tl-c 18 s). With the history from 1925 they take 12 to 17 s locally, and CI's runner about twice that: on main's Heavy run of Dec 9 (48373756175, main 17258ebcd0) New Mexico (tl-a) took 24.2 s and Kansas (tl-b) 31.3 s against 20 s limits, and #11613 adds about 9 s to New Mexico in CI (33.7 s). The owner ruled that heavy opening work goes behind the loading screen, so this is speed work, not a question.
Seen: the loading screen's wait before a new life opens in a two-level world.

**Cause.** Measured: `npx vitest run tests/src/core2/two-level-elections.test.ts` at main 7cf5e85a in a cloud session: 79 s for the four cases (New Mexico 11.3 s, Wyoming 11.0 s), against 9 to 10 s a case on Nov 16 (the comment above `CASES`). Which opening step grew was not traced; `openOffices` in src/core2/modules/offices.ts is where the CTO's ruling points, since it seats every office from the century's results.

**Fix.** Time each opening call (`openLaws`, `openOffices`, `openElections`, `openCampaigns`, `openParties`, `openVoting`) and `advanceCore` to Nov 4 at the four pinned places, find the step that grew since Nov 16, and cut its work (an index in place of a scan of the world or its history, or work moved to the day it is read) without changing any record it writes. Prove the cut changes nothing by comparing the contests' totals and winners before and after at all four seeds.

**Time box.** 4 hours, one Opus session at high.

**Rules.** Speed (owner, Oct 29): never scan the whole world or history every day. No limit in the test is raised by this item, and no case is dropped or pinned to a smaller place.

**Done when.** Each of the four cases runs in 10 s or less locally, one process at a time, with every contest's totals and winner unchanged at its seed. A second session runs the file on main and sees each case under 10 s, then plays a new life in a drawn place and sees the loading screen open it no slower than before.

**Waits on.** Nothing.

**Files.** tests/src/core2/two-level-elections.test.ts, src/core2/modules/offices.ts, src/core2/modules/voting.ts

**Notes.**
