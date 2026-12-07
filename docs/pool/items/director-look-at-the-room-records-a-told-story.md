---
id: director-look-at-the-room-records-a-told-story
title: "A talk opened at a look at the room records a told story, though a look only shows the room"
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

**What.** On main, opening a talk in look mode (`openConversation` with `look: true`) writes a told record for a printed story, as a real talk does, though a look only shows the room and the player is told nothing. The told record then says the story was told when it was not. Seen: at Pawtucket, Rhode Island and Unionville, Nevada (base seeds `a1` and `g1`), a check I wrote for #11449 asserting that a look tells nothing failed with and without that change, so I dropped it.

**Cause.** Needs cause. Found in code: nothing yet. Where `bringItUp` or the conversation opener writes the told record without checking `look` was not traced; I did not run the room's own route.

**Fix.** None until the cause is found.

**Time box.** 1 hour, one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** Fix the cause, not the check: no skip, no pinned place or seed, no raised baseline. One rule, all 56 places: no place is named in logic.

**Done when.** At a drawn place a talk opened at a look at the room writes no told record, and the story is still available to be told in a real talk. A second session sees it in the running game.

**Waits on.** Nothing.

**Files.** src/director/conversation.ts, src/director/bring-it-up.ts, tests/src/director/bring-it-up-told-when-said.test.ts (new)

**Notes.** Dec 4. The commits are on #11449's branch `reader/p10340-told-when-said` (head a8135ef637); the closed pull request's "told only when said" commits are on the train, not on main.
