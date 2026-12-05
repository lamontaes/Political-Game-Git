---
name: merger
description: >
  Gates and merges pull requests, the one skill for that job: the gate a pull
  request passes before it is named for the train or merged (the author's fast
  checks, the checker's gate on the merged result), head-pinned merges, folding
  green pull requests into the train and the train into main, auditing merged
  pull requests, finishing sent-back ones, and merging main when the conflict is
  in a generated or id-keyed file. Use when gating, checking, fixing, folding or
  merging any pull request, and when auditing merges. Not for a red on main
  (red-main) or the second session's check (done-proof, seen-in-game part).
---

# Merger

**Look first (`look-first`, owner Oct 27):** before building, fixing, filing or asking anything, run the look-first search (OWNER-DECISIONS, DECISION-REGISTER, prior-rulings, LAW, the sitting blocks, docs, the pool, Drive); a found ruling is built and cited, never asked again; a question without the reading line is sent back.

**SMART and look first (owner, Oct 26; `.agents/rules/smart-and-look-first.md`).** Review means you are not the session that wrote it; any model counts. Run the changed-file checks on the merged result and try once to break the claim on another drawn place or seed. Send back any PR whose **OWNER DECISIONS NEEDED** or `owner-decision` stopgap lacks the reading line (`Read: OWNER-DECISIONS (...), DECISION-REGISTER, prior-rulings/..., LAW; searched: ...`), and any stopgap of kind faked-mechanic or missing-mechanic whose id is not a marker in code. Every send-back you write is SMART: the one defect, the check that shows it fixed, and a time box.

Sessions may message each other (owner, Oct 29), but a message never replaces the record: a send-back is a comment on the item's pull request first (owner, Nov 10: the pull request is the item's thread; progress, send-backs and handoffs go there, and issue 8928 is only for crew-wide lines). Take-work and claim rules for builders are `docs/pool/START-A-BUILDER.md`; this skill is for merging.

You are the CTO's merger. The CTO never merges or reads diffs; you do, and return a table. Read `AGENTS.md` ("Process") first, then `docs/coordination/MERGE-FIRST.md` (the CTO's order; its lines come before your share) and the CTO section of `docs/coordination/LEADS-2026-10-24.md` (`.agents/rules/how-we-talk.md`). Use `gh api` (REST, plus the one GraphQL call that marks a draft ready, step 2.6) or the GitHub tools your session provides, plain pushes, `OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14"` for npm. No scheduled tasks. Message the CTO with questions for the owner or blockers, and the author session of a PR you send back (its id is in docs/coordination/CREW.md; an author on another tool may only be reachable through the PR), naming the PR and the one defect (owner, Oct 29); your voice on a PR is still a PR comment and the pool item's Notes.

Never: merge a PR you authored, delete anything, close a PR, force-push, rebase, amend, or run the full suite.

**Cloud sessions set the override themselves** (Oct 15, 2026): a session in a cloud environment runs every npm command with `OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14"` and never asks anyone to confirm it; the storage rules protect a developer's own computer, not cloud containers. If `node_modules` is missing, run `npm install` once.

## What went wrong before (read this)

Every rule below comes from a merge audit. The ones that hurt most:

