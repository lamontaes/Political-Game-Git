# Project map, December 1, 2026

A new CTO's read of the whole repository, written for the owner and for whoever runs the CTO role next. It says what the game is, what runs today, how the code fits together, where the plans and the CTO's notes live, which files teach the game best, and what stands between today's build and a game the owner can play.

How this was made: every code and test file on `main` at `978895e8` (Nov 30) was read in full, in 28 code parts and 18 test parts, by this session and by Sonnet helpers working from file lists. Findings marked **checked** were confirmed in the code by this session; the rest come from the read and should be confirmed before anyone builds on them. The game was built and played through its own HTTP routes, because the cloud container could not download a browser, so no screen was seen.

## The game in two lines

Our Civic Duty is a political life simulation: you are an adult in one of 56 real American places, you meet people, file for local office, campaign, win or lose, and pass ordinances that change the town, while the state, the country and the economy run on the same engines. The engine (`src/core2`) is large and mostly built; what is missing is the played path between the opening and the first real decision.

## What runs today

All of this was run on Dec 1 in a cloud container.

| What                                    | Result                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Install and typecheck                   | `npm ci` works; `npm run typecheck` exits 0.                                                                                                                                                                                                                                                                                                                                               |
| The play server (`src/bench/server.ts`) | Starts on port 3000 and answers every route the title screen uses.                                                                                                                                                                                                                                                                                                                         |
| A new life (seed `tonight-1`)           | Weatogue, Connecticut, 39 seconds to build. The opening is the President's address. Filing opened June 7, 2025, about five months in; the player filed for Selectman, the ballot came November 4, and the player lost. The results screen showed the same pooled totals on all three seats, 788 votes against 571 ballots cast, every race marked contested and no party on any candidate. |
| A new life (seed `dawn-3`)              | Owl Creek, Wyoming. In the first 30 days the clock stopped only for three speeches (the President on day 0, the governor on Jan 22, the mayor on Feb 11). No choice reached the player; everything else waits for the player to start it from a screen.                                                                                                                                    |
| An advanced start (seed `tonight-2`)    | Bethel, Vermont, as a Selectboard member. A 10% highway ordinance was drafted, heard and adopted 3 to 0, and the town budget changed. The fiscal 2024 history row was overwritten with the new figure (a registered stopgap). The world held seven Windsor County Commissioner offices, which Vermont does not have. Property tax showed no law in force.                                  |
| Golden-path suite                       | Exit 0. All 23 accepted goals pass. 27 goals are written but not reached, and 18 have no command at all (list below).                                                                                                                                                                                                                                                                      |
| Release checks on `main`                | Red. `tests-load` fails on `src/core2/sitting-unowned-body.test.ts` ("Cannot access 'SITTING_SHARED_HOURS' before initialization" in `sitting-closeness.ts`), the box-in-box look check fails, and all 12 heavy shards fail. The last release is 0.115.1 (Nov 28).                                                                                                                         |

### Golden-path goals

- **Passing (23):** M0-01, 02, 03, 05, 06, 09, 10, 11, 12, 13; M1-01, 02, 02Q, 11; M2-01, 02, 04, 05, 06, 07, 08, 09; M3-09.
- **Written, not reached (27):** M0-04 click anything and see why, M0-07 meeting people, M0-08 money for a year, M1-03 to 10, 12, 13, 14, M2-03 filing in person, M2-10, M3-01 writing a bill, M3-02 negotiating, M3-04 laws change the world, M3-05 the executive, M4-01, 04, 05, 06, M6-04, M7-01, 02.
- **No command yet (18):** M3-03 one legislature engine, M3-06 staff, M3-07 interest groups, M3-08 cases, M3-10, M4-02 conversations, M4-03 scenes and the journal, M5-01 to 04, M6-01 the opening, M6-02 every screen, M6-03, M7-03 to 06.

## How the code fits

