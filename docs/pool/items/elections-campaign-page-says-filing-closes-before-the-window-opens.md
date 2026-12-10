---
id: elections-campaign-page-says-filing-closes-before-the-window-opens
title: "The campaign page says filing closes on a date before the filing window has opened, and that nobody else has filed (La Plata, Maryland)"
area: elections
kind: bug
priority: 3
size: S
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
source: Reader, R30, Dec 5 (Elections' E30 play of three lives, #10703 comment 7430067391; deputy's R30 line)
---

**What.** Played by Elections' E30 at La Plata, Maryland (2445750, world seed 5451adbe8e6dea9ce0c07a0c46f066e4d84fbd8a990bd45a0766b410a8372156), the life announces for the town council on January 20, 2025 and the campaign page right after says "Nobody else has filed for the La Plata Town Council, and filing closes August 10, 2026". The filing window for that race opens June 11, 2026, and a direct filing call at the time answers "Filing for this race hasn't opened yet", so nobody could have filed and the page reads the race as open. Seen: the campaign page's standing line the day after Announce, in that world.

**Cause.** Found in code: src/bench/campaign.ts adds `closes` to the race's facts whenever the deadline is still ahead (line 480), and the standing line then picks `opponents-none` on `race?.closes` (line 588), with no check that the window has opened. The line itself is data/english/parts/campaign-standing.json (near line 942), which is Story's. The window-open date is read where the filing bar reads it (`playerFilingBar`, src/core2/modules/elections.ts near line 1421); I did not read how the campaign page could reach it.

**Fix.** In src/bench/campaign.ts, give the race a not-yet-open state read from the same window record the filing bar reads, and where the window has not opened, leave `closes` off and pick a line that says when filing opens instead of who has filed. Leaving `closes` off alone would make the page pick `opponents-none-closed`, whose text is "Filing for {office} is over, and you're the only candidate", which is worse, so the code ships with a new not-yet-open piece. That line is Story's alone to write (lines under data/english/parts are Story's); the builder lists the line it needs and Story writes it. Nothing about the filing engine changes.

**Time box.** 2 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: the page reads the window record the filing engine keeps, no second date. Replace, never layer: the closes rule becomes the open-window rule. One rule, all 56 places: no named place in logic.

**Done when.** At La Plata, Maryland with the seed above (or another drawn place with a later filing window), the campaign page the day after Announce says when filing opens and has no closing date, and once the window opens it says filing closes and who has filed. A test builds a world with a race whose window has not opened and shows the facts carry no `closes`. A second session plays the announce in a place nobody chose and reads the page.

**Waits on.** Story's line for a race whose window has not opened. The code change lands with it, because the existing closed piece would say filing is over.

**Files.** src/bench/campaign.ts, data/english/parts/campaign-standing.json (Story's lines, listed not written)

**Notes.** Filed by Reader, R30, Dec 5, from Elections' stop 3. Searched the pool for "opponents-none", "filing closes" and "has not opened": elections-filing-window-opens (done) made the window; none covers the page's wording.
