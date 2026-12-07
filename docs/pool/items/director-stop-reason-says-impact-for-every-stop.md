---
id: director-stop-reason-says-impact-for-every-stop
title: "A director stop's own reason says the moment's impact is over the interrupt line, even when a different rule stopped the day (Montezuma, Iowa)"
area: director
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: Screens, S20, Dec 5 (#10703, comment 7433695374; deputy R35, row 82); filed by Reader
checked:
---

**What.** When the director stops the player's clock for a moment, the stop's own record carries a source line that says why, and that line always says the moment's impact is at or over the interrupt line. At Montezuma, Iowa (7b39cef3ef397b53:0) the stop on Nov. 5, 08:00 for the player's own election result had impact 0.28, under the 0.5 line, so the line is false there, and it is false for any stop that the player's own record, the household, a tie, the stops-the-day flag or a scene met on the spot caused while the impact stayed under the line. The game keeps a second, correct account of the same stop on its schedule row, so a reader who opens both is told two causes.
Seen: Screens' replay at Montezuma, Iowa, printed the stop's reason from the packet as "impact 0.28 at or over the interrupt line 0.5", beside a schedule row whose `stopsBecause` read "own-record".

**Cause.** Found in code: `registerInterrupts` in `src/director/ledger.ts` (line 1997) registers every interrupting moment with one source line, the template at line 2049 ("impact ... at or over the interrupt line ..."), and the stop's citation row `interruptStop` in `src/director/data/director.json` (line 1106) says the same for every stop. Entries reach it from three pushes (`ledger.ts` lines 1583, 1877 and 1882), and five of the six rules that set `entry.interrupt` are not impact: household, own-record, tie and stops-day in `src/director/board.ts` (lines 513 to 524) and met-here (line 879). The right reason is already on the entry as `stopsBecause`, which `src/bench/dev-why.ts` words from its own label list (`STOPS_BECAUSE`, line 1003); `src/director` imports nothing from `src/bench`. Which of the three pushes carried the Montezuma stop was not determined. `src/director/scheduling.ts` line 313 is a doc comment on `ScheduleEntry.interrupt`, not the rule. The `stopsBecause` field is on main, although `director-own-record-at-a-venue-stops-the-day` still reads in-pr.

**Fix.** Reader's proposal, not run. Move the one list of rule labels into director data (`src/director/data/director.json`, typed in `src/director/types.ts`) and have `src/bench/dev-why.ts` read it from there, so there is one list and the director may use it. In `registerInterrupts`, build the source line from the entry's own `stopsBecause`: name the impact line only where "impact" is among the rules, and otherwise name the rule that stopped the day in those labels. Replace the single `interruptStop.citation` with the sourced citation for the impact rule and one line per other rule, so no stop carries a citation about a rule that did not stop it. The waiting-scene item (`director-a-waiting-scene-is-never-played`, open) would reuse this registration, so it takes the fixed line. The player sees it in the stop's own source line, which dev mode's record view prints for any record that carries one; neither Screens nor Reader opened that view for this stop, so the second session's check reads it there.

**Time box.** 2 hours for one Sonnet session at medium.

**Rules.** An effect is a read, not a record: the stop's reason is read from the rule that stopped the day, not written beside it. Replace, never layer: the one impact-only template and its citation are replaced, not kept beside the new lines.

**Done when.** In a drawn place where the player's own result stops the day with an impact under the interrupt line (Montezuma, Iowa, seed 7b39cef3ef397b53:0, is one), the stop's source line names the own-record rule and does not say the impact is at or over the line, while a stop whose rules include impact still names the line. A test draws places in a played world until it finds a stop whose `stopsBecause` has no impact and one whose has, names the places it passed over, and pins the source line of each by record id. A second session opens that stop's record in dev mode in a place nobody chose and reads the reason beside its staging row.

**Waits on.** Nothing.

**Files.** src/director/ledger.ts, src/director/data/director.json, src/director/types.ts, src/bench/dev-why.ts

**Notes.** Filed by Reader, R35, Dec 5, from Screens' S20 (#10703, comment 7433695374) and the deputy's brief (row 82); Reader read each line in the code and did not replay the stop. Evidence from Screens' replay on main 9dbae659b77 (the test sequence of `tests/src/bench/election-day.test.ts`, logging added in a scratch copy): place Montezuma, Iowa (1953490), seed 7b39cef3ef397b53:0, race `contest:seat:gus2025:184219:council:0:2025-11-04`; pause `player:person_88198674d33ca6b2:10`, the packet's only module (`p13-story-director:interrupting-moment`); moment `person_88198674d33ca6b2:2025-11-04:election-result:contest:seat:gus2025:184219:council:0:2025-11-04`, impact 0.28; the interrupt line `directorInterruptImpact` is 0.5 (`src/director/data/director.json` lines 23 and 24); its schedule entry has `stopsBecause` of own-record, set from `ownNews` (`src/director/board.ts` lines 447 to 450) because `cause:event:election-result` is an own-record scene (`src/director/data/situation-types.json` line 153). The same stop holds S19's Notes line on `play-week-runs-past-election-night`. Twin search of `docs/pool/items` for "interrupt line", "registerInterrupts", "stopsBecause", "directorInterruptImpact" and "interrupting-moment" found eight items and no twin: `director-own-record-at-a-venue-stops-the-day` (in-pr) records which rule stopped the day on the schedule row and shows it in the Trace of the moment, the correct side of this bug, and does not touch the stop record's source line; `director-a-waiting-scene-is-never-played`, `director-no-stop-for-a-scene-with-no-bank` and `play-clock-refuses-to-cross-a-stop-nothing-shows` use `registerInterrupts` for other faults; `scene-reporter-call-after-a-vote-never-plays`, `director-friend-ask-test-needs-a-friend-in-a-party` and `director-stopgap-parameters` only name it or the line's value; `play-week-runs-past-election-night` names the stop as S19's evidence.
