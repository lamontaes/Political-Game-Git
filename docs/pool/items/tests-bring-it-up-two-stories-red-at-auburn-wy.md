---
id: tests-bring-it-up-two-stories-red-at-auburn-wy
title: "tests/src/director/bring-it-up-two-stories is red on clean main at its pinned Auburn, Wyoming"
area: director
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: director
model: sonnet
effort: medium
root: none
source: Reader, Dec 4 (found while re-cutting #10340 from main)
---

**What.** The test fails on clean main at its pinned place, Auburn, Wyoming; I saw it red before and after the change in #11449. It is a test pinned to a named place, which the rules forbid. The failure is "expected 'public'". Seen: on clean main when #11449 was cut.

**Cause.** Needs cause. Found in code: nothing yet. The failing assertion was not traced; the test was not changed.

**Fix.** None until the cause is found.

**Time box.** 1 hour, one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** Fix the cause, not the check: no skip, no pinned place or seed, no raised baseline. One rule, all 56 places: no place is named in logic.

**Done when.** The test draws its places, names the ones it passes over, and passes on clean main at two drawn places. A second session runs it on main and sees it green.

**Waits on.** Nothing.

**Files.** tests/src/director/bring-it-up-two-stories.test.ts, src/director/bring-it-up.ts

**Notes.** Dec 4. Reported on #10703 and in overnight row 5 for the CTO.
