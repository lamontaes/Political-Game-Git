---
id: screens-news-story-one-column
title: "A news story's text is one column, not two"
area: play
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by:
pr: #10331
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T06:45:34.227Z
---

**What.** The CTO caught (C16) on the owner Nov 23 playtest that the news story last sentence floats in a second column (It reaches everyone in New Jersey.). The lead story on the News screen is set in two columns even when it is one or two short paragraphs.
Seen: News, the lead story at 1440 by 900. Seen: News, the lead story in one column, after. Guards: news-one-column.browser.mjs

**Cause.** Measured: `node tests/src/bench/news-one-column.browser.mjs (new)` against `npm run bench` on main 2b7b3b28 fails "the lead story is set in columns" on two drawn places. The rule `.news-story.lead .news-text { column-count: 2 }` in src/bench/play.css splits a short lead into two columns.

**Fix.** Delete the column-count and column-gap rule and the break-inside rule that served it from play.css; add news-one-column.browser.mjs.

**Time box.** 1 hours

**Rules.** Screen to mock: MENU-LOOK allows no pasted-on layouts, so a story reads as one column. No hand-written player text: no new label is added; the story words are untouched.

**Done when.** A second session, in a drawn place and seed it names, opens News and sees the lead story as one column with every sentence on the same left edge; news-one-column.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/play.css,tests/src/bench/news-one-column.browser.mjs (new)

**Notes (Reader, R46, Dec 5).** Screens' verdict was "seen at two places, with one test-by-seed edge". Reader does not record it as seen: the deputy holds the record for the CTO (row 97, as rows 89 and 94 did). From Screens' S29 (#10703 comment 7439074944), read-only, main ee222573b08, 1440 by 900, each in a new game with the Place field empty; Screens did not build this item. The played clause passed: at Dellroy, Ohio (seed ea053899-dbe3-44d5-bdb7-fb9d180e4193, 3 paragraphs) and Gretna, Virginia (seed dbf04a32-d0df-4716-bfed-d4e0b4bbd511), `news-one-column.browser.mjs` passes, `column-count` is auto and every paragraph shares the left edge x 580; in every other News shot Screens took, including the 1- and 2-headline places of #10402's check, the same held. The test clause failed at one place: at Kingsbury, Nevada (seed dfafc55d-545d-4dc2-9ac0-c776e3983ed9) the test times out waiting for `.news-story.lead .news-text`, because the panel there reads "Nothing from KTYC-TV yet." with no stories; Screens reads that as a place with no news yet, not a column defect, and notes the test finds its case by waiting, not by drawing (skill `drawn-place-tests`). Evidence only here: a test red by seed is the CTO's, and row 97 reports that row 94's search (`seen-in-game.md`, `OWNER-DECISIONS.md`, `DECISION-REGISTER.md`, `docs/play-first/LAW.md`, `prior-rulings/`) found no ruling on whether a Done when's test clause is met when its test is red by seed at one drawn place. Reader searched `docs/pool/items` by file contents for `news-one-column`, `Nothing from`, `KTYC` and `Kingsbury`: `news-one-column` and `KTYC` name no other item; `Nothing from` names `play-news-desk-counts-as-unread` (merged; News opening on an empty home paper while the stories sit on another tab, at North Hyde Park, Vermont), the nearest, and Reader did not check whether Kingsbury's empty paper is that case; `Kingsbury` names three items about other places.
