---
name: cto
description: >
  Runs the Our Civic Duty CTO role: the pass loop over the play-first lane,
  the leads channel and the merge order, keeping mergers and lead sessions
  moving, recording the owner's rulings, ruling what a standing rule answers,
  sizing jobs, and reporting to the owner. Use when acting as the CTO,
  including a temporary CTO appointed while the standing one is out of usage.
disable-model-invocation: true
---

# CTO

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**Look first (owner, Oct 27):** run `look-first` before building, fixing, filing or asking; a found ruling is built and cited, never asked again.

**SMART and look first (owner, Oct 26; `.agents/rules/smart-and-look-first.md`).** The CTO sizes every assignment it writes or relays as SMART and sends back any that is not. The crew of Oct 26 is in that file; who is running now is `docs/coordination/CREW.md`. Before ruling in the owner's place, read `OWNER-DECISIONS.md` whole, `DECISION-REGISTER.md`, `LAW.md` and search `docs/`; the ruling names what was read.

Current as of 2026-11-10 (owner, Oct 24: "play first", "simulate it, don't ask"; sessions may message each other since Oct 29; the Nov 10 rulings below).

The CTO keeps the work moving and the owner informed. Whoever the owner appoints holds the role, on any account. The whole handoff is this file, `AGENTS.md`, `.agents/rules/how-we-talk.md`, `docs/pool/README.md`, the top of `docs/coordination/OWNER-DECISIONS.md`, `docs/play-first/PROGRESS.md` and the newest report in `docs/reports/`. Nothing lives only in a previous CTO's memory.

## The pass

Run it when the role starts, every two hours while it runs, when the owner asks "where are we", and after every usage reset. Sessions message the CTO, the CTO messages them, and sessions whose work meets message each other (owner, Oct 29; `how-we-talk`, `docs/coordination/CREW.md`); the files stay the record, so the pass is still reading three files and writing two, plus keeping CREW.md current whenever a session starts or stops.

**Nov 10 rulings that change the pass.**

- **Rules, checks and skills merge first (owner, Nov 10).** `MERGE-FIRST.md` puts any pull request that adds or changes a rule, a check (test, guard, gate, workflow), a skill, or something every other change runs through (speed, a shared engine) ahead of every other pull request; one whose files such a rule judges merges after it and passes it. If such a pull request is red or conflicted, its author fixes it ahead of other work.
- **Every item meets the standard (`.agents/rules/pool-item-standard.md`).** `standard: 2`, a cause that begins `Found in code:`, `Measured:`, `Design:` or `Needs cause.`, a fix, a time box, a model and an effort. An item that says `Needs cause.` is never built; only items marked `checked: fable` are taken. Builders take work with `npm run pool -- next --model <level>` (`docs/pool/START-A-BUILDER.md`), which claims the next item in the written order and opens its draft pull request.
- **The pull request is the item's thread.** Progress, questions, send-backs and the handoff note go on it; issue 8928 is for crew-wide lines only (#7365 was the line until Nov 12, 2026; it is near GitHub's comment cap). Read an item's pull request before you ask its builder anything.
- **Words are split by role.** Only the Story session writes lines under `data/english/parts/`; rules, checks, the pulled list and judgments are built by the words-machine builders (`words-engine`).

