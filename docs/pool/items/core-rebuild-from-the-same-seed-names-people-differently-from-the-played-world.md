---
id: core-rebuild-from-the-same-seed-names-people-differently-from-the-played-world
title: "A scratch rebuild of a place at the game's seed names its people differently from the running game (Cerro Gordo, Illinois)"
area: core
kind: bug
priority: 3
size: S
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
source: added with npm run pool -- add
---

**What.** A world rebuilt from the same seed in a scratch script names its people differently from the world the game plays, so a second session that reads a place through a scratch rebuild can't trust a name or id from it. Elections' E41 (comment 7436877137) found at Cerro Gordo, Illinois (seed e41-c) that the mayor-race loser reads Erika Sweeney in its scratch rebuild and Natasha Sweeney in the running game, and that the game's clerk-race loser is not in the rebuild's list; E39's Notes on core-fast-clock-part-4-elections-counted-from-the-voters-in-skipped-time (comment 7435836767) say Elections could not tell whether a test world's rebuild of Country Club, Florida (a November 2028 race for District 4) is the game's world, because the game's Elections tab shows that seat's next race as November 5, 2030. Seen: Elections comparing a scratch rebuild's mayor-race loser with the running game's at Cerro Gordo, Illinois (seed e41-c).

**Cause.** Needs cause. Three sessions saw the rebuilt world differ from the played one at the same seed; none read what the game's world is built with that the rebuild leaves out (options to buildBenchWorld, an installed module, the warm-up, or the order the dev route builds in). Reader did not look.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** Ask why: every proof answers why by record, and a scratch rebuild at the game's seed is a proof only if it is the same world as the one played, so the one difference is found and named by record id.

**Done when.** A second session builds Cerro Gordo, Illinois (seed e41-c) in the running game and in a scratch rebuild and a drawn place it names with its seed the same way, and sees the mayor-race loser, the clerk-race loser and the first twenty people by id agree in both, or sees which option, module or step makes them differ.

**Waits on.** Nothing.

**Files.** src/bench/world.ts,tests/src/core2/past-race-lost.test.ts

**Notes.** Filed by Reader, R41, Dec 5, from Elections' E41 (comment 7436877137), with E39's Notes on core-fast-clock-part-4 as a second place where Elections could not tell the two worlds apart. Twin search of docs/pool/items by file contents, no cut-off, for "scratch rebuild", "rebuild", "test world" and "game's world": core-snapshot-cover-rest (done; saves restore the same fields, another defect), core-recall-test-world-lacks-world-legislating (merged; a test's hand-built world missing a module) and the E39 Notes on core-fast-clock-part-4-elections-counted-from-the-voters-in-skipped-time (which say Elections could not tell whether the test world is the game's world) were read; none asks why a rebuild from the same seed differs from the played world. This item is not built until a Cause is found.
