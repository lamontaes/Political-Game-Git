---
id: tests-press-town-stand-filled-lean-rounding-sinajana
title: "The town-stand test is red at Sinajana, Guam: a filled-in resident's lean differs from their counted lean in the twelfth digit"
area: people
kind: bug
priority: 3
size: S
status: claimed
standard: 2
claimed-by: claude/press-stand-filled-lean
pr:
after:
blocked-on:
root: design-one-model-two-tiers
lead: views
model: sonnet
effort: medium
source: views thread, Nov 14 (seen while gating #9224)
claimed-at: 2026-12-12T06:35:45.551Z
---

**What.** `tests/src/core2/press-town-stand.test.ts` is red at Sinajana, Guam, with the seed below. It expects a counted adult filled in to keep exactly the lean they were counted with, and their lean comes out a few trillionths different. The player would not see a difference that small; it means the two tiers compute the same lean by two routes, where the one-model rule says one. Guards: the town-stand read the paper prints.

**Cause.** Measured: `PRESS_STAND_SEED=115fffe5d3098cb5 npx vitest run tests/src/core2/press-town-stand.test.ts` fails with "Sinajana, Guam (territory:GU:sinajana), seed 115fffe5d3098cb5:0: expected -1.30765206104056 to be -1.3076520610448898". It fails on the train at 628ff74d and before views-from-life cut 1 at 3076c608, so it is older than that work. The two values differ by about 4e-12. That points to the counted lean (`countedLean` in `src/core2/modules/views.ts`) and the filled-in view's lean (`viewOf(...).lean`, set in `fillInPerson`) adding the same terms in a different order, not to a different rule; not yet traced to the line.

**Fix.** Find where `fillInPerson` sets the new person's view lean and have it take the counted record's lean value as computed (`countedLean`), not recompute it, so both tiers hold one number. Do not loosen the test's exact check.

**Time box.** 2 hours, Sonnet at medium effort.

**Rules.** One model, two tiers: a filled-in person keeps the record's values exactly. Never loosen a test to get green.

**Done when.** The test passes at Sinajana with seed 115fffe5d3098cb5 and at two other drawn seeds, named in the PR. A second session, on the train or main, runs it at that seed and sees it pass.

**Waits on.** Nothing.

**Files.** src/core2/state.ts (fillInPerson), src/core2/modules/views.ts (countedLean), tests/src/core2/press-town-stand.test.ts

**Notes.** Nov 14 (claude, views thread): found while gating #9224; red on the clean train at the same seed.

Nov 15 (views thread): also red on the train at ff9703d7 with PRESS_STAND_SEED=318a8084f65ed310, at Alpena, South Dakota (4601020): expected -0.07952562577173783, got -0.07952562590133504 (tests/src/core2/press-town-stand.test.ts:84).

Dec 12 (Backlog): cause found. The filled-in person opens from exactly their counted lean; the gap is the past-life shifts (own layoff, a parent's past) written the day they are filled in, which the counted tier never has (registered gap SG-PEOPLE-past-views-full-people-only, people.json). On main 6a4c03b3b14, viewOf(...).leanBeforePast equals countedLean for all 60 counted adults tried at seeds a1c021ad293f4267:0, 115fffe5d3098cb5:0 and 318a8084f65ed310:0; 18 of 40 at Centerville WA differ only by their shifts. The test now checks the opening lean exactly and that every shift names its record (branch claude/press-stand-filled-lean); no pins.
