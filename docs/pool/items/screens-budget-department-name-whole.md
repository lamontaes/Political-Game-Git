---
id: screens-budget-department-name-whole
title: "A budget department's row keeps its whole name and its head"
area: play
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr: #10380
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at:
claimed-at:
---

**What.** Carryover N16-66 (the CTO catch from the Nov 16 sitting): a cut-off budget label, and heads on only some rows. On Politics, Budgets a long department name such as Housing and community development lost its last word and its head ran over it.
Seen: Politics, Budgets, the town level, at 1440 by 900. Seen: Politics, Budgets, the town level, Housing and community development whole with its head, after. Guards: budget-rows-whole.browser.mjs

**Cause.** Measured: `node tests/src/bench/budget-rows-whole.browser.mjs` against `npm run bench` on b8312379 fails "the department name is cut off"; on drawn Gloster, Mississippi, Boise City, Idaho and Leipsic, Delaware the row for Housing and community development has its name clipped at a fixed 50 px. The .bsdept rule in src/bench/play.css fixes the row at height 50px and clamps the name to two lines, so a three-line name or a name with a head under it is cut. Heads on only some rows is the record: departments without an appointed head have none to show.

**Fix.** Make the row min-height 50px and drop the two-line clamp so the row grows to its name and its head; add budget-rows-whole.browser.mjs.

**Time box.** 1 hours

**Rules.** Screen to mock: the approved Budgets page shows each department with its head in words. No hand-written player text: no new label is added; only the row sizing changes.

**Done when.** A second session, in a drawn place and seed it names, opens Politics, Budgets at the town level and sees every department name whole with its head under it where the record has one; budget-rows-whole.browser.mjs passes.

**Waits on.** Nothing; builds on the Budgets history fix in #10361.

**Files.** src/bench/play.css,tests/src/bench/budget-rows-whole.browser.mjs (new)

**Notes.** Not seen in the game (2026-12-05, Screens): Henriette, Minnesota, seed b453175f-28b3-4f26-99ce-326819970782, main cced0f544c6: Recorded by Reader from Screens (S23, comment 7435360571), 1440 by 900: the screen holds at Henriette, fiscal year 2025, 14 departments none clipped and Housing and community development whole on two lines, but its own test budget-rows-whole.browser.mjs fails on main, first at Elizabeth, West Virginia (seed f1ee2e70-0f3e-484d-948c-bd5b45c65f42) with the head runs out of its row; repeated at Leeland Station, Virginia (seed 9eb9f4bc-5889-4f81-870b-31cf5b926d6e): the row stays 52 px under min-height 50px (src/bench/play.css:4987-4991) while its content is 60 px; cause not traced; the screenshots are in Screens' container only

**Notes (Reader, from Screens' S24, Dec 5, comment 7435747929; read-only).** The test passes at #10380's merge commit 0e761ee17c (Chacra, Colorado, seed 2e3581a8-dc8f-4f5a-8d5c-12739baed20e) and fails on main 8dcf8ac2941 (Snyder, Nebraska, seed 6e42ed87-161c-4765-b137-5d0aeaa3309b). What holds the row at 52 px: the department list is a pager with `rowHeight: 52` and no `growRows` (src/bench/play.mjs:3521), so src/bench/ui/pager.mjs:57 makes every row a fixed 52 px track, the same at both commits, and `min-height: 50px` (play.css:4987) cannot grow a row inside a fixed track. What changed is the column's width: at 0e761ee17c the Budgets board had three columns, the row was 305.9 px wide, the name took two lines and the row's scroll height was 52; on main it has two columns capped at 300 px (Plains, Kansas, seed 71763111-1adf-4019-bb2c-dd46d1832dba), the row is 272 px, the name takes three lines and the scroll height is 60 in a 52 px row. With only the board's columns set to `minmax(240px, 334px) minmax(0, 1fr)` at Camp Three, Montana (seed dcbdf856-51e7-41bc-8e4b-3cba51099f4f) the head stayed in. By Screens' code reading, #10546 (cdfc6f4fa8, Nov. 24, "Budgets: name who adopted the budget; the department stands over the totals") added `stackRight` (play.mjs:2204), which makes the board two columns, and play.css:5114 caps the first at 300 px; Screens did not run the test at #10546 or its parent. Screens did not decide whether the test or the row is wrong. Growing the row or widening the column is a screen call for the CTO; the screenshots and probe output are in Screens' container only.
