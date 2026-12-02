# Dec 1 wave: the live queue for the Ultra sessions

The owner, Dec 2: "I don't want to keep sending goal after goal after goal." So each Ultra session holds one standing goal: work its section of this file. New work goes here, never into a new goal. Only the CTO edits this file.

**How it works:**

- At every wake, fetch main and read your section.
- Take the first item that isn't marked up or done.
- Build it to its Done when. Open the PR marked ready, with the proof in its body.
- Post "<session>: <item> up as #N" on #10703, then take the next item.
- The CTO marks the item `up #N`, and `done` once it merges.
- Merging is the CTO's job. It's never part of an item's Done when.
- When your section has nothing open, post "<session>: queue empty" once and end your turn. Your wake brings you back when the CTO adds items.
- If an item can't be built, post why with the file and line, and take the next one.

GitHub Actions has been in an outage since about 11:58 a.m. ET, Dec 2. Don't push only to kick CI.

## Elections

- **E1. A win's news names the count and the other side.** Story Night's road read (#10703, 17:50 UTC): a win's story plays only the bare fallback, "Ella Sharpe takes Council member." The winner record the press desk reads has no `contested`, `atLarge`, `seat` or `winners` fact, so none of the 32 election-result pieces in the news bank can play. A one-vote win (121 to 120 in Demopolis, AL, five of six seats) reads like a landslide, and the returns line names only the top finisher before "You take it."
  - Add the facts where the result is recorded (the one history), not in the press desk.
  - **Done when:** a played win at a drawn seed (`npm run words:composed -- --road`) prints a story with the count and the other side; a race with several seats names its winners; a test fails on main and passes on your branch.
- **E2. #11307 (primary pairs).** When Actions is back, fix any red that's yours and say so on #10703. The CTO folds it.

## Reader

- **R1. The President's addresses on the calendar.** The owner, Dec 2: "I thought it was a presidential address, not a State of the Union... What is the timeline here?" In the Story lead's export (`docs/story/playable/scenes.json` on `story-lead/playable-export`):
  - Cherokee Ridge's first address to Congress plays May 16, 2025.
  - Tumalo has none in 2025, but has a "Fellow citizens" address on Jan. 9, 2026 and a State of the Union on March 2, 2026.
  - The calendar is `src/core2/office-day-federal-calendar.ts` (`jointAddress`) and `src/core2/office-day-federal-president.ts`.
  - Trace each address to the calendar day or the day the road reached it. Fix it at the source: one inaugural (Jan. 20), one first-year address to Congress in its real week, then one State of the Union a year. Anything else needs its own occasion from the world (an address after a disaster). The address record carries its occasion.
  - **Done when:** a table of every President's address by date and occasion, at road-1, road-2, road-3 and both saves, matches that rule; a test fails on main and passes on your branch.
- **R2. The morning-after paper carries the result** (his stop S52; the CTO's answer to your 15:40 CTO?: it's a gap, not by design).
  - A daily runs the result the morning after the election. A weekly runs it in its next issue, and its site has it the morning after.
  - **Done when:** in Renee's save, advanced to Nov. 5, 7 a.m., News shows the result story dated Nov. 5.
- **R3. Governors' and mayors' addresses get news stories.** Story Speeches (#10703, 17:16 UTC): the press desk has no story kind for either, so their stories don't exist. Add them the way #11314 tells the President's address, through the outline planner, with the bank's own composition as the fallback.
  - **Done when:** a played life's News carries a story the day after the governor's and the mayor's address, naming what was said; a test fails on main.

## Congress

- **C1. Close the hearing count by the law rows.** Trace the majority's short agenda (you found two questions where it wants the law changed) to the law rows in force at each of the five seeds. Post the table. Build nothing unless the trace finds an engine fault.
- **C2. Other members' bills carry co-sponsors** (stopgap `SG-LEGISLATURE-cosponsors-player-bills`). Members sign on to the bills they agree with, by the one rule every member uses, so the chair's names-on-the-bill term reads something. Remove the stopgap row.
  - **Done when:** at three drawn seeds, members' bills carry co-sponsors; the committee rows show the term nonzero where co-sponsors exist; a test fails on main; post before and after on hearings and acts.
- **C3. #11315** (count script). The CTO folds it when Actions is back.

## Screens

- **S1. Main's look check, red in about one drawn world in three.** Loop `ui-look` in drawn worlds until `politics > Government · div.members-pager.pager scrolls` and `politics > Bills · div.mx3col scrolls` reproduce, then fix both. Both are yours, from the pager and tab work.
  - **Done when:** 20 drawn worlds in a row pass `ui-look`, listed with their seeds.
- **S2. The Journal pop-up on the home screen** (stop 6, from Reader): it still shows January's text on Nov. 5 and Nov. 12. Replay: the Marietta life, advanced to Nov. 5 and then Nov. 12.
  - **Done when:** the pop-up shows the newest Journal page on both days.
- **S3. #11294** waits on Story Campaign's #11290. The CTO brought #11290 up to main, so it's ready to run when Actions is back.

## Speed

- **SP1. The focus circle in campaign work, reading 1** (CTO, 12:00 p.m. ET). State and federal races the player isn't in run on their calendar and results; the town and county stay at full detail. Measure first in a scratch tree, as you planned: winners, counts and turnout against base, then the year times. Post the measurement and who reads each campaign table before you build.
  - **Done when:** year 4 at seed 79cd2d683232789e is under the bar, and the calibration checks hold (the re-election totals and their paired ablation, from the governing-measurement skill).
- **SP2. #11309** conflicts with main after #11308. Merge main in. The CTO folds it.
