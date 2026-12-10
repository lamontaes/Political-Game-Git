---
name: verify
description: >
  Verifies a change before each commit and before a pull request: runs the
  changed files' checks and every guard with one script, and when the change
  touches what the player sees, starts the bench headless, reaches the screen
  by playing (dev mode allowed) in a drawn place and saves a screenshot for
  the pull request's stamp; also the longer play walks that write down every
  line a new life shows. Use before every commit that changes code, before
  marking a pull request ready, and whenever you need to see a screen in the
  running game. Not for the full suite or the heavy runs (merger, speed-work)
  or the second session's check (done-proof, seen-in-game part).
---

# Verify

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

The CTO's rules of Nov 16 (#9747, skill `done-proof`): done means seen in the running game, and every pull request says how it was verified. This skill is the fast, runnable half of that: one command for the checks a builder runs, and one flag for the screenshot. Claude Code runs a project skill named `verify` before each commit on its own, so the default run is kept to the fast set.

## Run it

From the checkout's root:

```
node .claude/skills/verify/scripts/verify.mjs
node .claude/skills/verify/scripts/verify.mjs --screen politics/Metrics --dev
```

- **No flags:** the changed files' checks, then every guard. The checks are the focus stages that `scripts/agent-test-cadence.mjs` plans for the files changed against `origin/main`: the changed test files, `zero-dice` and `zero-real-data` for engine files, `old-imports` for code, the pool check for pool items, `test:skill-ops` for instruction files. Then `npm run guards`, with `CHANGED_FILES` set as the CI guards job sets it.
- **`--screen <tab>[/<button>...]`** (repeatable): the ring tab's `data-tab` name (`politics`, `who`, `calendar`, `news`), then the buttons to press in its sheet by their words. The script starts `src/bench/server.ts` when nothing answers on port 3000 and stops it after, starts a new life in a drawn place with `startLife` (`tests/support/start-life.mjs`, which plays the opening as a player does), opens each screen and saves a 1440x900 picture.
- **`--dev`:** dev mode on (`devModeOn`, `tests/support/dev-setup.mjs`) before the screens.
- **`--place <key> --seed <seed>`:** replay one place and seed, only to reproduce a red. A drawn place is the default and the rule (`drawn-place-tests`).
- **`--out <dir>`** (logs and pictures; default a folder in the system temp directory named for the head), **`--base <ref>`**, **`--no-guards`**, **`--typecheck`**, **`--observe`** (report only, always exit 0).

It prints one line per stage, PASS, FAIL, SKIPPED or DID NOT RUN, the drawn place and seed, the picture paths, and a `Verified:` line to paste into the stamp. Full logs stay in the out folder. Exit 0 means every stage passed, 1 a stage failed, 3 a stage did not run.

## What to do with the result

- **Before a commit that changes code:** run it with no flags. A red in a file you changed is yours; fix its cause. A red that is also red on clean main is named in the stamp as red on main too.
- **Before a pull request that changes a screen:** add `--screen` for each screen it changes, put each picture in the pull request beside its mock or the owner's words, and paste the `Verified:` line into the stamp (`done-proof`, section 8).
- **DID NOT RUN is never a pass.** Say which stage did not run and why (no bench, no browser, no merge base). Never swap in a mock, a stand-in or a guess.
- **Three real attempts at a red's cause, then stop** and post "for the CTO" on the crew's thread (`done-proof`, section 4). A rerun is not an attempt.
- **In a cloud container:** set `BENCH_BROWSER=/opt/pw-browsers/chromium` (the script also finds that path itself) and `OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14"` for npm.

## How this fits the owner's Oct 29 rule

AGENTS.md, "Builders build; checkers check": a builder runs only the test files it wrote or changed. Under `done-proof` (CTO, Nov 16) the fast set also runs before a pull request: the changed files' checks and the guards. This script is that fast set. Typecheck, the full suite and the 20-year run stay with the checker and the merge desk (`merger`); `--typecheck` runs it here only when asked.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do.

