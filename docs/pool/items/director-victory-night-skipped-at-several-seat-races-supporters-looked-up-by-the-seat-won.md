---
id: director-victory-night-skipped-at-several-seat-races-supporters-looked-up-by-the-seat-won
title: "At a several-seat race the supporters role never finds the winner's volunteers, so a winner with no other adult at home loses the victory night (Oxford, Mississippi)"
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

**What.** In a walk at Oxford, Mississippi (2854840, world seed 8e27a9fc917f04592c7d5807eca7176e4be4db2fa6049ce6e7980376b45d3a66, walk seed `sa14c-5`, attempt 8) the filer files for the five-seat at-large council, wins on 2025-06-03, and the night tells them only that they won, in one narrator line. The director has the victory-night scene bound to their win and drops it with "no supporters on record", although the filer's campaign has 31 volunteers. The player gets no victory night and no one at it. Seen: the walk's tail for that place reads `race-won scenes 0` after a night that says "You won."

**Cause.** Found in code: the `race-won` cause binds `supporters` to the civic fill of that name (src/director/civic-roles.ts, `case "supporters"` near line 292). It reads `facts.contestId` from the election-result event and looks the campaign up by that contest (`byContest`, then `candidateId === moment.personId`). At a several-seat race the event is emitted once per seat and carries the seat's own contest, here `contest:seat:gus2025:107427:council:4:2025-06-03`, while the filer's campaign is filed under `...council:0...`, the race's first seat (src/core2/modules/voting.ts, the event's `race` fact, "the race (its first seat's contest)"). I printed both in that world: the campaign row is keyed `council:0` with 31 volunteers and 0 staff, the event is `council:4`, and the filer is its winner. So no campaign is found, no volunteers are cast, and the two fallbacks miss as well: the filer lives alone (a household of one), and the party chair is looked up through `filing:${contestId}:${personId}` with the same seat id (`partyChairOf`, near line 239). The role comes back empty and `composeBinding` skips the scene (src/director/purpose-scene.ts, the `no ${type.asker} on record` return near line 688). At a one-seat race the event's contest and the filing's contest are the same; at a several-seat race each seat has its own result event, and only the first seat's contest carries the filing. Whether this is the same cause as the night naming one winner and the scene another opponent (E31's pattern) was not checked. Why only some winners lose the scene: the same mismatch holds at Canton, North Carolina (3710240, seed `b5ab2c969ee9271c385b19ec39d66b879c5bfc0c62d993b74c17a136b05110f8`, three seats): the filer's campaign (24 volunteers) is keyed `council:0`, the event is `council:2`, and the scene plays because the role falls back to the household's adults. I printed it: a household of four and three supporters, consistent with the other three members. At Oxford the filer's household is one person, so that fallback is empty too, and the party-chair fallback (nonpartisan or not, not checked) also reads the seat id. So at every several-seat race the campaign's volunteers are never cast; the scene plays only for a winner with another adult at home or a party chair. Beaufort, North Carolina (`council:2`) and Derby, Connecticut (`council:4`) were not probed by me.

**Fix.** In `case "supporters"`, look the campaign up by the race, not the seat: find the filer's campaign and filing under any of the race's seat contests (the group `atLargeGroup` in src/core2/modules/voting.ts returns for the event's `race` fact), because the count gathers filings from every seat contest of the race, so a filer may have filed on any of them; use the event's `contestId` alone when it has no `race`. Apply it to the campaign lookup and to `partyChairOf`'s filing id. Nothing else changes: the same roles, the same fallbacks, and no new fill. A race whose filer worked no campaign, lives alone and has no party chair still has no one, and the scene is skipped by name as now. The `volunteers` fill and any other read keyed by an at-large event's contest are checked for the same slip in the same change.

**Time box.** 2 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: the role reads the campaigns and party records the game keeps, with no new tracker. No dice: who is there is whoever the records say worked the race. One rule, all 56 places: draw places, no named town in logic.

**Done when.** In a played world drawn by seed (the Oxford world above is one, and the builder draws two more at several-seat races), a filer who wins a seat at an at-large council gets the victory-night scene on election night with their campaign's volunteers as supporters (named by record id), and the walk's tail reads `race-won scenes 1` or more where it read 0. A test builds a generated world with a won several-seat race and shows the supporters are the volunteers of the campaign the filer filed, whichever seat contest of the race it is under, and that a one-seat race reads the same as before. A test also builds a winner who lives alone with a campaign and shows the volunteers are cast. A second session plays a several-seat win in a place nobody chose and reads the scene.

**Waits on.** Nothing.

**Files.** src/director/civic-roles.ts, src/core2/modules/voting.ts

**Notes.** Filed by Reader, R29, Dec 5. Searched the pool for "race-won", "victory-night" and "no supporters on record": the done items words-victory-night-worded and words-victory-night-test-finds-its-race cover the lines and the test's race, and director-own-record-at-a-venue-stops-the-day (in a pull request) covers when the day stops for the scene; none covers an empty supporters role. Related to elections-night-returns-step-compares-the-top-two-at-several-seats (same several-seat events). It shares the walk with words-election-walk-won-filter-reads-the-night-not-the-result.
