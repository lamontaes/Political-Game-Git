---
id: people-origin-island-area-villages-have-no-own-counts
title: "A village in Guam, the Virgin Islands, American Samoa or the Northern Marianas draws its people's origin from the nation, not from its own counts"
area: people
kind: wiring
priority: 3
size: S
status: open
claimed-by:
pr:
after:
blocked-on:
lead: lives
source: stopgap SG-LIVES-origin-state-shares, rewritten Nov 14 in PR for people-protected-traits-on-record-part-1-race-on-record; cause rewritten Dec 8 when the town century replaced the Census table
standard: 2
model: sonnet
effort: medium
root: design-one-model-two-tiers
claimed-at:
branch:
---

**What.** The 50 states, DC and Puerto Rico draw each household's origin from the place's own 2020 Census counts. The island-area villages of Guam, the Virgin Islands, American Samoa and the Northern Marianas have no row, so a village there draws from the nation's adult mix, which does not describe an island where most residents are Chamorro, Samoan or Black. Seen: the faces and origin of the households a player meets in an island village.

**Cause.** Found in code: (Dec 8, after the town century replaced the Census origin table) `runTown` in src/core2/town-century.ts starts every town's 1925 family origins from one national set of shares (`originShare1925_*` in src/core2/data/people/century.json) moved by a seeded spread, so an island village opens in 1925 with the nation's mix, and the century's arrivals carry the national arrival mix too. The game's origin groups (white, Hispanic, Black, Asian, other) also hold no Pacific Islander share; it sits in "other".

**Fix.** Give the 1925 start a place-level strength, never a real count: a row in century.json for how strongly an island area's own peoples dominate its 1925 towns (calibrated against the island areas' census shares as a check, not copied in), read by `runTown` for towns whose state is an island area, in data, never by place name. Real figures may only set that strength (owner, Dec 7: "no real figures in my game").

**Time box.** 3 hours for one Sonnet session.

**Rules.** One rule, all 56 places: no territory named in logic. Estimate, never UNKNOWN; the basis stays recorded. Simulated residents; real counts only calibrate the draw.

**Done when.** A second session builds a village in each of the four island areas in drawn seeds and sees the basis read `place` and the households' origin mix within sampling of the village's own counts, listed by household record id; the existing opening-origin test gains one island village.

**Waits on.** Nothing.

**Files.** src/core2/town-century.ts, src/core2/data/people/century.json, tests/src/core2/opening-origin.test.ts

**Notes.** Filed Nov 14 by the thread that built the state rows (PR for people-protected-traits-on-record-part-1-race-on-record). The mixed-couple half of the stopgap is already owned by people-opening-household-cannot-be-a-mixed-couple.
