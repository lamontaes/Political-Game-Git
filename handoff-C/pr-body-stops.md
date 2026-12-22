The brief asked for the game to stop doing an officeholder's job behind the player's back. This is the second part: the stops.

Checks (changed files): @@CHECKS@@

**Lines outside my own files, all small:**
- `src/bench/budget.ts`: an executive's budget is matched to the government's own id, not to text inside it. A line set back to zero is left alone.
- `src/bench/player.ts`: the first day of a life can stop for a duty, like any other day, and a duty that fell through never holds the player at an empty stop.
- `src/core2/modules/constituent-cases.ts`: a resident's case ends if they die before it is answered.
- `src/core2/modules/justice.ts`: a reader that says whose sentence a custody record is.
- `src/core2/life.ts`: `perform` is exported.
- `src/bench/play.mjs`, `play.css`, `play.html`: the "Your office" note, the duty panel fitting what is in it, and the Budgets screen when the budget is yours.
- `tests/guards/families.json`: one new file listed. The wording record goes from 608 to 607.

**What changed for the player.**

Before: the game held your town hall, gave your yearly address, filled your jobs and wrote your budget, then told you afterward or not at all.

After:
- When a duty of your office comes up, the day stops once your own shift is over and asks. You do it, or let it pass. Examples: "Town hall in Craig | Hold the town hall | Let it pass", "Yearly address to Craig | Give the address | Let it pass".
- A budget stop opens the Budgets screen on your own budget. You set each line, then send it or leave it to your staff.
- What you let pass, or switch off, is left to your character. A line tells you what came of it: "Town hall held, 40 came · Decided for me", or which day it comes round again.
- "Stop me for" on Your office has one switch for each kind of duty, all in view at once. Budgets, addresses, jobs, orders, clemency, town halls, office hours and your own hearings start on. Staff meetings, talks with colleagues, interviews, ribbon cuttings, committee days and caucuses start off. A shift never stops you.
- Each committee card names its committee, and nine of them fit one panel. Naming the bill a hearing is on comes in a small change of its own.
- A town's or a county's duties belong only to someone who holds an office there. A governor or the President no longer runs their home town's.

**Done when.**

| Asked for | Evidence |
| --- | --- |
| A duty stops the player, after any shift, and is theirs when they do it | `office-duty-stops.test.ts`: Garibaldi, Oregon (draw 0d7fbdd2f2144c5b) and Central City, Kentucky (draw 1c41d96992d53db7) |
| Let pass, switched off or pressed past, the character decides and the player is told in one line | the same file |
| A state office's duty is never taken up by the character first | the same file, governor and legislator. On the old code it fails for both (Chassell, Michigan) |
| The budget is a stop, on by default, and opens the Budgets screen | `bill-budget-stop.test.ts`; `bill-budget.browser.mjs`: Governor Cynthia Meyer, Devils Lake, North Dakota, seed 1e014f81-c1e6-4aee-8f22-e98c845a0347, was stopped, sent the budget, and nothing was left waiting |
| Each kind has its own switch | `office-switches-by-seat`, `office-stop-switch`, `office-stop-calendar`, `office-desk-switch` |
| Played through the page | Mayor of Craig, Alaska, seed ca4f68e3-4b23-46dc-beb0-a23d33ca6d89, January 20 to February 2, 2025. Councilmember Amanda Mercado, Washington, D.C., seed b1129476-3b7e-4f8c-8f29-516652450c74: nine hearings on January 22, 2025, each named, all nine in view |

**Found and fixed while proving it.**
- A bill filed on the first day of a new life could bring a talk the next day that no calendar had shown. Bridgeport, Pennsylvania, draw c0db616a60a3fa3b: red on main, green here.
- `projects.test.ts` has been red since #11786, because it built its own copy of the office's readers. It now looks for the ribbon cutting in the day's plan, not in what the stop offers.
- `office-screen.test.ts` was red on main: it read a file the screen had moved out of.

**How a second session checks it in the game.** New game, Advanced, choose who to play, search "Mayor", Play as. Advance a day at a time. The first duty stops you within a few days. Then open Politics, Your office, and turn a switch off.

**Break-it check.**
- State office duties taken up by the character first: with the old line back, the governor and legislator cases fail in Chassell, Michigan.
- The duty no calendar had shown: fails on main in Bridgeport, Pennsylvania.
- A clemency request whose petitioner has gone held the day for good: `office-duty-fallen.test.ts` failed before the fix in Salton Sea Beach, California (draw 774d0d227c50ad1e) and passes after it.

**Checks that lost lines.** `budget-editor` (10 to 8) and `office-day-budget-season` (50 to 49) tested the budget block on Your office. That block is gone, so they now test the same edits on the Budgets screen.

**The word count.** The guard on new wording counts phrases of two words or more, and this adds buttons and switches. It stays under its old number with the baseline untouched for three reasons. Button words are stored once however many duties share them. Eleven unread strings are gone. Six switch names are now one word, which the guard does not count.

**Removed.** The old order panel's own wording, `petitionerOf`, the budget block on Your office that the Budgets screen replaces, and 11 screen strings nothing read.

**Not done.**
- The "Cases" switch stops you only when a resident has a case open. With nobody waiting, office hours are still run for you and the line says "Decided for me".
- Naming the bill on a hearing card, with its own drawn-place test.
- Choosing the topic of an address or your answers at a town hall. That is the next part.
- A party whip's question to a member of Congress before a vote has no panel, so it still never reaches you. Registered as unfinished.
- An open town job can be filled or left open, but you cannot yet say who gets it. Registered as unfinished.
- The executive's portrait is no longer on their own Budgets page.
- No governor's duty other than the budget was seen on the page itself; the tests cover those.

**Red on clean main too, with the same place and seed.**
- `office-day-budget-vote.test.ts`: Grandview, Oklahoma, seed 80ea7a2f8a3a22473502acd7fa4162c4b06c0db09b05fdefa59390a6f203b46a. Bills filed on January 21, 2025 are voted that day, where the test expects February 4. It was already red before #11786.
- `emergency-briefing.test.ts`: Pumpkin Center, California, seed 4a79c7b5fcd845fd07cbd401b09c516f, "no way to leave it undecided".
- `office-day-budget-season.test.ts`: Kagman, Northern Mariana Islands, seed 6cfe0d73eabdd8b68708aeafc0e659e4b9a49cc1d69869182b43379bf25a6c0a, the council's speaker is not in the list of people.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_011uWUjXDUonyZCJu11874nB