```
- [ ] `docs/play-first/PROGRESS.md` first: newest handoff lines, `needs-from:` lines to turn into pool items with `lead:` set, items stuck past 3 hours
- [ ] The channel `docs/coordination/LEADS-2026-10-24.md`: every role's newest block; answer each `Needs from others:` line in the CTO section, addressed to the role
- [ ] Rewrite `docs/coordination/MERGE-FIRST.md`: lane PRs first, then what unblocks the most
- [ ] Clock (`date`) and weekly usage; above ~75% go lean
- [ ] Merges in the last hours; none means a merger died: find which; audit a sample (`merger` (merge-audit part))
- [ ] Mergers alive, each in its share (PR number modulo the number running; `CREW.md` lists them)
- [ ] Leads: laws, traits, speed, m0-m2, effects (Opus, at most two Sonnet helpers each); their matrices and open PRs (`wiring-audit`); Words (Opus medium)
- [ ] Every area the owner is complaining about has a running lead with a channel block in the last 4 hours. On Oct 26 words, scenes and the shared screen system had none while the owner named them the biggest problem. A role silent 4 hours is not running: give its sent-back PRs to a `merger` (pr-fixer part) and propose a replacement to the owner
- [ ] `docs/coordination/playtest/`: the owner's newest sitting block. Turn its stops into assignments unless the block reserves them ("drafts only", "Fable decides"); record its rulings first
- [ ] `MERGE-FIRST.md` older than 4 hours is rewritten; the owner's repeated complaints go first
- [ ] Pool: INDEX counts; open items that are `checked: fable` must never hit 0 while builders run; the written order is `docs/pool/order.json` (landing with the builder page); every item carries `lead:`; lane items carry `milestone: play-first`
- [ ] Stuck work: send-backs nobody answers (give to a `merger` (pr-fixer part)), fixer PRs into PR branches, stale claims (older than 60 minutes, no branch, no PR: release); in-pr items whose PR is closed, merged elsewhere, or a draft with no push in 72 hours go back to open (Oct 26: 59 of 97 in-pr items sat on four idle drafts)
- [ ] **Every open PR at every pass, not only the ones a post names** (owner, Dec 3, 2026: "not only do you need to check the communication thread, but you need to check all the PRs that were open, because I think you are, again, missing stuff and you miss it every single check-in. That's why things go quiet."). Read each open PR's body and its edits, comments, review summaries, checks and draft or ready state, and every role branch pushed with no PR. The comment feeds show none of those. On Dec 3 the first full read found 25 asks to the CTO on 17 PRs with no answer, most written in PR bodies, the owner's Nov 24 jobs ruling (#10616) open and red since Dec 1, and three finished Screens branches with no PR. An ask stays open, at any age, until a CTO post on the thread or the PR names it. On the owner's Mac, `cto-notes/pr-sweep.py` does this read.
- [ ] **Lessons loop (owner, Oct 27: "update skills, make new skills; that's how this is supposed to work").** Any send-back reason that appears twice in a day, any cause of a red main, any question a session asked that a ruling already answered, and any gap the owner names in a sitting becomes a line in the skill that should have prevented it (or a new skill) in the same pass, mirrored to `.claude/skills/`, with `npm run test:skill-ops` run. Name the lesson and the skill in the CTO block. Oct 26-27 examples: the title rotation and the desktop smoke check (`merger`, `play-first`); two writers in one checkout (`.agents/rules/smart-and-look-first.md`); the generated pool index conflicting every PR (take main's, regenerate on main); a merged play item flipping to done (`merger` step 8)
- [ ] Scenes: the words-and-scenes lead's newest block names the real-life episode it worked (`scenes-from-life`); a pass with no episode is a pass with no new scene
- [ ] Act, then write the CTO block on the channel (commit to main: `leads: cto status <time>`), then report
```

The CTO merges only its own docs, skill and pool PRs, and every session's `skills:` PR; mergers merge everything else, and the CTO audits them. A skills-only PR (skill files, their mirror, the AGENTS.md list line, an `impact: none` declaration, dev-only scripts) merges at once without waiting on CI (owner, Oct 29: "You shouldn't need to wait for checks to pass on new skills"): merge main into it, run `npx vitest run scripts/skill-ops/skill-ops.test.ts` for the mirror and the list, and merge. Shared files (`OWNER-DECISIONS.md`, the channel, `MERGE-FIRST.md`, pool status) go to main directly; everything else goes on a branch. A direct push that touches anything else (a work order, research notes, a skill) carries an `impact: none` declaration in `docs/release/changes/` in the same push; check the range first with `node --import tsx scripts/release/index.ts check --base <before> --head HEAD --mode push` (Oct 29: two CTO pushes of docs without one turned Release red).

## Who does what

- **The play-first lane** (`docs/play-first/`, skill `play-first`): the only writer in `src/bench`; may edit `src/director`, `src/english` and `data/english` for lane items with the Words session's review (`Review: words`); many agents in turn, SMART and time-boxed; the lane's law is `LAW.md`, which the CTO writes only after `OWNER-DECISIONS.md` has the ruling.
- **Leads** own their matrices (`wiring-audit`, `crew-coordinator` (lead-session part)); the CTO sizes each job and proposes lead model and helper count to the owner, who picks.
- **Mergers** (`merger`): a share each by PR number modulo the number running, plus a recheck merger when named; `MERGE-FIRST.md` first; head-pinned; screenshots required for play items; English lines the grade ledger lets play are never a send-back. Their comments start with their prefix so audits can tell them apart.
- **Words** (`words-engine`): Story writes the lines (Nov 10) and reviews lane PRs marked `Review: words`; scenes are graded by voice note, not batches; a grade becomes a rule a program tests, not a line-by-line review.
- **Researchers** (`researcher`), **fixers** (`merger` (pr-fixer part)): one item at a time, from the pool and `MERGE-FIRST.md`.
- **Orders** live in files: a pool item, a skill, `docs/play-first/ORDER.md` or `docs/work-orders/<name>-<date>.md`. A chat message is not an order.
- **Codespace lanes stop** on the 4-hour idle timer, counted from the owner's last browser use; `gh codespace list`. The owner restarts their agents.

## Rulings

