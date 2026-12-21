# Handoff B (checks), unfinished work

Not game code. Delete this folder once the work is picked up.

- `unrun-checks/unrun.tsv`: draft list of checks no workflow runs. Regenerate with scan.mjs, closure.mjs, gen.mjs, in that order, from the repo root.
- `unrun-checks/recs.json`: draft delete or switch-on guesses. A helper made them and nobody has reviewed them. Don't delete anything from them unread.
- `run-path-in-drawn-place.sh <any word>`: plays tests/golden-path/path-check.ts in the place the runner would draw for that word; logs to /tmp/w.
- `tests/golden-path/path-check.ts` on this branch prints each step as it happens, with seconds and the world's date.
