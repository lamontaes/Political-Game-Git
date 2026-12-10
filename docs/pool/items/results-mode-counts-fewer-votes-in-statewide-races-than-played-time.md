---
id: results-mode-counts-fewer-votes-in-statewide-races-than-played-time
title: "Skipped time counts about 12 percent fewer votes in the statewide races than the same years played (Ririe, Idaho: governor 2026, 236,629 against 269,097)"
area: elections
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
model: opus
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** After the dev Skip, a statewide race counts fewer votes than the same race played day by day. In Elections' E39 pair at Ririe, Idaho (1667960, seed aa11bb22cc33dd44, 680 days, results mode against day by day, main cced0f544c), the 2026 governor's race counts 236,629 votes for candidates at 72.5 percent in results mode and 269,097 at 71.4 percent day by day, which is about 12 percent fewer in the statewide races; a 2025 council race counts 198 votes with winners at 26.3 and 47.5 percent in results mode, against 211 with 21.3 and 57.3 percent day by day. Nobody traced the gap, and Elections did not say which mode's electorate is right. Seen: the race card of a skipped year's statewide race counting the same votes as the same race played day by day.

**Cause.** Measured: Elections' E39 (Dec 5, comment 7435836767) ran the same Ririe world seed twice for 680 days, once in results mode (67 seconds) and once day by day (148 seconds), both holding 25 races. The 2026 governor's race counts 236,629 votes for candidates in results mode and 269,097 day by day; a 2025 council race counts 198 and 211. These are counts of votes for candidates, not a turnout figure, and the engine's turnout is not in what the test prints. Results mode plays no campaign days, so the gap may come from who is on the electorate list, from turnout without campaign days, or from the candidate list (results-mode-files-fewer-candidates-than-played-time); nothing was read to say which. Elections says whether the electorate should match between modes is another session's call.

**Fix.** Trace first, and say what the trace found in the PR: compare the voter lists, the turnout and the candidate lists the two modes give one race (the same world seed, one race, both modes) and name the first step where they differ. If the electorate differs, a skipped race reads the same electorate rule as a played one; if the difference is the campaign days a skipped race does not play, say so and bring the CTO the question whether a skipped race should count what a played one does. Do not scale the count by a rate.

**Time box.** 4 hours

**Rules.** No dice: the votes a race counts come from who is eligible and what they decide, never a rate. One engine per mechanic: the skipped path reads the electorate the played path reads.

**Done when.** A second session runs 680 days in results mode and day by day in a drawn place it names with its seed, and again at Ririe, Idaho (seed aa11bb22cc33dd44), and the PR names the first step where the two modes' voters, turnout or candidates for one statewide race differ, with the CTO's line on whether a skipped race should count the same votes.

**Waits on.** Nothing.

**Files.** src/core2/modules/voting.ts,src/core2/modules/elections.ts,tests/src/core2/results-mode-elections.test.ts

**Notes.** Filed by Reader, R38, Dec 5, from Elections' E39 (comment 7435836767). Twin search of docs/pool/items for "fewer votes", "votes counted", "votes for candidates", "electorate" and "turnout", then narrowed to the items on results mode, skipped time and the fast clock (15 files, each also read for "votes" and "turnout"): only core-fast-clock-part-4 (its Done when asks for turnout and share beside the day-by-day world) and results-mode-files-fewer-candidates-than-played-time (candidates) touch them, and neither names a vote-count gap. This item is the untraced gap Elections found; it is evidence for neither.
