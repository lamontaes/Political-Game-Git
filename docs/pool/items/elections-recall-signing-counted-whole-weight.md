---
id: elections-recall-signing-counted-whole-weight
title: "A recall petition counts a counted voter record's whole weight as signing once its drive is above zero"
area: elections
kind: bug
priority: 2
size: S
status: open
claimed-by:
pr:
blocked-on:
source: CTO, Dec 11 11:44 a.m. ET on #10703 (answer on #11728)
lead: governing
after: elections-recall-counted-whole-weight
standard: 2
model: opus
effort: medium
root: design-one-model-two-tiers
---

**What.** A recall petition counts a counted voter record's whole weight as signing once its drive to sign is above zero, and none of it below. So a drive a hair above zero signs for every resident a household record stands for: the same first-place effect the CTO's Nov 1 ruling replaced for candidate races, and that `elections-recall-counted-whole-weight` (#11728) replaces for the recall vote. Named voters already sign by their own drive, and stay that way.
Seen: whether a petition reaches its required signatures, which decides whether the town holds a recall vote at all.

**Cause.** Found in code: `src/core2/modules/recalls.ts`. In `startRecall`, `signers` keeps every town voter whose grievance plus the recalls.sign trait lean is above zero, and `signatures` sums their whole `weight`. In `recount` (the due day's count where the member answered), `signs(g)` gives a voter's whole `weight` when g > 0 and 0 otherwise, before and after the answer.

**Fix.** In both functions, a counted record's signatures are its weight times its share of sign over pass, read with the one counted share rule (`countedShares` in `src/core2/electorate.ts`) on the same drive as appeals (`{ sign: d, pass: -d }`), as #11728 does for remove and keep. Named voters keep signing by the sign of their own drive. No new number: the slope is `appealPerShare`.

**Time box.** 3 hours for one opus session.

**Rules.** No dice: a share of a count is not a roll, and a named voter's choice is their own drive. One model, two tiers: the counted record reads the same drive as a full person. Sliding scales: nothing flips at a drive of zero.

**Done when.** A second session runs a test in a drawn place with its seed printed that starts a recall petition and sees a counted record's signatures equal to its weight times its share of its drive (worked from the formula, not the engine's function), a named voter signing by their own side, the petition's count matching the sum of the rows, and the due day's recount using the same rule.

**Waits on.** `elections-recall-counted-whole-weight` (#11728), which brings the shared counting shape and the import of the share rule.

**Files.** src/core2/modules/recalls.ts

**Notes.** Found while building #11728 (Dec 11); the CTO gave it its own item and kept #11728 to the vote.
