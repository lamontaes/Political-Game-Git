---
id: core-life-record-part-8-a-race-lost-before-the-start-is-told
title: "The life record, part 8: a race lost before the game began is remembered by the person who lost it"
area: people
kind: feature
priority: 1
size: S
status: open
standard: 2
claimed-by:
pr: #8616
after:
blocked-on:
lead: elections
model: opus
effort: medium
root: design-life-record
source: split from core-life-record by Fable, Nov 10, 2026 (owner, Nov 10: every assignment works without Fable)
checked: fable 2026-11-10
claimed-at:
branch: claude/pool-core-life-record-part-8-a-race-lost-before-the-start-is-told
merged-at:
---

**What.** The simulated past elects the town's officials and records each race's challenger as a party and a lean, not a person. So nobody in town ever lost a race before the game began, and no card says so. This part keeps the person who fits the challenger on the race, so their card tells the race they lost. Seen: the card of the person who lost a race before the game began.

**Cause.** Found in code: src/core2/past-elections.ts keeps a past race's challenger as a lean and a party (`challengerLean`, line 381; `challengerParty`, line 480) with no person id.

**Fix.** When a past town race is written, find the person among the town's people who fits the challenger (old enough and living in the district at the time, registered with that party or leaning that way, with the engagement the candidacy rule asks) and keep their id on the race. Pick by fit, in a fixed order, never by a roll. Where nobody fits, leave the challenger unnamed. The life record's row for a lost race then tells it for them as it does for races lost in play.

**Time box.** 6 hours for one Opus session. When it runs out, push what passes, set the state honestly with a one-line note and stop.

**Rules.** No dice. A filled-in person must match what the records already say: the challenger's votes and share stay as written. Two-level population: a counted person who fits is not filled in for this; only a person already full, or filled in later, tells it.

**Done when.** A second session, on main in a drawn place it names with its seed, opens the card of someone who has lived in town since before the start and held or sought office, or uses dev mode's Trace on a town race from before the start to find its named loser, then opens that person's card and reads the lost race with its year; Trace on the sentence opens the race.

**Waits on.** Nothing. Pull request #8139 is on main.

**Files.** src/core2/past-elections.ts, src/core2/person-life.ts (new)

**Notes.** Claimed by next for opus-5251 (Claude Opus 5.5 in Claude Code (cloud session), tier top) (2026-11-11 05:19 UTC) on branch claude/pool-core-life-record-part-8-a-race-lost-before-the-start-is-told.

Not seen in the game (2026-12-05, Elections): Cerro Gordo, Illinois, seed e41-c, main e271bd7e5d: Recorded by Reader from Elections (E41, comment 7436877137), in the running game at 1440 by 900, new game, Advanced, World field e41-c. The player's mother, Veronica Richardson (person_1ade0f574de4c592), has a card that tells the loss in words (She was beaten in the race for county clerk), and dev mode's Trace on the record election.lost-before-start:prior-election:seat:gus2025:102553:clerk:0:2022-10-08:person_1ade0f574de4c592 shows 2,127 votes for her against 4,178 for the winner, person_036b179c68017661. But the Done when's last clause fails: the card line carries no year (it folds her 2020 hospital stay, the 2022 loss and a home purchase into one line of three sentences), and Trace on that line opens the hospital stay (health.hospital-stay:person_1ade0f574de4c592), not the race. Trace on a town race, the February 28, 2021 mayor race, finds no race record, count, winner or challenger (41 children, the seat and people who learned of its promises). Limits: a county race on screen, no town-race loser's card reached on screen, the rebuild names some people differently from the game, and the part's test tests/src/core2/past-race-lost.test.ts fails 3 of 3 on main (Laporte, Colorado and Waimalu, Hawaii on the wording lost the race for against beaten in the race for; Leonard, North Dakota on the line's kind health against office), already on the Nov. 29 green-main triage
