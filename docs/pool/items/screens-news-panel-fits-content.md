---
id: screens-news-panel-fits-content
title: "The News panel ends under its content instead of leaving its lower half empty"
area: play
kind: bug
priority: 2
size: S
status: done
standard: 2
claimed-by:
pr: #10402
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T12:42:25.734Z
seen-by: Screens
seen-at: 2026-12-05T15:01:26.377Z
---

**What.** The CTO, Nov 24 06:46Z, caught that the lower half of the News panel is empty (Bloomsbury and Roaring Spring). News took the whole window by design, so a short list of headlines and one story left the rest of the panel blank, the dead space the owner has ruled out since Oct 27.
Seen: News at 1440 by 900. Seen: News, a panel that ends under its headlines and story, after. Guards: news-panel-fits.browser.mjs

**Cause.** Measured: `node tests/src/bench/news-panel-fits.browser.mjs` against `npm run bench` on main fails "the News panel has 244px empty under its content" (and 129px) on drawn places. openSheet in src/bench/play.mjs lists news among the screens that take the window (the fits class is withheld), so the panel is full height whatever it holds.

**Fix.** Remove news from that list so the sheet fits its content up to the window height, its two columns still scrolling inside themselves when a paper has many headlines; add news-panel-fits.browser.mjs.

**Time box.** 1 hours

**Rules.** Screen to mock: MENU-LOOK says no dead space, so the panel fits its content and nothing is empty below. No hand-written player text: no new label is added; only the panel height changes.

**Done when.** A second session, in a drawn place and seed it names, opens News in a life with one or two headlines and sees the panel end under its content; news-panel-fits.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/play.mjs,tests/src/bench/news-panel-fits.browser.mjs (new)

**Notes.** Seen in the game (2026-12-05, Screens): Iredell, Texas, seed e0d7422e-84ea-4e99-bfb5-cc7bcb2b9a94, main ee222573b08: Recorded by Reader from Screens (S29, #10703 comment 7439074944), read-only, on main ee222573b08, 1440 by 900, in a new game with the Place field empty; Screens did not build this item. news-panel-fits.browser.mjs passes in 9 of 9 drawn places. At Iredell, Texas (seed e0d7422e-84ea-4e99-bfb5-cc7bcb2b9a94) one headline: the panel ends 34 px under it, foot at y 627. At Cockeysville, Maryland (seed 474bd773-3961-412c-a763-ef27213495a1) two headlines: 34 px. The other draws, all passing: Lusk, Wyoming (4afb629b-308d-4473-a995-99f0624e760f, 6 headlines, 34 px), Hillsborough, New Hampshire (e585af74-5434-4996-a685-97eaf6b5d2e4, 9, 36), Cordaville, Massachusetts (45b8dc3d-741d-43a7-913b-48a68aac165f, 4, 34), Conway, New Hampshire (ee783ae8-2d1e-4252-8508-8b359428b661, 12, fills the window and scrolls), Bethel, Vermont (43a03810-9734-4173-8eea-26930cde85a8, 5, 34), Dover, Delaware (3b7bd089-1d4b-4383-8400-e38b604fe7be, 5, 34) and Clinton, Connecticut (3a763e4b-bfaf-4ad6-8733-786fc0499bff, 4, 34).
