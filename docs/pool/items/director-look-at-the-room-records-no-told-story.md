---
id: director-look-at-the-room-records-no-told-story
title: "A story a housemate opens a talk with at a look at the room is not recorded as told to the player"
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
source: Reader, Dec 4 (found while writing #11449 (a story said in a talk is recorded as told))
---

**What.** In a talk opened by looking at the room, a printed story the housemate says is heard by the player but no told record is written, so the same story can be brought up again. The story's own change is then not on the player's record as told. Seen: at Pawtucket, Rhode Island and Unionville, Nevada (base seeds `a1` and `g1`), in the checks built for #11449, which skips a look at the room on purpose.

**Cause.** Needs cause. Found in code: nothing yet. #11449 writes the told record only for a talk that opens on a story; why a look at the room does not reach the same path was not traced.

**Fix.** None until the cause is found.

**Time box.** 1 hour, one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** Fix the cause, not the check: no skip, no pinned place or seed, no raised baseline. One rule, all 56 places: no place is named in logic.

**Done when.** At a drawn place a housemate says a printed story at a look at the room, and the player's record then holds the story as told, so the next talk does not say it again. A second session sees it in the running game.

**Waits on.** Nothing.

**Files.** src/director/conversation.ts, src/director/bring-it-up.ts, tests/src/director/bring-it-up-told-when-said.test.ts (new)

**Notes.** Dec 4. The commits are on #11449's branch reader/p10340-told-when-said (head a8135ef637); the closed pull request's "told only when said" commits are on the train, not main.
