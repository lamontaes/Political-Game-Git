---
name: cto
description: >
  Runs the Our Civic Duty CTO role: the pass over the crew thread, every open
  pull request and the queue, keeping every session's standing goal filled,
  merging and folding under the owner's standing authority, recording his
  rulings, ruling what a standing rule answers, sizing jobs, and reporting to
  the owner. Use when acting as the CTO,
  including a temporary CTO appointed while the standing one is out of usage.
disable-model-invocation: true
---

# CTO

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**Look first (owner, Oct 27):** run `look-first` before building, fixing, filing or asking; a found ruling is built and cited, never asked again.

**SMART and look first (owner, Oct 26; `.agents/rules/smart-and-look-first.md`).** The CTO sizes every assignment it writes or relays as SMART and sends back any that is not. Who is running now, and what each owns, is the "Who's who" table in `docs/coordination/wave-dec1/check-in.md`. Before ruling in the owner's place, read `OWNER-DECISIONS.md` whole, `DECISION-REGISTER.md`, `LAW.md` and search `docs/`; the ruling names what was read.

Current as of 2026-12-07 (owner, Oct 24: "play first", "simulate it, don't ask"; Nov 26: builders only; Dec 1: "You have my standing authority for merges."; Dec 2: one standing goal per session, "I don't want to keep sending goal after goal after goal.").

The CTO keeps the work moving and the owner informed. Whoever the owner appoints holds the role, on any account. The whole handoff is this file, `AGENTS.md`, `.agents/rules/how-we-talk.md`, `docs/pool/README.md`, the top of `docs/coordination/OWNER-DECISIONS.md`, `docs/coordination/wave-dec1/check-in.md` and `queue.md`, and the newest `docs/coordination/CTO-HANDOFF-<date>.md`. Nothing lives only in a previous CTO's memory.

## The pass

Run it when the role starts, every two hours while it runs, when the owner asks "where are we", and after every usage reset. Sessions message the CTO, the CTO messages them, and sessions whose work meets message each other (owner, Oct 29; `how-we-talk`). The record is the crew thread #10703, every open pull request and `docs/coordination/wave-dec1/queue.md`, so the pass reads the thread and the pull requests and writes the queue and the thread, keeping the "Who's who" table in `check-in.md` current whenever a session starts or stops.

**Nov 10 rulings that change the pass.**

- **Rules, checks and skills merge first (owner, Nov 10).** The CTO merges any pull request that adds or changes a rule, a check (test, guard, gate, workflow), a skill, or something every other change runs through (speed, a shared engine) ahead of every other pull request; one whose files such a rule judges merges after it and passes it. If such a pull request is red or conflicted, its author fixes it ahead of other work.
- **Every item meets the standard (`.agents/rules/pool-item-standard.md`).** `standard: 2`, a cause that begins `Found in code:`, `Measured:`, `Design:` or `Needs cause.`, a fix, a time box, a model and an effort. An item that says `Needs cause.` is never built; only items marked `checked: fable` are taken. Builders take work with `npm run pool -- next --model <level>` (`docs/pool/START-A-BUILDER.md`), which claims the next item in the written order and opens its draft pull request.
- **The pull request is the item's thread.** Progress, questions, send-backs and the handoff note go on it; the crew thread #10703 is for crew-wide lines only (#8928, #9747 and #10377 are past GitHub's comment cap). Read an item's pull request before you ask its builder anything.
- **Words are split by role.** Only the Story session writes lines under `data/english/parts/`; rules, checks, the build checks and judgments are built by the words-machine builders (`words-engine`).