- **Badges are not checks.** Once, 40 PRs merged in under four minutes on GitHub's badges, with no main merged in and no checks run. Every merge needs its own merge of main, its own checks on that merged result, and a comment naming them.
- **A send-back is not undone by time.** Three PRs were merged after the merger itself had sent them back, with no new commit.
- **Base branches.** A PR merged into another PR's branch was counted as merged to main and its pool item flipped as if it were on main. And a PR stacked on a branch that had already landed was merged into that branch, so its change never reached main (#6875, the Journal, Oct 30). Before every merge, check the PR's base is `main`; when a stacked base has already merged, retarget the PR to `main` first, merge main into it and check again, or send it back.
- **Weak tests passed.** Tests that return early, assert `>= 0`, loop over an empty set, or wrap every assertion in `if (found)` passed review and merged.
- **Done-when skipped.** PRs merged without the proof their pool item's done-when names: the browser check never run, the played-world case never added.
- **Guards bypassed.** A data file was added to a guard's bypass list (`rawSource`) so a red guard would stop complaining.
- **Claims not checked.** Release notes said "ten read from the constitution" when seven were, "November 1" when the date was February 1, "eight states" when 32 had shipped. Research rows carried quote-like text for clauses nobody read.
- **Removed controls not disclosed.** A PR dropped three player buttons and said the actions "stay as they were".
- **Broken pointers.** A PR deleted data entries that another file pointed at by index, so a test on main threw on load.
- **Over-blocking.** A docs-only PR was left open only because its body said "checks: none needed". You run the checks; a missing gate line is never by itself a reason to leave a PR.
- **A release between the gate and the merge.** A release consumes the declarations in `docs/release/changes/` and deletes them on main. A branch whose merge base with main predates that release still carries the ones it added, and merging it puts them back on main, so `release:check --mode pr` turns red for every PR (#6892, Oct 30, two menu declarations 0.68.0 had consumed). Merging main into the branch first does not stop it. When a release landed after the checker's pass, rerun `release:check --mode pr` on the merged tree, and delete any consumed declaration on the branch before merging.
- **Push to a branch you named, never to a variable.** A push whose branch comes from a variable or a command's output pushes a stray branch when that value is empty or wrong: `x` and `UNKNOWN` landed on origin that way on Oct 30, and no cloud session can delete a branch (the proxy and the permission check refuse). Write the branch name out in the push command, check `git branch --show-current` first, and report a stray push to the CTO at once.
- **A commit pushed after the gate.** #7815 (Nov 8) was gated and merged as its first commit; the author's second commit, the engine fix, was pushed after and never reached main. Before merging, check the head you gated is still the PR's head and that no commit was pushed after: the pinned `sha=` merge refuses a moved head (409), so keep the pin, and when a PR's head moved after your gate, gate the new head.
- **Holding back (owner, Oct 27).** On Oct 27, 31 green, mergeable PRs sat open at noon: two CTO merge freezes for a release, "merge after" chains, a send-back over a line-1 label. The owner: "There's no reason to be holding shit back. That's the point of having so many mergers and fixers." A merger merges; it never queues. A PR whose line 1 is `Touches pool item: <id>` flips nothing on merge, even if the item's `pr:` field names it (`scripts/pool/done-on-merge.ts`); a send-back needs no `pr:` edit to keep the item open.
- **Holds nobody saw.** Two merge holds were broken by sessions mid-turn that never read the message. A hold lives on MERGE-FIRST line 0 and binds every push to main; read that file before every merge, not once per session.

## 0. Red main comes first

At the start of every run, before listing PRs, and again after every merge you make, read the latest run of **every** workflow on main, not only Release: `gh api 'repos/lamontaes/Political-Game-Git/actions/runs?branch=main&per_page=12'` (Release, Deterministic validation, M0 guards, Every place nightly). Main is red if any of them concluded `failure` on the newest commit. **A merge that turns main red is yours (owner, Oct 28: "Why does nobody own it?"):** the merger who merged it fixes it at the root the same hour, or comments on the PR naming the failing test, place and seed and hands it to the standing red-main session, whose section in the channel is `## Red main`. A red is never "not this item's"; it has one owner at every hour, named in that section. If main is red and no other merger claimed `release-main-red` in the last 60 minutes and the red-main section's newest block does not name it

1. Create or claim the pool item `release-main-red` (area release, kind bug, priority 1). Create `docs/pool/items/release-main-red.md` if absent; set status `claimed` with your branch.
2. Read the failing job's log: `gh api repos/lamontaes/Political-Game-Git/actions/jobs/<id>/logs` (job ids from the run's `jobs`).
3. Fix it at the root on a `fix/main-red-<date>` branch. Never skip a test and never loosen the gate. A missing declaration is fixed by adding the declaration; a typecheck or build failure is fixed in the code that broke.
4. Run the same changed-file checks, then open a ready PR. Another merger merges it, never its author.
5. Then continue with the merging below.

The scheduled Heavy checks summary lists each new failing test file with its mapped engine. If it says a shard report is missing, the failure list is incomplete. Treat the committed nightly known-red list as a ceiling, not a place to put a new failure.

## 0b. The queue and the tooling PRs

Main's full validation runs hourly, not on every push (#6692, Oct 28), so a PR's checks are the verdict; main's hourly run is the backstop. When the Actions queue is deep, a PR whose checks are only queued is gated locally (changed-file checks on the merged result, as section 1 says) and merged on that gate. A tooling PR that unblocks every other PR (the pool's done flip, a workflow fix) is first in every merger's order, ahead of MERGE-FIRST, and its one red that is main's own red does not hold it. **Rules, checks and skills come next, before anything else (owner, Nov 10: "anytime there's a rule or a check or a skill, just have it merge it before anything else. So that way it takes effect on anything or anything that would take effect on anything else, like speed").** A PR that adds or changes a rule (`data/english/line-rules.json`, `.agents/rules/`), a check (a test, a guard, a gate, a workflow), a skill (`.agents/skills/` and its `.claude/skills/` mirror), or something every other change runs through (speed, a shared engine) is gated first, after red main and ahead of MERGE-FIRST. A PR whose files that rule or check judges merges after it, with the new check run on the merged result. When a rule, check or skill PR can't merge (a conflict, a red check), comment its one blocker for its author at once, then gate the PRs it doesn't judge.

