---
name: current-pointers
description: >
  Keeps one place that says what is current (docs/current.json, read as
  docs/CURRENT.md; owner, Nov 11) and every doc, rule, skill and code comment
  pointing at paths that exist. Use when you move, rename, replace or delete a
  file or folder, add something at the top of the repository, or see
  tests/guards/current-pointers.test.ts fail. Not for what may be deleted
  (remove-a-stopgap); rulings and other records are never rewritten.
---

# Current pointers

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

Owner, Nov 11, 2026: "updates all documents so that nothing is pointing at
anything old, and have somewhere as like a master updater or something, to
where in the future old things aren't pointing at all different things at all
different times."

## The one place

- **`docs/current.json` is the master file.** It holds four lists:
  - `current`: the current thing for each kind (the guide, the rulings log, each engine, each screen kit, each bank, each check).
  - `topLevel`: one row for everything at the top of the repository, with what it is.
  - `records`: the files that keep what was said or shipped. They are never rewritten, and the guard does not read them.
  - `replaced`: every path that was replaced or removed, what stands in its place, when and why. A row stays forever.
- **`docs/CURRENT.md` is the same thing as a page.** It is written by `node --import tsx scripts/current/write.ts`. Change the JSON, then run the command; never edit the page.
- **The guard is `tests/guards/current-pointers.test.ts`.** The scanner behind it is `scripts/current/pointers.ts`.

## When you replace, move or remove something

Do all of this in the same pull request as the change:

1. **Add a `replaced` row:** `old` (the path that is gone), `now` (the path that stands in its place, or the commit to restore it from when nothing does), `when` and `why` in one plain sentence.
2. **Change the `current` row** when the thing you replaced was the current one of its kind.
3. **Fix every pointer to the old path.**
   - **Removed, with nothing in its place:** run `node --import tsx scripts/current/repoint.ts`. It marks every pointer to it with " (removed)" after the path, in documents and in code comments. The guard does not count a marked pointer when the replaced list covers the path, and still counts one the list does not cover.
   - **Moved or replaced by something:** search for it with `git grep -n "<old path>"` and change each by hand. The tool leaves these alone on purpose: a sentence may be sending a reader to the file, or talking about the old one, and only a person can tell which.
   - Leave the records alone.
4. **Run the writer and the guard:**
   - `node --import tsx scripts/current/write.ts`
   - `npx vitest run tests/guards/current-pointers.test.ts`

For archived reading links, use the existing archived copy when that is the document being cited. Leave quoted text and the rulings it records intact.

## When you add something at the top of the repository

Add a `topLevel` row that says what it is. Think first whether it belongs inside a folder that exists; a new top-level folder is rare.

## What the guard reads

- **Every tracked Markdown file,** and the comments of TypeScript and JavaScript files under `src`, `scripts` and `tests`.
- **A pointer is a path in backticks** that starts with one of the repository's own top folders. In a code comment a bare path with a file extension counts too.
- **Not a pointer:** a path with a placeholder in it (`<id>`, `*`, `{name}`), and a path followed by " (new)", which is a file an item will create. A path followed by " (removed)" is not one either, when the replaced list covers it.

## The count that only goes down

- **`tests/guards/current-pointers-baseline.json` counts, by area, the pointers that named nothing when the guard was written** (5,285 on Nov 11). An area's count may go down and never up; an area with no row may hold none.
- **To see an area's dead pointers:** `node --import tsx scripts/current/pointers.ts | grep "^docs/pool:"`.
- **After you fix or remove some,** lower the counts with `node --import tsx scripts/current/pointers.ts --write`. The guard fails until you do, so a fixed area cannot slip back.
- **Never run `--write` to make room for a new dead pointer.** Fix the pointer.

## Traps

