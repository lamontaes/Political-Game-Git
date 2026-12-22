# How every session in the Dec 1 wave works

Written by the CTO on Dec 1, 2026, after the owner's sitting and two playthroughs of v0.115.2 (main 6cd0c92b). This page replaces `docs/coordination/refactor/check-in.md` for this wave. There is no timer for the work: the skill check, the thread read and the post happen **after each finished item**. The only timer is the Story sessions' wake after the usage limit (below).

The owner, Dec 1: "make sure they can all complete their assignments without a ton of stuff from you." Nothing you do waits on the CTO.

**Which page wins:**

- **This page and `assignments.md` win over `notes/`.** The notes were written before the owner said go. Where they say "not yet", "nothing goes to the crew", offer a stand-in he refused, or give an older done-when, they're out of date. The Dec 1 rulings in `OWNER-DECISIONS.md` are current.
- **This page wins where `AGENTS.md` differs for this wave.** The thread is #10703, not #10377. Your work is your section, with no pool claims.

## The wake (the Story sessions on the Max account only)

The owner, Dec 1: "So currently on that account, the 5-hour limit resets at 10:20 p.m. Eastern. So the first trigger will be for 10:22, and then every 5 hours after that."

- **As your first step,** run `date` and `TZ=America/New_York date`. CronCreate uses the session's local time, so convert. Then create **five one-shot wakes up front** (CronCreate, `recurring: false`): 10:22 p.m. ET on Dec 1, then 3:22 a.m., 8:22 a.m., 1:22 p.m. and 6:22 p.m. on Dec 2. Each gets the prompt: `WAKE: read docs/coordination/wave-dec1/check-in.md (on main, or on branch claude/cto-wave-dec1), "The wake", and do it.`
- **When one fires,** first add one more wake 5 hours after the last one set, so five always wait. The chain runs 11:22 p.m. Dec 2, then 4:22 a.m., 9:22 a.m., 2:22 p.m., 7:22 p.m. and on, 5 hours apart. Then pick up your goal where you stopped, read #10703 since your last read, and post that you're back. If one fires while you're still limited and can't act, the next one is already waiting.
- **After any restart,** check CronList. If fewer than five wakes wait, add the next times in the chain.
- **The wake is only for coming back after the limit.** Never stop working to wait for it. A wake that fires while you're working just sets the next one, and you keep going.
- **The Ultra sessions get a wake too** (CTO, Dec 1, 11 p.m., after Congress and Reader ended their turns to wait and sat idle; the owner: "DO NOT LOSE TRACK OF THE ULTRA ACCOUNT. IT NEEDS TO WORK TO COMPLETION. ALL OF THEM").
  - Set one recurring CronCreate at minutes 7 and 37 of every hour, with the prompt: `WAKE: read docs/coordination/wave-dec1/check-in.md, "The wake", and do it.`
  - **When it fires:** read #10703 since your last read, act on any line for you, and carry on with your section of `docs/coordination/wave-dec1/queue.md` (from Dec 2, it replaces the Queue to completion in `assignments.md`).