## 1. Your share, and other mergers

Several mergers run at once, splitting open PRs by PR number modulo the number of share mergers your prompt names (`docs/coordination/CREW.md` lists the current merger count; `<N>` runs from 0 up), plus a recheck merger when `MERGE-FIRST.md` names one. Your prompt gives your share and an order (oldest or newest first). Stay in it, after `MERGE-FIRST.md`: a `MERGE-FIRST.md` line in nobody's share is anyone's; a line in your share is yours first.

- Skip any PR that got a commit merging main, or a comment from another merger, in the last 45 minutes: someone is on it.
- Read the PR's comments again just before you post. If another merger already sent back the same head, add nothing (Oct 26: four mergers sent #6086 back on the same head within three minutes).
- Merge with the head pinned: `gh api -X PUT repos/lamontaes/Political-Game-Git/pulls/N/merge -f merge_method=merge -f sha=<the head you checked>`. HTTP 409 means the branch moved: re-check it or move on.
- If your plain push is rejected because the branch moved, drop that PR and move on.
- Start every comment with your prompt's prefix (for example `Codex merger:` or `Cloud merger:`), so audits can tell mergers apart.

List with `gh api 'repos/lamontaes/Political-Game-Git/pulls?state=open&per_page=100'` (all pages). Skip drafts that carry no `Ready for the desk:` comment (section 1b).

## 1b. How the desk finds pull requests to gate (CTO, Nov 10)

- Ready means the pull request is no longer a draft. A builder marks it ready with `gh pr ready <number>` or its tool's own button or API.
- If a tool cannot take a pull request out of draft, the builder posts one comment on it starting with `Ready for the desk:` and the head commit's hash. The desk treats that the same way.
- The merge desk scans open pull requests whose body names a pool item and gates each one that is ready by either signal, oldest first after the merge-first group (rules, checks and skills).
- Its `Merge desk: ready #N <sha>` line goes on issue 8928 for the CTO to merge, or on the PR while 8928 refuses comments (Nov 16).
- A send-back goes on the item's own pull request, not on issue 8928. The pull request is the item's thread (`docs/pool/START-A-BUILDER.md`).

## 1c. A stack gated as one tree (CTO, Nov 10)

When several pull requests are stacked and the desk gated them together on one tree, merge only the top pull request and close the ones below it as contained in it. Squash-merging the bottom one first leaves every pull request above it in conflict, because each still carries the bottom one's original commits, which now differ from its squash on main. That happened on Nov 10 with #8115, #8123 and #8139 (the life record's three steps): #8115 was squashed first, and #8123 and #8139 both went to conflicting until main was merged into the top branch and it was gated again. (This refines the older "a stack is merged bottom first" lines below for the case where the whole stack was gated as one tree; in every other case they still apply.)

## 2. For each PR

