---
id: words-election-night-names-the-player-in-the-third-person
title: "Election night's returns lines name a candidate in the third person even when it is the player: Tiffany Miller has 30,768 votes (Sunriver, Oregon; Indialantic, Florida)"
area: words
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** On election night a place's returns line names a candidate by name even when the candidate is the player, in the third person. Speed's SP30 (#10703 comment 7440214675, read-only, on Story B's round 4, head da8b71084403) had four blind readers, four fresh Opus sub-agents at medium effort, grade the night's pages; the pages marked called are the other candidates' nights through the same night builder, with the heading naming who "you" is. All four failed "Tiffany Miller has 30,768 votes" (page 6.2, called at Sunriver, Oregon) and "Isaac Curtis finishes ahead" (page 14.2, called at Indialantic, Florida): each page reads as if about someone else until the "you" line. Both lines are on main: scene-talk.json holds "{where} is in. {leader} has {lead} votes, and the next candidate has {trail}." (line 101049) and "In {where}, {leader} finishes ahead, {lead} votes to {trail}." (line 87466). Speed marks these two as old lines round 4 did not touch. Seen: Speed's four blind readers reading called election-night pages from Story B's round 4 in the bench.

**Cause.** Found in code: for the returns lines, src/bench/election-night.ts fills the `leader` fact of the returns step with `names.get(first[0])` (lines 321 to 332) and of the returns-lead line with `names.get(row.leaderId)` (lines 333 to 345), whoever leads that place, the player included; nothing there checks the race's own filer (`race.mine`), whom the night tells apart only through the separate `returns-mine` line (lines 381 to 390). The bank's pieces above print the fact as given. Reader read the code, the banks and Speed's post; Reader did not run it, and did not trace which piece printed Speed's two quoted lines on its pages.

**Fix.** The fix is not chosen. Reader's reading of two ways: leave the player's name out of the leader facts, so the bank's pieces say "you" where the leader is the race's own filer (race.mine), the way the returns-mine line already does; or have each called page say whose night it is before any name. The lead picks.

**Time box.** 2 hours

**Rules.** No hand-written player text in code: the line is the bank's, and the code only decides which facts it receives. Ask why: each line is tied to its record id. One rule, all 56 places.

**Done when.** A second session plays a race at a drawn place it names with its seed, where the player leads a place's count, reads the night's returns lines in the game, and sees the player not named in the third person in a place's leader line, with the piece that printed it; or says why it reads right.

**Waits on.** Nothing.

**Files.** src/bench/election-night.ts,data/english/parts/scene-talk.json

**Notes.** Filed by Reader, R48, Dec 5, from Speed's SP30 and the deputy's row 100 (#11548), which corrected the first reading: the several-seat winners-list line Speed also read is on Story B's SB7 PR #11469 (story-b/sb7, da8b7108440), not on main, and Story B fixes it in SB7's round 5, so this item does not cover it. Twin searches of docs/pool/items by file contents, each counted in full: winners list (2 files, read by title: elections-night-returns-step-compares-the-top-two-at-several-seats, the nearest neighbor (open, lines 305 to 327 of the same file, a different fault: the step compares only the top two names at several seats, and it does not make the player's name appear in the third person; kept apart, and words-election-walk-won-filter-reads-the-night-not-the-result, a dev walk's filter); third person (7 files, read by file name: the nearest, words-person-card-third-person-sketch, is a person card's sketch, and none is election night); in the third person (1 file, that one); names the player (20 files, read by file name for the first 7). None names a returns line that names the player in the third person.
