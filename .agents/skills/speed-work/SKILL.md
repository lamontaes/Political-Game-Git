---
name: speed-work
description: >
  Times a country's year with npm run speed:year, proves a faster path changes
  nothing with dev mode's records proof, finds exact cuts in an election year's
  CPU profile, folds tables that grow with history, runs long saves and long
  memory-heavy jobs so they survive memory and restarts, and picks how often a
  step runs and how long a table is kept (never daily by default). Use for any
  core-speed-* or core-long-run-* item, any PR that says a year runs faster, any
  change that drops or summarizes old records, any long run, and before making a
  step daily. Not for screen or browser speed or the release machinery's
  timings.
---

# Speed work

**The bar** (`OWNER-DECISIONS.md`, Oct 30 01:55 and 03:20; `AGENTS.md`, "Speed"): on `npm run speed:year` in a place drawn from all 56, one process at a time, each year of a country's year runs under 120 seconds, and no change makes a year more than 20% slower than its base. Over one save, years 97 to 100 average at most 1.2 times years 1 to 4, for time, heap after a collection and records kept. A speed change never changes what the simulation decides.

**The clock has two speeds (owner, Nov 8 and 10; `docs/design/country-tier.md`).** Watched time runs in days; unwatched time runs in months, with results first, and every state is people and firms kept as counts with a treasury, stepped monthly. A skip's cost is in the town's own monthly engines, so each is measured with `npm run speed:year` before and after. A skill line or item that says the world outside the town is tables or equations, or that every day is played in full, is out of date.

## Time it