- Nov 16, 23:52Z: a British spelling in a skill turned `guards` red on every pull request. Cause: the English guard reads skills too. The default run includes the guards, so it catches this before the commit.
- Nov 16, 23:52Z (#9753): eslint failed with `'URL' is not defined` in a browser check. Cause: `no-undef` reads `.mjs` files, this one included. Declare exactly the globals a script uses on its `/* global */` line.
- Nov 17 (Screens): a check that clicks into the room before the opening talk ends finds the address still speaking. Cause: the opening plays first. The script starts every life with `startLife`, which plays it, and never Skip scene.
- Nov 27 (People, #10771): `tests/guards/current-pointers.test.ts` fails three tests in a cloud session on a clean base, so the red may not be yours. I first blamed a sparse checkout; it is not sparse (`git sparse-checkout list` says so) and I did not find the cause, only that the three names (the replaced list, a pointer to a missing path, a count to lower) fail the same way without your change. Run the test with your change stashed (`git stash`, run, `git stash pop`) and compare the three names before you read the failure as your own.
- Nov 17 (Speed): the bench server "at 124% CPU" after a build was `ps` reading a lifetime average. Cause: a misread, not a leak. The script stops the server it started, so nothing is left running.
- Nov 17, 21:05Z (History, #9976, fixed by #10044): `families` went red on the train after a fold because a dev view imported engine files directly (`appointments.ts`, `electorate-places.ts`, `modules/parties.ts`). Cause: a file reaches another family only through that family's entry files (`tests/guards/families.json`, `entry`). Re-export what you need from the entry (`modules/officials.ts`, `modules/elections.ts`), and run `npx vitest run tests/guards/families.test.ts` before pushing any change that adds an import.
- Nov 17, 21:50Z (History, #10057): a new row in dev mode's opening view left the whole view empty, and the screenshot timed out waiting for rows. Cause: every row in `src/bench/dev-views/opening.ts` needs its entry under `rows` in `opening-sources.json` (the view says which is missing), and the bench server reads that file once at start. Add the entry, then restart `npm run bench` before the screenshot.
- Nov 24 (Dead stops tracer, #10533, fixed by #10583): main went red on typecheck (`ledger.ts` TS18048, an optional `JobInput.hourlyMinor` read) though the builder had typechecked. Cause: `npx tsc --noEmit -p tsconfig.json` does not cover `src`; the real check is `npm run typecheck` (scripts/dev-lab/typecheck.ts over the `tsconfig.<area>.json` projects). Run that, or `verify --typecheck`, before calling a change typechecked.
- Nov 27 (Elections, #10732): `npm run guards` reads `git ls-files`, so a file you just added and have not `git add`ed is invisible to the families guard; it passed on a split that put ten new files over their import baseline until they were staged. `git add -A` before running the guards.
- Nov 27 (Elections): the script's changed-file stage runs the tests the cadence plans for engine files, and for `src/core2/modules/*.ts` that includes `tests/src/core2/realistic-not-real.test.ts`, which takes over ten minutes and is red on the train for reasons unrelated to a structure-only change. Run `npm run guards` (about 5 minutes) and the tests you wrote directly, and do long runs in a sparse copy (`helper-checkout`) so the main tree stays editable.
- Nov 26, 09:55Z (History, #10665): a type error reached a pull request whose parent branch had typechecked. Cause: the child added one call (`linkLines` given the Journal's own moments, a `Map<string, JournalMoment>` where `ReadonlyMap<string, Moment>` was typed) and only the parent was checked. Run `npm run typecheck` on each branch right before opening its pull request, and again after merging another branch into it; a stack's checks never carry up.
- Dec 2 (Story lead): a scratch tsconfig for files no project lists (scripts/words, scripts/story) that extends tsconfig.app.json stops at "Cannot find type definition file for 'vite/client'" before checking anything, and a filter on `error` lines that drops that one reports clean. Set `"types": ["node"]` and `"typeRoots": ["<repo>/node_modules/@types"]` in it, and see a planted error fail before trusting a clean run; a parameter named `body` that shadowed a local slipped through for a day this way.
- Nov 26 (History): the Nov 24 trap again, with `npx tsc --noEmit -p .`: it printed only TS6310 (a referenced project may not disable emit), which read as a pass. And `npm run typecheck` ran out of heap at `--max-old-space-size=3500` in a cloud session; give it 5500.
- Nov 27 (History, map row 4): `npm run typecheck` passed while a test still read a field the change deleted (`graduationResults`' `.passed`, in tests/src/director/home-work-facts.test.ts). Cause: tsconfig.app.json leaves `src/**/*.test.ts` out of the typecheck, so the read was undefined at run time and failed only at a drawn seed that reached it (be300fce41a06a7b68c1, Goshen, Utah). When a change deletes or renames a field, search the test files for it too.
- Nov 26, 12:58Z (History, #10670): a news screenshot from a light helper checkout showed an empty picture box above the story. Cause: the checkout leaves out the repository's image files (skill `helper-checkout`), so the bench serves no picture; the game has one. Say so beside the picture, or take it from a full checkout.
- Nov 27 (People, #10700, #10698, #10722): three checks failed that the changed-file tests do not run. A new test file under `src/core2` needs a family in `tests/guards/families.json` (and CODEOWNERS regenerated with `node --import tsx scripts/guards/codeowners.ts`), a file that another family imports needs an `entry` row, and a file moved to a new name needs its row in `tsconfig.node.json`'s file list (TS6307 from `npm run typecheck`, which the guards do not show). A new path that uses the British spelling of "catalog" fails the American-English guard even inside a path. Run `tests/guards` and `npm run typecheck` once after a move or a new file.
- Nov 27 (Screens, #10713): a screen that began importing a door file (`modules/credit.ts`) turned `families` red ("2 imports inside other families, 1 known"). Cause: the file was in its family's paths but not in its `entry` list, so the import counted as deep. The door's own engine session adds the file to its family's `entry` in `tests/guards/families.json` in the same pull request as the door, and lowers each baseline count it shrinks, which the "only shrinks" test names (`housing.ts: lower 6 to 4`). Never raise a count.
- Nov 27 (Screens, #10704): the smoke test's new click found `Escape` with the Calendar open closes the sheet and does not open Options. Cause: one sheet at a time. Close it with `sheet-close` and wait for `sheet` to be hidden first. Dry-run a smoke block's clicks on the bench in Chromium from the smoke's own state (New world, opening playing) before CI does; only a check on the developer's own routes (a 403) cannot be seen there.
- Nov 27 (Screens, #10704): the packaged app's smoke test has run on every pull request that changes a file under `desktop/` (`desktop-package.yml`, `pull_request` on `desktop/**`), on Mac and Windows. Read its "Play the packaged app (macOS)" step on the pull request for the packaged proof; Electron is not installed in a cloud session, so it cannot be run there.
- Nov 27 (Offices): `npm run release:check -- --mode pr` stopped in a cloud session with "Could not run 'git rev-parse --verify <sha>^{commit}'", and after fetching that one commit with "Cannot relate compared branch point … to rollout cutoff". Cause: the clone is shallow, so the check cannot find the release cutoff's ancestry. `git fetch --unshallow --filter=blob:none origin main` (34 s, no file contents) fixes it and the check then passes.
- Dec 1 (Board mock, #10576): a test moved with `git mv` failed in CI on its old import paths though it passed locally. Cause: `git mv` stages the file as it was; the import rewrite made after it stayed unstaged, so `git commit` without `-a` carried the old text. After a move and an edit, `git add` the moved file and check `git show HEAD:<path>` before pushing.

## More in this folder

Read each file here when its moment comes:

- `.claude/skills/verify/scripts/verify.mjs` (the same file sits under `.agents/skills/verify/scripts/`): the script; `--help` prints its options.
- `references/play-walks.md`: before a build goes to the owner, after a train of screen or words pull requests, when reading a words or screen pull request on screen, or when someone says the game says nothing.