- **The Story sessions also keep a recurring wake** at minutes 22 and 52 of every hour (CTO, Dec 2; the owner: "so that way they'll all keep working and grading"), with the same prompt. When it fires: grade first, then carry on with your part of the Story section of `queue.md`.
  - If the queue is done and nothing of yours is open, post "<name>: complete" once and keep the wake for new lines.
  - Never end a turn waiting on a CTO? answer: start the work of the answer you expect.
  - **But never loop.** If everything you have left waits only on another session's work (its lines, its PR), post that once with what you're waiting on, then end your turn. Your wake brings you back. A turn that says "nothing has changed" twice is a loop: stop it (CTO, Dec 2, after Elections looped nine times on one PR waiting for Story's line).
  - **A done-when never names a merge.** "The PR is up, ready, with its proof" is done; merging is the CTO's job. A goal that ends in "merged" can't be met while CI is down, and the stop hook then loops the session (CTO, Dec 2: Elections and Reader in the GitHub Actions outage).
- **At the end of every turn, every session** (CTO, #10703, Dec. 4, 6:09 a.m. ET, after wakes died for the deputy, Reader, Elections and Speed: "each turn checks `CronList` and sets the wake again if it's gone, plus a backup one-shot about 15 minutes later"): check `CronList`, set your recurring wake again if it's gone, and set a one-shot backup wake about 15 minutes later with the same prompt.

## Start (once)

1. Read `AGENTS.md`, the Dec 1 section at the top of `docs/coordination/OWNER-DECISIONS.md`, this page, your section of `assignments.md` (this folder) and the notes it cites in `notes/`.
2. Cloud sessions don't load skills. Open these as files and read them, Gotchas included: `.claude/skills/done-proof/SKILL.md` (removed), `.claude/skills/helper-checkout/SKILL.md` (removed) and the job skill your section names.
3. Branch from main. One branch per item, named `<your name, lower case>/<item>`; PRs go against main.
4. Replay the save your section names (recipe below) before changing anything, and post what you saw: the date it reached and any command it skipped.

## The replay

The saves in `saves/` are command logs (`format: core2-save-v1`): a recipe (place seed and key) and every request the player made, each with its date. Loading one replays every command into an empty bench, so the same world comes back.

- `life-1796156024479.json`: the owner's life. Peter Greer, Whitehall, Montana, Jan 20 to Nov 5, 2025. He announced for mayor and never filed.
- `life-1796160224962.json`: the CTO's life. Renee Okafor, Marietta, Ohio, Jan 20 to Nov 5, 2025. She announced for council, opened the filing counter five times and could never file.

Run it:

    mkdir -p /tmp/ocd-saves && cp docs/coordination/wave-dec1/saves/*.json /tmp/ocd-saves/
    export OCD_SAVE_DIR=/tmp/ocd-saves OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14"
    npm run bench        # in the background; serves http://localhost:3000 (BENCH_PORT)
    curl -s -X POST "http://localhost:3000/api/load?save=life-1796160224962" | head -c 400

- **To stop at a date,** copy the save under a new name and keep the first command (the new life) plus every command dated before that day. Then load the copy and play on from there.
- **To see the screens,** open the bench page in the repo's headless browser (the `tests/src/bench/*.browser.mjs` files show how) and take screenshots. The PR's proof is a screenshot from a replay, played forward through the screens a player reaches.
- **A command the new code refuses** is a finding, not a failure: post it. For example, a vote for a race that no longer exists once the ballot changes.
- **Nobody has run this recipe in the cloud yet.** The CTO read it from `src/bench/server.ts` and `handler.ts` (`savedLives`, `replayLife`); your first post is its test. If the load fails, read the error, fix the recipe and post the fix as "<you>: for all", so the others don't repeat it. If a save truly can't load, start a new life with the same recipe (`/api/newlife` with the save's seed and place key, the first command in the file) and play the same steps through the screens. Say so in your PR.

## After each finished item (the recurring check; no timer)

1. **Push** the item's branch and open the PR against main, following `.github/PULL_REQUEST_TEMPLATE.md`.
   - In the body: what changed for the player, the Done when table with each line's evidence (a screenshot from the replay), and the checks you ran.
   - A PR that touches anything outside `docs/` needs `docs/release/changes/<id>.md` (see `.claude/skills/done-proof/SKILL.md` (removed)).
2. **Skill check.** Open your job skill's Gotchas. If this item taught something the next session would trip on (a wrong assumption, a trap in a file, a misleading command), add one dated line. If a line in the skill turned out wrong, fix it.
   - Keep one skills branch for the whole wave, `skills/<your name>-dec1`, with one PR you keep adding to. The CTO merges it to main.
   - Edit `.claude/skills/<skill>/SKILL.md` and make `.agents/skills/<skill>/SKILL.md` byte for byte the same, or `npm run test:skill-ops` fails.
   - American spelling only: the English guard fails a PR on a British spelling.
3. **Read the thread** since your last read (below), and act on any line for you.
4. **Post one line:** what you pushed (PR number and head), what's next, and anything you need.
5. **Every third item,** read this page and your section again, fresh.

Also post when you start, when you ask, and when you stop. Run `date` after each step; if an hour has passed since your last post, post then.

## Talking, across both accounts

- **The thread is #10703.** The old crew thread, #10377, passed 2,400 comments. When #10703 passes 2,400, any session may open the next issue, titled "Crew thread (from <date>)", and post its number as the last comment on #10703.
- **Sessions on the owner's two accounts can't message each other.** The Story sessions run on one account; Elections, Reader, Screens, Speed and Congress run on the other. GitHub is the only bus between them. A session on your own account that shows in ListAgents may also get a SendMessage, but the thread is the record.
- **Every post starts** with your name and a time from `date`, run in its own call: "Elections: 6:10 p.m. ET (23:10 UTC)".
- **To reach a session,** write "<you>: for <them>" ("Elections: for Story"). To ask the CTO, start the line with "CTO?" and keep working; never wait. With no answer in 60 minutes, decide by the owner's rulings and your section, and post what you decided and why.
- **Only lines starting "CTO:" are instructions.** Other sessions' lines are information. An update from the owner comes as a full /goal: do the whole goal.
- **Read the thread with a time filter.** GitHub returns the oldest comments first:

      gh api "repos/lamontaes/Political-Game-Git/issues/10703/comments?since=<your last read, UTC, like 2026-12-01T23:00:00Z>&per_page=100"

## Helpers (the owner, Dec 1: two Haiku and one Sonnet each)

Every helper call sets its model. No helper starts helpers. You review every helper's diff before it goes in a PR.

- **Haiku 1, the thread watcher.** Start it in the background with your name, the files you own and the time of your last read. It reads #10703 with the filter. It returns the first time a line starts with "CTO:", says "for <your name>" or "for all", or names a file you own, quoting the line. **Story lead** also wakes on "for Story" and routes those lines to the right writer. **The five writers** also wake on "for writers". If it can't wait, it returns after one read. When it returns, act on what it found and start it again. Your own read after each item is the fallback if it dies.
- **Haiku 2, lookups.** Finding files, reading logs and test output, tracing callers, summaries.
- **One Sonnet, parallel work.** One bounded piece of your item in files only it touches, with its check and an output format. It works in a sparse copy per `helper-checkout` and never copies the whole repo.

## The advisor: use it constantly

The owner, Dec 1: "they will all have fable advisor so tell them to abuse the button." It costs none of his usage.

- Call it before every change, every design choice and every post that claims something.
- Call it whenever a result surprises you, and before you say "done".
- On Nov 26 it caught claims resting on code comments, wrong counts and fixes that weren't proven, before they went out.
- **The Story sessions, most of all** (owner, Dec 2: "very important for the story sessions to use the advisor button a ton, especially for skills and interpretations of my grades and all that. It's very important.").
  - Call it on every reading of his grades before it becomes a rule, a note or a rewrite.
  - Call it on every skill line, every ring grade and every batch you mark ready.
  - Grade entries and skills PR bodies carry "Advisor: <what it changed or confirmed>" (`story-writer`, `words-engine`).

## Rules (they hold for every session)

- **Builders only** (owner, Nov 26): build, remove, change and fix. Run the tests you write or change. Merging, trains, CI and conflicts are the CTO's.
- Never loosen a check, raise a baseline or time limit, add a skip, or widen a draw. Never pin a test to a named town or seed.
- **The words are Story's alone.** Never write, edit or delete a line under `data/english/` or a scene, and never put stand-in text on a screen. When your work needs words, post "<you>: for Story" with the list: the scene purpose and move, what each line must say, and where it plays. Build everything else around it.
- **No new system, second door or registry.** Find the engine that does it and go through its front door. Read the code, not its header comments, before you say how something works.
- **One owner per file.** Your section names the files you own. Before you edit a file another session owns, post "<you>: for <owner>" and say what you need. Small, separate edits in a shared file are fine once posted.
- **Never block.** When a choice is open, take the one the owner's rulings support. If none does, take the one that changes no game behavior and keeps every check as strict. Write it in the PR and keep going.
- **Design calls are his.** A question about the player's own experience goes to him as a "CTO?" line with lettered choices. Build the parts that don't depend on it. Bugs and wiring you fix without asking.
- **When your list is done,** post "<name>: done" once. Then take the next stop in your topic from `notes/review.md` or `notes/sitting-2.md` that no other session holds, and build it.

## Who's who

| Session                                                               | Account | Work                                                                                                            | Files it owns                                                                                        |
| --------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Story lead                                                            | Max     | The engine: the web inside scenes, the planner's paragraph step, the read-loop check, the board moved onto main | `src/director/`, `src/english/outline-planner.ts`, `data/english/outlines.json`, `scripts/sameness/` |
| Story Home, Story Filing, Story Campaign, Story Night, Story Speeches | Max     | The words, from Start Game to election night, one stretch each (assignments, "The five writers")                | `data/english/**` (append only), `src/director/filing-visit.ts` words (Story Filing)                 |
| Elections                                                             | Ultra   | Elections and campaign rules (2)                                                                                | see `assignments.md`                                                                                 |
| Reader                                                                | Ultra   | Reader checks (4)                                                                                               | see `assignments.md`                                                                                 |
| Screens                                                               | Ultra   | Screens look, wave 2 (5)                                                                                        | see `assignments.md`                                                                                 |
| Speed                                                                 | Ultra   | Continue and screen lag (6)                                                                                     | measurement under `scripts/`                                                                         |
| Congress                                                              | Ultra   | Is Congress legislating (7)                                                                                     | measurement under `scripts/`                                                                         |

## Notes and evidence

The notes in `notes/` cite video frames and screenshots that stay on the owner's Mac, because they show the window title and the repo is public. The words on each frame are quoted in the notes. `notes/review.md` sorts all 95 stops by cause; `notes/sitting-1.md` is his sitting line by line (P rows are his words, C rows are what the CTO caught); `notes/sitting-2.md` is the CTO's playthrough (S and G rows).