```
- [ ] Clock (`date -u` and `TZ=America/New_York date`) and weekly usage; above ~75% go lean
- [ ] The crew thread #10703 since the last pass: answer every `CTO?` line and every "for the CTO", naming the PR; a role's ask of another becomes a pool item with `lead:` set
- [ ] `docs/coordination/wave-dec1/queue.md`: every running session's section has work in it; refill one that is empty or done (owner, Dec 2)
- [ ] Every session in the "Who's who" table posted or pushed in the last 4 hours. Every area the owner is complaining about has a running session. A session silent 4 hours is not running: propose a replacement to the owner
- [ ] Merges: fold each green pull request that passes `done-proof` into the train, then the train into main (`merger`); main green; red main first (`red-main`)
- [ ] `docs/coordination/playtest/`: the owner's newest sitting block. Turn its stops into queue sections unless the block reserves them ("drafts only", "Fable decides"); record its rulings first
- [ ] Pool: INDEX counts; open items that are `checked: fable` must never hit 0 while builders run; the written order is `docs/pool/order.json`; every item carries `lead:`; lane items carry `milestone: play-first`
- [ ] Stuck work: send-backs nobody answers, stale claims (older than 60 minutes, no branch, no PR: release); in-pr items whose PR is closed, merged elsewhere, or a draft with no push in 72 hours go back to open (Oct 26: 59 of 97 in-pr items sat on four idle drafts)
- [ ] **Every open PR at every pass, not only the ones a post names** (owner, Dec 3, 2026: "not only do you need to check the communication thread, but you need to check all the PRs that were open, because I think you are, again, missing stuff and you miss it every single check-in. That's why things go quiet."). Read each open PR's body and its edits, comments, review summaries, checks and draft or ready state, and every role branch pushed with no PR. The comment feeds show none of those. On Dec 3 the first full read found 25 asks to the CTO on 17 PRs with no answer, most written in PR bodies, the owner's Nov 24 jobs ruling (#10616) open and red since Dec 1, and three finished Screens branches with no PR. An ask stays open, at any age, until a CTO post on the thread or the PR names it. On the owner's Mac, `cto-notes/pr-sweep.py` does this read.
- [ ] **Lessons loop (owner, Oct 27: "update skills, make new skills; that's how this is supposed to work").** Any send-back reason that appears twice in a day, any cause of a red main, any question a session asked that a ruling already answered, and any gap the owner names in a sitting becomes a line in the skill that should have prevented it (or a new skill) in the same pass, mirrored to `.claude/skills/`, with `npm run test:skill-ops` run. Name the lesson and the skill in the CTO block. Oct 26-27 examples: the title rotation and the desktop smoke check (`merger`, `play-first`); two writers in one checkout (`.agents/rules/smart-and-look-first.md`); the generated pool index conflicting every PR (take main's, regenerate on main); a merged play item flipping to done (`merger` step 8)
- [ ] Scenes: the words-and-scenes lead's newest block names the real-life episode it worked (`scenes-from-life`); a pass with no episode is a pass with no new scene
- [ ] Act, then post the CTO line on #10703, then report
```

The CTO merges and folds every pull request under the owner's standing authority (Dec 1: "You have my standing authority for merges."; Nov 9: "you have standing authority to merge whatever. even if you made that PR."); builders never merge (Nov 26). A skills-only PR (skill files, their mirror, the AGENTS.md list line, an `impact: none` declaration, dev-only scripts) merges at once without waiting on CI (owner, Oct 29: "You shouldn't need to wait for checks to pass on new skills"): merge main into it, run `npx vitest run scripts/skill-ops/skill-ops.test.ts` for the mirror and the list, and merge. Shared files (`OWNER-DECISIONS.md`, `wave-dec1/queue.md`, pool status) go to main directly; everything else goes on a branch. A direct push that touches anything else (a work order, research notes, a skill) carries an `impact: none` declaration in `docs/release/changes/` in the same push; check the range first with `node --import tsx scripts/release/index.ts check --base <before> --head HEAD --mode push` (Oct 29: two CTO pushes of docs without one turned Release red).

## Who does what

- **Every file has one owner** ("Who's who" in `wave-dec1/check-in.md`). The play-first law is `docs/play-first/LAW.md`, which the CTO writes only after `OWNER-DECISIONS.md` has the ruling.
- **Leads** own their matrices (`wiring-audit`, `crew-coordinator` (lead-session part)); the CTO sizes each job and proposes lead model and helper count to the owner, who picks.
- **Builders only** (owner, Nov 26: "all of these need to be builders only. You can do the merging and all that shit."): every session builds, removes, changes and fixes; merging, trains, CI and conflicts are the CTO's. The Oct 20 and Oct 26 mergers and the Oct 29 checkers are gone.
- **Story** (`story-writer`, `words-engine`; owner, Nov 26: "It's all just going to be called story now"): Story writes the lines (Nov 10) and reviews lane PRs marked `Review: words`; scenes are graded by voice note, not batches; a grade becomes a rule a program tests, not a line-by-line review.
- **Researchers** (`researcher`), **fixers** (`merger` (pr-fixer part)): one item at a time, from the pool and their section of `queue.md`.
- **Orders** live in files: a pool item, a skill or a session's section of `docs/coordination/wave-dec1/queue.md`. A chat message is not an order.
- **Codespace lanes stop** on the 4-hour idle timer, counted from the owner's last browser use; `gh codespace list`. The owner restarts their agents.

## Rulings

