---
id: elections-election-day-says-14-races-on-your-ballot-but-the-night-shows-one
title: "Election day says there are 14 races on your ballot, each with its own count, and the night shows the returns of one (Homosassa Springs, Florida)"
area: elections
kind: bug
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: elections
model: sonnet
effort: medium
root: none
source: Reader, R30, Dec 5 (Elections' E30 play of three lives, #10703 comment 7430067391; deputy's R30 line)
---

**What.** Played by Elections' E30 as a voter at Homosassa Springs, Florida (1232400, world seed 9063aaeab9e02bab06a4ecc0cb89a5e98d0ab7594898d74787feb91eafe3afdc), election day on November 3, 2026 says "There are 14 races on your ballot, and each one has its own count after the polls close". The night then shows one race, the House seat for District 12 (contest:seat:US-FL:us-house:12:2026-11-03), in four pages, and none of the other thirteen counts. The player is told every race has a count and is shown one. Seen: the election-day and election-night scenes at that place and day.

**Cause.** Found in code: `electionNight` (src/bench/election-night.ts, lines 267 to 285) takes the newest night's race the player ran in, else the first race on their ballot they voted in, and builds the returns for that one race only. The election-day line is data/english/parts/scene-talk.json near line 100669, filled with the number of races on the ballot. The two read the same records but not the same set. This is not elections-night-returns-steps-add-up, which is about the totals inside one race's steps.

**Fix.** Design: the night walks the races the player voted in, the player's own race first, each through the same builder the one race uses now (one engine, one set of steps), instead of picking one. Where the night is too long to play through, the player leaves after any race, as at any scene. The day's line stays and becomes true. Register the number shown as a stopgap of kind `owner-decision`.

**Time box.** 3 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: every race goes through the one election-night builder, no per-level path. The screen is a view of the result records; it keeps no copy. No hand-written player text in code.

**Done when.** In a drawn place and seed with a ballot of several races (Homosassa Springs above is one), the night shows the returns of each race the player voted in, the player's own first, and the count the election-day line names matches the races the night shows. A test builds a world with a ballot of three races and shows three race returns on the night. A second session plays the night in a place nobody chose and counts the races.

**Waits on.** Nothing.

**Files.** src/bench/election-night.ts, data/english/parts/scene-talk.json (Story's line, read only)

**Notes.** Filed by Reader, R30, Dec 5, from Elections' stop 4. OWNER DECISION NEEDED: should the night show every race on the ballot, or one race and a day line that says so (a Story line)? The Fix proposes every race, which follows "every screen is a view of the same records" (AGENTS.md). Reading line: searched OWNER-DECISIONS.md, DECISION-REGISTER.md, prior-rulings/ (elections.md R2: "election night is a played scene with your real people, precinct by precinct"; R25: "election night has a few skippable updates using aggregate reports"), LAW.md and docs/ for election night and returns; no ruling says whether the night shows every race on the ballot or one. Searched the pool for "races on your ballot": none.
