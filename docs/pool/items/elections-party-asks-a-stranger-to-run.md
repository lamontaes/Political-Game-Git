---
id: elections-party-asks-a-stranger-to-run
title: "A party asks members to run who have never met its chair"
area: elections
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by: claude/project-thread-jwna62
pr: 9302
after: parties-opening-chair-knows-no-members
blocked-on:
lead: elections
model: opus
effort: medium
root: none
source: found by M5 building the words rule request-needs-its-ground, Nov 14, 2026
---

**What.** When no one has filed under a party's label for a seat, the party's chair asks members to run (`partyProspects` in src/core2/modules/candidacy.ts). The owner ruled that the party asks only with some inroads on record (Oct 15: "The party asks someone to run only with some inroads on record"; words rule request-needs-its-ground in data/english/line-rules.json), but the prospects list took any member of the party in town, so a chair asked people they had never met, and the scene has the chair speak as if they knew them ("People in {place} know you, and you're one of ours"). Seen: the party-recruit scene, where the person asked is someone the chair has no tie with.

**Cause.** Found in code: `partyProspects` in src/core2/modules/candidacy.ts filtered members by age, eligibility, filings and commitments, and sorted by closeness to the chair, but never required any closeness. Measured: at Floydale, South Carolina and Denver, Pennsylvania (seed c29-party-ask-refused, tags a and d) the played world held party-asked records to members with no contact and no relationship row with the chair.

**Fix.** In `partyProspects`, keep only members who know the chair (`knownIds`) or share a relationship row with them. No new rule or number; the opening ties (parties-opening-chair-knows-no-members) give the first windows people to ask.

**Time box.** 2 hours for one Opus session. When it runs out, push what is measured, set the state honestly with a one-line note, and stop.

**Rules.** No dice. One rule, all 56 places. A test stays pinned to one place and seed and runs in about a minute.

**Done when.** A second session plays a new life in the running game at a drawn place (named with its seed) to a party filing window, and in dev mode every member the party asked to run shows the chair among the people they know. Beside it, `tests/src/director/request-needs-its-ground.test.ts` and `src/director/party-recruit.test.ts` (removed) pass on main.

**Waits on.** Nothing.

**Files.** src/core2/modules/candidacy.ts, tests/src/director/request-needs-its-ground.test.ts

**Notes.** The rule's other two cases have no line to check yet: no bank line says "I'll take the meeting", and a donor's lean is staged only from a gift on record.

**Notes (Reader, R49, Dec 5).** Not recorded as seen; the record is held for the CTO (queue rows 90 and 98: a pass read only from records, and a clause the game cannot do), and this item stays `merged`. From Elections' E44 (#10703 comment 7440654079), read-only, main `3805450f21`; The named test `tests/src/director/request-needs-its-ground.test.ts`, unchanged, passed 2 of 2 in 228 seconds at its pinned seed `c29-party-ask-refused` (Floydale, South Carolina and Denver, Pennsylvania). The Done when's other test, `src/director/party-recruit.test.ts` (removed), no longer exists: commit `62cfd18190` of November 18 removed it with the lines it tested, so that clause can neither pass nor fail. Played at Ashland, Illinois, seed `e44-party-a` (Advanced start, dev mode on, the Place field left empty, so the seed drew the town; the player an adult resident): the player's first window, a nonpartisan council seat opening October 22, 2026, produced no party ask. On September 9, 2027 the Republican chair, Ariana Houston (`person_535367b543363617`), asked three people to run for President; the ask ids are `party-asked:contest:seat:US:president:2028-11-07:party:US-IL:republican:` followed by `person_01462cb1e37ebab0`, `person_4db826f3cb5b6c87` or `person_7d4a9b6d9c690c5c`. Read through dev mode's person route, each asked person's known-people list holds the chair, with a "contact" relationship row to her (`person_01462cb1e37ebab0:person_535367b543363617`, `person_4db826f3cb5b6c87:person_535367b543363617`, `person_535367b543363617:person_7d4a9b6d9c690c5c`). After a restart the same three people already had the chair and the same rows on day 0 of the same seed, January 20, 2025, so the ties come with the world and the ask does not make them. The Done when's own line was not seen on a screen: Elections found no screen that reaches the three asked people's cards (the party page and the chair's card do not list them), so the known-people lists were read through the dev route. Elections' limits: one place with asks, three asks in all; the route returns only a person's latest 100 records and one of the three had exactly 100, so an older ask could be missing. At Cook, Minnesota (seed `e44-party-b`), no party asked anyone from January 2025 to July 2028, which Elections says fits the open item `elections-party-asks-almost-never-fire`. Elections also reports that the same seed and the same 348 days gave three asks in two builds and none in a third (cut as 321, 3 and 24 days, with reads of the three people between the cuts); Elections did not find why and claims no cause, and E45 is to repeat the cuts without the reads. Elections' pictures are under `test-results/proof/e44/`, out of Git.

**Notes (Reader, R50, Dec 5, a later line).** A correction to the line above. Elections' E45 (#10703 comment 7441188322, read-only, main `3805450f21`) says the way the days are cut did not change the result. With the days cut as 25 and then 323, every ask build whose reads were recorded includes a read of all 1,471 people between the cuts, and the builds with no such read gave none; E44's first run gave asks, and its reads before the first cut were not recorded (a scan ran after the 323 days). The headless scan build asked a fourth person, `person_7f6724528094d7c2`, besides E44's three; Elections did not check whether that person knows the chair, which bears on this item's rule that the asked know the chair. The cuts of 321, 3 and 24 gave none, with or without reads, in the builds Elections has; Elections did not run those cuts with a full read. The cause is inferred and its chain to the asks is not found; it is filed apart as `elections-party-asks-follow-a-read-of-every-person-between-stops`. `seen` stays held for the CTO and this item stays `merged`.
