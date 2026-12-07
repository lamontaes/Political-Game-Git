---
id: elections-night-returns-step-compares-the-top-two-at-several-seats
title: "At a race for several seats the returns step reads the top two names, 'Timothy Barrett leads, 60 to 58' in a five-seat race (Tuscaloosa, Alabama)"
area: elections
kind: bug
priority: 2
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: elections
model: sonnet
effort: medium
root: none
source: Reader, R28, Dec 4 (Speed's SP27, #10703 01:06 UTC; deputy R28 line)
---

**What.** On a night at a race for several seats, each place's returns step says who leads by comparing the top two names, as if one seat were up. At Tuscaloosa, Alabama, a five-seat race, the step printed "The rest of the town reports: Timothy Barrett leads, 60 to 58", and a two-vote lead means nothing when five win. All three of Speed's readers failed it at all five pages it printed. Seen: the returns lines on a several-seat night at Tuscaloosa.

**Cause.** Found in code: src/bench/election-night.ts (lines 305 to 327) sorts each place's votes, takes `[first, second]` and words the step from `leader`, `lead` and `trail`, with `tied` when they match. Nothing there reads the race's seat count, although the end of the same function reads it from the winners list (line 357). So a place's step is about the two candidates at the top, whatever the number of seats. Its wording is Story's and its facts the engine's, so both are named here.

**Fix.** Give the step the facts a several-seat race turns on: the seat count, and how that place's votes stand at the cutoff, meaning the last candidate in the seats and the first one out. Where the race has several seats, word the step from those and shut the top-two lines off, as the call already reads `seats`, `winners` and `several` for a race of several seats (election-night.ts, lines 357 to 375). The lines are Story's to write: the builder lists the facts and the lines it needs and does not write them. A one-seat race reads as before.

**Time box.** 4 hours for one Sonnet session at medium for the engine facts; Story's lines follow in their own pass.

**Rules.** One engine per mechanic: the step stays in the one night builder. No dice: the cutoff comes from the place's own counted votes. No hand-written player text in code: the words come from the English engine's bank. One rule, all 56 places: draw places and name those passed over.

**Done when.** A test in a drawn place with a race of at least three seats (named with its seed) builds the night and shows the step's facts carry the seat count and the cutoff pair, and that a one-seat race's step is unchanged. In a played world at that place, each place's returns step names how the seats stand, not the top two. A second session plays a several-seat night in the running game in a place nobody chose and reads each returns line.

**Waits on.** Story's lines for the new facts, which the builder lists.

**Files.** src/bench/election-night.ts, src/director/election-day.ts

**Notes.** Filed by Reader, R28, Dec 4. Related: elections-night-returns-steps-add-up, which is about the steps' sums and not about who they compare, and play-election-night-counts-three-seats-as-one-race, which is about three separate contests on one screen. Neither covers this step. Speed's readers gave a second reason, that "the rest of the town" comes with no earlier place; it is not traced here.