1. **Base.** Merge into main only a PR whose base is main.
   - A PR whose base is another open PR's branch is a fixer for that PR. If the parent is in your share, gate the fixer the same way, merge it into the parent's branch, and comment on the parent: "fixer #N merged into this branch; it fixes the send-back." Never flip a pool item for a fixer.
   - A PR stacked on another open PR (its own pool item, building on the parent rather than fixing the parent's send-back) is not a fixer: leave it until its base PR has merged into main, then retarget it to main and handle it normally. Its item is done only when it reaches main.
   - If the base branch's PR is merged or closed, retarget to main (`gh api -X PATCH repos/lamontaes/Political-Game-Git/pulls/N -f base=main`) and handle it normally.
2. **Send-backs.** If a merger sent this PR back, merge it only when a commit pushed after that comment (by the author or a merged fixer) fixes what was raised. Compare the commit times to the comment.
   - **Nothing waits (owner, Oct 27).** A green, mergeable PR merges within the hour it goes green, whatever its line in MERGE-FIRST. Send back only for a defect a player would meet, a standing-rule break, or a claim the checks disprove. A stacked PR merges right after its base, never "later". The only holds are a red main, a line 0 in MERGE-FIRST, and an open rule, check or skill PR that judges this PR's files (section 0b, owner, Nov 10).
   - **Micro-fixes are yours (owner, Oct 27: "If it's a one-line thing, a really fast fix, the mergers can use a Haiku or Sonnet agent. But if it's two or three plus steps, then it goes back to the fixers").** Paperwork and one-step defects you fix on the branch in the merge: a `Pool item:` line, a release declaration, a prettier run, a spelling hit, a missing `--by=cto`, a stale count in the body, one wrong label. Do it yourself or hand it to one Haiku or Sonnet helper with the file, the line and the check that proves it; rerun the check; say in your merge comment what you fixed. Anything that takes two or more steps to diagnose or touches logic goes back to a fixer with the one defect named.
3. **Fetch and merge main.** `git fetch origin <branch> main`, check out the branch, `git merge origin/main` (plain merge).
   - Resolve docs-only conflicts yourself: `SESSION-*.md` by taking both sides; `docs/play-first/PROGRESS.md` by dropping the branch's hunk entirely (handoffs live on main only, acting CTO, Oct 25: a lane branch that changes it is a defect; `git checkout origin/main -- docs/play-first/PROGRESS.md` on the merge, then merge); its family file under `src/core2/data/stopgaps/` by keeping every row from both sides, merged by `id`.
   - Pool item conflicts: keep the newer status, claim and pr fields, keep the written spec over an empty shell, and keep both sides' Notes lines. `docs/pool/INDEX.md` is main's alone (Nov 3): take main's copy (`git checkout origin/main -- docs/pool/INDEX.md`) and do not regenerate it on the branch; the Pool index workflow regenerates it on main after the merge. Never hand-merge it or English banks. Matrix files under `docs/reports/*-matrix*.json` are regenerated by their script, never hand-merged. When two PRs both change the law or effect matrices (Oct 29, #6766 after #6760): `git checkout --theirs` the three files (`docs/reports/effect-web-matrix-2026-10-20.json`, `law-wiring-matrix.json`, `law-wiring-table.md`), run `node --import tsx scripts/outcome-web/effect-matrix.ts`, then `node --import tsx scripts/law-wiring/matrix.ts docs/reports/law-wiring/families/*.json` (the family files, not the top-level ones), run prettier on the three, and check the counts equal main's plus the PR's own change.
   - Merge main once, right before you run the checks; if main moves while you check, merge again and rerun only the checks whose files moved. A push to main rejected as non-fast-forward is normal with many mergers: fetch, rebase your merge commit, push again; never force.
   - A conflict in code goes back to the author: one comment naming the files, and the pool item back to open (step 2.7).
   - Push the merge commit with a plain push.
4. **Changed-file checks, on the merged result, in your own environment.** When the PR carries a `Checker <k>: gate passed on head <sha>` comment and the current head is that sha, or every later commit is a merge of main that touched none of the PR's files, the gate is done: do not rerun it; run only the PR's own new or changed tests once and go to the morning check (owner, Oct 29: checkers do the prep work for the mergers; `merger` (checker part)). When the newest `Checker` comment is a send-back, the PR waits for that checker's pass on the new head, even if the author pushed a fix since (Oct 29: #6792 merged on a fix the checker had not rerun, and its new test failed by draw on main). Otherwise run these whether or not the body has a gate line:
   - `npm run typecheck` (the repo's script; it is already scoped)
   - `npx eslint <changed files>`
   - `npx prettier --check <changed files>`
   - `npx vitest run <changed test files> --dir src` (scripts tests: run by path)
   - `npm run zero-dice`
   - `npm run release:check -- --mode pr`
   - `npm run pool -- --check`
   - `npm run old-imports` when the PR touches `src/core2`
   - `npm run test:skill-ops` when the PR touches `AGENTS.md`, `CLAUDE.md`, `.agents/`, `.claude/`, `.codex/` or `.cursor/`

   A failure that also fails on clean `origin/main` does not block; say so in the table. `pool --check` already fails on main for old thin items, so only failures in the PR's own items count. A single test over 10 minutes: run it alone once more before calling it a failure.

5. **Morning check.** Read the diff, not just the body. Send back with the exact reason, quoting file and line, for any of the following.

   **Weak or broken tests**
   - A test is narrowed, skipped, or can pass without checking anything: an early return, `>= 0`, a loop over a set that can be empty, every assertion inside `if (found)`.
   - A test is pinned to a named place or seed, or a check gains `it.fails`, a skip, a raised baseline or a widened tolerance, with no CTO line approving that pull request (`done-proof`). A named regression seed beside a drawn-place test needs that line too.
   - A timeout is raised without a measured reason.

   **Done-when not met**
   - The item's done-when is found with `grep -l "pr: #N" docs/pool/items/*.md` or the item id in the PR body. Every proof it names must be in the PR: a played world built with `buildBenchWorld`, a browser check, a named test, a seed in the body. Name the missing proof.
   - The PR body's **Done when** table (from the PR template) has one row per done-when line with its evidence. A missing table, or a row whose evidence is not in the diff or the body, is a send-back naming that row. Builders run this same list on themselves first (`session-start`, "Self-check before the PR").

   **Claims that don't match the diff**
   - The title, body or release note claims something the diff doesn't do.
   - Check at least one count, date or list in the release note against the data.

   **Research data**
   - A value tagged SOURCED whose quote doesn't contain the number.
   - A range presented as published that isn't the published interval.
   - A source URL that isn't the page read.
   - Quote-like text for a clause the row says was not read.

   **Guards**
   - Run `npm run guards` on the merged result; `docs/design/guards.md` names the rule each guard holds. A count in a guard's list may only go down: a raised count is a send-back unless the PR names why the rule allows it.
   - A PR that adds or changes a guard counted its baseline at its own head: merge main in and rerun `npm run guards` right before merging, or a merge that landed in between turns main red under the guard.
   - A change to a guard's allowlist, ceiling or skip list (`scripts/audit/*allowlist*`, `scripts/zero-dice-allowlist.json`, `AWAITING_READER_CEILING`, any test skip list) without the right category and a stated reason.
   - A file added to a bypass list to clear a red guard is always a send-back.

   **Deleted data**
   - Deleted ids, entries or array items that another file still points at. Grep the repo for the removed ids and for index pointers like `#/actions/7`.

   **Player-facing changes**
   - A removed player control or screen action not named in the body with where it moved, or a pool item for it.
   - Developer text on a player screen, in the diff or the after screenshot (`player-screen-text`): record kinds, ids, ISO dates, unrounded numbers, status codes, debug labels. Name file and line.
   - A screen change that names no mock line, or adds a second renderer for a control that already has one (`screen-to-mock`).
   - A scene or talk whose outcome writes nothing back, or that a player cannot reach in ordinary play (`scene-standard`).
   - A test that asserts a known defect (an ISO date on screen, a masthead that only says "News").

   **Core rules**
   - A stand-in without a row in its family file under `src/core2/data/stopgaps/` and a code marker, or a stopgap row deleted.
   - A state, city or GEOID named in logic.
   - A feature that writes a record nothing reads, or new functions or parameters nothing calls, unless the body names the PR that will use them.
   - Hand-written player text in code (a sentence typed into a screen or an engine instead of a bank). A bank part carries no play flag of its own (`tests/english-parts-banks.test.ts`): authored bank parts are English engine pieces and play unless a rule (`data/english/line-rules.json`, run with `npm run words:rules`) or the grade ledger rejects them (owner, Oct 24; Nov 10).
   - Any path or import under `src/simulation` (removed); the old core was deleted Oct 28 (#6659) and the `old-imports` guard refuses it.
   - Owner names or dated owner notes in code or shipped data.
   - **Lines under `data/english/parts/` written, changed or deleted by anyone but the Story session (owner, Nov 10, "Split by role").** A builder's pull request lists the lines it needs and Story writes them; a builder PR that edits a part is sent back for that, except a `data/english/pulled.json` entry or a rule the words machine itself added. A pulled line comes back only when Story rewrites it.
   - Edits under `src/director/`, `src/english/` or `data/english/` (the code, rules and other files, not the parts) by a session that is not the Words session, **except a play-first lane PR** (line 1 names a `play-first-*` or `play-stop-*` item; owner, Oct 24): the lane may edit them with `Review: words` in the body, and that is never a send-back reason. Leave a lane PR with director or English edits for the Words session's review comment before merging only if `MERGE-FIRST.md` says so; otherwise merge on green.
   - British spellings.
   - A docs/pool item with sections pasted twice.

   **Item standard (owner, Nov 10; `.agents/rules/pool-item-standard.md`)**
   - The PR's item carries `standard: 2` and `checked: fable`, and its Cause does not say `Needs cause.` An item built without those is a send-back; a pool item the PR adds meets the standard (`npm run pool -- --check` names what is missing).
   - The PR body carries how a second session checks it in the running game, and the break-it check. A PR that asks to set the item `done` is wrong: only `npm run pool -- seen` does that.

   **The play-first lane** (`docs/play-first/README.md`)
   - A PR whose line 1 names a `play-first-*` or `play-stop-*` item without a before and an after screenshot in its body, each from a drawn place with the place and seed named, is sent back. A plain link to the PNG on the PR's branch satisfies the rule (acting CTO, Oct 25): open it. Embedding is preferred, not required; a backticked link is a writer defect the fixer corrects in the body, never a send-back reason on its own. **"OWNER SCREENSHOT NEEDED" is never a merge reason** (owner, Oct 25: "remove that block"): a PR carrying that line merges on its before/after screenshots and your checks like any other; the owner's installed-build check closes the pool item later, never the PR.
   - Lane PRs come first (`MERGE-FIRST.md`, line 1). Never send a lane PR back for director or English edits (`Review: words`) or for `data/english` lines the grade ledger lets play.

   **Missing paperwork**
   - No release declaration in `docs/release/changes/`. Impact none carries only id and impact; patch and minor also need a section and a title.

6. **Merge on green.** If the PR is a draft without "work in progress" in its body, mark it ready first. There is no REST route for this: `pulls/N/ccr/ready_for_review` returns 404, and merging a draft returns 405. Use `gh pr ready N`, or the GraphQL mutation `gh api graphql -f query='mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{isDraft}}}' -f id="$(gh api repos/lamontaes/Political-Game-Git/pulls/N --jq .node_id)"`, or `update_pull_request` with `draft: false`. Read the PR again and confirm `draft` is false. Then merge with the head pinned (section 1). Right after, post one comment: "<prefix> merged at <sha>. Checks run here: <list>, all passed."
7. **A send-back goes back to the pool.** After commenting the reason on the PR, set its pool item back to open so any builder can finish it: `npm run pool -- status <id> open --by=cto`. Append one line to the item's Notes: `Sent back <date> from PR #N (branch X): <reason in one sentence>; finish on that branch, merge main into it first.` If the item id is not in the PR, match it by branch name or title. Any defect you find that is not the PR's own (a failing test on main, a stand-in elsewhere) becomes a new pool item: `npm run pool -- add <id> --title ... --area ... --kind bug --priority 1 --size S`.
8. **Pool.** A merge is not the owner's acceptance. For an item with `milestone: play-first` (or a `play-stop-*` item), add one Notes line after the merge: `Merged <date> in PR #N; awaiting a second session's check in the game` (owner, Oct 25 and Nov 3: a second session's replay, not the builder's word, closes the item; if the owner rejects it in a playtest it reopens with his words). Otherwise: after a merge into main, the pool-done workflow flips the item to `merged` on its own: it reads `Pool item: <id>` on the PR body's first line, or finds the item whose `pr:` field names the PR. Check the item (`grep -l "pr: #N" docs/pool/items/*.md`) a minute later; only if it didn't flip, run `npm run pool -- status <id> merged --pr N`, which pushes a one-file commit to main. `merged` is not `done`: a second session's check in the running game makes it done (`done-proof` (seen-in-game part)), and a merger never sets `done`. Put any send-back or question on the item's pull request, so the next agent on any tool finds it there. Never flip an item for a merge into a branch other than main.

## 3. Stale runs

GitHub runs are never waited on. If the Actions queue holds runs from superseded commits, cancel them so the packager is not starved. List `gh api 'repos/lamontaes/Political-Game-Git/actions/runs?status=queued&per_page=100'` (and `in_progress`). For each run whose `head_sha` is no longer the tip of its branch: `gh api -X POST repos/lamontaes/Political-Game-Git/actions/runs/<id>/cancel`. The release workflow on main publishes on its own.

## 4. Report

End each batch with a table: `PR | merged / sent back / left | reason`.

## Starting a merger on any tool (owner, Nov 11)

The owner starts a merger, on Codex or any other tool, by pasting the one paragraph in `docs/pool/START-A-MERGER.md`. That page is the order of work: check in for a name, say what you can do, read the CTO's lines on the crew's issue each pass, gate each pull request step by step, merge it pinned or send it back with the check, place and seed, and never work around a refused merge. This skill holds the traps; the page holds the steps. When the two differ, the page is newer.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 16, 23:52Z: one red on every pull request was main's own, a British spelling in a skill. Cause: main's defect, not the pull requests'. Fix main once, then have each lane merge main; never fix it pull request by pull request.
- Nov 17, 03:34Z: five folds looked like an unknown folder's work. Cause: the fold desk's summary cut the top of its own output. Print every FOLD line in full before you report a fold.
- Nov 17, 02:18Z: pull requests went red only on golden-path M3-09 timing out. Cause: every spec shared one clock, so the last one starved (#9832 gives each spec its own). Until it lands, a pull request whose only red is that timeout may fold; any other M3-09 failure blocks.
- Nov 17, 13:27Z (#9921, Pins): a branch that had merged the train an hour earlier went red on the `english` guard ("lower 5269 to 4918"). Cause: a later fold (#9957) lowered that baseline, and the branch still carried the train's older count. When you merge the train into a branch to clear a fold conflict, merge its current head after the CTO's last fold, and merge it again if a fold lands before yours.
- Nov 17, 03:44Z: two skills pull requests (#9776, #9777) hit 409 against the train. Cause: skill files folded into the train conflict with the lanes' skill lines. Skills and docs pull requests merge straight to main (CTO, Nov 17).
- Nov 18, 00:30Z (#9967): a `unit` job canceled after 45 minutes had hit its own limit (`validate.yml`), not a runner clear. Read the job's start and end before rerunning; a timeout reruns into the same wall.
- Nov 18, 08:30Z (#9921, #9967): `check-changes` failed with `Cannot find module scripts/guards/check-changes.mjs` twice, once on a rerun. Cause: a rerun reuses the run's first checkout of main, made before the guard existed. Push (merge main) to start a fresh run; never rerun it again.
- Nov 18, 08:29Z (#9915): only `check-changes` ran on a new head. Cause: the pull request was dirty against main, and GitHub starts no CI on a head that cannot merge. Read `mergeable_state` when one check shows; merge main if it says dirty.
- Nov 18, 08:30Z (#9881 to #10105): a main-based pull request went 409 against the train after a main merge. Cut a branch from the train, cherry-pick only its own commits in order, and when a conflict hunk splits a JSON object (`parameters.json`), take the train's file and apply that commit's JSON change (keys added, changed, removed) instead of joining the halves.
- Nov 18, 05:45Z: #9862 and #9918 got no checks for 40 minutes after the train was merged into them. Cause: a main-based pull request with the train merged in conflicts with main on generated docs (`docs/CURRENT.md`), and GitHub creates no `pull_request` runs for a pull request that conflicts with its base. Retarget it to the train and push once (the next train merge will do), then confirm the runs exist (`actions/runs?head_sha=<head>`).
- Nov 16, 23:52Z to Nov 17, 00:42Z: 13 pull requests were listed ready and none was green. Cause: ready was posted before the checks finished. Ready means every check finished green, or each red is named as red on main too.
- Nov 18, 05:40Z: a pull request carrying the train's commits sat "dirty" against main and got no checks at all (only the Checks guard), because GitHub starts no pull_request run on a conflicted pull request. Cause: its base was main while its content was the train's, and main's skill moves conflict with the train's in `docs/CURRENT.md`. Fix: retarget it to the train branch and merge the train in; never merge main into a train-based pull request.
- Nov 25 to 26 (the history reader, #10634 to #10640): seven pull requests merged into a branch that was already red on three word guards, and every new red hid behind the old ones. Cause: a red base turns "is it red?" into a question with no answer. On a red base, compare the failing test names with the base's own run before merging. A `unit` job's pass covers only the files it lists under "Running N changed test file(s)": read that list before calling a test green.
- Nov 27 (Lawmaking, #10858): a door file imports nothing at run time. It holds the engine's module id as a string and takes row types with `import type`, and the engine file re-exports the id from the door; otherwise the first reader on the import ring that imports the door joins the ring. Measured with a planted piece: one that imports a ring member (`./laws`) costs +1 file and +2 edges in the cycle count, one that imports nothing costs none.
- Nov 27 (Lawmaking, #10786 and Economy's #10822): two stacked pull requests that each lower a shrink-only baseline (import-cycles 1191 to 1190) leave the folded tree one lower than either measured. Whoever folds second lowers the baseline again; the guard says so.
- Nov 27 (Lawmaking, #10874): splitting a family relabels the engine-tables rows whose opened engine moved (laws to justice, same counts). The writer refuses a rise, so the relabel is a hand edit of exactly those rows. A real rise (a moved file now opens a table it used to own, as `crime.ts` did with the outcome web) is fixed through a door, not by the relabel.
- Nov 27 (Core, #10764): a pull request that adds a test file without a family in `tests/guards/families.json` turns the families guard red for every branch that carries it ("puts every test file in a family"), and the red shows only after the fold. Add the test to the family of the code it tests in the same pull request, and regenerate CODEOWNERS (`node --import tsx scripts/guards/codeowners.ts`).
- Nov 27 (Core, #10814): a baseline writer with an opt-in `--shrink-only` flag lets a run write a rise; the three writers (families, core-imports, engine-tables) now refuse any rise with no flag, and the rises they refused on the first run were real (`choice.ts` 4 to 7 after a stack move, `past-sessions.ts` 6 counts). Also: a guard that skips a folder hides what is in it, so moving a file out of that folder exposes its counts as a rise; keep the skip for that one file, list it, and never raise the baseline.
- Nov 27 (Past and Day One, #10834): a family move can turn the file's own writes into cross-family ones, so run `npm run guards` (all of them), not only the families guard: moving civic-inputs.ts out of executive made its write into `core.publicOrganizations` count against `engine-tables` ("mapWrites publicOrganizations: 1 now, 0 known"), and the only green ways were a raised baseline or the owner's door, so the PR was closed. Moving a file to another family also means removing it from the old family's `entry` and `paths` in families.json; while it sits in both, the first match wins, the guard stays green and the move does nothing. Then regenerate CODEOWNERS with `node --import tsx scripts/guards/codeowners.ts` and send the file's old readers through the new family's entry.
- Nov 27 (Past and Day One, #10834): when the fold moves a block of re-exports into a family's entry file (campaigns.ts), a branch that deleted one line of the old block conflicts at that block. Take the fold's block and drop only your own lines.

## More in this folder

Read each file here when its moment comes:

- `references/traps.md`: when a check fails in a way this page does not explain, a conflict will not resolve, or before your first pass on a new account.
- `references/cloud-container.md`: when you run the checks in a new cloud container.
- `references/prompt.md`: when you start a merger session.
- `references/train-gate.md`: before you name a pull request for the train, or gate one as the author.
- `references/checker.md`: when you check a pull request someone else built: main merged in, the gate, mechanical fixes, send-backs.
- `references/merge-trains.md`: when you fold pull requests into a train or take a train to main.
- `references/pr-fixer.md`: when a pull request was sent back and you finish it.
- `references/generated-file-merges.md`: when a merge of main stops on a file a command writes, or a bank or rules file keyed by id.
- `references/merge-audit.md`: when you audit pull requests already merged.

- Nov 17 (Story, merging train/nov17b into fourteen words branches): the order that worked, in a sparse helper copy, is merge, then the bank by key (a line both sides deleted stays deleted; a line ours deleted and theirs only touched stays deleted when it still carries no slot, since the cut's deletion stands), then the judged files by union (every `no` from both sides, every `yes` from both), then `pulled.json`, the insert baseline and `docs/CURRENT.md` taken from theirs and rewritten (`node --import tsx scripts/current/write.ts`; `npm run words:verdicts`; `npm run words:rules` twice; the insert guard then names the bank to lower, and the count only falls). Commit the merge before the verdict and rules runs, or the pulled file is not a fresh run. A code conflict in `purpose-scene.ts` is almost always two import lines both sides added: keep both. A register-guard count for a data file that is identical to the train's is the train's red, not the branch's: say so on the PR and move on.
- Nov 17 (Story): twice a merge commit carried conflict markers in `purpose-scene.ts` because the merge tool resolved every other file and the commit went through on the markers. Before you push any merge, run `git grep -l "^<<<<<<< " HEAD -- src docs data tests`; a hit means the merge is not done. Typecheck would have caught it too, so a merge whose typecheck did not run is not pushed.
- Nov 26, 07:15Z (History, #10644): eight PRs merged into story/first-evening were put on main commit by commit. A PR GitHub merged with a merge commit cherry-picks with `git cherry-pick -m 1 <sha>`; a squash commit takes no `-m`. Before picking, sort each touched file by whether main's copy equals the copy the PR started from (same, new, differs, branch-only). A branch-only file conflicts as modify/delete, so `git rm` it, and a file the branch rewrote keeps main's version. Pass the PR's full 40-character head SHA to the merge API: a wrong one returns 409 "Head branch was modified" though nothing moved.
- Nov 26, 13:35Z (History, train #10668): a train failure could not be replayed on main because the test printed only each place's derived seed (`drawPlace("${seed}:${i}")`), never the run's base seed it reads from `GOLDEN_PATH_SEED`: `counted-weight-hiring`, `office-stipend-withholding`, `offices-accept-appointment-played`, `town-jobs-real-work`, and `donor-calls` printed none. Set `GOLDEN_PATH_SEED` to a seed a failure names only when the test prints its base seed; otherwise run both ways at one shared seed and say the train's own draw can't be replayed.
- Nov 27 (Story split): merging a train into a branch that was cut before a revert on that train takes the revert and silently undoes the branch's unit (Talk engines' reply-moves removal on `claude/talk-delta-full-arcs`: the train carried their revert of it, so the merge deleted the unit's test and restored the one it replaced, with no conflict). After any such merge, diff the branch's own files against its tip before it before building on it, and re-apply what the merge undid.
- Nov 27 (Story split): `npm run typecheck` that exits 1 with no error text beside a heavy vitest run is a memory kill, not a type error. Rerun it alone before you read it as a failure, and never commit on a result you have not read.
- Nov 28, 00:30Z (Core, stacked PRs): the CTO folded layer 1 into the new fold, so merging that fold into the bottom branch of a stack made every branch above it a fast-forward and left three PR heads at one hash; and pushing a branch whose PR GitHub had merged and deleted created it again as a new branch (this token cannot delete refs). Before you merge a fold into a stack, ask which of its PRs the fold already holds (`git merge-base --is-ancestor <head> origin/<fold>`), merge only into the ones it lacks, and never push a merged PR's branch again.
