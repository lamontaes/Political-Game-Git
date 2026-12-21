Session A (rules), task 1 of 3. No pool item: assigned by the CTO on December 21.

**What changes.** A new page, `docs/coordination/CURRENT-RULINGS.md`, holds the owner's rulings in force by subject: 90 rules, each with his exact words, the date and the line in the rulings log. It is about 3,500 tokens (12,580 characters, estimated at 3.6 characters a token). The log it points at is about 194,000. Nothing in the game changes.

The four questions waiting for him are listed there as open, and none is settled. No line written by a CTO or coordinator is shown as his. The rule beside each quote is the session's wording, and the page says so.

**Small edits outside session A's files.** One row in `docs/current.json`, and `docs/CURRENT.md`, which is generated from it.

**How it was proven.**

- `scripts/skill-ops/ruling-lines.mjs` checks that every quote stands word for word on one line of the log: 96 quotes, none missing. The same check is in `npm run test:skill-ops`. I changed one word of one quote and it failed; I put the word back and it passed.
- Adding a ruling at the top of the log moves every line number. A moved number doesn't turn anything red; `node scripts/skill-ops/ruling-lines.mjs --write` corrects them all.
- Every one of the 36 guards passed, and so did the pointer guard, the spelling guard and `skill-ops.test.ts` (17 tests). `npm run test:skill-ops` as a whole is still red: 1 failure in `agent-test-cadence.test.ts` (the same old words) and 7 in `prose-eval/portability.test.ts` (the Codex and Claude copies of the prose agents differ). This change touches neither file. I did not run them on a clean main.

**A test I changed.** `skill-ops.test.ts` required the words "Composer 2.5 Standard" in a rules file that dropped them, so it was already red on main. It now looks for that file's section heading.

**Conflicts in the record, for the CTO.** The page follows the newer ruling in each case.

| Subject                       | Older                                                                    | Newer                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| When to ask him               | Dec 1, line 127: "ask me a question instead of making shit up"           | Dec 10, line 32: "Stop asking me these questions." The CTO read that as covering deletions only, so the page keeps both: look first, then ask. |
| Real-life mechanics           | Oct 24, line 2640: build it without asking                               | Dec 1, line 127, says "For everything". The page keeps Oct 24 for background mechanics.                                                        |
| Short replies                 | Nov 11, line 801: replies of one to three words stay                     | Nov 25, line 300, and Dec 10, line 30, rule out agree-only and bare campaign answers                                                           |
| Scenes written in advance     | Nov 17, line 483 (open question)                                         | On Nov 24, line 360, he said the first scene can be "a little pre-written". On Nov 27, line 204, he brought back 112 lines he liked.           |
| Whether he sees screens first | Nov 5 to 8 menu rulings: each screen waits for his approval              | Dec 21, line 9: the CTO has full authority over visuals                                                                                        |
| Real values at the start      | Oct 27, line 2521: real values as the center of a spread (CTO's reading) | Dec 7, line 19: no real figures                                                                                                                |
| Real law at the start         | Sept 28, line 1604: "Yes, current real law, small parts can change"      | Dec 7, line 19. Keeping real rules and procedure is the CTO's reading, not his words.                                                          |
| Where history starts          | Oct 28, line 2457: the player's birth year                               | Nov 16, line 497: 1925                                                                                                                         |
| Filing                        | Oct 14, line 2796: no fee, no petition                                   | Oct 28 and Nov 14: petition and signatures; Nov 15, line 724: no fee                                                                           |
| Who stands where in a talk    | Nov 11, line 812: a strip along the foot of the room                     | Nov 24, line 364: the top-right corner; Dec 1, line 156: inside a box                                                                          |
| Accounts                      | Nov 17: this account is for the CTO and Duet                             | Dec 21, line 14: four sessions here                                                                                                            |
| Helpers                       | Dec 1, line 174: two Haiku and one Sonnet                                | Dec 21, line 14: one Sonnet                                                                                                                    |

**Not in the log.** His Nov 14 words on scene pictures ("do not let pics hold it back. it can be generated later") are only in `.agents/rules/scene-pictures.md`. I left them off the page because it cites the log. The CTO may want to add them.

**Not done.**

- `AGENTS.md` doesn't point here yet; that is the next pull request.
- `docs/play-first/LAW.md` still carries older rulings as law, including starting values from real averages. It isn't one of session A's files.
- I read the newest part of the log myself, with some long lines cut short. My helper read lines 923 to 4963. I read its picks, not every line behind them.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_011uWUjYcwDaqduGpucz91vA
