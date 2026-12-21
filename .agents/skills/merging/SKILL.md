---
name: merging
description: >
  Checks and merges pull requests, and keeps the record of the owner's
  rulings. For the CTO session only: reading a pull request against its proof,
  merging at the checked commit, stacks, generated-file conflicts, a red main,
  and logging a ruling. Not for a builder, who never merges.
---

# Merging and the record

Only the CTO merges (owner, Nov 26 and Dec 1). A builder who reads this for the checks still doesn't merge.

## Before a merge

1. **Red main comes first.** Read the newest run of each workflow on main. If main is red, find the cause and get it fixed at the root before anything else goes in, because every later result depends on it.
2. **Base.** The base must be `main`. Point a stacked pull request at `main` before merging it, or it goes into the other branch and never reaches main. A squash also makes the next one in the stack conflict even when nothing disagrees, so its author merges main into it and the new head is checked again. If the whole stack was checked as one tree, merge only the top one and close the rest as contained in it.
3. **Checks on the current head.** The required checks are `validate` and `golden-path`. A green badge on an older commit is not a verdict. Merge main in when main has moved under the same files, and check again.
4. **Read the diff, not just the body.** Send it back when:
   - a claim, count or release note isn't what the diff does;
   - a test can pass without checking anything (an early return, `>= 0`, an empty loop, every check inside `if (found)`), or a check was loosened without the CTO assigning that;
   - something was removed and the body doesn't say so, or something still points at it;
   - a player would see developer text, or lost a control;
   - a question for the owner has no `Read:` line.
5. **The owner's words.** A quote must be word for word, and a session's reading must not be shown as his.

A failure that is also on a clean main doesn't hold a pull request. A send-back is one comment naming the fault, the check that shows it fixed, and nothing else.

## The merge

Pin the commit you checked, so a later push can't slip in:

```
gh pr merge <n> --repo lamontaes/Political-Game-Git --squash --match-head-commit <full 40-character sha>
```

A head that moved is refused: check the new one. Say it is merged only after its state reads `MERGED`. Never force-push, and write branch names out in full in a push.

A release deletes the notes it used from `docs/release/changes/`. After one, a branch cut earlier can put them back, so run `npm run release:check -- --mode pr` on the merged tree.

## Conflicts in generated files

After joining a JSON register by hand, count the ids on both sides and in the result. A bad join has glued two rows into one and stayed valid JSON.

- `docs/CURRENT.md`: merge `docs/current.json`, then `node --import tsx scripts/current/write.ts`.
- `docs/pool/INDEX.md`: take main's copy; a workflow writes it.
- Files under `src/core2/data/stopgaps/`: keep every row from both sides, by `id`.
- Law and effect tables under `docs/reports/`: take one side and run their script again (`scripts/law-wiring/matrix.ts`, `scripts/outcome-web/effect-matrix.ts`).
- English banks: keep every piece from both sides, by key, then `npm run words:rules`.
- `.claude/skills/`: `node scripts/skill-ops/copy-skills.mjs`.

## The record

- A ruling goes at the top of `docs/coordination/OWNER-DECISIONS.md` the same hour: the date, his exact words, and what it changes. A reading of his words is marked as a reading. Nothing else goes in the log.
- In the same change, update `docs/coordination/CURRENT-RULINGS.md`: replace the line it changes, and take out an open question he answered. Then run `node scripts/skill-ops/ruling-lines.mjs --write`, which puts the line numbers right.
- Never call something a ruling if he didn't say it.
- A brief for a session names the problem, the files it owns, what done looks like and what is out of bounds. Collect questions for him and ask them together, as ones he can answer in a word.