- **Read `speed-work` (cadence-and-summaries part) first** (owner, Nov 10): every speed cut moves a daily step to its real cadence or folds a table, and changes its line in `docs/design/daily-register.md` in the same pull request; the register's unapproved entries are the list of cuts.
- Every run: `OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14" NODE_OPTIONS=--max-old-space-size=8192 npm run speed:year -- --seed <seed> --proof-out <file>`. It runs four years by default, so every check includes an election year. A one-year check measured only 2025, an off year: in a Ringgold, Louisiana save 2025 took 52 s and 2028 took 155 s.
- Profile an election year (year 4, 2028), not year 1. `--cpu-prof` makes a year about 1.35 times slower; convert profile seconds before you quote them.
- A cloud container has 4 cores and about 15 GB. Two heavy runs at once is the limit; a third, or a long save beside them, gets killed for memory near 4 GB each (Oct 30).
- Two checkouts make alternating cheap: the full clone detached at the base and your worktree at the head, with a small script that runs `speed:year -- --years 1 --exclusive --out <side-place-round>.json` for each place, base then head, one at a time (Nov 15, views thread: three places, twice each, in about 25 minutes). Read the script's done file before quoting: a script started with `setsid nohup` stopped after one run when the session's worker restarted (Nov 15), while the Bash tool's own background mode reports when it ends.
- Compare times only alternating base and head with nothing else running, twice (base, head, base, head). A cut worth a few percent is inside one run's noise: build such cuts separately, then time them merged together and quote that.
- The Every place nightly runs four places at once on a 4-core runner with a 4 GB heap each, so its seconds run high. Replay a slow place alone with the nightly's own world seed and locality through the dev clock, as `scripts/core2-year/all-places-worker.ts` does (`speed:year --seed` draws a different world seed), and profile it. On Nov 1, Storrs, Connecticut's 1,075 s year was housing filling in every evicted counted household: full people went from 1,747 to 5,804 in a year, and every engine that grows with full people slowed with them.
- A test run ended by `timeout` can leave its worker processes running; the next `speed:year` then reads one year high (Nov 1, #6932 year 3: 49.7 s against 30.9 s alone). Check `ps` for stray vitest workers before a timing, and rerun an odd year alone before calling it slow.
- Hold heavy runs to two at once with a lock, not a process check: a wait loop on `pgrep -f` matches the command line of the watcher that runs it (Claude's Monitor tool, a shell wrapper) and waits forever (Oct 30). A two-slot `flock` gate that also waits for 5 GB free works, but it checks memory only at the start, so a run that grows past 4 GB can still be killed beside another (Nov 1, a two-year Ringwood, New Jersey run).
- A low-priority lane starves while workflows keep queueing proofs: on Nov 1 three investigation runs waited two hours behind the proofs and never ran. Run an investigation first, or give it a slot of its own for a set time, never behind a workflow.
- Before calling a run a hang, read where it lives. Ringwood, New Jersey's race-2 "stall" (Nov 1) was path-check living 22 months in one call with no progress lines while the heap grew about 70 MB a minute: a memory problem, not a loop.
- A process whose memory sits flat at its heap cap with no output is not stuck in a loop: the collector is thrashing at the limit (Ringwood, New Jersey, Nov 1: 8.4 GB, flat for 40 minutes). Read records per table, which `speed:year --out` writes for each year, to see what grows.
- A probe script that builds its own world must build the same one `speed:year` plays: `buildBenchWorld(drawPlace(seed, "speed-year").seed, gameStartDate(), { twoLevel: true, placeKey })`, not `buildBenchWorld(seed, …)`. On Nov 4 three Arcadia, California probes built from the bare seed and measured a lighter world (an election-year log of 224,834 rows against `speed:year`'s 342,693, and a 2.3 GB heap in early 2028 against 3.8 GB at the app's limit), so their month-by-month numbers had to be withdrawn.
- A heap snapshot at the limit (`--heapsnapshot-near-heap-limit`) needs about as much memory again to write; at a 4,096 MiB heap in a cloud container the process was killed while writing (exit 137, an empty file, Nov 4). Count records per table and their estimated bytes instead.

## Prove it changes nothing

- `--proof-out` writes dev mode's records proof (`src/bench/dev-proof.ts`): a digest per table over everything a world keeps, every core table, engine table and engine runtime part, the counted population included. The receipt's fingerprint is that digest.
- Take both proofs on the same main: merge one pinned main commit into the branch, run that main and the branch one after the other, same seed and years. `compareProofs` names each differing table, its row counts and the first differing id.
- A pure speed cut shows 0 differing tables. A fold shows only its own tables.
- A unit test with its own small world proves an edge, never sameness in play.
- A behavior change (not a cut) gives the records proof's count of differing tables and why, and compares the item's own records one by one against main. On Nov 1 the evicted-counted change differed in 287 tables, because thousands fewer people were filled in, but the first removal day's 140 case ids and placements matched main exactly.
- Pin one main for a batch of units, so one main baseline proof serves all of them. A unit stacked on another branch is proved against that branch's own proof, so only its own tables differ.
- When a checker suspects a branch makes a test that fails by draw fail more often, prove it in the checker's own places: `speed:year --place <key> --years 1 --proof-out` on main and on the branch, one pair per place. Equal digests in every place settle it, and say more than rerunning the test (Nov 1: the drives branch in four places).
- A byte-identical one-year proof covers only the paths its one world takes: on Nov 27 (Lawmaking 5) an import swapped to a same-named function (`reachParameter` exists in both law reach group A's records and group B's people file) read the wrong table, the proof stayed identical, and the `daily-register` guard failed with "Unknown law-reach parameter". After swapping an import where the name exists in more than one file, run the guards, not only the proof.

## Find exact cuts

- Read a profile by inclusive time under one engine's entry, then ask what is computed again with the same inputs. Patterns that paid on Oct 29 and 30: a value recomputed inside a sort comparator (town halls, about 4%); an id search that tries every id taken that day (`keepWeighing`, 12% of a presidential year); a person built twice to read an id; a list sorted again though it only grows at its end; a per-call closure, which tsx names at run time (`keepNames`); a check that only tests need, run in play.
- A list grown by spreading itself for each item, `map.set(k, [...(map.get(k) ?? []), x])`, is quadratic in the group's size: the medical bills' grouping of about 20,000 counted households a month cost 11 s of a profiled year (Long Hill, Connecticut, seed m7b) and took year 1 from +7% to +31% against its base. Push into the list (Nov 1, 03873cbf37; records proof identical).
- What keeps a cut exact: the same reads in the same order (a first read can write, as an opening stance does), the same draws, the same float operations in the same order. A cache is keyed on everything it reads, lives beside the state (a `WeakMap` keyed by the world or store), never in a saved field, and resets when what it reads changes (the date, a table's write count). A check that only guards may skip in play under `bookkeeping()`; under bookkeeping, which tests run, it runs as before, or the old path runs beside the new one and must agree.
- After merging main into a speed branch, check each new store method or write path against every counter or index the old one now updates. On Oct 30 an owned put added beside `put` skipped the store write count main had just added for the laws cache; the records proof stayed identical, a verifier caught it, and a test that fails without the count fixed it.
- Have a second agent review each cut for exactness from the diff and the code before the PR, then prove it with the records proof.

## Fold what grows

- Under the Oct 30 01:55 ruling (keep what play reads, summarize the rest once it closes) the CTO ruled at 04:14 that folds are built, not asked: agree each reader's window with its owner (`docs/coordination/CREW.md`), and go ahead on a yes or after an hour with no answer. Name the readers and windows in the PR body. One fold per PR.
- For the campaign and voting tables, `governing-measurement` lists which are per race and which are per person. Impressions are one row per voter and person, carried across races, so they never fold at a race's close.
- Sweep every reader of the table, its indexes and its query functions. The dev trace's `findRecord` reads any engine table by id, so a row moved to another table of the same engine is still found.
- Before proposing a fold, read the engine's own retention: `src/core2/decision-detail.ts` already drops circle-only log records after `circleActRetentionMonths` (`retainLog` queues them). A reader sweep lists who reads, not what is already dropped; on Oct 30 an event-log fold that already existed went to four owners and had to be withdrawn.
- The fold's test reads the same answers before and after (a standing, a scene's check), and folding twice changes nothing. Its records proof differs only in the folded tables.
- Map every reader before proposing a fold, then have a second agent check the map. On Nov 1 every check found readers the map had missed:
  - a town hall row keeps each attendee's cause id;
  - campaign summaries share an id with impressions, so the trace never reaches them;
  - opening-era promises and attack-ad viewers read promise facts;
  - a closed race's messages are still read for one window, because filings stay on the ballot after the count.
    Send each owner only their part, with file and line.
- A folded row can live inside a summary. The CTO ruled (Nov 1, 23:40, OWNER-DECISIONS) that dev mode's `findRecord` resolving a folded term or race id to its entry in its seat's summary meets "the trace reaches any table by id". The conditions:
  - each entry keeps every field a reader reads;
  - the player's own town, and every race or term the player, their household or their circle took part in, stay as rows;
  - each reader's window is agreed first;
  - the proof shows screens, scenes, cards and the trace reading the same.
- Fold into totals, not to nothing, when a reader may want the amounts. Itemized cash receipts fold into per-person, per-kind yearly totals (CTO, Nov 1). Open obligations, observer rows, and any receipt a kept fact, pledge or law's chain proof names, stay.
- Before calling a table a grower, check whether it keeps a row per event or a row per thing. Medical bills put each month's bill under the household's own id, so the table holds one row per household however long the save runs (Nov 1).
- When a merged feature may grow records, run `speed:year --out` on the merge commit's two parents and compare records per table, year by year. On Nov 1 that showed seating every legislature adds office terms and race returns every election, not once per seat: Kirkman, Iowa, 367,386 to 454,608 records at year 4.
- What grew in a Ringgold, Louisiana save by year 18 (runner, Nov 1, before round four's folds): folded campaign causes 611,382, door rows 454,211, the event log 349,804, itemized cash receipts 211,013 and campaign money 84,040. Both the base and the lives branch died of a full 8 GB heap in year 19. The player's circle grows over time, so anything kept per circle member grows with it.
- Totals that only grow overflow: the money journal's lifetime totals passed 2^53 cents in year 7 and now go to `bigint` past the safe range.

## Long saves

- A 100-year save needs a machine of its own: the long-run runner session (`docs/coordination/CREW.md`, when one is running) runs it and sends year lines to the CTO. `speed:year` writes its receipt as each year ends, with each year's heap, process memory and records kept, so a killed run keeps its marks.
- A measurement branch that merges unmerged fixes is merged by commit: take each head from `git ls-remote origin <branch>` and merge that SHA, since a helper copy's `origin/<branch>` can be stale.
- **A restored world that drifts from its original** (unit 9, Nov 4). Run a control first: two fresh builds of the same world, no save, played the same days. Only what differs in the save run and not in the control is the save's (two worlds in one process share the stopgap recorder, so `core.stopgapHits` differs in both). Then find the first day and field that split, and look for state the save doesn't hold:
  - A `WeakMap` or `WeakSet` keyed by the world that holds state across days (a mark such as "seeded" or "last roster size") becomes a saved part with `registerWorldMapPart`.
  - A cache built from the world's records becomes `registerDerivedCache`.
  - A cache keyed by records inside the world (a person, a traits object), which the restore refills in place, registers its reset with `registerRestoreReset`.
  - To find which one, patch `globalThis.WeakMap` in the probe before anything else is imported. Record where each map was made and which keys it set before the restore, clear chosen ones after, and halve the set. Clearing every map breaks the world, because module state and the cash host live in maps too.
  - When the split is a record that exists in only one world, wrap that world's Map `set` to print the stack that first writes the key.

## A new game's build and the bench server (Nov 17, Speed)

- **`ps` %CPU is a lifetime average, not what a process does now.** After a 45 s build that used 75 CPU-seconds, the bench server read 119% in `ps` falling to 76% over 30 s, while the server's live CPU from `/proc/<pid>/stat` deltas was 0% (Nov 17, item 1 on #9747: "the bench stays at 124% CPU" was this). Read live CPU as the change in `utime+stime` over two seconds, per thread from `/proc/<pid>/task/*/stat`, before calling something a leftover.
- **A per-step profile of the build:** stop and restart the inspector in the build's progress callback only at the steps you want. Stopping and restarting it at every one of 11,168 reports hung the probe for ten minutes. Select a warm-up day by its ordinal (`stage === "warmup"` and `Math.floor(done)`), never by its printed label, whose fraction shifts between runs.
- **A read that rebuilds a list only to confirm nothing changed is the first thing to count.** `organize` rebuilt a chamber's member list on every committee and leader look-up (66,461 calls in 30 days at Epping, New Hampshire, 0 reorganizations). Keep the last answer stamped with the date and the `writes` counts of the module stores the list reads (`api.moduleState(id).writes`); reread under `bookkeeping()` and check it agrees, and reread while `tableTraceOn()` so the trace sees every reader (#9824).
- **A sort inside a per-member loop is quadratic in the body.** `knownThrough` sorted the whole 400-seat chamber once per member, with a date parse in every comparison (731 ms to 84 ms when the rank and keys were worked out once, #9836). An `Intl.Collator().compare` gives the same order as `localeCompare()` with no arguments.
- **Run the base side of a proof from a second worktree on main,** not by copying the base file over yours: a swapped file shows as an uncommitted change for the whole run, and the stop hook asks to commit it.

## Stop condition

Done when every timed claim names the place, seed, years and machine, every speed PR carries an identical records proof (or a fold's named tables), and the item's done-when lines each have that evidence.

- **With and without in one script (Nov 15).** Save the changed file and its base version (`git show HEAD:<file>`) beside each other, then loop place by place and round by round, copying one over the working file before each `npm run speed:year -- --seed <s> --place <key> --years 1 --exclusive`, with the changed file restored at the end. Run it in the background and start nothing else while it runs (about 25 minutes for three places, two runs a side). The records line also shows what the change adds (a per-death row added 7 to 28 records a year).

## A long build that must report as it goes (Blockers lane, Nov 17)

The loading bar can only move between steps the server yields, so a long block holds it still. The pattern that worked for the warm-up, the pre-start history, the day loop, the opening population, the offices and the sitting sessions: give the function a stepwise twin (`function*` that yields its share done, 0 to 1, between its own parts) and make the old function walk the twin to the end (`for (const step of twin(...)) void step;`), so every other caller is unchanged and there is one body. Prove the world is the same by hashing what it wrote before and after on two seeds (the pre-start history and each person's place, job and household; the warm-up set back to its old length so only the stepping differs). To find the slow step, time the gaps between the build's reports (`buildBenchWorldInStages` with an `onStage` that records `Date.now()`), then profile just that step: start `node:inspector`'s Profiler when the step before it reports and stop it at the next, and list the time under one function's children. A fixed report point does not keep up with town size: a step that is short in a small town is seconds in a large one, so the cure there is making the step cheaper (`speed-work`), not more report points.

## Unattended-world changes: the speed table

A change to anything that runs without the player watching (monthly engines, skipped time, counted groups) carries two tables in the PR body: year 1 of `npm run speed:year`, and time per record, each at three drawn places, with and without the change. Container noise is 10 to 20 percent, so one process at a time and say the machine. A change that makes a year more than 20 percent slower than its base fails the bar even if each table looks small.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 17:38Z (#9921, Pins): paired-performance read 1.243 against 1.2 while a local year had shown +8.6%. Cause: a cache keyed on a whole module's write count (`officials.writes`) was thrown away on every write, and each miss re-read all 56 states. Key a cache on what the value actually reads, and measure with `scripts/core2-guard/paired.mjs` against CI's base, not a year at another place.
- Nov 17, 02:09Z (#9784): a per-day cost that grows with a bigger set is a hot spot even when the counts are right. Cause: work repeated every day on data that rarely changes. Do it once, or only on change, and post the before and after at the CI guard's place and seed.
- Nov 18, 05:30Z (#10088, American Fork, Utah): founding by demand took a 35,000-person town from 32 firms to 409 in a month, and a month's play went from about 16 s to 25 to 77 s. Cause: daily firm work scales with the firm count. Keep daily work near the player's focus and batch the rest; do not cap the firms.
- Nov 17, 23:40Z (#9921): `paired-performance` read 1.306 on a pull request that had merged the train. Cause: CI measures main against the train plus the pull request. Measure the pull request alone with `node --import tsx scripts/core2-guard/paired.mjs --base <the train commit it merged> --head <its head> --output <a path outside the checkout>`; the place is drawn from the head commit.
- Nov 17, 23:55Z (#9921): a monthly read over every adult and every question cost 5.2 s a month. Cause: per-question lookups, and a counted group's shared row read again for every member. Work out per-question values once, read a group's row once per group, and prove nothing changed by hashing the written rows before and after.
- Nov 18, 02:40Z (#9967): a local run of two D.C.-sized worlds at once lost a vitest worker ("Timeout terminating forks worker") on a 15 GB container. Cause: two large worlds in memory at once. Run one large world at a time (one lock), and treat a run that lost its worker as no result.
- Nov 26, 07:50Z (Past and day one, map row 14): the loading screen's share of the century and of each engine's day-one work is one profile away. Cause: sizing a change by reading code guessed wrong about where the build's time goes. Run `node --cpu-prof --cpu-prof-dir=<scratch> --import tsx <a script that calls buildBenchWorld(seed, gameStartDate(), { twoLevel: true })>` in a fresh process, then sum each node's self time under the function name you want (`runLegislatures` 4.5 s, `runCentury` 1.2 s, `openSession` 0.3 s a session, of a 16.8 s build on one seed). Time one seed per process: the century is cached per seed, and a large place alone took 47 s.
- Nov 27 (Core): tests run in a worktree while a background job (a branch checkout for a records proof) swapped its branch gave false failures, one red test per file the swap changed. Cause: two jobs, one working tree. Give the proof its own worktree (`git worktree add`), or run the tests after it ends.
- Nov 27 (Doors): an identical records digest from `speed:year` did not prove a change to the director. V8 coverage of a one-year run showed the director files loaded and none of the 34 switched read functions called, because a world with no player plays no scenes. The digest proves engine changes (news, past); for the director, cite the tests that play a scene. Coverage comes from `NODE_V8_COVERAGE=<dir>` on one run that exits on its own; a run killed by `timeout` or for memory writes none.
- Nov 27 (Doors): in a 15 GB cloud container, a four-year `speed:year` (about 3.7 GB), two vitest fork workers (2 to 3 GB each) and `npm run typecheck` (a 5.5 GB heap) at once got the proof and the typecheck killed for memory (exit 137). Run at most two heavy jobs at a time.
- Nov 27 (Past and Day One): a structure-only pull request's proof is the records proof (`npm run speed:year -- --seed <s> --place <key> --years 1 --proof-out <file>`) on the base and on the head at three places drawn by `drawPlace`, with identical files. Four pull requests said "drawn" for places typed by hand, and the advisor caught it. Typed places are fine as extra checks, never called drawn. Several structure-only branches can be merged into one scratch branch and proved in one run; that proves them together, and a difference needs a bisect.
- Nov 27 (Past and Day One, #10717): a new kept table needs its line in `docs/design/daily-register.md` the day it lands, or the daily-register guard fails at whatever place it draws (it lists every module's tables). One row: id, flat or grows, what a row is, rows a year, approval.
- Dec 1 (Speed, the owner's waits): the wait after a press is the page's reads, not the press. `act()` in `src/bench/play.mjs` fires `/api/scene`, `card`, `journal` and `news` at once on a single-threaded server, so a screen clicked meanwhile waits behind the slowest, the scene read (14 to 20 s in a Marietta, Ohio life). Time a saved life with `scripts/speed-requests/time-replay.ts` (server), `time-browser.mjs` and `time-after-press.mjs` (browser), and profile one read with `profile-routes.ts` and `read-profile.mjs` (pull request #11152; run them from a checkout that has it). tsx hands V8 one line per file, so a profile's line numbers all say 1: find the line by the function name.
- Dec 1 (Speed): a bench server writes its save into `OCD_SAVE_DIR` after every move, so a second run from the same folder replays the first run's end, not the save you meant. A base tree and a fix tree showed 53 s against 2 s for the same Continue until each got its own folder with a fresh copy of the save. The same goes for a copy of the owner's saves kept in `/tmp/ocd-saves`: it had grown by my own presses (51 and 56 requests, not the owner's 43 and 52), so count a save's commands against `docs/coordination/wave-dec1/saves` before quoting a total.
- Dec 1 (Speed): when the records digest cannot judge a change (the director, a read route, the page), `profile-routes.ts` prints a body hash for each reply; identical hashes across the base and the fix on the same save are the equality proof. An engine change also gets the records proof at three `drawPlace` seeds (`speed:year -- --seed <s> --years 1 --proof-out`, base then head).
- Dec 1 (Speed): `preStartHistory` with a `kind` walked the whole 1925 to 2025 history on every call, once per law, and was 16 to 27 s of the Bills tab and about 17% of a Marietta life's days. Rows are listed by kind once per history array and dropped on every write path (pull request #11202, `src/core2/pre-start-history.ts`). `historyOf` with no `kinds` returns every row of a person: pass `kinds` when a reader reads a few (`recordedAct`, scene read 20.6 s to 2.2 s, pull request #11203). A `history.filter(kind)` inside a loop is the same bug.
- Dec 1 (Speed): a new test file needs its line in `tests/guards/families.json` the same day, or `guards` is red on the pull request (`pre-start-kind-index.test.ts`).
- Dec 2 (Speed): a records proof compares two proof files only when both worlds were built from the same main. A base taken from an older checkout than the head's merge differed in `core.households` and `part.core2-residents` with no code of the change in sight; a detached worktree at the head's main parent (`git worktree add --detach <dir> <parent>`, `node_modules` linked) made all three seeds identical. Make the base from the head's own main parent.
- Dec 2 (Speed): the year that is over the bar is read from a slice of one four-year profile, not the whole profile. `speed-requests/read-profile.mjs --from <s> --to <s>` takes the seconds between two `recordProof` runs (a throwaway script can find them: the samples whose stack has `recordProof`); the proof and the hash sit outside the timed year. Subtract the year before it to see what the election adds.

## More in this folder

Read each file here when its moment comes:

- `references/cases.md`: when a year is slow and the cause is not in this page, when you time a change of a few files, or when a test's wait or a golden-path row is slow.
- `references/memory.md`: before you fold or drop a table for memory, and when a long run runs out of memory.
- `references/heavy-runs.md`: before a long, memory-heavy run in a cloud container.
- `references/cadence-and-summaries.md`: before you make an engine step daily or keep a growing table.
- Nov 27 (Core, 4 cores and 15 GB): the records proof (an 8 GB heap) run beside a typecheck or a vitest run was killed by the kernel (exit 137, "killed for lack of memory"). Run one heavy command at a time; a calendar test that took 90 to 850 seconds beside the proof timed out and proved nothing.
