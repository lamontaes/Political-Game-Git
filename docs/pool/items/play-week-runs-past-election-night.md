---
id: play-week-runs-past-election-night
title: "A player who loses never sees election night: Week runs past the returns, and a neighbor tells the result days later"
area: play
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: claude/p1-week-stops-for-election-night
pr: #9027
after:
blocked-on:
lead: play-first
model: sonnet
effort: medium
root: none
source: Playtester P1, Nov 13
claimed-at: 2026-11-13
merged-at: 2026-11-15T22:27:12.034Z
---

**What.** Bryant, South Dakota (bench seed c23677ce-6e29-4a2c-b6f2-210084c22c56, main 5e68cde1): the player filed for the Bryant Common Council, campaigned, and on April 1, 2025 went canvassing and voted. The next thing on screen was April 3: "Luna Gonzales knows you were on the ballot in the council member race. They have the result, and they came to tell you." / "You won't like this. Jamie Rice won the council member race." No returns were ever shown. Henlopen Acres, Delaware (bench seed 4e72516e-1566-405f-b6f6-76c7fe9af3c1) did the same for the April 7, 2026 council race: the next stop was April 9, and a neighbor told the result on April 10. In Curtisville, Pennsylvania the returns showed only because a scene stopped the clock the morning after. Seen: election night's returns and the call, the night of the player's own race.

**Cause.** Found in code: src/bench/election-night.ts `electionNight` offers the returns only on the night of the count and the day after (`addDays(race.date, 1) < core.date` returns null), and the page asks for them (`/api/election-night`) only when an advance stops (src/bench/play.mjs `refresh`). src/bench/player.ts `advance` stops for the polls and for a candidate's morning, but not for the night of the count. So a Week pressed on election day runs on to its next stop, often two or more days later, and the returns are never offered.

**Fix.** In `advance`, at each midnight, stop once when the day just lived (or the one before it, if the count came in by that midnight) was election day for the character: they were at the polls or had a candidate's morning, and that night's returns (`electionNight`) are for that day. The page's refresh then shows the returns as it does now. tests/src/bench/election-day.test.ts presses Week on election day and requires the clock to stop by the night after the count.

**Time box.** 2 hours for one Sonnet session.

**Rules.** One rule, all 56 places: the stop reads the character's own polling visit and the count, with no place named. The returns are a view of the count record; nothing new is kept.

**Done when.** A second session, on main, plays a new life in a drawn place with a race the player can enter, files, and on election day presses Week after voting. The clock stops that night and the returns show the count and the call. The session takes a screenshot of the returns, whether the player won or lost, and tests/src/bench/election-day.test.ts passes.

**Waits on.** Nothing.

**Files.** src/bench/player.ts, src/bench/election-night.ts, tests/src/bench/election-day.test.ts

**Notes.** Reader, R31, Dec 5, from the deputy's 04:15 UTC line. `tests/src/bench/election-day.test.ts:226` fails on main at Howard City, Michigan (GOLDEN_PATH_SEED bc874c7b927c6dab, draw 0), and Story A saw it at Montezuma, Iowa (not replayed). Replayed at Howard City: the game holds. The test presses a Day at line 214 from an election-morning clock of 07:00, because `leavePolls` now settles the clock to the morning (`settleMorning`, `src/bench/player.ts:478`, #11189, Dec 1). That Day runs a full day on and spends election night's one break at midnight into Nov. 5, so the Week at line 221 starts after the night and its first stop is the 08:00 director moment for the player's own result, which the loop at lines 222-223 resumes, ending at Nov. 12. With the Day removed, the Week from the morning stops at midnight into Nov. 5 and the test passes; with `settleMorning` turned off, the original sequence passes. So the fix is an edit to the test (drop the Day and its loop), the CTO's (row 5), and `src/bench/player.ts` needs no change. Posted on #10703 as R31. Second replay by Screens, S19, Dec 5 (#10703, 05:39 UTC, comment 7432788832, main f29cfbf42e): at Montezuma, IA (1953490, seed 7b39cef3ef397b53:0, race `contest:seat:gus2025:184219:council:0:2025-11-04`) Howard City's cause is the whole of it, and Screens found no second cause. The Day at line 214 ends at Nov. 5, 00:00 on the election-night break (`src/bench/player.ts:340-356`), so the Week resumes one stop, the director's 08:00 `election-result` moment (reason `p13-story-director:interrupting-moment`), and runs to Nov. 12; with the Day removed the same test passes at Montezuma. Screens read the `settleMorning` link from the code and did not replay it there (Reader replayed it at Howard City). Screens did not print the stop's packet beyond its first module and give no impact figure. What failed in the Nov. 28 ledger, before #11189 merged, is still open.
