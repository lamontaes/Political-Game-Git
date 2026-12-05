---
id: gov-government-page-last-time-date-is-not-an-election-day-homosassa-springs
title: "The Government page's "Last time" date for a commissioner's seat is September 22, 2024, which is no election day (Homosassa Springs, Florida)"
area: gov
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: offices
model: sonnet
effort: medium
root: none
source: Reader, R30, Dec 5 (Elections' E30 play of three lives, #10703 comment 7430067391; deputy's R30 line)
---

**What.** Played by Elections' E30 at Homosassa Springs, Florida (1232400, world seed 9063aaeab9e02bab06a4ecc0cb89a5e98d0ab7594898d74787feb91eafe3afdc), the Government page reads "Last time: September 22, 2024" for Commissioner (District 4), with Seth Horton at 57 percent. September 22, 2024 was a Sunday and no election was held on it, while La Plata and Pleasant Valley print November dates for their seats. The seat's next contest is contest:seat:gus2025:211663:board:3:2028-11-07, so its last one belongs in November 2024. Seen: the Government page at that place on the first day.

**Cause.** Found in code: `electionBehind` (src/core2/modules/offices.ts, lines 1919 to 1933) dates the election behind a sitting term from its start: the November general of the year before for a start in January to March, else the start date minus `localElectionLeadDays` (60 days, src/core2/data/offices/tenure.json near line 77). September 22 is exactly 60 days before November 21, so a term that starts on November 21, 2024 prints this date. I did not read this seat's term start, and I did not trace why the seat's cycle is not used. The opening's term dates are a related, separate defect (gov-opening-terms-end-before-the-start-date, in a pull request).

**Fix.** First print this seat's term start at Homosassa Springs with the seed above to confirm the 60-day reading; the cause above rests on it. Then date the election behind a sitting term from the seat's own cycle: the seat's contests fall on a cycle (the 2028-11-07 contest means a November general every four years), so the election behind the sitting term is the same cycle's day four years earlier, and use the start-minus-lead rule only for a seat that has no cycle on record. Read the seat's cycle from the contest records, not a second list.

**Time box.** 2 hours for one Sonnet session at medium.

**Rules.** One rule, all 56 places: the cycle is data on the seat. Wire to the world: the date the page shows and the date `pastTerms` stores are the same record. The estimate keeps its source.

**Done when.** At Homosassa Springs with the seed above (or any drawn place with a county commission seat), the Government page's "Last time" for every seat is the day of a real election for that seat's cycle, never a date 60 days before a start. A test builds the world and shows every printed last-election date matches the seat's contest cycle. A second session reads the page at a place nobody chose.

**Waits on.** Nothing.

**Files.** src/core2/modules/offices.ts, src/core2/data/offices/tenure.json

**Notes.** Filed by Reader, R30, Dec 5, from Elections' stop 6 (lead offices per the deputy). Searched the pool for "Last time", "electionBehind" and "last election": opening-voting-results-empty-at-day-0 (open) is about a missing history of results, and gov-opening-terms-end-before-the-start-date (in a pull request) is about terms ending before the start; neither names this date.
