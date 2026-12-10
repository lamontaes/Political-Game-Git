---
id: words-election-night-lines-never-say-the-office-short-once-said
title: "Election night's lines never say an office short once it has been said, so the closers repeat it in full after the opener and the call"
area: words
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after: words-seat-words-again-rows-miss-most-offices-so-they-say-the-race
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: Reader, R28, Dec 4 (deputy R28 line; overnight row 66)
---

**What.** The CTO's Dec 2 ruling, as the queue records it, is "a slot said again in a tail phrase drops the phrase" (the `slotAgain` block of said-as.json drops "on", "for" or "over" before an office said again), but election night never applies it. On a played night the office is said in the opener, again in the call, and a third time in full in a closer, and Speed's first reader failed all four of Story B's closers for it. Speed counted the office said three times on most pages. Seen: a several-seat election night where the opener, the call and the closer each name the same office in full.

**Cause.** Found in code: `electionDayLine` (src/director/election-day.ts, lines 22 to 72) words each line through `wordSceneMove` alone, with an empty `said` set on every call (`said: new Set()`), and never calls `shortAfterSaid` (src/director/scene-talk.ts, line 3738). That function is the one rule the scene composer and the filing counter's own lines both read (src/director/filing-visit.ts, line 695); it takes the texts already said and drops a slot to its `said-as.json` short form. The night's lines are separate calls and carry no list of what the night has said, and a `said` set holds pieces, not the slots and texts the rule reads.

**Fix.** Let `electionDayLine` take the texts the night has said so far and run its facts through `shortAfterSaid` before wording, with src/bench/election-night.ts passing the opener's, the call's and each earlier line's text in order. Add no second said-again rule. The office short forms then come from the seat-words rows, and an office with no row still says "the race", which is the separate item words-seat-words-again-rows-miss-most-offices-so-they-say-the-race.

**Time box.** 3 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: the same function the scene composer reads, not a copy. One rule, all 56 places. No hand-written player text in code: nothing is reworded here, only which form a slot takes. Replace, never layer.

**Done when.** A test in a drawn place builds an election night and shows a closer's office slot takes its short form once the opener and the call said it in full, and the first line still says it in full. In a played world the night's lines, read in order at that place (named with its seed), say the office in full once. An office with no short-form row is read too, at a drawn place, and the item says what the night prints for it. A second session plays a night in the running game at a place nobody chose and reads every line that names the office.

**Waits on.** The CTO's line on the deputy's reading (overnight row 66: whether the night's lines go through `shortAfterSaid`); the build starts on the expected answer, as the queue allows. Offices with no short form say "the race" until the seat-words item lands.

**Files.** src/director/election-day.ts, src/director/scene-talk.ts, src/bench/election-night.ts, data/english/said-as.json

**Notes.** Filed by Reader, R28, Dec 4, from the deputy's find. The Dec 2 rule's record is the `slotAgain` block of the said-as data. SB7b's closers are changed in place by Story B without this item; this item is the engine's side, so no other night line repeats it.
