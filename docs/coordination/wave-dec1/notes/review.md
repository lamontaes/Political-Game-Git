# Dec 1 review: every stop from three playthroughs, sorted by cause, plus the screen audit

Written Dec 1, 5:38 p.m. ET, on his order: "go back through everything - my playthrough and both of yours - using the fable button. check how many are simply reader hookups... check all the UI displays. the info should all come from the reader."

Sources: `2026-12-01-1.md` (his sitting, 98 P rows and 22 C rows), `2026-12-01-2.md` (mine, S1 to S59 and G1 to G13). Merged repeats: **95 unique stops.** Code read at main 6cd0c92b (= the installed v0.115.2).

**His new ruling (5:23 p.m.):** "put the reason on the disabled button itself. but in the way where you hover over it and then it tells you."

## The count

| Cause                                           | Stops                       | What it means                                                       |
| ----------------------------------------------- | --------------------------- | ------------------------------------------------------------------- |
| Words: the engine has no line, or a shallow one | 30                          | the planner's one fact per sentence; templates; talks that dead-end |
| Ruled or answered, not built yet                | 23                          | his rulings and Desk answers that no session has built              |
| Look                                            | 12                          | layout, busts, panels, the menu look                                |
| Not traced                                      | 8                           |                                                                     |
| Rule copies and wrong sources (hookups)         | **2 confirmed, 4 possible** | see below                                                           |
| Speed                                           | 3                           |                                                                     |
| Art                                             | 1                           |                                                                     |
| A call for him                                  | 1                           | election night shows one race                                       |

**His bet doesn't hold by count:** two confirmed hookups out of 95, plus four possible ones not yet traced. But the two confirmed ones stop a player from holding office:

1. **The ballot keeps its own race rule.** `src/director/polling-place.ts` has made one race per seat since Oct 14. On Nov 4 the count, campaigns, candidacy and results moved to `atLargeGroup` (one race for the at-large seats), and the ballot was never moved. So the ballot showed three uneven council races while the count was one.
2. **The Elections tab keeps its own level rule.** `src/bench/government.ts:71` (and `government-bodies.ts:57`) define their own `LOCAL_LEVELS`. `localRaces()` filters to them (`:479-482`) before it works out the player's own races (`:496`). The engine's rule (`playerMayFileForKind`, `src/core2/modules/elections.ts:1300`, his Oct 29 list) allows state legislator and Congress. The tab was built local-only on Oct 26 and never extended, so this is also "ruled, not built".

Possible, not traced to a line: the House page's "Recent votes" missing the H.R. 5 floor vote (`government-bodies.ts:215-232` keeps only votes whose body matches the page's office id); the paper's "Ordinance 2025-3 defeated" against Bills "enacted"; the life story's birthplace (Haskins) against the creator's town (Marietta); the Journal chapter titled with the home town over a birth elsewhere.

## The real "removed last time" cause: 15 kinds of scene have no lines at all

His hunch about removals is right in a different place. The Nov 17 cut (commit 2a58871d, "every bank line written before Nov 15 is deleted") left **15 of the 83 scene purposes** in `src/director/data/purpose-arcs.json` with **zero** lines in `data/english/parts/scene-talk.json`. Such a scene can't play, and at the filing counter it means no choice can be offered at all.

| Purpose                                                                                      | Lines before the cut | Now |
| -------------------------------------------------------------------------------------------- | -------------------- | --- |
| filing-clerk                                                                                 | 183                  | 0   |
| mentor-advice                                                                                | 108                  | 0   |
| floor-debate                                                                                 | 104                  | 0   |
| recall-confront                                                                              | 99                   | 0   |
| swearing-in                                                                                  | 80                   | 0   |
| appointment-offer                                                                            | 68                   | 0   |
| family-loss                                                                                  | 66                   | 0   |
| law-reaches                                                                                  | 48                   | 0   |
| talk                                                                                         | 42                   | 0   |
| conflict-accuse, lobby-remembers, poll-problem, prison-visit, protest-warning, witness-stake | (not counted)        | 0   |

None of the filing-clerk, swearing-in or mentor lines are in `data/english/grades/restored-liked-lines.json`, so his Nov 27 rule (liked lines come back) doesn't bring them back. They need new lines through the batch gates. **That's why getting elected and serving can't be played:** filing (the clerk), the swearing-in, the floor debate and the mentor he asked for are all silent.

**Why nothing caught it:**

- The every-step golden path (M0-14, `docs/roadmap/features.json`) is a goal row, `"passes": false`. Today: "M0-14 | goal | failed", Mickleton, New Jersey. Its furthest step isn't read yet.
- The bench filing tests have been red since at least the Nov 26 triage (`cto-notes/overnight/main-8e1fa6be-full-suite-fails.txt`): `filing-walkthrough` "Not an offered choice.", `filing-rule-office` "expected '' to contain 'with the board of elections'".
- The register marks the counter stand-in resolved (`SG-WORDS-filing-counter-prompts`).

## The screen audit: where each screen gets its information

The refactor did most of the plumbing. Measured with the guard's own baseline (`tests/guards/engine-tables-baseline.json`), the game screens' direct engine-table reads fell from **92** (Nov 27 map) to **18** (12 files, each waiting on a named door). The rest come through the engines' front doors (what's true now) and the one reader, `historyOf` (what happened). The baseline can't see rule copies, so the table below adds what I read.

