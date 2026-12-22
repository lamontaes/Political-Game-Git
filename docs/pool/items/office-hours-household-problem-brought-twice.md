---
id: office-hours-household-problem-brought-twice
title: "Two adults of one household each bring the household's same problem to office hours on the same day, so one rent notice is two cases"
area: office
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
root: none
lead: governing
model: sonnet
effort: medium
source: "Backlog's played year for #11736 at Seneca Falls, New York, Dec 11, 2026; the CTO's 3:13 p.m. line on #10703 asked for one item if it showed up"
---

**What.** At Seneca Falls, New York (3666322), seed 9400254d4470958138634662aaf682c6831def49665a94b5bc1115cfe0bcee95, a played year from 2025-01-20 brought 17 rent-notice cases for 16 notices: notice `eviction:lease:household_6c9c016b1d4d5dff:2025-03-26` was brought on 2025-04-20 by both counted adults of that household (cases `case:person_1f706c0f2e4a62d6:2025-04-20` and `case:person_1f706d0f2e4a6489:2025-04-20`). Leon, Oklahoma (4042450), seed 8e09a8671d1fb4559f6079506029c8ec36178f0f6261237597cddf048c00146d, brought 4 cases for 4 notices in its year. The custody problem can do the same, since its facts are the household's too. Seen: dev mode's office-hours case list, which shows the one notice twice.

**Cause.** Found in code: `bringCases` (src/core2/modules/constituent-cases.ts) skips a person only by their own cases (`recent`, read by `byPerson`). A rent notice is the household's, and every adult of a counted household with an open notice is listed (`countedWithRentNotice`), so each weighs bringing it and more than one can.

**Fix.** In `bringCases`, read the open cases once (`byStatus` open) into the set of household problems already brought, keyed by the problem's own record (`facts.caseId` for a rent notice); skip a seeker, full or counted, whose problem's record is in it, and add each one brought as it is brought. Backlog drafted this on Dec 11 (four short edits) and kept it out of #11736.

**Time box.** 1 hour, Sonnet, medium.

**Rules.** One model, two tiers: the same skip for full and counted residents. No dice.

**Done when.** A played year at Seneca Falls at the seed above and at a drawn place, named with its seed, brings each open rent notice at most once while its case is open, counted by distinct `facts.caseId` against cases brought; a test beside constituent-cases asserts it at a drawn place and fails on the old code. A second session plays a year in dev mode at a drawn place and sees each rent notice once in the office-hours case list.

**Waits on.** #11736 (the rent-notice problem itself).

**Files.** src/core2/modules/constituent-cases.ts, tests/src/core2/modules/constituent-cases-counted.test.ts.
