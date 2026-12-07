---
id: elections-night-returns-steps-add-up
title: "Election night's returns steps add up to the final count"
area: elections
kind: bug
priority: 3
size: S
status: open
claimed-by:
pr:
blocked-on:
source: added with npm run pool -- add
after:
lead: elections
standard: 2
model: sonnet
effort: medium
root: rc10-screens-keep-own-facts
checked: sonnet 2026-12-05
---

**What.** Election night's returns steps do not add up to the final count. On main 705120be1b, New Game in Storrs, Connecticut (0973980, replay storrs-1), the player ran for Selectman and lost November 4, 2025. The steps read "The polls closed" with 0 votes each, then "The rest of the town is in. Avery Cooper leads there, 2 to 0." with 2 votes and 0 votes, then the call "Avery Cooper has won the race for Selectman" at 552 to 223. The middle step says the rest of the town is in with two votes counted, then the call adds 773 more, so the steps leave out ballots the call counts. Seen: the election night returns board, where each step's running totals should be part of the call's count.

**Cause.** Found in code: the night's steps are built only from the coarse place rows, and the town's own named and counted ballots are in no step; they arrive only at the call (Screens' trace, S18, below). `src/core2/modules/voting.ts:5088` hands `recordPlaces` (`:5519`; report and running totals at `:5536-5558`) only `wider.places`. The call's ballots and totals are named plus counted plus places (`voting.ts:5092`, `:5142-5151`). `racePlaces` (`voting.ts:4869-4879`) takes the town's own named and counted voters out of the home place's eligible count and keeps them in no row of their own. `src/bench/election-night.ts:298` reads only those reports and `:350` pushes each one's running totals, while `:365` and `:406-411` print the call from the whole result.

**Fix.** Reader's proposal, not run: give the town's own named and counted ballots a step of their own, read from the one tally the call reads, with the same rule for a named person and a counted group and no total kept by the screen. Record that step whether or not a wider place exists, since `voting.ts:5088` runs `recordPlaces` (`:5519`) only `if (wider)`, and at Storrs, Connecticut in the walk's world no place row or report was kept at all. The step before the call then ends on the call's totals, which is the Done-when line below. At a race that fills several seats a voter marks up to as many candidates as there are seats (`voting.ts:4037`), so the test compares ballots to ballots and not votes to ballots.

**Time box.** 4 hours for one sonnet session.

**Rules.** One engine per mechanic: the returns read the one tally (named people and counted groups by the same rule), place by place; a view never keeps its own count. One model, two tiers: a counted group votes with the same rule as a full person, times its count. No hand-written player text in code.

**Done when.** A second session replays New Game in Storrs, Connecticut at replay storrs-1 on main, runs for the first race, and on election night sees each returns step's totals be part of the final count and the last step before the call equal it. The same holds in two places drawn from all 56 (place and seed named). A test fails when a step's totals exceed or fall far short of the counted votes it says are in.

**Waits on.** Nothing.

**Files.** src/bench/election-night.ts, src/core2/modules/voting.ts

**Notes.** Reader, Dec 5, putting in the cause Screens posted as S18 on #10703 (comment 7432280809, lines from main a133a225c3); the cause is Screens' trace and I did not replay it. Fords Prairie, Washington (5324565), world seed 614d23ac41278e089a5c6c13ff134e9b6daf4d55dc845437c7334d57cbe46932 (sa15g-3), County Commissioner (District 1), Nov. 5, 2025, two candidates only, so a third candidate does not account for it: step 1 reads 2,596 and 1,264 (the race's only place row, 3,860 cast), the call reads 3,092 and 1,317 with 4,409 ballots counted, and the 549 missing ballots are the town's own (named 26 and 4, counted 470 and 49). Storrs, Connecticut (0973980, storrs-1) in the election walk's world: no place row and no returns report were kept, so the board goes from zeros straight to the call (783 ballots; 6 named, 777 counted). Seen, not traced: at Storrs the board sums to 1,864 votes against 783 ballots, since a voter at an at-large race marks up to the seats' count. Not replayed: the bench New Game at storrs-1 with a player who files. The Cause is Screens' trace with one line pointer spot-checked on main by Reader; the Fix is Reader's proposal and has not been run or checked by a second session. This replaces the Nov. 10 check, which pointed at the `town:<place>:rest` row (`voting.ts:4794`, `:4858`): that row holds only the town's people beyond the named and counted ones, so it is not where the missing ballots are. The What's guess that only the named voters are in the middle step is also wrong: the town's own named and counted ballots are in no step.