| Screen or scene                                                   | Where its information comes from                                                                          | Its own rules found                                  | How deep I read      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------- |
| Journal                                                           | reader (4 calls, `src/director/journal.ts`) + the planner                                                 | none found                                           | grep                 |
| People cards                                                      | reader (8 calls, `card.ts`) + 1 table read (homes)                                                        | none found                                           | grep                 |
| Calendar                                                          | reader (1) + elections door + 1 table read                                                                | filters start off (S43)                              | played + grep        |
| Loading card                                                      | reader (3, `loading.ts`) + loading bank                                                                   | 33 of 37 lines name the place                        | read                 |
| News                                                              | reader (3) + press door + 2 table reads (`printed-words.ts`, 4,645 lines of word work inside the screens) | its own story picks                                  | grep                 |
| Government (bodies)                                               | reader for recent votes + offices door                                                                    | own `LOCAL_LEVELS`; recent votes filter by office id | read `recentVotesOf` |
| Elections                                                         | elections doors (`allContests`) + 1 table read                                                            | own `LOCAL_LEVELS` (confirmed hookup)                | read                 |
| Campaign board                                                    | 3 table reads (elections), race-words bank                                                                | race list label order (S35)                          | partial              |
| Election day ballot                                               | elections date index (`polling-place.ts`)                                                                 | own per-seat race rule (confirmed hookup)            | read                 |
| Election night                                                    | 1 table read, results                                                                                     | one race by design                                   | read                 |
| Filing counter                                                    | its own talk sequence (`filing-visit.ts`) over the scene bank                                             | the counter talk is outside the scene engine         | read                 |
| Talk scenes                                                       | scene engine + scene bank                                                                                 | 15 purposes silent                                   | data counted         |
| Addresses                                                         | the one planner (`outline-planner.ts`)                                                                    | none                                                 | read                 |
| Money                                                             | 2 table reads (homes, jobs-businesses) waiting on doors                                                   | not read                                             | baseline only        |
| Travel                                                            | places and world builders                                                                                 | "Why it's listed" subtexts                           | baseline only        |
| Bills, Budgets, Parties, Issues, Metrics, You, Guide, the creator | not read                                                                                                  |                                                      | **not read**         |

## Recommended assignments (for his go; "Not yet" still holds)

Grouped by the files they share, so sessions running side by side don't collide. Every "done when" replays a real save: his (`life-1796156024479.json`, Peter Greer, Whitehall) or Renee's (`life-1796160224962.json`, Marietta).

1. **Silent scenes and the check that missed them (first; unblocks office).**
   - New lines through the batch gates for the 15 silent purposes, filing-clerk first, then swearing-in, floor-debate and mentor-advice.
   - Make M0-14 a must-pass row.
   - Add a guard that fails when a scene purpose that can fire has no line.
   - **Done when:** Renee's save, replayed to June 9, files for council and she's on the ballot; M0-14 passes; the guard is red if a purpose is emptied.
   - Files: `data/english/parts/scene-talk.json`, `src/director/filing-visit.ts`, `docs/roadmap/features.json`, a new guard.
   - **His call first:** the lines come back new through the gates (a small grading batch), or the 183 old clerk lines come back as a stand-in until then.
2. **Elections and campaign rules, one session** (`government.ts`, `government-bodies.ts`, `polling-place.ts`, `campaigns.ts`, `candidacy.ts`, `election-night.ts`, the Elections and Campaign parts of `play.mjs`):
   - The Elections tab uses the engine's who-can-run rule, so state legislator and Congress appear. Both copies of `LOCAL_LEVELS` go.
   - The ballot uses `atLargeGroup`.
   - The announced race says "File for it" when the window is open. A prompt when filing opens and before it closes. The Calendar's filing and election filters start on.
   - The reason on every disabled button, shown on hover (his ruling).
   - The platform scene and Platform page (Q8), the campaign log (Q11), time on the box (Q10).
   - Ask lists leave out the press and declared rivals, and close when the race ends.
   - **Done when:** in Renee's save she files, sees one council race "vote for three" with her name on it, and can open the 2026 state representative and U.S. House races. In his save Peter files for mayor.
3. **Words, the one planner, one session** (`src/english/outline-planner.ts`, `data/english/outlines.json`, the banks, `journal.ts`, the press words):
   - The address in paragraphs (Q4).
   - News stories plus the other-states brief (Q5).
   - Journal chapters (Q6).
   - People's stories.
   - Loading quips with no place.
   - Talks with no dead ends, the player's own opener, no letters, 8 to 15 exchange interviews (Q12), and election-night calls that name every winner.
   - All through the batch gates; no bank line edited.
4. **Reader checks, small** (`government-bodies.ts`, `printed-words.ts`, the past and the creator): trace and fix the four possible hookups.
   - Recent votes and H.R. 5.
   - Ordinance 2025-3.
   - Birthplace against the chosen town.
   - The Journal chapter title.
   - The clock after voting.
   - Can run beside 3 if it stays out of the planner.
5. **Screens look, wave 2** (shares `play.mjs` and `controls.json` with 2):
   - The creator: Randomize with locks, a calendar picker, a typed town, no jumping.
   - The rail buttons, the corner plate.
   - Travel: people of interest, clickable names, no subtexts.
   - One news look, panels that don't scroll, tabs that remember.
   - The glossary.
6. **Speed:** Continue and the screen-open lag, measured first.
7. **Congress (his session, ready):** measure laws passed over a played year at three places. Add the House "Recent votes" check from item 4.
