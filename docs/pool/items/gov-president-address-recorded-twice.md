---
id: gov-president-address-recorded-twice
title: "The President's address is recorded twice, by the director and by the federal engine, and the press prints both"
area: gov
kind: bug
priority: 2
size: M
status: open
claimed-by:
pr:
after:
blocked-on:
standard: 2
lead: laws
model: sonnet
effort: medium
root: none
source: "Reader, Dec 2 (queue item R1), tracing the President's addresses at five worlds"
checked:
---

**What.** Each address of the President is two records on the same day: the director's `president.address:<date>` (what was said, from the speech planner) and the federal engine's `joint-address:<date>` (the position statements the engine delivers). The press desk prints both as separate stories, so a paper can carry the same address twice in one week. Seen: the President's address in the first week of March in a played world, in News.

**Cause.** Measured: at road-1 (Tumalo, placeKey 4175050), road-2 (4213384), road-3 (0114202) and both save recipes (3079900, 3947628), each played two years from the opening on Dec 2's branch, every address day has both records: `president.address` and `joint-address` on 2025-03-04 and again on 2026-02-24, and only `president.address` on the 2025-01-20 oath. At Wilmont, Minnesota (2770582, seed 2cb5aaf1) the national outlets printed 10 `president.address` stories and 5 `joint-address` stories in 70 days (news-national-public-events-are-read, Notes). Found in code: `src/director/yearly-address.ts` (removed) (`recordYearlyAddress`, called from the ledger's `onDay`) writes the director's record on the calendar day, and `deliverAddress` in `src/core2/office-day-federal-president.ts` writes the federal one on the same day from `jointAddress` in `src/core2/office-day-federal-calendar.ts`. Neither reads the other.

**Fix.** One record per address, read by both views (owner, Oct 28: "It's just different ways of displaying the same information"): the federal engine's delivery keeps the statements and the director's record points at it (or the reverse, whichever the writers' owners say), and the press desk prints the one story. Prove it in a two-year world: one record per address day, one printed story per outlet, and the statements still reach the people who learned them.

**Time box.** 4 hours.

**Rules.** One engine per mechanic; replace, never layer (the second writer is deleted, not kept beside the first); an effect is a read, not a record.

**Done when.** A two-year world at three drawn places (names and seeds in the PR) shows one address record per address day by record id, and a second session reads one story of each address in News in the running game.

**Waits on.** Nothing.

**Files.** src/director/yearly-address.ts, src/core2/office-day-federal-president.ts, src/core2/press-desk.ts

**Notes.** Found by Reader on queue item R1 (the occasion of each address is now `address:occasion` on the director's record). R1 does not remove the double record.
