---
name: simulation
description: >
  Changes the world's engines in src/core2 and their data: laws and their
  effects, money, people, day one, elections, numbers and parameters,
  promises, speed and memory, and removing old code. Use before editing an
  engine or its data, or when a record, total or rate looks wrong. Not for a
  player's words (story) or a screen's look (screens).
---

# Changing the simulation

## Finding the cause

- Trace a symptom from the reader (screen, journal, talk) to the record it reads to the engine that writes it, so you fix the right one: the record is missing, wrong or never read. Read before you run a world.
- Check what each side keys on. A fact keyed by its container (an outlet, not a story) overwrites itself, and two screens that pass different ids for one body disagree.
- A lookup behind `??` can miss every time and look fine. Count how often it hits.
- A lopsided total, a repeated constant or a shared date needs a cause by file and line, or "not found". A rate needs the same people on top and bottom.
- Nobody credits or blames a law for a change unless a record shows they heard of it (news, a talk, a notice), and their view names that source.

## Laws and effects

- "Who did this law reach" is one read, `lawReach` in `src/core2/law-reach/applied.ts`. An engine that changes money because of a law writes its reach row as it pays, or dev mode cannot see it. Records that merely cite a law are not reach.
- A federal budget line reaches people only through the paying engine, scaled by `federalLineLevel` and recorded with `recordLineShare` (`src/core2/budgets-treasury.ts`).
- To pass a law the game's way, use `draftBill`, members' votes, the executive's signature and `holdVote`. `billEnding` says how a bill died. A trade can add a second section, so check before crediting a result to your law.
- Grade a whole family with a matrix from played twin worlds, one row per item: `scripts/law-wiring/check.ts --seed <hex> [--only k1,k2] [--days 365]` then `matrix.ts`, `scripts/outcome-web/effect-matrix.ts`, `scripts/traits/trait-wiring-audit.ts`. Never hand-edit the generated reports. `matrix.ts` overwrites the table from only the run files you pass, so pass all of them.
- In a twin pair, check the starting law first: passing a law already in force changes nothing. Two worlds also differ by process (any bill starts town halls), so compare against a do-nothing bill and compare factors and signs.

## Money

- The nation is the sum of state rows of counts, stepped monthly (`src/core2/country-model.ts`, `src/core2/modules/macro.ts`, design in `docs/design/country-tier.md`). Do not add a national number beside it.
- The played state is a counted part (town and county) plus a rest. A bad part count shows up as a strange rest, so print `countryStates` and `countryParts` beside two other states. The first month fits constants that stay for the whole game.
- A flat figure may be a reading artifact: compare what the screen reads with what the flows pay. Ledger amounts are cents.
- Before capping a flow or naming a cause for an average, list who is asking, split by kind of household and place.
- Money that grows without end is a surplus with no use.
- Calendar work runs before every day hook, so a payday moved there can pay before the treasury has the money.
- Probes: `scripts/money/` (`played.ts`, `outside.ts`, `collected.ts`, `pay-paths.ts`); `scripts/dev-tests/money-by-label.ts` shows which payments a bill changed. Jobs changes: `scripts/world-proofs/jobs-24-months.ts <seed> <placeKey> 24`, watching layoffs and hires together.
- Round once from the exact product (`roundExactProduct`, `src/core2/kernel/fixed-point.ts`); money past 2^53 cents needs `bigint`.

## People

- Relatives and leavers elsewhere are full `PersonState`s on the inactive tier, run through the town's engines monthly; `livesElsewhere` (`src/core2/moves-reads.ts`) is the test. Their events move no money. News reaches town through witnesses, or nobody hears it.
- Where an engine compares a person with the town's typical, give people elsewhere their own typical, or they move and part far too often.
- Read work through `workHeld` (`src/core2/person-work.ts`), never `jobId` alone, or a far-off person looks jobless.
- Every counted read must match what filling the person in gives. A new household field has to be carried by the counted store, its view and fill-in.

## Day one

- For any new kept record, ask what it holds on day zero at town, state and nation. Build missing stock by running the engine that makes the flow, inside the warm-up (`src/core2/player-warm-up.ts`), never from a list.
- Register the table in `src/core2/data/opening/day-zero.json` (guard `day-zero`). Measure with `scripts/dev-tests/day-zero-year.ts <seed> 365`.
- Offices, parties and laws on day one come from the history run (`src/core2/electorate-century.ts`), counted on the same path as play. A second count drifts.
- A place's lean carries forward without that year's national tide, or every swing compounds.

## Elections

- Before folding a campaign table, check whether it is per race (doors, pledges, messages, polls) or per person (impressions, which carry across races).
- Compare versions on the same seeds and places. If removing either of two terms changes nothing but removing both flips winners, look for a feedback before tuning.
- Never set a weight so a replay lands on a published figure. Ask which record explains the field.
- A trait lean's exponential does not average one, so weigh each factor against the typical of those reviewed.

## Numbers

- A seeded `line < share` is a roll even when the share was researched. `npm run zero-dice` holds it; after removing rolls, run it with `-- --update`.
- A real figure may be the band a run is checked against (`scripts/core2/tooling/calibration-targets.json`), never something an engine reads. A number used as a cap, cutoff or chance is a bug in the rule; sourcing it fixes nothing.
- When you fetch a source, quote the line with its year, unit and URL.
- Parameter rows need a `role`, and tunable ones a spread (guard `no-steering`, which also reads `x + k*(target - x)` as a pull).

## Promises

- The engine is `src/core2/modules/promises.ts`; kinds live in `src/core2/data/promises/promise-kinds.json`, and the scene endings that make one in `src/director/data/promise-endings.json`. Cut a kind that no record can settle. Test in `tests/src/director/promises.test.ts`.

## Speed and memory

- Time four years so an election is included, and profile year four: `npm run speed:year -- --seed <s> --proof-out <file>`.
- Compare base and head from the same main, alternating, one heavy run at a time. Machine noise is 10 to 20%.
- A speed cut shows identical records proofs (`src/bench/dev-proof.ts`); a fold differs only in its own tables. The proof cannot see the director, saves or paths that world never took.
- Count calls and repeats before caching. Key a cache on everything it reads, keep it out of saved fields, and keep reads in the same order, because a first read can write.
- Steps run on an event, monthly or yearly (`moduleCalendar(...).schedule`). A daily step or kept table needs its line in `docs/design/daily-register.md` (guard `daily-register`).
- `schedule` takes only a date after today and at least one source record. Rows read from a module table are frozen: copy before sorting, and drop one with `.remove(id)`.
- Check every reader, index and query before dropping old rows. A retention window longer than the run saves nothing.
- A `WeakMap` holding state across days breaks restore: register it (`registerWorldMapPart`, `registerDerivedCache`, `registerRestoreReset`).
- Long games: `npm run long-game -- --years 20`, replayed with `--place <key> --world-seed <seed>`.

## Removing things

- A stopgap marked resolved may still run: check the code for its marker, and remove row and marker together.
- Before merging "identical" helpers, compare edge cases. Before deleting a file, search for dynamic `import(` and folder loaders.
- Moving an import can close a cycle that typecheck and the records proof both miss; run `npm run guards`.
