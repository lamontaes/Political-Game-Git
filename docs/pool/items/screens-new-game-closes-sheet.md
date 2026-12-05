---
id: screens-new-game-closes-sheet
title: "New game closes a Patch notes or Options sheet opened over the title"
area: play
kind: bug
priority: 2
size: S
status: done
standard: 2
claimed-by:
pr: #10297
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T04:58:43.737Z
seen-by: Screens
seen-at: 2026-12-05T16:00:13.055Z
---

**What.** The owner, Nov 23 (P2), said: when I click new game, the patch notes still stay on top of it. A sheet opened from the title (Patch notes, Options, Saves) stays on screen when a front panel opens.
Seen: the title menu at 1440 by 900 with Patch notes open, then New game. Seen: the Patch notes sheet over the New game choices, before; the choices alone, after. Guards: title-patch-notes.browser.mjs

**Cause.** Measured: `node tests/src/bench/title-patch-notes.browser.mjs` against `npm run bench` on main 7f04c334 with the notes open then New game: #sheet stays visible. src/bench/play.mjs frontPanel shows and hides the front panels but never calls closeSheet.

**Fix.** In frontPanel, call closeSheet when openTab is set. Extend title-patch-notes.browser.mjs to click New game with the notes open and assert #sheet is hidden.

**Time box.** 1 hours

**Rules.** Screen to mock: the patch notes close the moment New game opens, as the approved title mock shows. No hand-written player text: no new label is added; existing control names only.

**Done when.** A second session, in a drawn place and seed it names, opens Patch notes on the title, presses New game, and sees the notes close and the new-game choices show alone; title-patch-notes.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/play.mjs,tests/src/bench/title-patch-notes.browser.mjs

**Notes.** Seen in the game (2026-12-05, Screens): none (the title screen opens before a world exists), seed none, main 3805450f214: Recorded by Reader from Screens (S31, #10703 comment 7440059933), read-only, on main 3805450f214, 1440 by 900, in a new game with the Place field left empty; Screens did not build this item. The title screen has no place or seed. title-patch-notes.browser.mjs passes unchanged in 2 of 2 runs. On the title Screens opened Patch notes (the sheet visible, titled "Patch notes"), then pressed New game: the sheet is hidden and the New game choices (Start a life, Advanced) show alone. Pictures under test-results/proof/s31/ (notes-1-open.png, notes-2-after-new-game.png), out of Git.
