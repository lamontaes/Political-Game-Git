---
id: play-clock-reads-midnight-after-leaving-the-polls
title: "After leaving the polls on election day the clock reads 12:00 AM though the player arrived at 7:00 AM (Lomas, Puerto Rico)"
area: play
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: play-first
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** After leaving the polls on election day, the clock reads 12:00 AM on Tuesday though the player arrived at 7:00 AM. Elections' E42 (#10703 comment 7438967778) saw it at Lomas, Puerto Rico (place key 7246626, world seed e42-draw-1-world-0, main eb0a17a650, election day Tuesday, November 7, 2028): the election-day panel came up at 7:00 AM, "Go vote" opened the ballot, a choice was marked and the vote saved, and after Leave the clock read 12:00 AM on Tuesday. Elections did not chase it ("It may be worth a look by Screens"). Seen: Elections playing a new adult resident to election day at Lomas, Puerto Rico in the bench and reading the clock after pressing Leave on the ballot.

**Cause.** Needs cause. Reader read nothing in code. The nearest finished item, golden-election-morning-clock (#6509), fixed the card reading 12:00 AM when the morning panel opens, before the vote; this is the moment after the visit ends, which that fix may not have covered.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** Owner, Oct 27: nothing happens at midnight; the day is lived to its start. One rule, all 56 places.

**Done when.** A second session votes as a resident at a drawn place it names with its seed, presses Leave, and sees the clock read an hour of the day the player is in, not 12:00 AM, with the card's date and time under the screenshot; or sees which record and clock put it at midnight and why.

**Waits on.** Nothing.

**Files.** src/bench/play.mjs,src/bench/player.ts

**Notes.** Filed by Reader, R45, Dec 5, from Elections' E42 (comment 7438967778) and the deputy's row 96. Searches of docs/pool/items by file contents: 12:00 AM (14 files, titles read for those naming a clock), midnight narrowed by polls, ballot and election day (five files, titles read: golden-election-morning-clock, play-week-runs-past-election-night, core-stopgap-rows-never-hit-in-play, wire-elections-and-campaigns and words-household-filing-scene-has-a-purpose) and leaving the polls, leave the polls and after the polls (three files, titles read). The nearest, by title and What: golden-election-morning-clock (done, #6509; the card reads 12:00 AM when the election-morning panel opens, before the vote, a different moment), play-first-act-starts-at-midnight (done, #6976; a first act's hours) and scene-own-record-staged-in-bedroom-at-midnight (a scene's place) and play-week-runs-past-election-night (merged; a losing player's Week running past the returns). None names the clock after leaving the polls.
