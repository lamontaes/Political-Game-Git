# Handoff D, December 21, 2026

Unfinished work, not for merging as it stands. Base: 09cda4b5e0 (v0.116.0). Delete this folder from any pull request.

Two pieces of work, in separate files, so they can be split into two pull requests.

1. The tap carries the reason (task 1, started): `src/director/ledger.ts`, `board.ts`, `scheduling.ts`.
   Every door the player knocked now stages its own scene the same day. New director calls `reasonToMeet` and `meet` are written, but no route calls them yet, so the tap itself still opens small talk.
2. A later yes counts (task 4, started): `src/core2/later-yes.ts`, `press.ts`, `meetings.ts`, `campaigns.ts`, `jobs.ts`, `tests/src/core2/a-later-yes-counts.test.ts`.
   Written by a helper that was stopped partway. Not reviewed in full, and the new test's result is not known.

Checks: `tsc -p tsconfig.app.json` is clean on both together. `door-stage-on-go` and `door-stage-first-go` pass with GOLDEN_PATH_SEED=d1. The `verify` script did not finish in 10 minutes: its first stage, the changed tests, never reported, and the guards never ran.
