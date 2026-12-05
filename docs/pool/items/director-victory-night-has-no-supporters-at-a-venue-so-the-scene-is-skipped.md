---
id: director-victory-night-has-no-supporters-at-a-venue-so-the-scene-is-skipped
title: "A won race's victory-night scene is skipped with 'no supporters on record' whenever it binds at a venue, because the supporters role fills from the setting and a venue has no one (Oxford, Mississippi)"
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
model: sonnet
effort: medium
root: none
source: Reader, R29, Dec 5 (Story graders' election walk, deputy's R29 line; traced at Oxford, Mississippi)
---

**What.** In a walk at Oxford, Mississippi (2854840, world seed 8e27a9fc917f04592c7d5807eca7176e4be4db2fa6049ce6e7980376b45d3a66, walk seed `sa14c-5`, attempt 8) the filer files for the five-seat at-large council, wins the 2025-06-03 election, and the night tells them only that they won, in one narrator line. The victory-night scene never plays: the director has the scene bound to the filer's win and then drops it with "no supporters on record". The player gets no victory night, no supporters and no thanks. Seen: the walk's tail for that place reads `race-won scenes 0` after a night that tells the filer they won.

**Cause.** Found in code: the type `race-won` (src/director/data/situation-types.json) casts `supporters` with fill "present" and lists "venue" before "home" in its settings. `fillRole` (src/director/scheduling.ts, the "present" case near line 677) answers a household at "home", the coworkers at "workplace", the other household at "other-home", and nothing at any other setting, so at a venue the role is empty. `bindType` accepts a count of "some" with nobody in it and returns the binding (setting venue, supporters `[]`, family `[]`); I printed it for the filer's win at council:4 in that world. `composeBinding` (src/director/purpose-scene.ts, the `no ${type.asker} on record` return near line 688) then skips the scene because `race-won` names `supporters` as the asker. The binding's `home` fallback is only reached when the venue cannot be placed (no `placeId` on the moment), so a moment that has a place always binds at the venue and always skips. Not seen: why the family role was empty too (the filer may live alone; I did not read the household), and why Canton, North Carolina (3710240, seed `b5ab2c969ee9271c385b19ec39d66b879c5bfc0c62d993b74c17a136b05110f8`) played one `race-won` scene in the same walk run; I did not trace it.

**Fix.** Fill `supporters` from the race's own records, not from the room: the people who backed the filer in the campaign (volunteers, donors, endorsers who live in the place, read from the campaigns module's records) first, then the filer's closest contacts on the person ledger, never the filer and never the winners' own households twice. A race with no backers on record still has no one, and the scene is skipped by name as now. Do it in `fillRole` as a new fill (for example "backers") the type reads, so every race scene (`race-lost`, the concession call) reads the same people, and delete nothing else. The builder confirms the exact record the campaigns module keeps for backers before writing; this item does not name it because I did not read it.

**Time box.** 3 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: the role reads the campaign and contact records the game already keeps, with no new tracker. Wire to the world: the role is whoever the records say backed the race, in every place. No dice: who is there is decided by the records, not a roll. One rule, all 56 places: draw places, no named town in logic.

**Done when.** In a played world drawn by seed (the Oxford world above is one, and the builder draws two more), a filer who wins a council race gets the victory-night scene on election night with supporters named from their campaign records (by record id), and the walk's tail reads `race-won scenes 1` or more where it read 0. A test builds a generated world with a won race and shows `supporters` is the backers read from the records at a venue setting, and a world where the filer has no backers still skips by name. A second session plays the win in a place nobody chose and reads the scene.

**Waits on.** Nothing.

**Files.** src/director/scheduling.ts, src/director/data/situation-types.json, src/director/purpose-scene.ts

**Notes.** Filed by Reader, R29, Dec 5. Searched the pool for "race-won", "victory-night" and "no supporters on record": the done items words-victory-night-worded and words-victory-night-test-finds-its-race cover the lines and the test's race, and director-own-record-at-a-venue-stops-the-day (in a pull request) covers when the day stops for the scene; none covers an empty supporters role. It shares the walk with words-election-walk-won-filter-reads-the-night-not-the-result.
