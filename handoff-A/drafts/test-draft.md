# Tests and proof

## A test that builds a world

- Draw with `drawPlace(seed, purpose, accept?)` from `scripts/core2-year/place.ts`; it returns `key`, `seed`, `name` and `state`. `tests/golden-path/place.ts` has a different `drawPlace`. When the game's data limits where a case can happen, filter with `accept` before building anything.
- The drawn place may not hold the case yet. Advance until the action itself succeeds, not until a list is non-empty, then draw again. Filing windows open on different days by place (`advanceToFilingOpen` in `tests/support/gov-test-clock.ts`).
- Bound every draw loop (about twelve), because vitest's timeout cannot stop a synchronous one. Fail with the list of places passed over and why.
- Pick the person by what the records say (who knows someone, who is in the law's band), never "the first" row. People on inactive tiers are left out of some counts.
- Print place and seed with `process.stdout.write`; `console.log` is swallowed. Read the seed from `GOLDEN_PATH_SEED` when set. Some tests use another variable, so search the file for `process.env`.
- `buildBenchWorld` passes over a place where nobody can be the player only when you did not name the key; catch `NoPlayerHereError` if you did.
- Long waits run much faster with `setBookkeeping(false)`, restored in `finally`.
- Cases that move the date share a world; wrap them in `snapshotWorld` and `restoreWorld`.
- Reach the case through what a player's press calls. Calling a writer proves the writer, not that play gets there, so say which you did.
- Put the player in the circle before the event happens; the engine drops records about strangers.
- `advanceCore` refuses a controlled person, and the director only stages scenes for one; play with `advancePlayerV1`.
- Keep one world in memory at a time.

## What to assert

- Do not assert that a world lands in a real band. Assert the relationship inside that world (who moved more, and which way), then flatten the relationship in the engine and see the test fail.
- In twins, compare only items whose inputs match, because twins drift.
- Compute the rule independently; a copied engine expression passes with the engine's bug.
- A check that accepts an empty set, sits inside `if (found)` or says `>= 0` proves nothing.

## When a test is red

1. Get test, place, seed and assertion from the log.
2. Run it on main's current head at the same seed. An untouched test showing green in CI may never have run.
3. Print what the place holds and why each candidate was refused, to tell a thin place from a defect.
4. Failing every time on a seed is not a race. For a bisect on merge commits, use `--first-parent`, classify on the test runner's own summary, and exit 125 on unrelated errors.

A memory kill (exit 137, "Worker exited unexpectedly") is no result. Rerun alone. CI uses node's default heap, so reproduce a CI crash with `env -u NODE_OPTIONS`.

## Proving it in the running game

Run the changed files' checks and every guard:

```
node .claude/skills/verify/scripts/verify.mjs
```

Reach a screen by playing and save a 1440x900 screenshot:

```
node .claude/skills/verify/scripts/verify.mjs --screen politics/Metrics --dev --out <dir>
```

- `--screen <tab>[/<button>...]` is a rail tab (`who`, `journal`, `calendar`, `money`, `politics`, `news`, `people`, `travel`, `guide`) then button words; repeat it for more screens. `--dev` turns dev mode on.
- It starts the bench if port 3000 is silent, plays a new life through the opening in a drawn place, and prints the place, seed, picture paths and a `Verified:` line.
- `--place <key> --seed <seed>` replays one world. Also `--base <ref>`, `--typecheck`, `--no-guards`, `--observe`.
- Exit 1 is a failure; exit 3 means a stage did not run, which is not a pass. In a cloud container set `BENCH_BROWSER=/opt/pw-browsers/chromium`.
- For a longer path, start lives with `startLife(page)` from `tests/support/start-life.mjs`, or run the walks in `scripts/play-walks/`, which write down every line a new life shows.
- The bench reads TypeScript and data files once, so restart it after changing them.

For an engine change, run a year in `buildBenchWorld(seed, gameStartDate(), { twoLevel: true })` and name the record another engine read. If the fault was seen in a particular place, replay that place before drawing others. Dev mode's bill card ("What came of it", "Follow the money") shows a law's reach and where money went.

## Helper copies

A full copy is about 3.3 GB. Give a helper a sparse one without images: `scripts/storage/helper-checkout.sh new <dir> <branch>` (add `--keep-images` for picture work), or `narrow <dir>`. Then check `git log -1` there, since the copy can start on the wrong commit. Pass a new branch name, never `origin/...` or a SHA, and run `git worktree list` before reusing one, because copies can share branches.
