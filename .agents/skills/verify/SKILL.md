---
name: verify
description: >
  Tests and proves a change: writing a test that builds a drawn world, tracing
  a red test, reaching a screen by playing and saving its picture, moving or
  deleting a file, and setup traps in a cloud session. Use when writing or
  fixing a test, when a check is red, and before opening a pull request.
---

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
   CI's `unit` job runs only the test files a change touched, so after a data or bank edit run the tests that read it yourself.
3. Print what the place holds and why each candidate was refused, to tell a thin place from a defect.
4. A check that fails only sometimes is run several times, counted and fixed at its cause, never retried until it passes. Failing every time on a seed is not a race. For a bisect on merge commits, use `--first-parent`, classify on the test runner's own summary, and exit 125 on unrelated errors.

A memory kill (exit 137, "Worker exited unexpectedly") is no result. Rerun alone. CI uses node's default heap, so reproduce a CI crash with `env -u NODE_OPTIONS`.

## Proving it in the running game

Before you push, commit and run the gate. It runs formatting, lint, types, every guard, the release note and the changed tests, opens a new life when the game changed, and ends with one GATE line and the line for the pull request:

```
npm run gate
```

It refuses uncommitted work, and a step that did not run makes the answer no. It does not run browser checks or unchanged tests that use your files; this runs the wider stages planned for them:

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

## Moving, renaming or deleting a file

1. Prove nothing uses it: search for its path, its name, dynamic `import(` and loaders that read a whole folder.
2. Add the old path to the `replaced` list in `docs/current.json`, saying what stands in its place or that nothing does.
3. `git add -A`, then `node --import tsx scripts/current/repoint.ts`, which marks pointers to gone paths, and `node --import tsx scripts/current/write.ts`, which writes `docs/CURRENT.md`. Pointers to a path that has a replacement are fixed by hand.
4. `npx vitest run tests/guards/current-pointers.test.ts`. When it says a count is stale, lower it in the baseline; a count never goes up.
5. A new engine file needs its family in `tests/guards/families.json`, then `node --import tsx scripts/guards/codeowners.ts`.

## Setup traps

- Never give vitest or eslint a file list that can be empty, because with no files each runs the whole repository. Print the list first.
- `npm run typecheck` is the type check. A bare `npx tsc` reads the wrong project and can print nothing. Test files are not typechecked, so search them when you rename or remove a field.
- `npm run release:check` needs history. If it can't find a commit, run `git fetch --unshallow --filter=blob:none origin main`.
- `npm run guards` reads tracked files, so stage new ones first. It takes about 90 seconds on a four-core cloud session; `npm run guards -- <id> <id>` runs some.
- `npm run pool` writes to main by checking out a temporary branch in your tree, so commit first and never run it beside a test.
- A pull request body written in a shell goes through a quoted heredoc, or the shell runs every command it names.

## A second tree

Helpers make no copy of the repository. When you must compare with main, a full copy is about 3.3 GB, so make one sparse tree without images, `scripts/storage/helper-checkout.sh new <dir> <branch>` (`--keep-images` for picture work), check `git log -1` there, and remove it when you are done.