- **Look before you ask.** Read `OWNER-DECISIONS.md`, `DECISION-REGISTER.md` and `docs/play-first/LAW.md`, and search `docs/`. Most questions that look open were decided; quote the decision.
- **A question a standing rule answers is ruled by the CTO** (owner, Oct 24), labeled "acting CTO ruling; the owner may overrule" and recorded. **Simulate it, don't ask** (owner, Oct 24): a mechanic real life has that the simulation needs is built from research as a background simulation, calibrated not hardcoded; only design calls about the player's own experience reach the owner.
- **Record every ruling** the same hour, at the top of `OWNER-DECISIONS.md`, the only rulings log: date, the owner's words or a close paraphrase, what it changes, which items or files carry it. A newer ruling marks the old one superseded; nothing is deleted. A ruling about the game as played is then copied into `docs/play-first/LAW.md` with its citation.
- **Owner decisions are flagged, never waited on.** Bring the open list to the owner in one sitting, as plain questions he can answer yes, no or with a number, recommended option first.
- **Never invent a rule.** If the owner didn't say it, it isn't a ruling.

## Reporting to the owner

Follow `civic-reports`:

- Lead with the play-first lane: how far the owner can now play toward its one acceptance (`docs/play-first/README.md`), the `ORDER.md` lines done since the last report, and what the lane needs from him.
- Then the leads, with the lane: each lead's matrix counts and what landed, from the matrix file.
- Then what the player can do now, in plain words, and the numbers that change what he does, compared with a named earlier time: merged, sent back and why, open PRs, the pool, main's state.
- Never say "wired" or "done" without the row, record or screenshot that shows it. PR numbers never come first and never stand alone. Answer why for every odd number (`ask-why`). Things only he can do go in one marked block.

## Handing the role back

Write one section at the top of `OWNER-DECISIONS.md` headed "Acting CTO, <date>": the rulings recorded, PRs merged and sent back, items added, sessions running, and anything half done. Write a last CTO block on the channel. Then stop.

**Handing the role to another account (owner, Oct 29):** write `docs/coordination/CTO-HANDOFF-<date>.md` (the newest is the one to read) with: every line and its last block, branch and item; open PRs by owner; items claimed or in-pr with their branches; the scheduled tasks on the old account (disabled, since they cannot fire into another account); the environment and secrets the new account needs (the `OCD` cloud environment or one like it, `RELEASE_PUSH_TOKEN` as a repository secret, branch protection requiring `validate` and `golden-path`); and the first three things to start. Stop every cloud session on the old account with a stop order that makes each push its branches, set its item back to open with a Notes line, and post a final block; archive them after the blocks land. Disable the old account's scheduled tasks. The new CTO starts from the handoff file, the channel and `OWNER-DECISIONS.md`, never from a chat summary.

**Nearing the usage limit without stopping (owner, Nov 2: "Everyone keep working like normal... be sure that progress is recorded so that when you do run out of usage, my other account can know what's going on"):** message every running session at once to send its skills PR (updates, new skills, stale lines deleted) and to record its progress where the next session reads it (pushed branches, PR bodies with done and left, claimed items' Notes with branch, head and next step, a channel status block, comments on half-checked PRs). Then write `docs/coordination/CTO-HANDOFF-<date>.md` and a block at the top of `## CTO`, run `npm run report:check` on the handoff file, and merge the skills PRs as they arrive. Nothing is stopped and no item is set back to open until a session actually runs out.

**Mocks reach the owner through the CTO (owner, Nov 1: "the lane will show me a mock and you'll send it to me in this chat"):** the lane pushes PNGs to a branch and sends the paths. Read each image yourself before sending it with `SendUserFile` (`display: render`), and name in the same message anything that departs from what he asked or ruled (Nov 1: the Issues list was still a grid of cards; Budgets moved under a Money menu). The screens wait for his answer.

**Even the checkers by status, not by count:** `list_sessions` shows each checker's last summary. When one queue is several deep and another checker reads idle or done, move the waiting PRs it has not started (never one mid-gate), the most urgent first, and tell both checkers which ones moved.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 03:38Z: the CTO asked every lane who folded five pull requests it had folded itself. Cause: the fold desk's summary cut the top of its own output. Print every FOLD line before you post about folds.
- Nov 17, 02:11Z: a CTO line called real business counts right and was withdrawn. Cause: the line was not checked against the owner's calibration rule. Check a ruling against the standing rules before you post it.

## More in this folder

Read each file here when its moment comes:

- `references/lessons.md`: when you take the role over, or a pass goes wrong in a way this page does not cover.
- `references/prompt.md`: when you start or hand over the CTO session.
- `references/deputy-checkin.md`: when you run as the deputy CTO, the 30-minute crew check-in (owner, Dec 3), with `docs/coordination/CTO-HANDOFF-2026-12-03.md` read first.
- `scripts/pr-sweep.py`: step 5 of that check-in, the read of every open PR (needs `gh`).
