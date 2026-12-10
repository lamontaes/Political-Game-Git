---
id: tests-group-quarters-met-room-returns-without-group-tenure
title: "group-quarters test: a group-quarters room met on day one returns to the counts with no tenure, not as a group room"
area: core
kind: bug
priority: 2
size: S
status: in-pr
standard: 2
claimed-by:
pr: 11598
after:
blocked-on:
root: design-one-model-two-tiers
lead: renters
model: sonnet
effort: medium
source: views thread, Nov 16 (pinning the group-quarters test)
---

**What.** tests/src/core2/group-quarters.test.ts meets a group-quarters room on day one. When that room has returned to the counts by the year's end, the test checks that its household keeps tenure "group" and its quarters type. At some places the household comes back with no tenure at all. The player would see a nursing-home or dorm room filled in on day one become an ordinary counted household with no housing tenure.
Seen: Holden, West Virginia (5437948), the test's drawn place at seed pin-gq-0, on the Train a62a2fdad884ccd1313d1e1436088fe05986d49b: "household_dbc7dd124856b6e9: expected undefined to be 'group'" at the tenure check. Main 4387b61a32b47a664efe6212b50b5dd53491b9fb fails the same way at Marietta, Georgia (1349756), seed 1780ee07a861b8eca8b4e3a5a2ef45df1b43c9d3, on household_4c215653074df8dc.

**Cause.** Measured: the test, not the game. A room met on day one returns to the counts with tenure "group" and its type, and later in the year can be filled in again (`fillInPerson` brings a returned household back with its own records). The test asked whether the room was ever returned (`countedDemotions`) and then read its counted record, which no longer exists once it is full again, so it read `undefined`. Seen at Brewer, Maine (2306925), world seed f8a777ef…, on claude/project-thread-rgn3ux, Dec 8: household_4ce195fc7cfd9156 (adultCorrectional) returned Oct 1 with tenure group, still counted on Nov 20, full again by Dec 20; Ogden, Utah fails the same way.

**Fix.** Read the room where it is at the year's end: a counted room keeps tenure "group" and its type; a room filled in again is full, of its type, with no living member left demoted. (#11598)

**Time box.** 2 hours, Sonnet at medium effort.

**Rules.** One model, two tiers: a room filled in and returned to the counts keeps the same tenure and type a counted room has.

**Done when.** The Holden case in the pinned test passes, and a second session replays the test on the Train and in a drawn place (place and seed named) and sees every met room return with tenure "group".

**Waits on.** Nothing.

**Files.** tests/src/core2/group-quarters.test.ts

**Notes.**

- Nov 16, views thread: kept in the pinned test as a red case.
- Nov 16, views thread: the Holden case was red on the Train at f26c10de (household_dbc7dd124856b6e9) and passes at 800ae520 (68.1 s alone, 72.6 s beside), so the pinned test no longer shows this fault. The item stays open for the Marietta seed on main until a session replays it on the Train.
- Nov 16, world-opening thread: Holden flips between Train heads. It passes at 800ae520 (views thread) and is red again at 2da4762f6099d0f292cdfd7da892e85ef280e420 on the same household and check, household_dbc7dd124856b6e9: "expected undefined to be 'group'" (79.1 s, seed a4c19fc64e5227305fec46c6dbde9b82c542f0de603825ab6e966a3140d4a8c9). No fix until the cause is found.
- Dec 8, job 6 thread: cause found (the test read a counted record after the room was filled in again); fixed in the test on #11598.
