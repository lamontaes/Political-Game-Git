---
id: dock-lit-under-resting-pointer-on-load
title: "News and Day glow when the game loads, because the pointer rests on them"
area: play
kind: bug
priority: 3
size: S
status: done
standard: 2
claimed-by: claude/pt-carryover-n8-p12
pr: #10317
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: Carryover screens, Nov 23 sitting (N8-P12)
merged-at: 2026-11-24T06:47:14.660Z
seen-by: Screens
seen-at: 2026-12-05T16:00:14.873Z
---

**What.** The owner, Nov 8: News and Day glow when the game loads, for no reason. Carried as N8-P12.
Seen: Nov 23, a drawn place, 1440x900: nothing on the dock has a glow class, an animation or a different shadow at rest. The glow is the ordinary hover light on whichever button sits under the pointer where the click that began the life landed.

**Cause.** Found in code: the hover rules (about line 932 of src/bench/play.css) `.ring:hover` and `.action:hover:not(:disabled)` in src/bench/play.css light any button under a resting pointer, and the dock (`#dock`, shown when `rings.hidden` turns false, or a scene or sheet ends, in src/bench/play.mjs, near `fitUiScale`) appears under the spot of the click that started the life.

**Fix.** While the dock settles after it comes into view (at load, when a scene ends, when a sheet closes), a hover on its rings or buttons shows the plain look, and a ring's name label stays down; the first pointer move ends the settling and the hover light works as before. No player text changes.

**Time box.** 1 hour, one Sonnet session at medium.

**Rules.** Wire to the world: the fix covers every ring and action button in the one dock, not only News and Day, and adds no player text.

**Done when.** In a drawn place at 1440x900, with the pointer resting over News as the dock appears, News shows no hover light until the pointer moves, and lights as before after it moves. A second session starts a new game in the running game and sees nothing in the dock glowing before the pointer moves.

**Waits on.** Nothing.

**Files.** src/bench/play.css, src/bench/play.mjs

**Notes.**

Seen in the game (2026-12-05, Screens): Red Chute, Louisiana, seed 7829c7ff-9258-40c8-a922-58eb4766d4a1, main 3805450f214: Recorded by Reader from Screens (S31, #10703 comment 7440059933), read-only, on main 3805450f214, 1440 by 900, in a new game with the Place field left empty; Screens did not build this item. Screens parked the pointer on a dock button during loading and left it there until the dock appeared. With the pointer on News at Red Chute, Louisiana (seed 7829c7ff-9258-40c8-a922-58eb4766d4a1) and at Nantucket, Massachusetts (seed 1c22d17b-9b5b-435a-a4e2-d316bdfe23c5), the News ring reads hover true with its resting shadow, identical to the Politics ring beside it; after a 1 px pointer move it takes the gold light. With the pointer on Day at Mineralwells, West Virginia (seed b98dab6e-906e-415c-a349-de400bde3ebb), Day has the plain button shadow at rest and takes the gold glow after the move. Limit, in Screens' words: the November 8 report was about whichever button sat under the click that began the life, and Screens' pointer spots (News ring at 46, 632; Day at 322, 846) were placed, not taken from a real click path, because the Begin button sits elsewhere. Pictures under test-results/proof/s31/ (l4-dock-resting.png), out of Git.