- **A path in a test's string is not read; a path in its comment is.** Keep comments true.
- **An item that will create a file** writes the path as `` `path/to/file.ts` (new) ``.
- **A file whose name has spaces or special characters** is listed by git in quotes unless you ask for `-z`; the scanner does.
- **Deleting a folder of old reports lowers its own area's count and can leave pointers to it elsewhere.** Search the whole repository for the folder's name before you open the pull request.
- **A pull request written before a rule can break it on main.** The strip's pull request deleted five files and merged an hour after this guard did; four old documents still named them, and main went red. Whoever deletes a file runs the guard on main merged in, the same hour.
- **A guard that is red on main in many areas at once (Handoff, Nov 16).** A fold of two branches' baselines can leave the baseline lower than the real count, so no file or date says which pointers are the new ones. Do not hunt for them: take the over-count in each area, pick that many dead paths (the ones named most often first), add each to the `replaced` list in `docs/current.json` with "removed; nothing replaces it", run `node --import tsx scripts/current/repoint.ts` (it marks every mention " (removed)", with a `:line` or trailing slash kept), then `node --import tsx scripts/current/write.ts` and `node --import tsx scripts/current/pointers.ts --write` to lower any count that went under. Read this skill before you start; on Nov 16 the same fix was first done by hand.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 04:45Z: two lane skills named `docs/scenes/samples` (new) and `src/core2/electorate-century.ts` (new), which were only on the train or a lane branch. Cause: a skill reached main before its code. Write such a path with " (new)" until its code is on main.
- Nov 17 (Story, deleting four banks and 27 test files): a path on the replaced list still counts as a dead pointer wherever a doc names it bare. In prose, write the path followed by ` (removed)`; in a pool item's Files line, drop the path (the pool check strips parentheticals and then fails on a path that does not exist). `deadPointers()` in scripts/current/pointers.ts, run with `node --import tsx -e`, lists every dead pointer by area; compare the counts with the base branch, since the guard is red on main in several areas and only a rise is yours.

Deleting a test file empties the Files line of any pool item that was only about that test; the pool check refuses an empty Files line. Set the item `dropped`, point Files at `docs/current.json` (the replaced row) and say why in Notes, in the same commit as the deletion (Nov 18).