`ARCHITECTURE.md` is accurate and is the place to start. One line in it is stale: stopgaps are no longer in `src/core2/data/stopgaps.json` but one file per family in `src/core2/data/stopgaps/`.

| Folder         | Game files | Lines   | What it is                                                                                                                                       |
| -------------- | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/core2`    | 546        | 277,684 | The engine: world build in stages (people, past, economy, core, government, opening), the day loop, modules, the money journal, laws, elections. |
| `src/bench`    | 198        | 56,173  | The playable game: the server, `handler.ts` and `routes/` (the `/api` routes), `play.html` and `play.mjs` (every screen), dev mode.              |
| `src/director` | 91         | 43,687  | Turns records into scenes, talk, speeches and the journal.                                                                                       |
| `src/english`  | 55         | 14,517  | The English engine; the word banks are in `data/english`.                                                                                        |
| `scripts`      | 434        | 90,273  | Tooling: guards, the pool CLI, release, speed, checks.                                                                                           |
| `desktop`      |            |         | The Electron shell that packages the game for the Mac.                                                                                           |
| Tests          | 1,951      | 346,621 | 1,917 of them sit inside `src`, beside the code.                                                                                                 |

The path of one played day: the player's screen calls a route in `src/bench/routes`, the route calls the engine's front door (`src/core2/player-v1.ts` for the clock, `choice.ts` for answers), the day loop runs each module's day hook and the institution calendar (`module-calendar.ts`), modules write records and money to the journal, and the director reads those records to make the scene, speech or journal line the screen shows.

## Where the plans and the CTO's notes live

| What               | Where                                                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The rules          | `AGENTS.md` (`CLAUDE.md` is one line that loads it).                                                                                                                       |
| Owner rulings      | `docs/coordination/OWNER-DECISIONS.md` (1,355 lines, to Nov 26), then `DECISION-REGISTER.md` and `prior-rulings/`. The play-first lane's copy is `docs/play-first/LAW.md`. |
| Scope and the path | `docs/ROADMAP.md`, `docs/roadmap/features.json` (the golden-path suite reads it), `docs/roadmap/political-process-baseline.md`.                                            |
| The work           | `docs/pool/items/` (4,864 items) and the generated `docs/pool/INDEX.md`.                                                                                                   |
| The crew           | `docs/coordination/CREW.md`, the channel `LEADS-2026-10-24.md` (6,349 lines), `MERGE-FIRST.md`, `docs/play-first/PROGRESS.md`.                                             |
| What is current    | `docs/current.json`, read as `docs/CURRENT.md`.                                                                                                                            |
| The CTO role       | `.claude/skills/cto/SKILL.md`, `references/prompt.md` (the paste prompt), `references/lessons.md`, and `docs/coordination/CTO-HANDOFF-2026-11-02.md`.                      |
| The docs map       | `docs/README.md`.                                                                                                                                                          |

## How the CTO role works today

A local Claude session on the owner's computer runs the pass in the `cto` skill: read the lane's progress log and the channel, rewrite `MERGE-FIRST.md`, fold green game pull requests into the day's train branch, audit the mergers, record rulings the same hour, and bring the owner open questions in one sitting. Builders, checkers and mergers are other sessions that talk on GitHub issues.

What the read found about the role as it stands:

- 242 game pull requests are open against a cap of 150, so by the owner's own rule no new pool item should be taken until the backlog falls.
- `main` is red, and the rule "red main comes first" means every builder should be on the fix.
- The crew's thread has had "CTO?" questions without answers. The skill still names issue 8928 as the crew-wide thread while `AGENTS.md` names #10377 and #9747, so the two point at different places.
- The CTO's notes assume a computer that stays on. Moving the role to the cloud means the notes, the pass and the record have to live in the repository, which they mostly already do.

## Files that teach the game best

Read in this order:

1. `ARCHITECTURE.md`, then `src/core2/types.ts`, `world.ts`, `player-v1.ts`, `choice.ts`, `people.ts` (the list `ARCHITECTURE.md` gives).
2. `src/core2/life.ts`, `laws.ts`, the first third of `legislature.ts`, `parties.ts`: how a person lives and how a law passes.
3. `src/core2/past.ts`, `person-life.ts`, `world-draw.ts`, `saves.ts`: how the history from 1925 and a save work.
4. `src/core2/serve-asks.ts`, `speech.ts`, `press-desk.ts`, `office-day-calendar.ts`, `modules/world.ts`: how an office runs a day.
5. `src/rules/laws/law-in-force.ts`: how a law takes effect.
6. `src/director/scheduling.ts`, `scene-talk.ts`, `journal.ts`, then `conversation.ts` (8,854 lines, read last): how records become words.
7. `src/english/grounded-english.ts`, `said-as.ts`, `telling.ts`: the English engine.
8. `src/bench/handler.ts` and `play.mjs`: the screens and their routes.

## Findings by area

### Things that stop or break play

- **A failed calendar handler stops the whole game (checked).** `src/core2/module-calendar.ts` marks the institution calendar faulted when any handler throws (lines 244 to 246), and every later day then throws "Institution calendar is faulted after a handler failure." (line 219). One bad record ends the save.
- **A state with no petition rule throws (checked).** `src/core2/elections.ts` near line 972 throws "No petition rule" when a place's row is missing from `petition-rules.json`.
- **A state law with no effective-date rule throws (checked in part).** `world-legislating.ts` near line 2029 throws when no rule comes back. Every rule kind the 56 rows use is supported today, so this is a trap rather than a crash seen in play.
- **The polling route answers 400 while a stop is open,** and in the advanced start the game kept answering "Answer the open choice or stop first." until the stop was resumed by its id. Whether the screen handles this was not seen.
- **Dev-mode days are not saved** (`handler.ts` near line 716, from the read).

### Things a player would see that are wrong

- Election results: pooled totals on every seat, more votes than ballots, no parties (seen in play).
- Offices a state does not have, like Vermont county commissioners (seen in play).
- **Every meeting promise made by someone other than the player is recorded as broken (checked).** `promises.ts` near line 378 counts a meeting kept only when the holder is the player.
- **Interest groups are named by their raw ids (checked).** `interest-groups.ts` near line 621 sets the organization's name to the group id.
- Raw ids, ISO dates and record kinds reach act, journal and person screens in several places (`office-day-acts.ts`, `results.ts`, `person-life.ts` lines 500 to 501, from the read).

### Things the player cannot do yet

- **Run for or vote on a leadership post (checked):** `leadership.ts` `standForPost` and `voteForPost` have no caller outside tests.
- Register to vote: `voting.ts` `registerToVote` has no game caller (from the read).
- The waiting scene for "see you next time" is not built; it expires to a journal line.
- The newscast has no director caller, so the news is not told on screen.
- Justice models only bribery for named defendants.

### Rules the code breaks

- **Unregistered stopgaps (checked):** eight `laws.*` stopgap ids in `src/rules/laws` (`effective-date.ts`, `law-in-force.ts`, six in `parameters.ts`) appear in no registry. Others from the read: `death-cause.ts` near 253, `condition-pack.ts` near 227, `moves.ts` 1413 to 1423, `SG-P8-civic-inputs`.
- Pins to real figures across credit, prison, housing, health, parties, officials, employment and budgets, against the Nov 16 rule that everything comes from the simulation.
- Hard-coded years: `offices-state.ts` (2028, and `(year - 2024) % 4`), `officials-president.ts` (2024). The state session table covers only 2025 to 2027, so the history from 1925 runs on today's calendars.
- A seeded lot breaks election ties (`election-ties.ts` near 133), against no dice.
- Two engines pay workers (per-shift work cash and accrued payroll), against one engine per mechanic.
- Test tooling, audit tools and generated tables live in `src`, against game logic only (for example `place-county-relations.generated.ts` at 10.6 MB and a 777 KB race data string).

### Tooling

- **`scripts/local-gate.mjs` line 84 calls `npm run audit:runtime-text:guard`, which `package.json` does not define (checked).**
- **`scripts/bench/m1-13-check.ts` near line 137 always adds a failure, so M1-13 can never pass (checked).**
- The speed bar is 5% in `scripts/speed-years/compare.ts` and 20% in `AGENTS.md`.
- `sameness/gate.ts` always exits 0; `all-places.mjs` exits nonzero only on crashes.

### Tests

All 1,951 test files were read. The suite is large and mostly checks real engines in a generated world, which is its strength. Its weaknesses are below, most important first.

- **One test fails on `main` by itself (checked, run Dec 1).** `src/bench/world-opening-records.test.ts` line 30 expects a 17-year-old player; the code makes the player 18 (`src/bench/world.ts` lines 152 and 585, the Nov 16 ruling). The test is stale, not the game.
- **Known-broken behavior is marked, not hidden (checked by grep).** `it.fails` appears 27 times in 17 files, `it.skip` and its kin 7 times, `it.todo` 3 times. Most `it.fails` are scenes whose lines were cut on Nov 17 and not rewritten: the reporter's call (`press-comment-variants.test.ts:36`), accusations (`accusation-variants.test.ts:78`), the ask before a roll call (`ask-before-the-roll.test.ts:93`), and story arcs (`arc-variant.test.ts:246, 328`). Others: a governor's order with no name (`bill-orders.test.ts:33`) and raising the housing line not reaching rent assistance (`law-wiring-housing.test.ts:1197`, skipped).
- **The played-world suite carries a list of ten assertions it expects to fail (checked).** `tests/golden-path/played-world.node-test.ts` lines 147 to 180: not every module installed, some ended terms never filled, officials serving after moving away, no baby born, races with nobody on the ballot, pay not reaching a spendable account, new-business loans that don't fit the founder, and three memory ceilings.
- **The guard baselines count the open debt (checked).** 37 tables may still be empty on day one (`tests/guards/day-zero-baseline.json`; `day-zero.json` marks 35 today), 534 word-bank lines have no insert, and 9,042 bank lines name no story element.
- **Tests that cannot fail.** Some return early or `continue` when the drawn place lacks the case (for example `scene.test.ts` 115 to 123, `unemployment-program-reversal`, `news-talk`); some assert a tautology (`reach.test.ts` 59 to 62, `party-ask-before-weighing.test.ts:101`) or `>= 0` (`composed-rules`); `played-talks` tests a judge written inside the test. The wording ratchet's hand-written-sentence count looks only at `src/player/*.tsx`, a folder that no longer exists (checked: `scripts/english-check/wording.ts` line 213), so hand-written text on the real screens (`src/bench/play.mjs`) is never counted. `tests/release/build-identity.test.ts:69` names the missing `src/persistence`.
- **Pinned places and seeds are everywhere,** against "one rule, all 56 places": many tests name a town or fix a seed (Bastrop LA, Ridgeville AL, Escalon CA, West Union OH and many more). Some say it is on purpose.
- **Real figures are asserted as game values,** against the Nov 16 "everything comes from the simulation" rule: the real 36% credit cap, IRS ratios, CPS and JOLTS bands, the 2024 result within 0.15, and others.
- **Hand-made worlds stand in for play** in many files that claim to prove play: tiny `createLifeCore` towns, `enactLaw("Test measure")`, hand-written convictions and investigations, hand-emitted scene replies (`override-replies`, because the veto-override scene is not built).
- **Hygiene.** 19 files still say "UNEXECUTED" though they run; `setBookkeeping(false)` is often left on; timeouts reach one hour; `first-minutes.browser.mjs` uses selectors no screen has; only one of the 183 browser checks (the menu look) runs in CI (`validate.yml`); `transaction.test.ts` skips when run as root, which is every cloud session.

Tests that show best how the game is meant to play: `player-first-race` (all 56 places), `player-warm-up`, `party-filing`, `petition-filing`, `election-day`, `filing-*` and `history-reader` in `src/bench`, `campaign-real-race-played`, `moves`, `national-events`, `law-wiring-labor` and its sister law-wiring files, `realistic-not-real`, `recalls`, `recounts`, `world-races` and `world-legislating`.

## What is missing for "playable"

Two readings of playable, each ranked by what blocks the owner first.

### (a) From the title screen to the first real decision

1. **The owner cannot get a new build.** Releases are paused until a replay passes (Nov 23), and `main` is red: `tests-load` crashes on `sitting-closeness.ts` ("Cannot access 'SITTING_SHARED_HOURS' before initialization"), the box-in-box check fails and all 12 heavy shards fail. The last release is 0.115.1 from Nov 28. Until `main` is green and a release goes out, nothing below reaches him.
2. **The first weeks ask the player nothing.** In Owl Creek the clock stopped only for three speeches in 30 days and no choice reached the player; in Weatogue the first real decision, filing for office, came on June 7, about five months in. Everything else waits for the player to find it on a screen. The opening goal (M6-01) has no check at all, and "meeting people" (M0-07) and "click anything and see why" (M0-04) are written but not reached.
3. **No automatic check walks the first minutes.** The browser walk of the first minutes uses selectors that no screen has, only the menu-look browser check runs in CI, and this read could not open a browser. The opening has to be played on the Mac before anyone can say what the first minutes look like.
4. **One bad record ends the save.** Any handler that throws faults the institution calendar for good (`module-calendar.ts` lines 219 and 244 to 246). A place missing its petition row throws too (`elections.ts` near 972).
5. **Wrong things in the first hour:** offices a state does not have (Vermont county commissioners), interest groups named by raw ids, raw kinds and ISO dates on the person and journal screens.

### (b) A full session: file, campaign, results, an ordinance, the town changes, the next election

1. **Everything in (a)**, because a session starts there.
2. **The results screen is wrong at the payoff.** Pooled totals on every seat, more votes than ballots, every race marked contested and no parties (seen in play). The played-world suite also expects some races to have nobody on the ballot and some ended terms never to be filled.
3. **Writing, negotiating and passing a law are not proven in play.** M3-01 (writing a bill), M3-02 (negotiating), M3-04 (laws change the world) and M3-05 (the executive) are written but not reached. The advanced start did pass a 3 to 0 ordinance and change the budget, so the engine works; the player's path to it from a won seat is what is unproven.
4. **The pressure scenes around a vote have no lines.** The reporter's call, accusations, the ask before a roll call, a vote asked again, a stalled bill and the scandal call are all `it.fails` because their lines were cut on Nov 17. The veto-override reply scene is not built.
5. **"People bring it up" is thin.** The newscast has no director caller, promises made by anyone but the player are recorded as broken, and the national press arc is not played.
6. **Long play breaks money and saves.** Returning to played days after results mode loses a payroll retry, the played-world suite expects pay that never reaches a spendable account, a pension-paid person's death crashes the finance day (noted in `laws-death-taxes.test.ts`), and days played in dev mode are not saved.
7. **Smaller missing pieces a full session would meet:** running for or voting on a leadership post, registering to vote, the waiting scene for "see you next time", and child benefit and student-loan balances in household money.

## Google Drive against the repository

The game documents on Drive stop at Oct 13, and every ruling there through Oct 14 is already digested in `docs/coordination/prior-rulings/`. One contradiction: the Sep 1 "Initial player flow / build brief" starts the player as a child or teen with a first scene chosen from their life, while the repository follows the Nov 16 ruling (adult, 18 by default) and the Nov 23 ruling (the opening plays the President's address). The repository is newer and wins.

## Limits of this read

- No screen was seen. Everything about play comes from the HTTP routes the screens call.
- The tests were read by Sonnet helpers from file lists, and by this session where a helper fell short; findings not marked checked are leads.
- Pool items, the channel log and generated data tables were read for structure and recent entries rather than line by line where they are data.
