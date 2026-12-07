---
id: words-card-lost-race-says-its-year
title: "A card's lost-race line says the year the race was held"
area: words
kind: feature
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
root: none
model: sonnet
effort: medium
source: "Account lead, Nov 14: carry of #8616 (engine only; its three line changes were left for the Words lead)"
---

**What.** A person who lost a race before the game began now has it on their card ("She lost the race for assessor."), but the sentence does not say when. Several lost races on one card read alike. #8616 had the three lines say the year; the train holds the shorter forms. Seen: on the card of a townsperson who lost a race before the game began, in the life story.

**Cause.** Found in code: `person-history.story.office.lost.third`, `.they` and `.i` in `data/english/parts/person-history.json` read "{who} lost the race for {office}." with no `{year}`, and the `politics/lost` case of `lineOf` in `src/bench/card.ts` passes only `office`. The card line already carries the race's year as its date (`event.date.slice(0, 4)`).

**Fix.** The Story session writes the three lines with "in {year}" ("{who} lost the race for {office} in {year}.", "They lost the race for {office} in {year}.", "I lost the race for {office} in {year}."), and `card.ts` passes `year: event.date.slice(0, 4)` to `office.lost`. Words lead line first: the lines under `data/english/parts/` are the Story session's alone to write.

**Time box.** 1 hour for one Sonnet session at medium effort.

**Rules.** No hand-written player text in code: the year is a slot in the bank piece. One rule, all 56 places: nothing names a place.

**Done when.** A second session, in a drawn place it names with its seed, opens the card of a townsperson who lost a race before the start (dev mode's Trace on a past race from before the start finds the named loser) and reads the lost race with its year in the sentence.

**Waits on.** #9172 (the engine that puts a lost past race on the loser's record).

**Files.** data/english/parts/person-history.json, src/bench/card.ts

**Notes.** Waits on #9172 (the engine that puts a lost past race on the loser's record). Source: #8616.

**Notes (Reader, R41, Dec 5).** Evidence from Elections' E41 (#10703 comment 7436877137): at Cerro Gordo, Illinois (seed e41-c, main `e271bd7e5d`, the running game), the card of Veronica Richardson (`person_1ade0f574de4c592`) tells a loss before the start as "She was admitted to the hospital in her forties. She was beaten in the race for county clerk. She purchased a home." with no year on the lost-race sentence; the data dates the folded line February 20, 2020 (kind health) while the race was in 2022 (`prior-election:seat:gus2025:102553:clerk:0:2022-10-08`). Other lines do say a year: the part's test at Laporte, Colorado reads "During 2022, he was beaten in the race for". It was a county race, and Elections reached no town-race loser's card on screen. This item stays open.
