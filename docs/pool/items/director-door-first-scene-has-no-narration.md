---
id: director-door-first-scene-has-no-narration
title: "A door scene (door-first, door-ask) opens a talk with no narration lines for a filed candidate"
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
source: Reader, Dec 4 (found while re-running the circumstance test at its red seeds for #11470)
---

**What.** At drawn seed `99255ddb6ac2f6d09ce18d46de5facc550becb92`, tests/src/director/circumstance.test.ts fails "expected 0 to be greater than 0" (the narration length of a composed scene): the row `door-first` (type `door-ask`) at Terry, Mississippi (2872680), world seed 1ee1e654aa8822e348e7390884e149e4e5ac4310bb410d1fff975a092a43d8f2, with the new adult filed for office, on 2025-02-11, cause `cause:person_16315043a0c44384:person_dadc73898ec0965c:2025-02-11:1`. The talk has one line and no narration. Seen: the same failure with clean main's test copied and cut to the candidate case only, so it does not come from the hallway rows or the loop fix.

**Cause.** Needs cause. Found in code: nothing yet. Which narration a door-ask scene should open on, and why this one composed none, was not traced.

**Fix.** None until the cause is found.

**Time box.** 1 hour, one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** Fix the cause, not the check: no skip, no pinned place or seed, no raised baseline. One rule, all 56 places: no place is named in logic.

**Done when.** At the same seed, the test's candidate case passes its narration check, and at two other drawn places a filed candidate's door scene shows narration from its record. A second session plays a filed candidate's first door in the running game at a drawn place and sees the scene open with narration.

**Waits on.** Nothing.

**Files.** tests/src/director/circumstance.test.ts, src/director/purpose-scene.ts, data/english/parts

**Notes.** Dec 4. Found with #11470 (the circumstance test's loop fix). The scene-web item scene-web-door-ask-never-fires-in-the-report is about the report, not this.
