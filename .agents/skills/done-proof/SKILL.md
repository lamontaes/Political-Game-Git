---
name: done-proof
description: >
  How done is proven: what a pull request never adds without a CTO line, the
  screenshot from the running game, the builder's played-world proof, the second
  session's check that makes an item done, a one-line answer for each standing
  rule, and the skills policy. Use before opening or readying a pull request,
  before calling anything done or checking a merged item in the game, and when
  loosening a check looks easier than fixing it. Not for the gate's commands
  (merger).
---

# How done is proven

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

The CTO's rules of Nov 16, posted on the crew's thread (issue #9747). They come from the Claude Code team's verification practice and the owner's standing rule, "fix the cause, don't loosen the check". They apply to every lane. Go through them before you open a pull request or mark one ready.

## 1. Never edit the checks that judge you

A pull request adds none of these unless a CTO line on the crew's thread approves that exact pull request:

- `it.fails`, `.skip`, `.only` or `todo`;
- a raised baseline or budget, or a widened tolerance;
- a test pinned to a named town or seed (a test draws its place: `drawn-place-tests`; an approved pin is written as `drawn-place-tests` (pinned-tests part) says).

Ask for the line before you build on it: the pull request, the check, and why the fix cannot be at the cause. A guard will enforce this; it reads its rules from main, never from the pull request.

## 2. Done means seen in the running game

A screen or feature counts as done only when the pull request shows a screenshot from the game itself, reached by playing (dev mode allowed), next to its mock or the owner's words. A passing test alone is not done.

- Take the screenshot from a build of your own head, not from a mock page or a composed scene. `verify --screen <tab>/<button>` reaches the screen by playing and saves it.
- Put the mock or the owner's quote beside it, and say how you reached the screen: the clicks, or the dev mode control.
- This is the builder's proof. After the merge, a second session still checks the item on main before it is `done` (`done-proof` (seen-in-game part)).

## 3. The feature map

The Screens lane starts `docs/feature-map.md` (new). It has one row per screen and one per owner ruling about what the player sees. Each row gives how to reach it, what must show, and the check that proves it. Every pull request that touches a row runs that row's check and names it in the stamp. Until the map is on main, the stamp says so.

## 4. Three strikes

If a check still fails after three real attempts at the cause, stop. Post "for the CTO" on the crew's thread with the check, the place and seed, and what each attempt tried and found. A rerun is not an attempt. Never loosen the check to get past it.

## 5. No flaky tests

A flaky test is never skipped, slept or retried. Find the cause: replay the failed seed first (`drawn-place-tests`, "Before you call a red a flake"). Or delete the test and write down why in the pull request body.

## 6. Repeats become checks

Every complaint the owner has made twice gets a check that fails when the problem comes back. The ones named on Nov 16:

- boxes;
- empty space;
- scroll bars;
- the same title painting every game;
- a person shown before gender;
- the strip wider than its people;
- a stranger named with no context.

Each check ships in the pull request of its fix and fails on the old code: undo the fix once and watch it go red (`session-start`, step 2).

To run a check against the old code, put main's copy of each changed file in place and restore it after: `git show origin/main:<path> > <path>`, run, then `git checkout HEAD -- <path>`. For a list of files take only the changed ones (`git diff origin/main --name-only --diff-filter=M`): `git checkout origin/main -- <paths>` with one new file in the list stops on that path and changes nothing, and the "old code" run is your own code (Blockers lane, Nov 17). Or remove only the line that is the fix (a call, a field) and run, which also shows the check reads that line.

## 7. Fast checks and heavy checks

The Long game lane splits the checks first, and builds the rule-1 guard in the same pull request:

- A fast set runs on every push: build, typecheck, guards, and the tests for changed files.
- A heavy set runs on a schedule and before the CTO merges: the full suite and the 20-year drawn-place run.
- The full run must finish. Today it is canceled at 45 minutes.

The fast set is `.github/workflows/validate.yml`; a large change's test files are dealt over up to six unit jobs. The heavy set is `.github/workflows/heavy.yml`: nightly on main, and by hand on a branch before a merge (Actions, "Heavy checks", "Run workflow", pick the branch). It also runs the calibration lane (`npm run test:calibration`), and it runs on a pull request from a train branch into main. Its summary lists the slowest test files. The rule-1 guard is `check-changes` (`docs/design/guards.md`); run `npm run guards -- check-changes` before a push. Your role's skill still names the gate you run (`merger` (train-gate part), `merger` (checker part)).

Skill `verify` runs the fast set in one command: `node .claude/skills/verify/scripts/verify.mjs`, plus `--screen` for the screenshot rule 2 asks for.

## 8. Stamp it

Every pull request body says how it was verified. "none" is allowed, but it must be written.

```
Verified: <command>: <result>, where it ran, at <head sha>; ...
Feature map rows: <rows run> | none
Screenshot: <image>, beside <mock or the owner's words> | none (<why>)
CTO line: <link to the approving line> | none
```

## 9. The standing rules, one line each

Before a PR opens, answer each line below in the PR body in one sentence, or write "not touched". The rules with their own skill are listed at the end; use that skill instead. These lines record rulings and never make policy (AGENTS.md "Standing owner rules" has the owner's words).

1. **Sliding scales and causes.** Does anything flip at a threshold? Does a world event happen from a record (a hazard, a health record, a law, a price change) and not a monthly chance? Name the record.
2. **A game, not a spreadsheet (owner, Oct 14).** Does the change add a step to the player's life because real life has it? A mechanic exists only when the golden path needs it, The Political Process has it, or the owner asked for it by name. A real-world step the player would take is a question for the owner in the PR body, never a feature.
3. **Replace, never layer, and old material is deleted everywhere (owner, Oct 14 and Nov 14: "don't leave old shit in the files. Delete it. No need to keep a copy of everything.").** What did the PR delete? Not only code: banks, tests, docs, review pages and the shared project folder too. No "old", "superseded" or "-old" copy, no archive of what was replaced, no held copy; git keeps history. Say in the handoff what was deleted. (A line a ruling says will be built soon and that waits on a named pool item is work in hand, not old: the Account lead's reading, not the owner's words.) Old code, styles, data and markers go in the same change; the PR body counts them. Add the old path to the replaced list in `docs/current.json` and fix every pointer (`current-pointers`).
4. **One model, two tiers (owner, Oct 14).** A counted group is read by every engine with the same rule as a full person, times its count. A rule that applies only to full people is an unregistered placeholder. A term a counted voter's view needs goes on their stance profile (`countedStanceProfile`, read by `groupStance`), so every ballot, door and agreement path reads it with no change at the call sites; a kept ballot then keeps that term too, or its reasons stop matching its vote. A group's moved stance reaches a member filled in from it through the views engine's `onFillIn` (Nov 15, views thread).
5. **The chain is the acceptance (owner, Oct 14).** A bill, a budget line or an executive act is finished when one dollar or one rule is followed to a named person and back out, by record id: the record, the law in force changing, the payment or price, the person, the choice or view that moved, the director's scene or journal line.
6. **Owner decisions are flagged, never waited on (owner, Oct 14).** Build the simplest version that follows AGENTS.md, register a stopgap of kind `owner-decision`, and write the question under OWNER DECISIONS NEEDED in the PR body, after the reading line of `look-first`. English the owner can read: no office or tax jargon.
7. **American English everywhere.** `npm run spelling` lists what the guard would flag; `tests/guards/english/` enforces it.
8. **Every effect can be triggered from the game's own code in dev mode and its effect seen and traced there (owner, Nov 14: "every single one of those should be able to be triggered using the game code and advanced in order to see the effect").** Dev mode and advanced are the same thing. Traces a session makes by script or by reading code belong there too (`dev-tester`). **Link it to everything else (owner, Nov 16, 01:58Z: "you have to link it to everything else. This stuff can't exist independently. That goes for everything in this game."):** a record, view or screen that no other engine reads or shows is unfinished. For each effect the change adds (a law at town, county, state or country level, a budget line, an executive act, an event, a scene), name the dev mode control that causes it through the game's own calls and the Trace or "What came of it" line where its effect shows. A build that adds an effect dev mode cannot trigger and trace is not done: the missing control is part of the build, or its own pool item that this PR names under Waits on. "Could not reach it" in `done-proof` (seen-in-game part) is a finding, never a pass.

### Rules with their own skill

`no-dice`, `one-rule-all-places`, `estimate-not-unknown`, `wire-to-the-world` (self-checks in `.agents/rules/standing-skills/`); `ask-why`, `look-first`, `day-one-in-motion`, `researcher`, `speed-work`, `scene-pictures`, `scene-standard`, `player-screen-text`, `done-proof` (seen-in-game part), `remove-a-stopgap`, `current-pointers`.

### Two more lines (Account lead, Nov 15)

- **Weights are not re-fit to make a behavior appear (Account lead, Nov 15), even when a citation is named.** Size things from the record, and bring the lead what is weighed against what. A cap or count set to what the world happens to give is a tuned number.
- **No count, span or flag stands in for a rule (Account lead, Nov 15).** A number of years, a count of rows or a boolean that approximates what a person, law or place would do is a stand-in; build the rule from the records that decide it, or register the stopgap naming the engine you could not find (`remove-a-stopgap`).

## 10. Skills: update the job's skill, retire before you add

Owner, Nov 16: "Let's go ahead", on the CTO's stricter skills policy (AGENTS.md, "Skills").

- A lesson goes into the skill for the job, as one Gotchas line with its date and cause; never into a lane's own skill.
- A new skill needs a reason in its pull request body and retires or merges an old one. The repo keeps about 40.
- A rule that must hold every time becomes a GitHub check, not more skill text. The CTO keeps the list on #9747.
- A skill nobody loads is cut; the owner's rules in it move word for word into the skill that takes its job.
- Skills and docs pull requests merge straight to main (CTO, Nov 17). `references/skill-lessons.md` has the method for turning a repeated cause into a skill line.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 16, 23:52Z (#9749): one British spelling ("canceled" written with a double l) in this skill turned `guards` red on every open pull request. Cause: the English guard reads every tracked file, skills included. Run `npm run spelling` on every skill or doc you change.
- Nov 17, 00:00Z (#9754): a test asserted that the player's job never changes, and a layoff on record failed it. Cause: the assertion tested the wrong claim. Rewrite it to the real claim (no hire without an application) as a test that was wrong (category c), not as a loosening.
- Nov 16, 23:49Z (#9757): raising a count can be the stricter change, when it recounts lines an old excuse let through. Cause: a count is judged by what it counts. Ask for the CTO line and say why it is stricter.
- Nov 17, 02:44Z (row 46, Glasgow, Delaware): an ask to exempt a case hid a real fault, two races with the identical share. Cause: the case was the check working. Never exempt a case that found a fault; fix the cause.
- Nov 17, 13:06Z (CTO line 6948900249, `electorate-house-side`): a test of the published 2024 path fails by design once the world's own history replaces that path. Cause: the test checks a path the change moved to the world setting "just like today". With a CTO line, run the old case under "today" and add a case for the new path that fails on the base; never drop the old case.
- Nov 17, 01:22Z (#9795): a check that does not pass yet cannot ride in a pull request. Cause: under rule 1 a check ships in the pull request that makes it pass. Split the work and let the next pull request carry the check.
- Nov 18, 15:30Z (#10121, #10123): `guards` failed on `reading-line` with "none" written in the body. Cause: the guard reads the OWNER DECISIONS NEEDED section from the line that holds the phrase to the next heading or bold lead-in, so the phrase inline at the end of a bold paragraph made the whole paragraph the section. Give the phrase its own `## OWNER DECISIONS NEEDED` heading with `None.` under it, and check the body with `PR_BODY_FILE=<file> node scripts/guards/reading-line.mjs`.
- Nov 26, about 2 a.m. (the history reader, #10634 to #10641): the CTO blamed a lane for five broken tests. Two failed on main too, two more were red before the lane began, and one was its own. Cause: validate's `unit` job runs only the test files a change touches, so an untouched test shows as passed while it never ran, and main's full suite already failed 140 test files on Nov 24 and 216 on Nov 25, only 71 of them both nights. Never say a test passed before unless a run shows it ran. A lane's proof is the related tests (`npx vitest related --run <changed files>`) on main's head and on its own, at the same GOLDEN_PATH_SEED, plus the `speed:year` records proof for structure-only work. The full suite judges the train (the CTO's proof rules, posted on #10377 at 2:24 a.m. Nov 26).
- Nov 27 (Core, item 10): the records proof never saves or restores a world, so it cannot judge a change to what a snapshot saves or when a restore clears something; and `snapshotWorld` itself threw on the residents store's `weightHook` (a function value) on main, so no snapshot proof could run at all. Prove such a change with a test that restores through the one door and fails with the new line removed, plus the records proof as the check that play did not change, and say that the proof is the test, not the digest.
- Nov 27 (People, #10712): a proof script's filter was never applied (a text replace missed after the file was formatted), so its medians covered the whole table and two of my posts quoted wrong numbers until the advisor asked for the opening's own list as a cross-check. Cause: I trusted the script's output without a number I could check against another source. Print one count or median the code already guarantees (here the opening's own list of homes, whose owners' median is the county target) beside every figure you will quote; a before-and-after pair that disagrees with it is a script fault until shown otherwise. A counter that separates two causes must count both (a standing that rose was shared sitting hours, not strain).

## More in this folder

Read each file here when its moment comes:

- `references/skill-lessons.md`: when a lesson repeats and should become a skill line, and on the scheduled skill-lessons job.
- `references/seen-in-game.md`: when writing an item's Done when, before reporting anything as done, and when taking a merged item to check in the running game (the old `seen-in-game` skill).
- `references/played-world-proof.md`: before calling a feature, law or module finished: the one-year played-world proof, named by record id (the old `played-world-proof` skill).
- `references/labor-market-proof.md`: for any jobs, wage, firm-demand or layoff change: 24 months in a played town, inflow and outflow (moved here with `played-world-proof`).