- Nov 27 (Core item 2, moving 98 files by `scripts/core/move-workshop.ts`): a move script keeps every move in a tracked file (`move-workshop-moves.json`), because a second run on the finished tree finds nothing to move and fixes nothing; with the file, a branch that lands later and still names an old path is repointed. Rewrite a path only when it is not the tail of a longer one (`tests/src/...` holds the same names after the test mover), and patch by hand any path written in pieces (`"src", "core2", "tooling"`), which no search for the whole path finds.
- Nov 27 (same): the guards that scan only `src` keep lists keyed by file (the zero-dice allowlist, the wording baseline, the English guards' lists, `one-history` and `no-private-place-lookup`). A file moved out of `src` leaves dead lines there that fail with "lower N to 0" or name a file that no longer exists; drop them in the same change, and rerun each guard alone to see which list it was.
- Nov 27 (same): `git stash -u` followed by `git stash drop` lost an untracked script. Commit a new script before you stash; if it happens, `git fsck --no-reflogs --unreachable` lists the dropped stash's commits, and the one titled "untracked files on <branch>" holds the files.
- Nov 27 (Core, #10814): when another branch has already run a move script (here 45 files in conflict with the same script's own branch), run the script on that tree instead of merging the script's branch: the script reads the tracked files when it runs and its moves file repoints stale paths, so the run gives the result and no conflict. Re-run it after every merge of a branch that adds files under the folders it moves.
- Nov 27 (Core, #10716): the move script moved `integration-heads.json`, which `handler.ts` reads while the game runs by a relative `new URL("integration-heads.json", import.meta.url)`; the check looked at imports and written paths only, so the world response would have failed on a missing file (Game only found it). Before a move script moves a file, search game code for its bare file name next to `readFile`, `existsSync`, `new URL` and `join`, and leave in place any file that is read at run time.
- Nov 27 (People, #10697 and #10698): a pull request that deletes or moves a file can add dead pointers that the baseline's slack hides, so the guard stays quiet while the train's count rises (docs/reports went from 191 on main to 194 on the train). Cause: the baseline only fails above its number, and other areas' slack covers yours. Before you open the pull request, list the dead pointers your removed paths left (`deadPointers()` in `scripts/current/pointers.ts`, filtered to your old names), and fix each by hand in the docs that are not records. A path written in a package-relative form (`data/<file>.json` for `src/core2/data/<file>.json`) is dead the day it is written.

## Gotchas (Nov 27, Game only)

- Nov 27: a script that moves files and rewrites relative imports misses reads by name. `voting-age-row.test.ts` built three file names in an array and read them next to itself, and `src/bench/handler.ts` read `integration-heads.json` while the game ran; the first failed and the second would have failed on a missing file. Cause: the rewrite sees import specifiers, not names in arrays or templates. After a move, search the whole repository for each moved file's base name outside import lines, and read every hit in `src/` before you call a file tooling.
- Nov 27: a list of "every test file" that reads only the old folder passes on an empty list after a move (`families.test.ts` listed tests under `src/` only, 8 of 8 passed on 0 files). Cause: nothing checked that the list was not empty. Count the list on both sides of a move, and expect more than zero.
- Nov 27: a mover must not rewrite the ledger of its own moves or the records in `docs/current.json`. Cause: it turned the old paths in #10716's `move-workshop-moves.json` into the new ones, so a branch naming an old path would no longer be repointed.
- Nov 27: never run #10716's script (`scripts/core/move-workshop.ts`) on a tree the test mover has already run on. Cause: the script drops every `tests/...` entry from `tests/guards/families.json` (762 lines went). On a newer head run the script first, then `scripts/move-tests`, then `scripts/move-tests --format-since <head>`.
- Nov 27: `vitest list --json` prints nothing when any file throws while it collects, and the run took 64 minutes. Cause: one collection error (`trait-coverage.test.ts`) fails the whole list. Use vitest's `createVitest(...)` and `collect()` for per-file counts, and do not run it beside typecheck or a speed run: the cloud session's 15 GB limit kills them.
- Nov 28: #10716's script and the test mover can run in either order only because the script keeps the `tests/src` entries in `tests/guards/families.json`. Cause: moving the director's two report tools, I ran the script on a tree the mover had already run on, and it dropped 1,515 lines of families; I found it by reading `git diff --stat` before committing. Read the diff stat of every scripted run, and when a guard's data file loses far more than the files you moved, discard the run and fix the script.
- Nov 28: `git checkout .` after a script that used `git mv` restores from the index, not from HEAD, so the staged renames stay. Cause: the index already held them. To undo a scripted run, use `git reset --hard <head>`.
- Nov 28: before you call a red yours, run the same guard on the head you started from (`families` and `engine-tables` "only shrinks" were already red on fold4). A guard that fails the same way on the base is named in the PR body, not fixed in the move.
- Nov 29 (Green main, #11089 and #11107): a path added to the replaced list in `docs/current.json` leaves `docs/CURRENT.md` stale, and the guard's "is what docs/CURRENT.md was written from" goes red. Run `node --import tsx scripts/current/write.ts` in the same pull request.
- Dec 1 (Carryover screens, #10587): `scripts/current/repoint.ts` marks only a path in backticks with nothing after it, so a mention with a line suffix (`path:109`) stays unmarked though this skill says it keeps those; mark them by hand with ` (removed)`. Cause: its pattern allows a trailing `/rest`, not `:N`. It also rewrites every file that names the path, including `docs/research/chatgpt-answers/**`, which `tests/chatgpt-answers-checksums.test.ts` guards byte for byte: run `git checkout -- docs/research/chatgpt-answers` after it. Do not run `pointers.ts --write` while another lane's pointers are red, because it takes their count in as known; lower your own areas' counts by hand.
