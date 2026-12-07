---
id: screens-loading-place-title-one-line
title: "The place title on the loading card stays on one line"
area: play
kind: bug
priority: 2
size: S
status: done
standard: 2
claimed-by:
pr: #10312
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T05:04:19.829Z
seen-by: Screens
seen-at: 2026-12-05T16:00:13.965Z
---

**What.** The owner, Nov 23 (P31), said: it is the same thing with the city and state on the loading screen. The card is 400 px wide, so a place like Los Altos, Texas wraps its title onto two lines.
Seen: the loading card at the top left of the title screen at 1440 by 900 while a new world loads. Seen: the loading card top left, title on one line, after. Guards: loading.browser.mjs

**Cause.** Measured: `node tests/src/bench/loading.browser.mjs` against `npm run bench` on main 2b7b3b28, with the new assertion, fails "1440x900: the place title wraps" for Storrs, Connecticut. The .menu rule in src/bench/play.css fixes the card at width 400px with 28px padding, leaving 340px, and #front.loading adds no width or nowrap rule.

**Fix.** In src/bench/play.css give #front.loading width max-content with min-width 400px and white-space nowrap on its title; add the one-line assertion to loading.browser.mjs.

**Time box.** 1 hours

**Rules.** Screen to mock: the loading card grows to fit the place name on one line. No hand-written player text: no new label is added; existing control names only.

**Done when.** A second session, in a drawn place and seed it names, starts a new world and sees the place title on one line on the loading card; loading.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/play.css,tests/src/bench/loading.browser.mjs

**Notes.** Seen in the game (2026-12-05, Screens): Red Chute, Louisiana, seed 7829c7ff-9258-40c8-a922-58eb4766d4a1, main 3805450f214: Recorded by Reader from Screens (S31, #10703 comment 7440059933), read-only, on main 3805450f214, 1440 by 900, in a new game with the Place field left empty, using Randomize and then Begin my life; Screens did not build this item. On the loading card the place title measures 1 line, and the card grows past its old 400 px width to fit the name. Red Chute, Louisiana, seed 7829c7ff-9258-40c8-a922-58eb4766d4a1: title 444 px in a 504 px card. Nantucket, Massachusetts, seed 1c22d17b-9b5b-435a-a4e2-d316bdfe23c5: 562 px in a 622 px card. Chino Hills, California, seed 4d6cb6bf-06aa-448a-8b67-2c59ad4ec495: 500 px in a 560 px card (from a run whose dock half failed on Screens' own script; the loading half read fine). Mineralwells, West Virginia, seed b98dab6e-906e-415c-a349-de400bde3ebb: 591 px in a 651 px card, the longest of the four. loading.browser.mjs passes unchanged at 1440x900, 1280x800 and 1024x768 with titleLines 1 at each; it types its own default town, Storrs, Connecticut, a pinned place and not a drawn one, as its source does. Pictures under test-results/proof/s31/, out of Git.
