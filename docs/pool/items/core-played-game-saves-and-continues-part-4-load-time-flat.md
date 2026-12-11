---
id: core-played-game-saves-and-continues-part-4-load-time-flat
title: "Loading a save takes the same time after 2 months as after 24 months of play"
area: core
kind: feature
priority: 1
size: M
status: open
standard: 2
claimed-by:
pr:
after: core-played-game-saves-and-continues-part-1-bench-saves-life
blocked-on:
lead: play-first
model: opus
effort: medium
root: none
source: split from core-played-game-saves-and-continues in the pool redo, Nov 10, 2026
checked: fable 2026-11-10
---

**What.** saves.ts replays every command from the opening unless every module is covered by the snapshot, so a load can grow with played years. Measure load time after 2 and after 24 played months in a drawn place, find any module that is not covered (`uncoveredModules`), and cover it so a load restores the snapshot and replays only the days since. This is part 4 of core-played-game-saves-and-continues.

**Cause.** Found in code: src/bench/handler.ts line 760 ("continue (the server's current life), or none") is only the server's in-memory life, and nothing in src/bench or the desktop host calls `saveGame` or `loadGame` from src/core2/saves.ts. saves.ts `uncoveredModules` (lines 215 and 238) decides whether a load restores the snapshot or replays the whole history.

**Fix.** Time the load at 2 and 24 months, list `uncoveredModules` for the played world, and cover what it lists through snapshot.ts; add a test that fails when the list is not empty in a played world.

**Time box.** 4 hours for one Opus session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** Speed: load time does not grow with played years; records kept hold the same way. Wire to the world: the covered module's records round trip with no differing field. One run, one number: time each load once, not repeat medians.

**Done when.** A second session, not the builder, loads a save made after 2 and after 24 played months in a drawn place (named with its seed) and the two load times differ by under 20 percent, reported as figures, with `uncoveredModules` empty for the played world.

**Waits on.** core-played-game-saves-and-continues-part-1-bench-saves-life.

**Files.** src/core2/saves.ts, src/core2/snapshot.ts, tests/src/core2/saves.test.ts, scripts/core2-year/saves.mjs

**Notes.** Measured Nov 15, 2026, on part 2 (#9555; Opal, Wyoming, seed save-continue-1, cloud container): loading a saved life (POST /api/load, which replays every recorded request) took 13.7 s after 5 played days, 21.3 s after 31 and 31.1 s after 61. That is about 13 s to build the world plus about 0.3 s per day played, so a ten-year life (about 3,650 days) would take about 18 minutes to load. This is why the part is priority 1.

Backlog, Dec 11, 2026 (on #10703, 8:57 p.m. ET): bigger than its time box, so it goes back open, unbuilt. Measured on main `3b5c2d69` in the played world (buildBenchWorld, every module installed) at Newport, Tennessee (4753000, seed backlog-saves-1). `uncoveredModules` lists 65 of 81 engines. With all 81 declared covered by hand, a snapshot at day 20 restored into a fresh build in 5.2 s (the build itself took 10.8 s). After 30 more days of play, every core field, engine table and part of the restored world matched the original in content; the encoded text differs only in which records share. Three things stand in the way:

1. **The snapshot grows about 5 MB a day:** 158 MB at day 0, 268 MB at day 20, 311 MB at day 30. At Haena, Hawaii (1508950, seed backlog-saves-2), the day-60 snapshot was past the longest string JSON can write. Most of the growth is core.knowledgeByPerson (67 to 131 MB in 30 days), the news tables (14 to 27 MB), core.work (2 to 16 MB) and campaigns (6 to 14 MB); see core-memory-heard-knowledge-keys. A load can't stay flat until those records fold.
2. **Health's `seenUnbuilt` is keyed by the unbuilt-holder engine object** (`src/core2/modules/health.ts`, admitUnbuilt). A snapshot saves that object as functions and restores it as markers, so a restored played world can't be saved again ("Snapshot can't save a symbol at $.parts.health-runtime.seenUnbuilt.key.marker"). Keying the map by the engine's place in `unbuiltHolderEngines()` fixed it in Backlog's run. It doesn't show in a base world (newGame).
3. **Much of the played state isn't in the core.** The story director keeps its ledger in closures (`src/director/ledger.ts`, from line 305). The bench writes its save with `snapshot: false`, loads by replaying every request, and keeps the player, director and conversation outside the core. A flat load in play needs the bench to save and restore those too.
