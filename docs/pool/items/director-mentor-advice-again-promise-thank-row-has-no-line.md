---
id: director-mentor-advice-again-promise-thank-row-has-no-line
title: "The mentor-advice arc asks for a reply of thanks after the mentor's promise, and no bank line fills it"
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
source: Reader, R26, Dec 4 (Story B's #11488 body, "Not fixed"; the replays print GAPS: mentor-advice/reply/thank after promise)
---

**What.** The mentor-advice arc lists a reply of `thank` after the asker's `promise`, but no bank piece words that move after that one. The scene composer finds nothing to say, records a gap and leaves the exchange without the reply. Seen: Story B's replays of the mentor's advice scene print `GAPS: mentor-advice/reply/thank after promise`; on main there is no mentor-advice thank piece at all, by purpose or through a move set, and on #11488's head thanks follow only a `tell`, a `press` or an `answer`.

**Cause.** Found in code: src/director/data/purpose-arcs.json (line 2063, inside `mentor-advice`'s `again` list) names `promise: ["thank"]`; the asker's promise is reached from the player's thanks (`follow.thank: ["promise"]`, line 2055). src/director/scene-talk.ts (line 2327) in `theirs` records the gap when the bank has no piece for step `reply`, move `thank` and `after` `promise`, and returns no line. Nothing in data/english/parts/scene-talk.json is written for that pair.

**Fix.** Build one of two, not both. Either the Story writer words one reply of thanks that follows the mentor's promise (a piece with `after: promise`, purpose `mentor-advice`, step `reply`, move `thank`), or the row is deleted from the arc if no scene should end on a thanked promise. The first keeps the arc; the second is the smaller change.

**Time box.** 1 hour for one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** One engine per mechanic: the arc table stays the one place a scene's moves are listed. No hand-written player text in code: a new line is a bank piece. Words are the Story session's to write (the lines under data/english/parts are Story's alone).

**Done when.** A replay of the mentor-advice scene at three drawn places prints no `GAPS` line for `reply/thank after promise`, and a test that composes the arc's reply after the promise fails on Story B's SB2 branch, or on main once its lines are in. A second session plays the exchange in the running game and sees the reply.

**Waits on.** Story B's #11488, whose lines the pair is part of.

**Files.** src/director/data/purpose-arcs.json, src/director/scene-talk.ts, data/english/parts/scene-talk.json
