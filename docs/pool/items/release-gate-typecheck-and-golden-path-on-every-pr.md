---
id: release-gate-typecheck-and-golden-path-on-every-pr
title: "A game pull request can merge without a typecheck or a golden-path play, and the pool check is red at 43"
area: release
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: claude/project-thread-qmxzdx
pr: #11558
after:
blocked-on:
lead: cto
model: opus
effort: medium
root: none
source: "owner, Dec 7: make PRs pass typecheck and the golden path before merging, and fix the broken pool check"
merged-at: 2026-12-07T06:47:20.445Z
---

**What.** Since the trains stopped on Nov 28, game pull requests merge straight into main. The required checks are `validate` and `golden-path`, but `validate` runs no whole-game typecheck, and the `golden-path` job is skipped on every pull request whose branch is not a train branch; a skipped job satisfies a required check, so it reads as passed. The pool check also failed with 43 problems on main, and the pool guard checked only the items a change touched, so the Dec 6 docs deletion merged green while items pointed at deleted paths. Guards: every game pull request, before it reaches the player's build.

**Cause.** Found in code: .github/workflows/m0-guard.yml line 53 (the `golden-path` job's `if:` skips any pull request whose branch does not start with `train/`); .github/workflows/validate.yml line 75 (the whole-repo typecheck is left out of the pull request check); scripts/guards/index.ts line 256 (the pool guard runs `--check --changed`).

**Fix.** Add a `typecheck` job to validate.yml that the aggregate `validate` job requires (docs-only changes excepted). Run `golden-path` on every pull request and never skip the job itself: a docs-only change passes through a step, anything else plays the golden path on the merged result. Run the pool guard over the whole pool, and fix the 43 pointers: 30 items named the removed director stopgap file (now the family files under src/core2/data/stopgaps/), the rest named paths deleted on Nov 26 to Dec 6. Point the two browser checks' screenshots at test-results/proof/ instead of the deleted docs/play-first/shots/. Sort the nightly known-red baseline so the nightly's new-failures report runs again.

**Time box.** 4 hours for one Opus session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** Replace, never layer: the train-only condition and the narrowed pool check are replaced in the same change, not left beside the new jobs. Fix the cause, don't loosen the check: this runs more checks and loosens none, and pointers at deleted files are removed, not marked.

**Done when.** A second session opens a game pull request and sees the `typecheck` and `golden-path` jobs run on it (not skipped), the golden path playing its drawn place (place and seed named in the job's log), and `validate` red when typecheck fails; `npm run pool -- --check` passes on main.

**Waits on.** Nothing.

**Files.** .github/workflows/validate.yml, .github/workflows/m0-guard.yml, scripts/guards/index.ts, docs/design/guards.md, tests/guards/nightly-known-red-baseline.json, tests/src/bench/filing.browser.mjs, tests/src/bench/politics.browser.mjs
