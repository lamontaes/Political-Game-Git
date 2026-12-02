# Dec 1 wave: the live queue for the Ultra sessions

The owner, Dec 2: "I don't want to keep sending goal after goal after goal." So each Ultra session holds one standing goal: work its section of this file. New work goes here, never into a new goal. Only the CTO edits this file.

**How it works:**

- At every wake, fetch main and read your section.
- Take your first unfinished item and build it to its Done when.
- Work each item on its own branch, named `<role>/<item>` (for example `elections/e1`).
- **Use the advisor liberally** (owner, Nov 26 and Dec 2): before every change, every design choice, every post that claims something, and before you say an item is up.
- **An item is finished for you the moment you post one of these on #10703.** You don't wait for the CTO's mark:
  - "<session>: <item> up as #N", with its PR marked ready and the proof in its body;
  - "<session>: <item> posted", for an item whose Done when is a post;
  - "<session>: <item> can't build", with why, the file and the line.
- Then take the next item.
- **Your goal holds when every item in your section is finished.** Post "<session>: queue empty" once and end your turn. Your wake brings you back when the CTO adds items.
- The CTO marks items `up #N` and `done` at check-ins. "CTO's to fold" lines are the CTO's, never yours to wait on.
- Merging is the CTO's job, never part of a Done when. When the CTO asks on #10703, fix your own open PRs: merge main in, or fix a red check that's yours.

GitHub Actions has been in an outage since about 11:58 a.m. ET, Dec 2. Don't push only to kick CI.

## Elections

- **E1. A win's news names the count and the other side.** Story Night's road read (#10703, 17:50 UTC): a win's story plays only the bare fallback, "Ella Sharpe takes Council member." The winner record the press desk reads has no `contested`, `atLarge`, `seat` or `winners` fact, so none of the 32 election-result pieces in the news bank can play. A one-vote win (121 to 120 in Demopolis, AL, five of six seats) reads like a landslide, and the returns line names only the top finisher before "You take it."
  - Add the facts where the result is recorded (the one history), not in the press desk.
  - **Done when:** a played win at a drawn seed (`npm run words:composed -- --road`) prints a story with the count and the other side; a race with several seats names its winners; a test fails on main and passes on your branch.
- CTO's to fold: #11307 (primary pairs), when Actions is back.

## Reader

- **R1. The President's addresses on the calendar.** The owner, Dec 2: "I thought it was a presidential address, not a State of the Union... What is the timeline here?" In the Story lead's export (`docs/story/playable/scenes.json` on `story-lead/playable-export`):
  - Cherokee Ridge's first address to Congress plays May 16, 2025.
  - Tumalo has none in 2025, but has a "Fellow citizens" address on Jan. 9, 2026 and a State of the Union on March 2, 2026.
  - The calendar is `src/core2/office-day-federal-calendar.ts` (`jointAddress`) and `src/core2/office-day-federal-president.ts`.
  - Trace each address to the calendar day or the day the road reached it. Fix it at the source: one inaugural (Jan. 20), one first-year address to Congress in its real week, then one State of the Union a year. Anything else needs its own occasion from the world (an address after a disaster). The address record carries its occasion.
  - **Done when:** a table of every President's address by date and occasion, at road-1, road-2, road-3 and both saves, matches that rule; a test fails on main and passes on your branch.
- **R2. The morning-after paper carries the result** (his stop S52; the CTO's answer to your 15:40 CTO?: it's a gap, not by design).
  - The result runs in the paper's first issue after the count, on the paper's own schedule. For a daily, that's the morning after.
  - **Done when:** in Renee's save, advanced past the count, News shows the result in the paper's first issue after it. If her paper is a daily, that's Nov. 5.
- **R3. Governors' and mayors' addresses get news stories.** Story Speeches (#10703, 17:16 UTC): the press desk has no story kind for either, so their stories don't exist. Add them the way #11314 tells the President's address, through the outline planner, with the bank's own composition as the fallback.
  - **Done when:** a played life's News carries a story the day after the governor's and the mayor's address, naming what was said; a test fails on main.

## Congress

- `done` **C1. Close the hearing count by the law rows.** Trace the majority's short agenda (you found two questions where it wants the law changed) to the law rows in force at each of the five seeds. Build nothing unless the trace finds an engine fault.
  - **Done when:** the table is posted on #10703 ("Congress: C1 posted").
- **C2. Other members' bills carry co-sponsors** (stopgap `SG-LEGISLATURE-cosponsors-player-bills`). Members sign on to the bills they agree with, by the one rule every member uses, so the chair's names-on-the-bill term reads something. Remove the stopgap row.
  - **Done when:** at three drawn seeds, members' bills carry co-sponsors; the committee rows show the term nonzero where co-sponsors exist; a test fails on main; post before and after on hearings and acts.
- CTO's to fold: #11315 (count script), when Actions is back.

## Screens

- **S1. Main's look check, red in about one drawn world in three.** Loop `ui-look` in drawn worlds until `politics > Government · div.members-pager.pager scrolls` and `politics > Bills · div.mx3col scrolls` reproduce, then fix both. Both are yours, from the pager and tab work.
  - **Done when:** 20 drawn worlds in a row pass `ui-look`, listed with their seeds.
- **S2. The Journal pop-up on the home screen** (stop 6, from Reader): it still shows January's text on Nov. 5 and Nov. 12. Replay: the Marietta life, advanced to Nov. 5 and then Nov. 12.
  - **Done when:** the pop-up shows the newest Journal page on both days.
- `done` CTO's to fold: #11294 and #11290, merged 1:45 p.m. ET.

## Speed

- `can't build (18:33 UTC: every cut changed winners)` **SP1. The focus circle in campaign work, reading 1** (CTO, 12:00 p.m. ET). State and federal races the player isn't in run on their calendar and results; the town and county stay at full detail. Measure first in a scratch tree, as you planned: winners, counts and turnout against base, then the year times. Post the measurement and who reads each campaign table before you build.
  - **Done when:** year 4 at seed 79cd2d683232789e is under the bar, and the calibration checks hold (the re-election totals and their paired ablation, from the governing-measurement skill).
- `done #11309` **SP2. #11309** conflicts with main after #11308.
  - **Done when:** main is merged into #11309 and you've posted "Speed: SP2 up as #11309".
- **SP3. The scaled turn** (your 18:33 finding: cutting turns changed every state and federal winner and some town races). Keep every turn for the races outside the circle, but run them at a lower cadence and weight each turn's effect by the days it stands for. That's the one engine doing less often what it already does, not a new system. Elections' queue is empty, so the change in `src/core2/modules/campaigns.ts` (`campaignWork`, the cadence lines) is yours; post "Speed: for Elections" with the diff before you build.
  - **Done when:** at seed 79cd2d683232789e and two drawn seeds, the calibration checks hold (the re-election totals and their paired ablation, from the governing-measurement skill), the town and county races are unchanged, and the year-4 time is posted against base. If it doesn't reach the bar, post "can't build" with the numbers.
