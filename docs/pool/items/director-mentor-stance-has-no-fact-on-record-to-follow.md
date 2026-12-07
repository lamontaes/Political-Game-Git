---
id: director-mentor-stance-has-no-fact-on-record-to-follow
title: "Whether the mentor urges, warns or stays neutral is a stable pick among lines, not a fact on the mentor's record"
area: director
kind: bug
priority: 2
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: director
model: opus
effort: medium
root: none
source: Reader, R26, Dec 4 (overnight row 63; Story B's #11488 body, "Not fixed")
---

**What.** In the party's mentor scene the stance, whether the mentor urges the player on, warns them off or takes no side, comes from which line the picker lands on among the scene's lines, not from anything the mentor's record holds. Two players with the same mentor in the same state can hear opposite advice, and the same player hears the same stance every time. The standing rule "No dice" says a person's decision comes from their traits, principles, relationships, money, health, the law in force and the place's conditions. Seen: Story B's #11488 states "The record has no trait the lines can read"; its mentor lines are not on main.

**Cause.** Found in code: where no trait separates candidates, an ordering falls to a stable hash of the key (`byLean`, src/director/scene-talk.ts, lines 618 to 634), and the mentor's own record, the party's mentor row written by `takeUnderWing` (src/core2/modules/candidacy.ts, lines 2949 to 2985), holds the party, the mentor and the tie between them, with no fact about the mentor's view of running. #11488's body says the stance is "a stable pick per player" and "the record has no trait the lines can read"; the line in that branch that does the picking among equally fitting pieces of one move was not located here, which the fix starts by naming.

**Fix.** Design: write one fact the mentor's record already supports (for example the mentor's own seat and whether they held it, or their term's length against the office's) as a fact the scene reads, and have the side-taking lines follow it with `requiresFacts`; side-less lines stay for a mentor without it. Settle the fact first, from what the candidacy and offices engines already keep, before any line is written. If no honest fact exists, keep only lines that take no side.

**Time box.** 4 hours for one Opus session at medium. When it runs out, post what was traced.

**Rules.** No dice: no hash, seed or fixed share decides a stance. One engine per mechanic: the fact comes from the engines that already keep the mentor's tie. One rule, all 56 places. Estimate, never UNKNOWN: a mentor with no record of their own gets the side-less lines.

**Done when.** On Story B's SB2 branch, or on main once it is in, at three drawn places where a party asks a member to run, the fact the stance reads is printed from the mentor's record by record id, a side-taking line plays only where that fact holds, and a test fails on main when a stance follows only the hash. A second session plays two mentors with different records and hears the difference.

**Waits on.** Story B's #11488 for the lines; the fact itself waits on nothing.

**Files.** src/director/scene-talk.ts, src/english/scene-talk-words.ts, src/core2/modules/candidacy.ts, src/director/circumstance.ts, data/english/parts/scene-talk.json
