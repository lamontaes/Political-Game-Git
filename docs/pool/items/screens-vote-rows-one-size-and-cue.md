---
id: screens-vote-rows-one-size-and-cue
title: "Government's recent votes: one type size, a cue at rest and a hover light on rows that open"
area: play
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by:
pr: #10320
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T06:45:43.673Z
---

**What.** The owner, Nov 23 (P22), said: I can click on the recent votes, but it gives me no highlight thing or anything to indicate that it is a hyperlink. The CTO caught (C7) that the third row is in a bigger font than the first two. The openable rows are drawn smaller than the others and have no cue.
Seen: Politics, Government, Recent votes at 1440 by 900. Seen: Government, Recent votes, hovering a row, after. Guards: vote-rows-look.browser.mjs

**Cause.** Measured: `node tests/src/bench/vote-rows-look.browser.mjs (new)` against `npm run bench` on main 2b7b3b28, three drawn places (Ellenboro, West Virginia; Lajas, Puerto Rico; Tanana, Alaska), fails "the vote rows differ in type: 14px,17px". voteRows in src/bench/ui/strips.mjs gives an openable row the class pick, so the .pick span rule in src/bench/play.css (about line 5509) sets its label, leader and value to 14px, and the hover rule is scoped to .pick-list, so a row has no cue.

**Fix.** Give an openable vote row its own class open-row (strips.mjs), with a brighter name at rest and the shared hover light in play.css; update the two checks that selected .vote-rows .pick; add vote-rows-look.browser.mjs.

**Time box.** 1 hours

**Rules.** Screen to mock: MENU-LOOK States say a clickable row has a cue at rest and hover confirms. No hand-written player text: no new label is added; the row words are untouched.

**Done when.** A second session, in a drawn place and seed it names, opens Politics, Government and sees every recent-vote row in one type size, an openable row with a brighter name, and a lit row on hover; vote-rows-look.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/ui/strips.mjs,src/bench/play.css,tests/src/bench/vote-rows-look.browser.mjs (new),tests/src/bench/states.browser.mjs,tests/src/bench/no-back-no-caption.browser.mjs

**Notes (Reader, R43, Dec 5).** Screens' S27 (#10703 comment 7437585566), the second session's check on main b3e15bf054d at 1440 by 900, Politics, Government, Local, Legislative, Recent votes, `tests/src/bench/vote-rows-look.browser.mjs` run unchanged in each new game with the Place field empty; seen at two places, `seen` is NOT recorded, it waits for the CTO (queue row 93). Danielson, Connecticut (seed d4b310f3-36be-4780-be28-610cdfc26485): the test passes, "2 vote rows, 2 open, one size"; both rows (Mixed-Income Housing Ordinance, Passed 4 to 1, and Rent Stabilization Ordinance, Passed 5 to 0, both January 7) are openable, so the rest-state comparison against a plain row did not run there; hover lights the first row. Chinquapin, North Carolina (Duplin County Board of Commissioners; seed 90cd8a0e-2396-47fc-a3ba-a198927e7ec1): the test passes, "5 vote rows, 2 open, one size", all five rows 17 px, the first open row shows a gold-edged lit band on hover; three plain rows read Civilian oversight of police (Failed 3 to 4), Partner with federal immigration enforcement (Passed 6 to 1) and Allow multifamily in single family zones (Passed 5 to 2). Post Falls, Idaho (seed b216df6c-38e5-49ba-b82c-cbcb904f2c9d): the test fails, waiting 60 seconds for `.vote-rows .dl` and timing out, because the screen reads "Recent votes: No roll calls on record yet"; the rows are absent, not wrong, and the test assumes a place with votes (Screens calls it a drawn-place-tests gap, not a screen defect; nobody is assigned to the test). One part does not read as written: the Done when says an openable row has "a brighter name", but at rest an openable row's name is gold (214, 189, 132, `var(--gold)`, src/bench/play.css:4843-4845) and a plain row's is off-white (239, 230, 212), so in strict luminance the plain name is the brighter one; the test only asserts the two colors differ. Whether "brighter" meant "stands out" is the CTO's to rule. Seen as written: one type size on every row (17 px), an openable row distinct at rest (Chinquapin only), a lit row on hover. Screens built neither the item nor touched the Government screen's vote rows. Screenshots are on Screens' container only.