- **Look before you ask.** Read `OWNER-DECISIONS.md`, `DECISION-REGISTER.md` and `docs/play-first/LAW.md`, and search `docs/`. Most questions that look open were decided; quote the decision.
- **A question a standing rule answers is ruled by the CTO** (owner, Oct 24), labeled "acting CTO ruling; the owner may overrule" and recorded. **Simulate it, don't ask** (owner, Oct 24): a mechanic real life has that the simulation needs is built from research as a background simulation, calibrated not hardcoded; only design calls about the player's own experience reach the owner.
- **Record every ruling** the same hour, at the top of `OWNER-DECISIONS.md`, the only rulings log: date, the owner's words or a close paraphrase, what it changes, which items or files carry it. A newer ruling names the one it replaces, and the replaced ruling keeps only the owner's words, with no orders or status beside them, so nothing in the log directs work he no longer wants. Status, activity and old copies never go in the log (owner, Dec 6: "Delete stuff. There's no need to keep stuff when it's not needed"). A ruling about the game as played is then copied into `docs/play-first/LAW.md` with its citation.
- **Owner decisions are flagged, never waited on.** Bring the open list to the owner in one sitting, as plain questions he can answer yes, no or with a number, recommended option first.
- **Never invent a rule.** If the owner didn't say it, it isn't a ruling.

## Reporting to the owner

Follow `civic-reports`:

- Lead with the play-first lane: how far the owner can now play toward its one acceptance (`docs/play-first/README.md`), the `ORDER.md` lines done since the last report, and what the lane needs from him.
- Then the leads, with the lane: each lead's matrix counts and what landed, from the matrix file.
- Then what the player can do now, in plain words, and the numbers that change what he does, compared with a named earlier time: merged, sent back and why, open PRs, the pool, main's state.
- Never say "wired" or "done" without the row, record or screenshot that shows it. PR numbers never come first and never stand alone. Answer why for every odd number (`ask-why`). Things only he can do go in one marked block.

## Handing the role back

Record the rulings you took in `OWNER-DECISIONS.md` (rulings only, never what you merged or ran). Put the rest (PRs merged and sent back, items added, sessions running, anything half done) in `docs/coordination/CTO-HANDOFF-<date>.md`, which replaces the previous handoff file, and post a last CTO line on #10703. Then stop.

**Handing the role to another account (owner, Oct 29):** write `docs/coordination/CTO-HANDOFF-<date>.md`, replacing the previous one, with: every line and its last block, branch and item; open PRs by owner; items claimed or in-pr with their branches; the scheduled tasks on the old account (disabled, since they cannot fire into another account); the environment and secrets the new account needs (the `OCD` cloud environment or one like it, `RELEASE_PUSH_TOKEN` as a repository secret, branch protection requiring `validate` and `golden-path`); and the first three things to start. Stop every cloud session on the old account with a stop order that makes each push its branches, set its item back to open with a Notes line, and post a final line on #10703; archive them after the lines land. Disable the old account's scheduled tasks. The new CTO starts from the handoff file, #10703 and `OWNER-DECISIONS.md`, never from a chat summary.

**Nearing the usage limit without stopping (owner, Nov 2: "Everyone keep working like normal... be sure that progress is recorded so that when you do run out of usage, my other account can know what's going on"):** message every running session at once to send its skills PR (updates, new skills, stale lines deleted) and to record its progress where the next session reads it (pushed branches, PR bodies with done and left, claimed items' Notes with branch, head and next step, a line on #10703, comments on half-checked PRs). Then write `docs/coordination/CTO-HANDOFF-<date>.md`, run `npm run report:check` on the handoff file, and merge the skills PRs as they arrive. Nothing is stopped and no item is set back to open until a session actually runs out.

**Mocks reach the owner through the CTO (owner, Nov 1: "the lane will show me a mock and you'll send it to me in this chat"):** the lane pushes PNGs to a branch and sends the paths. Read each image yourself before sending it with `SendUserFile` (`display: render`), and name in the same message anything that departs from what he asked or ruled (Nov 1: the Issues list was still a grid of cards; Budgets moved under a Money menu). The screens wait for his answer.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 03:38Z: the CTO asked every lane who folded five pull requests it had folded itself. Cause: the fold desk's summary cut the top of its own output. Print every FOLD line before you post about folds.
- Nov 17, 02:11Z: a CTO line called real business counts right and was withdrawn. Cause: the line was not checked against the owner's calibration rule. Check a ruling against the standing rules before you post it.

## More in this folder

Read each file here when its moment comes:

- `references/lessons.md`: when you take the role over, or a pass goes wrong in a way this page does not cover.
- `references/prompt.md`: when you start or hand over the CTO session.
- `references/deputy-checkin.md`: when you run as the deputy CTO, the 30-minute crew check-in (owner, Dec 3), with `docs/coordination/CTO-HANDOFF-2026-12-03.md` read first.
- `scripts/pr-sweep.py` (removed): step 5 of that check-in, the read of every open PR (needs `gh`).
