# Dec 1 wave: the live queue

The owner, Dec 2: "I don't want to keep sending goal after goal after goal." So every session, on both accounts, holds one standing goal: work its section of this file. New work goes here, never into a new goal. Only the CTO and the deputy CTO edit this file (CTO, Dec. 3, 11:13 p.m. ET: the deputy writes it through its own docs PRs).

**How it works:**

- At every wake, fetch main and read your section.
- Take your first unfinished item and build it to its Done when.
- Work each item on its own branch, named `<role>/<item>` (for example `elections/e1`).
- **Lines in your PR** (CTO, Dec. 3, 9:50 p.m. ET). A line fails when one reader of three fails it. The session whose PR carries a failed line deletes it or changes it in place, and it is read again; a failed line never stays (owner, Dec. 2: "No, don't block. Remove. Change."). New lines are Story's. A fact gate stands only if it names a scene fact the line's own words need, stated without reference to any read. A gate defined by the lines a line failed after, or a pair verdict added for a failed read, keeps a failed line, so the line is changed or deleted instead (CTO, Dec. 3, 11:03 p.m. ET).
- **A pass counts as the second read** only when each reader read the line inside its played exchange, as the PR body quotes it at three drawn places (owner, Nov. 26). A read of bare lines is read again with those quotes, and no replay is needed.
- **A read in place counts** only for the lines it was read after (CTO, Dec. 3, 11:13 p.m. ET). Where a line can also play after other lines, or alone, each of those plays needs its own read.
- **Use the advisor liberally** (owner, Nov 26 and Dec 2): before every change, every design choice, every post that claims something, and before you say an item is up.
- **An item is finished for you the moment you post one of these on #10703.** You don't wait for the CTO's mark:
  - "<session>: <item> up as #N", with its PR marked ready and the proof in its body;
  - "<session>: <item> posted", for an item whose Done when is a post;
  - "<session>: <item> can't build", with why, the file and the line.
- Then take the next item.
- **Your goal holds when every item in your section is finished.** Post "<session>: queue empty" once and end your turn. Your wake brings you back when the CTO adds items.
- The CTO marks items `up #N` and `done` at check-ins. "CTO's to fold" lines are the CTO's, never yours to wait on.
- Merging is the CTO's job, never part of a Done when. When the CTO asks on #10703, fix your own open PRs: merge main in, or fix a red check that's yours.

**Story is out of usage** (owner, Dec. 3, about 2:55 p.m.: "story is essentially out of usage. i still have my usage on ultra"). Until it's back, four Ultra sessions finish Story's engine pieces, each first in its own section: E4, R7, S6 and C6.

- Each is on its own `<role>/<item>` branch cut from the Story head it names. Never push to a Story branch.
- Each new PR says in its body which Story PR it supersedes.
- When Story returns, it reads these PRs before touching the same files.
- **Story A and Story B** (owner, Dec. 3, about 7:50 p.m.: two Sonnet sessions on Ultra) take Story's most urgent items in their own sections below. Story's sections mark those `moved to Story A` or `moved to Story B`.

## Elections

- `up #11377 (second read: 12 pass, 8 fail, Speed, 02:24 UTC)` **E8, first: the clerk's counter, so a player can file** (moved from Congress's C8 at 6:18 p.m. ET; his Dec. 1 stop S42, `docs/coordination/wave-dec1/notes/sitting-2.md`, line 89; Congress's C5 find at 21:46 UTC). Push what you have on E6 and switch now. Main has no `filing-clerk` lines, so the counter offers no choice. Since about Nov. 17, no player has been able to get on the ballot: the counter is the only route a player has (the road's harness files without it). Story Filing's lines are in draft #11173 (`story-filing/clerk-lines`, head `b7aabef6`, 115 commits behind main). Story Home graded 10 of its pieces as played on Dec. 2, but none of the 202 counter pieces was ever seen played, so none has passed. Cut `elections/e8` from that head and merge main in. Your PR supersedes #11173; never push to Story's branch.
  - **Grade the counter as played,** by the `pre-grade` skill on main: three or more drawn lives at your head, the counter's screens in order, blind readers with his plants mixed in, and a rule id or his dated words for every fail. Its rule 10 needs Opus at medium effort or higher, in a session that didn't write the lines, so say your model in the post.
  - **Change or delete each failed line in place,** never beside it. Delete where the move keeps other lines. Story Home's two fails are still at the head: "every day after that counts toward {general}" and "A campaign comes down to doors and money... A race won't run itself" (two sayings in one line). A line you change gets a second reader: post it, and the CTO names one.
  - **Make CI see it.** `tests/golden-path/path-check.ts` (line 291) returns `held: false` without failing when the counter gives no result. Make the golden-path check fail when a filing window passes with no file choice.
  - #11173 also changes `judged/reply-second-move-follows-the-first.json`, as E4 (#11362, merged) did, so merge main in and keep main's verdicts.
  - **Play the counter through the bench**, as Reader did at Marietta, OH. The road can't make your played packet: it files through `/api/file` and never opens the counter (Elections, 22:40 UTC; E7 fixes the road).
  - **Done when:** the golden-path check fails on main and passes on your branch; `tests/src/bench/filing-walkthrough.test.ts` and `tests/src/bench/filing-rule-office.test.ts` pass; in Renee's save, replayed to the filing window, the clerk speaks and offers the filing; the counter is quoted as played at three drawn places, with `words:rules`, `guards` and the sameness gate green; and you post "Elections: E8 up as #N".
  - **Again, first** (deputy CTO, Dec. 3, 9:30 p.m. ET; Speed's SP10 read, #10703, 02:24 UTC). Of the 20 lines Speed's three blind Opus readers read, 8 failed: lines 2, 3, 6, 8, 10, 11, 19 and 20 of its table, and the sets 1 to 3, 4 to 7 and 10 to 13. Change or delete each failed line in place on `elections/e8`, by this item's rule. Line 8 is your own new confront reply: delete it if the set keeps three stances with "Is that your business?" (passed); otherwise leave it and say so. Fold in the two reader notes your body leaves open (the `{seat}` said in full three times in one choice set, and the one first-filing statement that always plays), or post why not. Then post "Elections: E8 up as #11377" again, with each changed line quoted as played at drawn places, and Speed reads them (SP11). This comes before E7.
  - **Its two new confront replies** (deputy CTO, Dec. 3, 9:30 p.m. ET): "Does it matter if I've run before? I'm here to file." (failed by one reader of three) and "Is that your business?" (passed) are new lines from a session that isn't Story's, and #11377 calls them placeholders. Story B rewrites the ones still in it (SB5). **Ruled** (CTO, Dec. 3, 11:03 p.m. ET): neither ships as a failed line. "Is that your business?" now fails 3 of 3 after the clerk's filing-done lines (Speed, 03:33 UTC), so it is changed in place to fit everywhere it plays, or deleted, and no gate keeps it from the lines it failed after. The same holds for E8's other lines that fail only after certain clerk lines.
  - **`filing-walkthrough`** (CTO, Dec. 3, 11:03 p.m. ET; Elections, 03:42 UTC). Since E6 (#11371) the clerk refuses a second office on one election day where the law bars it, so at 3 of 4 drawn seeds the test finds no second race (`tests/src/bench/filing-walkthrough.test.ts:186-191`). If it's red on main by seed, fix it on its own PR, not inside #11377. The shape: the first-filing checks run at every drawn place, and only the second-race step draws from places whose law allows two offices on one ballot, as `one-office-per-ballot.test.ts` does, naming the places passed over. The CTO's test-change line goes on #10377.
- `done #11362` **E4: the meeting invitation's reply pairs** (Story's #11334, head `adf717df` on `story-lead/party-meeting-invite-scene`). Its `guards` is red on 13 reply pairs with no verdict (rule `reply-second-move-follows-the-first`). Cut `elections/e4` from that head.
  - **Fold Story Home's 11 verdicts** (#10703, 15:52 UTC, the JSON in its post). Drop `23256vbinmt`, which the lead voided at 15:49 UTC.
  - **Play the two new pairs, then judge them as played:** `0fqm9jbflwl` and `1qk3t782xky` (the lead's 15:49 UTC sheet). Run `composed.ts --road --seed road-1 --yes-to invite-meeting`, plus a drawn seed, and choose the decline and accept replies after "Would you think about it?". Use his plain-sense test first ("would a plain person know exactly what this means and say it out loud?"). Post each verdict with the line as it printed.
  - A pair that fails is changed in place, never left behind a verdict.
  - **Done when:** `guards` is green on your PR, which supersedes #11334, and you post "Elections: E4 up as #N" with the two played pairs quoted.
- `done #11363` **E5. His "here's why" turn, made a build check** (his Dec. 2 grades on the Scene Player, Q9 and Q10 in OWNER-DECISIONS: "Saying, I disagree and here's why. I hate that. That keeps popping up"). The grade notes on main (`data/english/grades/2026-12-02-owner-this-or-that.json` and `data/english/notes-not-rules.json`) say the rule `no-announced-reason` covers it, but that rule isn't in `data/english/line-rules.json`, so nothing catches it. The Story lead's SL8 (#11335) deleted the lines he failed, but nothing stops the turn from being written again. Cut `elections/e5` from main.
  - Add the rule with that exact id. Its `from` holds his Q9 and Q10 words and P20 (`docs/coordination/wave-dec1/notes/sitting-1.md`, line 74). It fails the build and applies at least to `outline-theme` and `outline-local`, plus the address banks. A speaker gives the view and the reason without announcing them.
  - Add a check that every rule a note in `notes-not-rules.json` names exists in `line-rules.json`, so none of his complaints is closed by a rule nobody built.
  - **Done when:** the new check fails on main and passes on your branch; the rule's `catches` holds his two failed lines word for word ("I say no, and here's why: ..." and "I disagree, and here's why: ...") and "I'm for it, and here's why: ..."; main stays green; the PR is up.
- `done #11330` **E1. A win's news names the count and the other side.** Story Night's road read (#10703, 17:50 UTC): a win's story plays only the bare fallback, "Ella Sharpe takes Council member." The winner record the press desk reads has no `contested`, `atLarge`, `seat` or `winners` fact, so none of the 32 election-result pieces in the news bank can play. A one-vote win (121 to 120 in Demopolis, AL, five of six seats) reads like a landslide, and the returns line names only the top finisher before "You take it."
  - Add the facts where the result is recorded (the one history), not in the press desk.
  - **Worse, found since** (Story Night, #10703, 18:56 and 18:58 UTC): a winner's story can say the winner "came up short". Wallace SD (unopposed, "You won.") printed "Devon Yoder came up short in the race for Council member." Night's lead, not yet run: the road's story may come from `src/core2/past-news.ts`, which writes `election-result` with only `contestId`, `winnerId` and `winnerVotes`, or its `read.happened` is empty, so `day` is null. `printed-words.ts` `electionResult` sets the facts, so find which path the road's story takes. Ask Story Night for the `lives4` seeds.
  - **Done when:** a played win at a drawn seed (`npm run words:composed -- --road`) prints a story with the count and the other side, and never says a winner came up short; a race with several seats names its winners; a test fails on main and passes on your branch.
- `done` CTO's to fold: #11307 (primary pairs), merged.
- `done #11371` **E6. Two filings on one ballot** (your E2 find, Ironton, WI, seed `2dbe2394-8496-45ab-849f-b4272c0c5f38`). The player held filings for Governor and Lieutenant Governor on one statewide ballot, and the engine took both. His standing rule decides it, realism wins: each state applies its own real rule on running for two offices at one election. Source each state's rule from its election code (an estimate with its source where a state is silent, never "unknown"), as law rows the clerk reads, the way the minimum-age rule is read. One rule for all states, with each state's own value.
  - **Done when:** a second filing on one ballot is refused where the state bars it, with the clerk's reason and the rule's source, and accepted where the state allows it; the table of all 50 states and DC is posted with sources; a test fails on main.
- **E10. A two-seat race tells its winner someone else won** (Congress's C5, finding B, #10703, 00:09 UTC; Bruceton Mills, WV, seed `road-dda7966d2838`). Election night in a race for two seats writes one election result per seat, each with its own `winnerId`. The family-loss and concession-call scenes match on "winnerId is other", so a player who won one seat is told someone else won. Congress's proposed fix: match on the player being in the result's `outIds`. Take it, or post a better one.
  - **Done when:** at Bruceton Mills and one more drawn race with two or more seats, a player who wins a seat plays the winner's night, not the loss; a player who loses every seat still plays the loss; a test fails on main; the PR is up.
- **E11, after E10: the `sl3` rule** (deputy CTO, Dec. 3, 10:08 p.m. ET). `story-lead/sl3` is one commit ahead of main: its outline change landed through #11327, but its rule `address-mood-names-no-side` and two `pulled.json` rows didn't. Once Story A's SA6 has changed or deleted the two pulled `send-off` lines, add the rule from that commit, the way E9 follows SA1.
- **E12, after E10: Reader's "for Elections" list** (deputy CTO, Dec. 3, 10:38 p.m. ET; Reader's R5, #10703, 03:28 UTC). Read each stop on main and post it as found or not, with its file and line: one rival named on a nine-name ballot, every candidate at "0 votes" before the count, 57 votes on 56 ballots at Danby, the empty counter at Whitehall, "0 good names, 0 needed" after a forced filing, a council panel for a non-member, and "Sim to Jun 22". A stop in your files gets its fix and a test that fails on main; one in another's is posted for its owner.
  - **Done when:** "Elections: E12 posted", each stop found or not.
  - **Done when:** the rule is on your branch, main stays green, and the PR is up.
- `up #11379` **E7. The road files the way a player does** (your E2 finds; `scripts/words/composed.ts`, Story's tool, while Story is out). The road picks a race its player can't file for (it reads `playerMayFile` when `cannotFile` is set), never gathers signatures, and files through `/api/file` instead of the clerk's counter. So road lives never play the counter or the petition, and those lines never get graded. Skip races with `cannotFile`, gather signatures as a player does, and file at the counter by picking its offered choice.
  - **Done when:** at road-1 and two drawn seeds, the road's life plays the petition and the counter (its counter read is no longer empty once C8 lands), and a life refused by a rule shows the clerk's reason; you post "Elections: E7 up as #N".
- **E9, after E10 (open: SA1 is on main, `9a84f7a4`). Widen `no-announced-reason` to the turn in other words** (your 23:03 UTC list): "and I'll tell you why", "and I'll say why", "here's the reason", "here is my reason". Add the patterns once Story A has changed or deleted the seven lines (SA1, was Story Speeches' SS8), so main stays green. In the same PR, widen `address-argues-not-announces` (`data/english/line-rules.json`) from `opening-speech`, `address` and `speech-stages` to the outline banks (was SS5; no outline line on main says "plainly" since #11335).
  - **Done when:** each of the seven, planted back, fails the build, main is green, and the PR is up.
  - **Also** (deputy CTO, Dec. 3, 9:50 p.m. ET): once SA1 is on main, add a pattern for each "say why" turn Story A changes under SA1, and under SA5 once it lands, and only those, so main stays green.
- `done (posted 22:40 UTC)` **E2. Why road lives miss the ballot.** Story Night's road reads (#10703, 17:50 and 18:56 UTC): 4 of 14 lives were off the ballot by November, and only 7 of 61 lives won. Story Speeches' three roads ended at the filing counter or before election day. For each off-ballot life (ask Story Night and the Story lead for the seeds), post the step that dropped the player: signatures short, a missed deadline, a refused filing, or the road's own choice. Fix it if the engine is wrong, for example a rule a real clerk wouldn't apply.
  - **Done when:** the cause is posted for each life, and any engine fault is up with a test that fails on main.

- `can't build (not reproduced at b09e4719; Screens' S4 run covers it)` **E3. The Race screen's candidate pager scrolls with free space** (your #11330 comment, 21:13 UTC): `ui-look` flagged `Race screen [sheet] · div.candidate-pager.pager scrolls` at Lake Pocotopaug, CT (b09e4719). You said you'd take it as its own item, so it's here. Use the same fit as Screens' S1: whole rows, and the panel shrinks to the rows it shows.
  - **Done when:** the seed passes `ui-look`, plus 10 drawn worlds in a row; the PR is up.

## Reader

- `done #11360` **R9: before #11360 folds, play the talk with the party mentor** (CTO, Dec. 3). #11360 changes `play.mjs` and the talk and town routes, so a scene that waits on someone plays in place of the talk. On main's banks the party mentor's advice has no lines (#11299 isn't graded), so a meeting could swap the talk for a scene with no words. In the bench at 1440 by 900, on main plus #11360 only, play a life where the party asks the player, then meet the mentor: open a talk, and arrive where the mentor is. Post the screens. If a scene with no lines takes the talk or the visit, fix it on `reader/r7` so the talk plays instead. On the same branch, delete `scripts/dialogue-batch/mentor-why.ts`, which now finds nothing, after a search shows nothing else uses it.
  - **Done when:** the screens are posted, any fix is pushed with a test that fails without it, and you post "Reader: R9 up as #11360".
- `done #11368` **R10. The dev force test's hard 200 on a new life** (your R8 find). `tests/src/bench/dev-force-plays.test.ts` (R4) can go red by seed at a place where a new life is refused (Cameron Colony, SD: everyone lives in group quarters). Pass such places over by name, as R8's test does, on its own branch.
  - **Done when:** the test passes at Cameron Colony's seed and two drawn seeds, and the PR is up.
- `done #11360` **R8: the job mentorship's director row, on #11360** (your CTO? 2, answered Dec. 3). Delete the `director.json` row that sizes a director moment from the job mentorship. It now ends in a journal line with no words, which is the bloat he ruled against. Push it to `reader/r7`.
  - **Done when:** the row is gone, the test shows a job mentorship stages no director moment, and you post "Reader: R8 up as #11360".
- `done #11360` **R7: the job mentor comes off the advice scene** (Story's #11355, head `84b8b272` on `story-lead/sl14`; CTO ruling, #10703, 15:56 UTC). His Nov. 24 rule is that jobs happen in the background, so only the party's mentor plays the mentor's advice. Cut `reader/r7` from that head.
  - Find everything that reads the job mentorship record. The record stays: it still writes the tie between the two coworkers. Only its route into the advice scene goes.
  - **Done when:** in a drawn life with a job mentorship, the advice scene never plays for it; in a drawn life where the party asks the player, the party mentor's advice still plays once; a test fails on #11355's head; and the PR, which supersedes #11355, is up.
- `done #11324` **R1. The President's addresses on the calendar.** The owner, Dec 2: "I thought it was a presidential address, not a State of the Union... What is the timeline here?" In the Story lead's export (`docs/story/playable/scenes.json` on `story-lead/playable-export`):
  - Cherokee Ridge's first address to Congress plays May 16, 2025.
  - Tumalo has none in 2025, but has a "Fellow citizens" address on Jan. 9, 2026 and a State of the Union on March 2, 2026.
  - The calendar is `src/core2/office-day-federal-calendar.ts` (`jointAddress`) and `src/core2/office-day-federal-president.ts`.
  - Trace each address to the calendar day or the day the road reached it. Fix it at the source: one inaugural (Jan. 20), one first-year address to Congress in its real week, then one State of the Union a year. Anything else needs its own occasion from the world (an address after a disaster). The address record carries its occasion.
  - **Done when:** a table of every President's address by date and occasion, at road-1, road-2, road-3 and both saves, matches that rule; a test fails on main and passes on your branch.
- `done #11345` **R1b. One address, one record** (your 19:51 UTC CTO?). Each address after the oath is two records on the same day, the director's `president.address` and the federal engine's `joint-address`, and the press prints both. Keep the federal engine's record as the source, have the director read it, and print one story.
  - **Done when:** at the five seeds, each address has one record and one printed story; a test fails on main.
- `done #11339` **R2. The morning-after paper carries the result** (his stop S52; the CTO's answer to your 15:40 CTO?: it's a gap, not by design).
  - The result runs in the paper's first issue after the count, on the paper's own schedule. For a daily, that's the morning after.
  - **Done when:** in Renee's save, advanced past the count, News shows the result in the paper's first issue after it. If her paper is a daily, that's Nov. 5.
- `done #11340` **R3. Governors' and mayors' addresses get news stories.** Story Speeches (#10703, 17:16 UTC): the press desk has no story kind for either, so their stories don't exist. Add them the way #11314 tells the President's address, through the outline planner, with the bank's own composition as the fallback.
  - **Done when:** a played life's News carries a story the day after the governor's and the mayor's address, naming what was said; a test fails on main.
- `done #11349 (the advice: SL14)` **R4. The dev force route plays the kinds a road never meets** (the Story lead, #10703, 22:20 UTC: SL5's forced kinds can't build). The force route causes the record and stages the scene. Then `DevMode.advance` releases the player (`BenchPlayer.release()`), the staged scene leaves a stop on the player's clock (`player-stops-v1`), and `BenchPlayer.advance` starts from the next morning. So `wait` kinds never cause their record, and `event` kinds bind but never play. Make a forced kind play the way a met one does, through the same advance.
  - **Done when:** the road's `--force` pass plays the concession call, family filing, the mentor's advice and the party welcome in a drawn life, each printed as a scene; a test fails on main. The Story lead then cuts an export with them.
- **R5. A fresh playthrough of today's main, the way he plays it.** Play two fresh lives from Start Game to the morning after the election, one that wins and one that loses. Use the installed app's flow through the bench, at 1440 by 900. List every stop he would hit: developer text, a dead end, a scene that changes nothing, a screen that disagrees with another, words he has failed, or January's Journal in November. Give each one its screen, date, seed and a screenshot path, and name its owner.
  - **Done when:** the list is posted ("Reader: R5 posted"), with each stop handed to its owner on #10703.
  - **Last step, after E8 is on main** (deputy CTO, Dec. 3, 10:38 p.m. ET): a fourth life at Bruceton Mills, WV (`road-dda7966d2838`), filed at the clerk's counter and played to a win. Not before R11 to R13.
- `done #11364` **R6. The President's address reaches the news ten months late** (the Story lead, #10703, 05:19 UTC): in road-1 at Tumalo, OR, the March 4, 2025 address reached the news screen only on Jan. 9, 2026. R2, R3 and R1b are merged now, so first check it on today's main. If it's still late, find why the federal address misses the next issue when the governor's and mayor's no longer do.
  - **Done when:** at road-1 and two drawn lives, the first address to Congress is in the news the day after it's given; a test fails on main if it was still late, or you post that it's fixed on main.
- `done #11387 (merged 04:12 UTC, f0bed7da)` **R11. The party calls the player back: land the Story lead's #11356** (SL14: the CTO's two rules on the party's ask, #10703, 12:29 UTC; a draft 35 commits behind main). Its done-when lines are met in a scratch copy (Marpi, Northern Mariana Islands, and Bandana, KY), and its waiting-scene half landed in your #11360. Cut `reader/r11` from its head, merge main in, read its "The order these land in" section, replay Marpi with #11299's lines in a local copy only, and supersede it. Story B's SB2 (the mentor's lines) plays only with it.
  - **Done when:** the PR is up and green, superseding #11356; in Marpi the party asks the player and the mentor's advice plays the next morning; and `tests/src/core2/unseen-group-ask.test.ts` fails on main.
  - #11356 closed as superseded (CTO, Dec. 3, 11:13 p.m. ET). The Checks guard runs again since 10:28 p.m. (repo Actions policy for `checks-guard.yml`).
- **R12. The swearing-in knows its level and state** (deputy CTO, Dec. 3, 9:30 p.m. ET; Story B's SB1 gap, #10703, 01:53 UTC). No level or state fact reaches the `swearing-in` scene's lines, so its oaths can't name the state's constitution or the office's level, as a real oath does. `src/director/swearing-in.ts` already reads the office's level (line 98, `level: office.level`); pass it and the state's name to the scene's facts. Engine only: Story B writes the lines.
  - **Done when:** at Bruceton Mills, WV (seed `road-dda7966d2838`) and one drawn win at the state level (dev mode's force route may seat the player), the scene's facts carry the level and the state; a test fails on main; the PR is up.
- **R13, before #11380 merges: the check, not the picker** (CTO, Dec. 3, 11:48 p.m. ET; your 04:11 UTC post; read on main). The picker is right: `beatFits` (`src/english/scene-talk-words.ts:325`) says a line with no beat is said only outside beats. The check is wrong: `tests/src/english/reply-follows.test.ts:166-191` asks for rivals with no `beat`, so inside a beat it counts plain replies the picker never offers there. Main holds no "no" verdict and no barred pair (`data/english/judged/reply-follows.json` and `data/english/pulled.json`), so the pairs marked "no" are the test's own, and nothing judged wrong reaches the player. Your option (a): a tests-only PR in which the rival ask carries the beat the director asked with, read from the ask path, since a built line has no `beat`. Its body lists every pair that flips at offsets 0 to 19, on main and on #11380's merge, and shows a reply written for the same beat still fails the check as a rival. The CTO's test-change line goes on #10377 once it's up. Change no picker code and no line.
  - **Done when:** `reply-follows` is green on main at offsets 0 to 19 and on #11380's merge; a planted rival inside the beat fails it; the PR is up as "Reader: R13 up as #N".
  - **Your option (b), later, for Story:** post the single-reply beat spots by piece key as "Reader: for Story". A beat spot with one reply is thin, never wrong, so it waits for the Story account.
- **R14, after R13, read first: the press desk's two stops** (deputy CTO, Dec. 3, 10:38 p.m. ET; your R5, 03:28 UTC; #10562's line in the triage section already gives you the press work). A story repeats its headline as its body's first line (Whitehall, MT, Nov. 4; Danby, VT, Mar. 4), and a loser is named as the winner (Marietta, OH, on the R7 branch). Speed is in the press desk (SP8), so post "Reader: for Speed" before you touch it. Post each cause, then fix it if it's in your files.
  - **Done when:** each cause is posted, and each fix in your files is up with a test that fails on main.
- **R15, read first: a 2-to-55 loss told as a near miss** (deputy CTO, Dec. 3, 10:38 p.m. ET; your R5 "for Story" list). Read whether the picker gave the morning-after line meant for a close loss. If it's the picker, fix it at its cause; if the line itself is wrong, post it "for Story". The rest of that list waits for the Story account (the triage section).
  - **Done when:** "Reader: R15 posted" with the cause, and any picker fix is up with a test that fails on main.

## Congress

**Grading Story A and Story B** (owner, Dec. 3: two Sonnet Story sessions). Pre-grade rule 10: "Opus at medium effort or higher, in a session that did not build the batch." Say in each grade which model and effort read the lines. Once C9, C11 and C10 are finished, grade first at every wake. The deputy CTO adds an item here for each batch they post "up for grading as #N", naming you its grader. Grade by `.claude/skills/pre-grade/SKILL.md`: every line the PR adds or changes against main, read as played at three drawn places, his plain-sense test first, then his rulings in OWNER-DECISIONS. A PR that supersedes a Story PR carries that whole batch, so grade all of it. Post "Congress: graded Story A batch #N" (or Story B), with a verdict per line and an Advisor line.

- `done (graded 03:07 UTC: the seven deletions pass)` **Grade Story A's SA1, #11378** (up for grading 02:42 UTC). Story A's ask: after SA1, `donor-ask`'s `disagree` cell is empty, so a player against the donor sees three replies, not four. Your answer (yes, one plain reply) is Story A's SA5.
- `done (graded 03:26 UTC: not a pass)` **Grade Story B's SB1, #11381** (up for grading 02:53 UTC; Speed backs it up from 04:53 UTC). Carry Story B's caveat: the outgoing and stand tiers were composed in a fixture, never staged in a built world.
- **Grade Story A's SA2, #11383, next** (up for grading 03:40 UTC; Speed backs it up from 05:40 UTC). Grade it once Story A has made the CTO's 11:03 p.m. changes (SA2, below) and posted it up again: every line read inside its played exchange at three drawn places, never a fixture read.
- `moved to Elections, E8 (CTO, Dec. 3, 6:18 p.m. ET: no start by the deadline)` **C8. The clerk's counter.**
- `done #11357 #11358 #11359` **C6: Story Night's two graded PRs and its skills PR, made clean.** All three are mechanical: change no line's words, since the grades stand.
  - **#11301** (`story-night/closes`) and **#11323** (`story-night/sn1`) conflict with main in `scene-talk.json`. For each, cut `congress/c6-closes` and `congress/c6-sn1` from its head. Take main's `scene-talk.json`, re-append that PR's own pieces exactly as they are, and check that the piece count equals main's plus the PR's.
  - **#11353** (`skills/story-night-dec1`) has merge-conflict markers committed in both copies of `story-writer`, plus duplicated lines. On `congress/c6-skills`, remove the markers, keep one copy of each line, and keep both copies byte-identical.
  - **Done when:** the three PRs are up and green, each superseding its Story PR, and you post "Congress: C6 up as #N, #N, #N".
- `done` **C1. Close the hearing count by the law rows.** Trace the majority's short agenda (you found two questions where it wants the law changed) to the law rows in force at each of the five seeds. Build nothing unless the trace finds an engine fault.
  - **Done when:** the table is posted on #10703 ("Congress: C1 posted").
- `done #11326` **C2. Other members' bills carry co-sponsors** (stopgap `SG-LEGISLATURE-cosponsors-player-bills`). Members sign on to the bills they agree with, by the one rule every member uses, so the chair's names-on-the-bill term reads something. Remove the stopgap row.
  - **Done when:** at three drawn seeds, members' bills carry co-sponsors; the committee rows show the term nonzero where co-sponsors exist; a test fails on main; post before and after on hearings and acts.
- `done` CTO's to fold: #11315 (count script), merged.
- `done` **C3. Why the law leans to each world's House majority** (your C1 flag). In all five worlds, the law in force on 8 to 11 of the 12 open questions already sits on the House majority's side. Read the 1925 history's enactments by party to confirm that the history, not a fixed answer, put it there. Build nothing unless you find a fault.
  - **Done when:** the table is posted ("Congress: C3 posted").

- `done #10613` **C4. `bill-sections`, two tests red on main** (the Story lead's 23:37 UTC find; they fail at 0c29e33e and at today's tip). Find the cause and fix it, or post that a change of yours made it.
  - **Done when:** both pass on main, with the PR up.

- `done (posted 00:09 UTC; #11365 #11366 merged, #11367 up)` **C5. The player's first bill, played.** C1 to C4 counted the chambers the player watches. Now the player's own body. Play a drawn life that wins a council seat (draw until one wins, the way Reader's R4 drew for family filing), take the oath, file one bill on a question that council can change, and follow it to its vote. If it passes, follow it to the law in force and the effect it must have. Use the screens at 1440 by 900.
  - **Done when:** the path is posted ("Congress: C5 posted") with each step's screen, date and seed; every stop he'd hit is handed to its owner on #10703; and any lawmaking fault in the engine is up with a test that fails on main.

- `up #11369 (failed its third read, 03:35 UTC: again, third)` **C7. Story Night's changed concession line, made clean and played** (Story's draft #11351, `story-night/sn3`, 16 commits behind main). A reply on main since Dec. 1 (#11186) failed as played (CTO, #10703, Dec. 2, 10:32 p.m. ET): "The screen stays off. Tomorrow, then, and don't let it slip past the room before you do, {office} or not." Story Night changed it in place, with the same key and the same reply pair: "...and don't let anyone in {place} hear it before you tell them." Cut `congress/c7` from #11351's head and merge main in. Change no other line.
  - Play the concession call until this reply plays (it follows an accept), at road-1 and one drawn seed. Reader's R4 `--force` route plays the concession call. Judge the line as played, by his rules in OWNER-DECISIONS. If it fails, change it in place again, never beside it.
  - **Done when:** the PR is up and green, superseding #11351, with the line quoted as played at both seeds, and you post "Congress: C7 up as #N".
  - **Again, before C11 goes on** (CTO, Dec. 3, 8:40 p.m. ET). Speed's three blind Opus readers failed the line as played. The firmest reason: a county result is public that night, so nobody can keep "anyone in Tumalo" from hearing it; and "them" could mean the town or the race's workers. If the reply spot keeps its draw count without the line, delete it. Otherwise change it in place so it promises only what an aide can do. Then post "Congress: C7 up as #11369" again, and Speed reads it again.
  - **Again, third** (deputy CTO, Dec. 3, 10:56 p.m. ET; Speed's third read, #10703, 03:35 UTC). The changed line fails 1 of 3 (`no-quick-resolution`: Dana drops "before you leave" with "Tomorrow, then"), and its `{place}` slot fails 3 of 3: the count is the county's, and the line names a town. Delete the line, unless a change in place answers both reasons, with the count's place named only from the scene's own facts on the race's jurisdiction. If the reply pair is left without an answer, post "Congress: for Story" with the gap. Then post "Congress: C7 up as #11369" again, and Speed reads it.
- `done (posted 02:53 UTC: pass)` **C14, after C7 and before C11: a second look at #11372's tax change** (deputy CTO, Dec. 3, 9:30 p.m. ET; #11372's body asks for a reader who covers budgets, and C13 works in the same file). `landWithholdingChange` in `src/core2/modules/budgets.ts` now reads a paycheck's tax line against the last paycheck that carried it, so a short week under the withholding floor no longer counts as a law landing on the player (King William, VA, seed `c201bbff-d974-43cf-8b16-058cbfc31d36`: the federal income tax "landed" 13 times in a year). Read the change and its test (`tests/src/core2/tax-change-lands.test.ts`) against his rules: a passed law produces all its real effects, and one rule holds at every level. A real change of law must still land once, on the paycheck where it begins or ends. Build nothing unless you find a fault. #11372's merge doesn't wait on this read (the Mac's 8:47 p.m. line); a fault you find goes up as its own fix.
  - **Done when:** you post "Congress: C14 posted", with a pass or each fault with its file and line.
- `done (posted 01:04 UTC; the budget fault is C13)` **C9. The new rate reaches a tax bill** (your C5 path). Ordinance 2025-1 at Bruceton Mills, WV (seed `road-dda7966d2838`) took the rate from 0.49 to 0.55, in force July 3, 2025, and by Sep. 17 no property tax dollar at 0.55 had shown. You showed billing reads the enacted row at two other places, so the open question is when the first installment at the new rate falls due, and whether the town's FY2025 budget, adopted July 1, ever counts it. Play the save on to that installment. His rule: a passed law produces all its real effects.
  - **Done when:** the first bill at 0.55 is posted with its date and amount, and the town's budget counts the new revenue; or the fault is up with a test that fails on main.
- `up #11380 (two reds, below)` **C11. His Nov. 24 jobs ruling, made clean** (the CTO's full PR sweep, Dec. 3: #10616, `claude/pt-board-remove-job-scenes`, open and red since Dec. 1 with no session on it). His ruling: jobs happen in the background so the character earns money, with no job dialogue at all. #10616 removes the last day at work, the laid-off friend's call and the job-favor scenes, but `repository`, `guards`, `unit`, `ui-look` and `validate` are red and it's 9 days behind main. Cut `congress/c11` from its head, merge main in (keep main's later job changes: Reader's #11360 took the job mentor off the advice scene), and fix each red at its cause.
  - Its two notes for the CTO: a household member's new job plays as a Journal line only, yes. The at-home "how was work" subject (`work-day`) comes out of the code too, since it is job dialogue, so it never plays. The lines this leaves with no scene (the PR body counts them) are Story's to delete when it's back, as the Nov. 24 order said; don't touch `data/english/parts/`.
  - **Done when:** the PR is up and green, superseding #10616; a drawn life played through a job start, a layoff and a last day plays no job scene, and the money still moves; a test fails on main.
  - **Its two reds** (CTO, Dec. 3, 10:20 p.m. ET; your 02:52 UTC post). #10616 is closed; #11380 carries it.
    - **`line-rules`:** delete in #11380 the 13 lines (28 pairs) that lost their verdicts with the arcs. Your change leaves them unplayable, so they are yours to delete: the one exception to your rule against touching `data/english/parts/`, for these 13 only. The 217 other `conversation.json` lines left with no scene wait for Story A (SA7).
    - **`reply-follows`:** nobody edits the check. The picker's fix is Reader's R13, and #11380 merges after it.
- `done (posted 01:05 UTC)` **C10. The first meeting's agenda is empty** (your C5 path). Find whether the body had nothing to take up (the engine) or the screen dropped its items (then hand it to Screens with the save and date). A real town's first meeting is never empty: it has the oath, the minutes, organizing and public comment.
  - **Done when:** the cause is posted, and the fix is up with a test that fails on main, or it's handed to Screens.
- **C13. A town's plan reads its own law** (your C9 find, 01:04 UTC; pool items `gov-town-plan-vs-payers` and `money-town-tax-raise-leaves-its-own-treasury-no-richer`, neither claimed). His rulings answer who builds it: a passed law produces all its real effects, and engines are level-generic, one rule for every level. `collectedLastYear` in `modules/budgets.ts` returns nothing for a town, so a town's plan is the Census base every year and reads neither its rate nor what it collected. Give towns the rule the nation, states and counties use. First find why Bruceton Mills received 11.9 million against a 21.5 million plan, so the plan doesn't drop by half when it starts reading collections. After C11 and C7. A batch waiting on you to grade comes first, at every wake (the grading rule above).
  - **Done when:** in a drawn place a council raises the rate, and the next fiscal year's plan carries the higher property tax line; the test fails on main; the cause of the plan-against-received gap is posted.

## Screens

- `up #11372 (second read: 8 pass, 1 fails, Speed, 01:54 UTC)` **S6, first: the Journal's joining words** (Story's #11352, head `ee4db68a` on `story-lead/journal-quiet`; Story Home's played grade, #10703, 15:52 UTC). Cut `screens/s6` from that head. In `journal.ts`:
  - A life's first Journal line never takes an "after that" link. It also never counts out a gap the player didn't live, like "Seventeen years after that, I got a letter from my brother." in Portis, KS (seed `f924381a…`).
  - One time marker per sentence. "Three months afterward, I heard from my brother again that fall." in Fort Novosel, AL has two.
  - This sits beside your S5 (the pop-up's joining words), so do both from the same reading.
  - Congress's C5 path shows another at Bruceton Mills, WV (seed `road-dda7966d2838`): "As a result, I made my mother a promise." A causal link needs the line before it to be the cause.
  - **Done when:** in three fresh drawn lives played to November, no first line opens on a link and no sentence has two time markers; a test fails on #11352's head; and the PR, which supersedes #11352, is up.
  - **Again, first** (deputy CTO, Dec. 3, 9:30 p.m. ET; Speed's SP10 read, #10703, 01:54 UTC). Three blind Opus readers failed one letter line: "{other} kept writing all {season}." It never says the writing was letters to the player (`journal-line-carries-its-subject`, `note-stands-alone`). Delete it on `screens/s6` and change no other line: its sibling "{other} kept writing to me all {season}." already passed, so a change in place would only repeat it. If the moment falls under its draw count without it, post that "for the CTO" and a Story session writes the new line; don't write one. Then post "Screens: S6 up as #11372" again. Congress's C14 read of its `budgets.ts` change doesn't hold the merge.
  - **Which read counts** (CTO, Dec. 3, 11:03 p.m. ET; Speed's read in place, 03:33 UTC, passes it 3 of 3). Hold the delete. Post whether any life has a relative's first letter before the Journal's first day, where the line would play alone. If it never plays without a first-letter line before it, the read in place counts: quote the pair as played at three drawn places in #11372's body and post "Screens: S6 up as #11372" again. If it can play alone, the delete stands. The sets of three are variants of one moment, played one per life.
- `done #11343 #11342` **S1. Main's look check, red in about one drawn world in three.** Loop `ui-look` in drawn worlds until `politics > Government · div.members-pager.pager scrolls` and `politics > Bills · div.mx3col scrolls` reproduce, then fix both. Both are yours, from the pager and tab work.
  - **Done when:** 20 drawn worlds in a row pass `ui-look`, listed with their seeds.
- `can't build (20:27 UTC: the Marietta save no longer replays past Jan 22)` **S2. The Journal pop-up on the home screen** (stop 6, from Reader): it still shows January's text on Nov. 5 and Nov. 12. Replay: the Marietta life, advanced to Nov. 5 and then Nov. 12.
  - **Done when:** the pop-up shows the newest Journal page on both days.
- `done` CTO's to fold: #11294 and #11290, merged 1:45 p.m. ET.
- `done (posted 03:52 UTC)` **S3. The Journal pop-up, in a fresh life.** S2 couldn't replay the old save. Play a fresh drawn life to Nov. 5 and Nov. 12 instead, and check that the home screen's Journal pop-up shows the newest page, not January's.
  - **Done when:** the pop-up shows the newest page on both days in a fresh life, or the fix is up with a test that fails on main.
- `done #11376` **S4. Panels fit their rows** (your 01:03 UTC look call). Keep whole rows, and have the panel shrink to the rows it shows, so no blank sits under a list (his rule: no dead space, the panel fits its content). Apply it to Parties and every Politics panel whose list scrolls.
  - **Done when:** `ui-look` passes in 20 drawn worlds, with no panel showing blank under its last row.
- `done #11373` **S5. The pop-up opens mid-sentence** (your S3 catch): in King William it opens on "Because of that, I was told...", the earlier line's joining words. Show `JournalLine.plain`, the line without them, when a line stands alone.
  - **Done when:** the pop-up never opens on joining words in two fresh lives; a test fails on main.
- **S7. The Your office screen after a bill passes** (Congress's C5 path, #10703, 00:09 UTC; Bruceton Mills, WV, seed `road-dda7966d2838`). The "What you have done" rows overlap: the date heading runs into the title. After a bill passes, its card still says "What it would do" and "In force today", as if it hadn't passed. Congress also saw a clipped panel on this path; ask which on #10703.
  - **Done when:** on that path the rows don't overlap, a passed bill's card reads as law in force, `ui-look` passes there and in 10 drawn worlds, and the PR is up.
- **S8. The Person card from Politics fails the look check at Yigo, GU** (your S4 find, #10703, 01:34 UTC; seed `fee68eee`). Main's own code fails it there: a scroll with free space on its left column, and a title over a picture. Any PR whose drawn world lands on a card like it goes red on `ui-look`, so it comes after S7 and before anything new. Fix the card, never the check or its baseline.
  - **Done when:** at Yigo the Person card passes `ui-look`, it passes in 10 more drawn worlds, and the PR is up.
- **S9, after S8: the state acts' words on "What you have done"** (deputy CTO, Dec. 3, 10:38 p.m. ET; Offices' O1, Excelsior, MN, seed `9776f7fc-ecba-495b-9eab-f3395ca69804`). The heading `ctx.controls.actions[a.kind]` (`src/bench/ui/office-screen.mjs:203`) has no label for `district-office`, `floor-session` or `committee`, and `:206` prints a state act's `detail` as it is. Once Offices' O3 lands, word its keys (the choice kinds, such as `office-hours` and `attend`) the way a vote's are worded through `words.votes`.
  - **Done when:** in a state seat at three drawn places, every row reads as words, and the PR is up.

## Speed

**Backup grading** (owner, Dec. 3): at every wake, before your next item, check #10703 for a Story A or Story B batch that has been "up for grading" for two hours with no grade posted. Grade it the way the Congress section's grading rule says, and post "Speed: graded Story A batch #N" (or Story B). You run on Sonnet, so your grade's readers are blind Opus sub-agents with their effort set to medium or higher, and your post states it. The deputy CTO also adds a grading item here when it names you.

- `can't build (18:33 UTC: every cut changed winners)` **SP1. The focus circle in campaign work, reading 1** (CTO, 12:00 p.m. ET). State and federal races the player isn't in run on their calendar and results; the town and county stay at full detail. Measure first in a scratch tree, as you planned: winners, counts and turnout against base, then the year times. Post the measurement and who reads each campaign table before you build.
  - **Done when:** year 4 at seed 79cd2d683232789e is under the bar, and the calibration checks hold (the re-election totals and their paired ablation, from the governing-measurement skill).
- `done #11309` **SP2. #11309** conflicts with main after #11308.
  - **Done when:** main is merged into #11309 and you've posted "Speed: SP2 up as #11309".
- `can't build (19:34 UTC: no run under 120 s, and town results moved)` **SP3. The scaled turn** (your 18:33 finding: cutting turns changed every state and federal winner and some town races). Keep every turn for the races outside the circle, but run them at a lower cadence and weight each turn's effect by the days it stands for. That's the one engine doing less often what it already does, not a new system. Elections' queue is empty, so the change in `src/core2/modules/campaigns.ts` (`campaignWork`, the cadence lines) is yours; post "Speed: for Elections" with the diff before you build.
  - **Done when:** at seed 79cd2d683232789e and two drawn seeds, the calibration checks hold (the re-election totals and their paired ablation, from the governing-measurement skill), the town and county races are unchanged, and the year-4 time is posted against base. If it doesn't reach the bar, post "can't build" with the numbers.
- `can't build (20:30 UTC: no drift on main)` **SP4. The kept news engagement drifts** (your 18:33 UTC note): a news group's engagement differed from a fresh sum by about 6% at a drawn place on main. #11309 keeps that value, so find why it drifts and fix it at the cause.
  - **Done when:** at three drawn seeds, every group's kept engagement equals a fresh sum after 10 and 40 days; a test fails on main.
- `done #11336 #11338` **SP5. Year 4 outside campaign work.** Profile year 4 at seed 79cd2d683232789e with campaign work set aside, and post the ten biggest costs, each with its file and line. Fix the ones that cut time without changing a result, proven with the records proof.
  - **Done when:** the profile is posted, and each fix is up with before and after on the same replay. If nothing can be cut, post that with the numbers.

- `can't build (03:48 UTC: repeats worth at most 0.4 s)` **SP6. The voting calendar's count of places** (your SP5 profile, 20:53 UTC): `votingCalendarWork` (`src/core2/modules/voting.ts:1132`) is 20.0 s of year 4, with `countPlaces` and `ownMoves` (`src/core2/electorate.ts:1068` and `:1207`) at 12.8 s inside it. Find what it recounts that hasn't changed since the last count, and keep the result instead. That's the Oct 8 law: keep the result, not the reasoning.
  - **Done when:** the records proof is byte-identical at three drawn seeds, and the profiled seconds for the cut are posted before and after. The PR is up.

- `can't build (23:07 UTC); #11361 closed (CTO, Dec. 3, 8:40 p.m. ET: no to 128)` **SP7. The garbage collector, 13.1 s of year 4** (your SP5 table, row 3; the heap is 1.4 GB by the end of year 4). Profile the heap at seed 79cd2d683232789e: what is kept that nothing reads again, and which short-lived work makes the most garbage. Cut only what changes no result: keep the result, not the reasoning (Oct. 8).
  - `can't build (23:07 UTC: the one exact cut is 2.8% of the garbage, about 0.1 s of year 4)` for the garbage cut.
  - **#11361 (128 MiB young generation) is held** (CTO, Dec. 3, your 22:01 UTC CTO line). Mark it draft and keep measuring at 64. The record is mixed, it ships in the player's app unchecked there, and main's `semiSpaceReason` chose 64 over 128 on Oct. 15 (Exeter 116.5 s at 64 against 118.9 s at 128). Once the garbage cut is up, re-run 64 against 128 on it, with peak memory. Starting the packaged app is the CTO's check, on the owner's Mac, so don't wait on it.
  - **Done when:** the records proof is byte-identical at three drawn seeds, and the GC seconds and the year-4 end heap are posted before and after on the same seed. The PR is up. If nothing can be cut, post "can't build" with the numbers.
- `done (posted 00:54 UTC; #11361 closed, CTO, Dec. 3, 8:40 p.m. ET: 128 MiB gains nothing beyond drift and raises peak memory in all five worlds)` **SP9. 64 against 128 MiB, re-run on main** (your 23:07 UTC CTO?; the garbage cut didn't ship, so #11361 is judged on main). One process at a time, same hour: seed 79cd2d683232789e for four years, plus the Oct. 15 seeds in `semiSpaceReason` (Garden City, ID, `speed-gc-1`; Exeter, NH, `speed-ex-1`) and two drawn seeds for one year each. Post wall clock, collector seconds and peak memory (resident) for each, and the records proof.
  - **Done when:** the table is posted ("Speed: SP9 posted"). The CTO starts the packaged app at 128 on the owner's Mac and rules on #11361.
- **SP10, first: two second reads** (CTO, Dec. 3, 8:40 p.m. ET). By the method of your 00:59 UTC read: three blind Opus readers, each with its effort set to medium or higher and stated in your post, reading each line as played.
  1. `done (posted 02:24 UTC: 12 pass, 8 fail)` Elections' E8: the 21 lines it changed in place on `elections/e8` (its 01:12 UTC post), at Packanack Lake, NJ, Youngsville, LA and East Montpelier, VT.
  2. `done (posted 01:54 UTC: 8 pass, 1 fails)` Screens' #11372: the nine letter lines among its 244 Journal lines.
- **SP11, first: read again what changes after a failed read** (deputy CTO, Dec. 3, 9:30 p.m. ET). By SP10's method, read each line changed in place after your SP10 fails, as each is posted up again: Congress's C7 reply on #11369 ("Congress: C7 up as #11369") and Elections' changed E8 lines on #11377 ("Elections: E8 up as #11377"). A deleted line needs no read.
  - `done (03:33 UTC)` **First, SP10's passes again** (CTO, Dec. 3, 9:50 p.m. ET): your 01:54 and 02:24 UTC readers read bare lines. Read #11372's eight passed letter lines and #11377's twelve passed lines again, each inside its played exchange as the PR body quotes it. Until then those passes don't count toward a merge.
  - **Done when:** each re-read is posted with a verdict per line ("Speed: SP11 posted").
  - **Done when:** both reads are posted, with a verdict per line ("Speed: SP10 posted").
- **SP8. Rows 5 to 10 of your SP5 table, read for repeats:** `performPlanned` (`src/core2/life.ts:465`, 6.8 s), the press calendar (`press.ts:481`, 3.65 s), world legislating (`world-legislating.ts:1146`, 3.5 s), meetings (`meetings.ts:160`, 2.95 s), jobs (`jobs.ts:5773`, 2.3 s) and the office day (`office-day.ts:686`, 2.0 s). Use SP5's method: count the repeats, then cut only what's exact.
  - **Done when:** each row is posted with its repeat count, and each cut is up with a byte-identical records proof at three drawn seeds and its profiled seconds before and after.

## Offices (Neon, Gemini, cloud)

The owner, Dec. 3, about 9:05 p.m. ET: "I want to start a couple sessions on Gemini... give me suggestions for assignments that won't overwrite." His picks, about 9:15 p.m.: two Gemini 4 Neon sessions in the cloud, each owning an engine no other session owns. His Dec. 1 rule holds: a topic session does its engine's reach-ins only as a fix needs them, "and once things function, we can remove the fat."

**Your files:** every path of the `offices` and `governing` families in `tests/guards/families.json`, and the tests you add for them. Three of them other sessions changed this week: post "Offices (Neon): for <owner>" before you touch `src/core2/modules/offices.ts` (Elections, the one-office rule), `src/core2/office-day-federal-president.ts` (Reader, the President's address) or `src/core2/office-day-state.ts` (Speed).

**For the deputy CTO.** Neon builds an item you have numbered here, or a stop it saw on a screen in its own files and numbered itself under the last item. Number one only after you read the file and line its check cites on main, and keep at least three numbered items unbuilt in this section (CTO, Dec. 3, 10:15 p.m. ET: a Gemini session can't wake itself, so an empty list stops it until the owner pastes again). Diff every Neon push by hand, and send back an edit outside its files, a number or a dice roll with no source, a raised baseline, a skip or a pinned seed, and any change under `data/english/`. (The owner, Nov. 12, on the first Gemini builders: "It doesn't seem like they're very good at coding.")

- **O1, first, read-only: your engine on main.** Start a life at 3 drawn places with Advanced start (`tests/support/start-life.mjs` and the `tests/src/bench/*.browser.mjs` files show how to drive the game in a headless browser), and use its "play as" list (`src/bench/officeholders.ts`) to play a town, a state and a federal officeholder for a few weeks of the office day each. Then check these 7 pool items (`docs/pool/items/<id>.md`) against main, each still real, already fixed or changed: `gov-county-board-follows-each-states-real-form-and-seats`, `gov-vermont-county-has-a-board-of-commissioners`, `office-small-town-council-member-offered-staff-including-fellow-members`, `executive-living-cost-date-typed-month-end`, `gov-chief-of-staff-seat`, `gov-newcomer-official-id-reads-as-candidate`, `opening-office-day-agenda-items-empty-after-a-year`.
  - **Done when:** "Offices (Neon): O1 posted" is on #10703, with each stop you saw (the screen's own words, place, seed, record id) and each item's verdict with the file and line that shows it.
- **O1b, next, read-only, while the deputy numbers O1:** check these 14 the same way: `core-officials-elsewhere-built-as-full-people-at-the-opening`, `gov-board-seats-that-are-separate-offices`, `gov-outside-officials-built-on-demand`, `gov-town-body-default-is-one-board-for-a-whole-state`, `opening-part-time-legislators-hold-other-work`, `world-picks-read-serve-willingness`, `executive-governor-list-sitting-officials-gap`, `gov-officeholder-parties-opening-date`, `gov-officials-home-town-in-district`, `gov-president-picks-player`, `gov-staff-posts-as-data`, `gov-state-vacancy-appointments-player`, `gov-statewide-commission-seats-not-read`, `world-executives-meet-in-records`.
  - **Done when:** "Offices (Neon): O1b posted" is on #10703.
- **O2 on: the deputy adds them here,** from O1, worst for the player first. Build only a numbered item: a branch `offices-neon/<item>` from main, a draft PR at your first commit, one draft at a time (mark it ready, post, then start the next item; while three of your PRs are ready and not yet merged, work the last item instead), a test that fails on main and passes on the branch in drawn places (`.agents/skills/drawn-place-tests/SKILL.md`), the 3 places you played the fix in, a release note (`docs/release/changes/<id>.md`) and a Done-when table in the body. Mark it ready and post "Offices (Neon): O# up as #N".
- `up #11385 (04:05 UTC)` **O2, a meeting with nothing to vote on doesn't stop the player** (CTO, Dec. 3, 10:20 p.m. ET; your O1 stop at Corsica, PA: "Quinn Rogers / Council member / Adjourn"; Congress, 03:08 UTC: at Bruceton Mills, WV, 42 of 61 sittings were empty and each held the clock). `every-meeting` is on by default at `src/core2/modules/office-day.ts:288`, the option he pressed on a decision card on Nov. 14, "Stop me at every vote" (the card's wording is the lead's, `OWNER-DECISIONS.md` line 207). Passing an empty sitting narrows that default, and it is the CTO's call until he rules. A sitting with no vote and nothing taken up passes as a Journal line, and it stops the player only for what the seat does in it (the oath, once Story B's SB1 lands). A sitting with a vote still stops. Engine only: a Journal line's words are Story's, so post "Offices (Neon): for Story: <the line it needs>" if none fits. **Done when:** at 3 drawn places a seated player passes an empty sitting without a stop and stops at one with a vote; a test fails on main.
- **O3. A state seat's "What you have done" prints raw records** (deputy CTO, Dec. 3, 10:38 p.m. ET; your O1 stop at Excelsior, MN, seed `9776f7fc-ecba-495b-9eab-f3395ca69804`). The list prints `{"choice":{"kind":"office-hours","hold":true},"recordIds":[],"reasons":{...}}` under a blank heading for `district-office`, `floor-session` and `committee` acts.
  - **Cause:** `src/core2/office-day-state.ts:1222` keeps each state act's `detail` as `JSON.stringify({ choice: chosen, recordIds, reasons })`, and the list prints `detail` as it is for every kind but a vote (`src/bench/ui/office-screen.mjs:206`).
  - **Fix:** `detail` carries a key the engine already has, naming the choice's kind and its yes or no (`hold`, `attend`): never JSON and never typed English. Before you move the choice and its reasons, read where the town's acts keep theirs, and post it. Post "Offices (Neon): for Speed" before you touch `office-day-state.ts`.
  - **The words are Screens'** (its S9): post "Offices (Neon): for Screens" with the kinds and the detail keys; don't edit `office-screen.mjs`.
  - **Done when:** an engine test fails on main and passes on the branch: in a state seat at three drawn places, played two weeks, no state act's `detail` holds a brace, a quote or a record id. The PR is up.
- **O4. A 305-person borough's council member is offered 8 people to hire** (deputy CTO, Dec. 3, 10:38 p.m. ET; pool item `office-small-town-council-member-offered-staff-including-fellow-members`; your O1 stop at Corsica, PA, seed `4a9b6e35-b3f7-4563-a60c-e4c4768e0b67`, a seat paid $1,095 a year).
  - **Cause:** `staffCandidates` (`src/core2/modules/staff.ts:403-470`) leaves no sitting officeholder out, and nothing asks whether the office's government can pay an aide until the hire (`postPayCapDaily`, `staff.ts:764-770`).
  - **Fix, in `staff.ts` only:** the item's own: candidates come only where the government has a line that can pay an aide, and never a sitting officeholder. `aidesView` (`src/bench/office.ts:574-610`) is Screens'; post "Offices (Neon): for Screens" if it needs a change.
  - **Done when:** the item's own Done when holds in drawn places; a test fails on main; the PR is up.
- **O5. A State Representative's office page has no seat and no staff part** (deputy CTO, Dec. 3, 10:38 p.m. ET; your O1 stop at Excelsior, MN: `jobs: []`, `aides.candidates: []`).
  - **Cause, read on main:** "My seat" and "Your staff" come from `officeJobsOf`, read by `officeView` (`src/bench/office.ts:460-467`, Screens'), and `office-day` writes `officeJobs` rows only for `townSeats` (`src/core2/modules/office-day.ts:1895`), so a state seat has neither.
  - **First:** read whether anything pays a state seat today, and post it. The fix writes the seat's job row through that same loop, with the seat's own government as payer: never a second payroll.
  - **Done when:** a State Representative at three drawn places sees their seat, its pay and their staff; a test fails on main; the PR is up.
- **O-last, never done (CTO, Dec. 3, 10:15 p.m. ET).** When no numbered item is left to start, play your engine at 3 new drawn places, a few months each, and post every stop you see on a screen (its own words, place, seed, record id) as "Offices (Neon): stops". A stop in your own files you may number yourself as the next O#: post "Offices (Neon): O# = <the stop>, starting" (your own numbers start at O6) and build it the same way. Only a stop a player sees wrong on a screen, never a missing feature from a pool item. A stop in someone else's files: post "Offices (Neon): for <owner>: <the stop>" and go on. This item has no end, so never post "done" and never stop to wait: your goal's done line is never reached.

## World, People and Homes (Neon, Gemini, cloud)

The owner, Dec. 3, about 9:05 p.m. ET: "I want to start a couple sessions on Gemini... give me suggestions for assignments that won't overwrite." His picks, about 9:15 p.m.: two Gemini 4 Neon sessions in the cloud, each owning an engine no other session owns. His Dec. 1 rule holds: a topic session does its engine's reach-ins only as a fix needs them, "and once things function, we can remove the fat."

**Your files:** every path of the `clock-places`, `people` and `homes` families in `tests/guards/families.json`, and the tests you add for them. Not yours: `src/core2/modules/jobs.ts` and `src/core2/modules/budgets.ts` (Congress), `src/core2/housing-property-tax.ts` (Congress's tax path), `src/core2/modules/record.ts` (Elections), `src/core2/counted-groups.ts` and `src/core2/counted-news-views.ts` (Speed), `src/core2/past-history.ts` and the household-shape files Reader changed this week (`household-mix.ts`, `household-shape.ts`, `population.ts`, `modules/residents.ts`, `modules/counted-demotion.ts`), the player's clock (`player-v1.ts`, `player-stops-v1.ts`, `player-control-state-v1.ts`, `game-start.ts`), `modules/national-events.ts`, and everything under `src/director/` (Story). Post "World (Neon): for <owner>" before you touch one.

**For the deputy CTO.** Neon builds an item you have numbered here, or a stop it saw on a screen in its own files and numbered itself under the last item. Number one only after you read the file and line its check cites on main, and keep at least three numbered items unbuilt in this section (CTO, Dec. 3, 10:15 p.m. ET: a Gemini session can't wake itself, so an empty list stops it until the owner pastes again). Diff every Neon push by hand, and send back an edit outside its files, a number or a dice roll with no source, a raised baseline, a skip or a pinned seed, and any change under `data/english/`. (The owner, Nov. 12, on the first Gemini builders: "It doesn't seem like they're very good at coding.")

- **W1, first, read-only: your engine on main.** Start a life at 3 drawn places (`tests/support/start-life.mjs` and the `tests/src/bench/*.browser.mjs` files show how to drive the game in a headless browser) and play each for a few months, watching the town, its people and its homes on every screen. Then check these 11 pool items (`docs/pool/items/<id>.md`) against main, each still real, already fixed or changed: `coverage-lapse-and-return-each-month`, `counted-record-draws-one-per-household`, `drives-status-ambition-aims-at-decider-event-names-employer`, `housing-rent-burden-reader`, `people-golden-path-eviction-grudge-aims-at-a-person`, `people-husk-work-has-no-wage`, `views-strongest-state-view-always-for`, `lives-known-single-age-fit-has-no-floor`, `opening-place-prices-learned-empty-after-a-year`, `people-kin-minor-placed-in-a-household-of-their-own`, `people-town-clerk-job-given-to-a-council-member`.
  - **Done when:** "World (Neon): W1 posted" is on #10703, with each stop you saw (the screen's own words, place, seed, record id) and each item's verdict with the file and line that shows it.
- **W1b, next, read-only, while the deputy numbers W1:** check these 19 the same way: `core-opening-profile-attainment-from-schooling`, `core-relationship-ties-are-never-removed`, `metrics-births-deaths-by-year`, `metrics-years-table-reads-registry`, `people-an-officeholders-opening-cash-follows-the-pay-their-office-has-paid`, `people-opening-household-cannot-be-a-mixed-couple`, `world-counted-departures-under-arrivals`, `world-home-prices-rate-lock-in`, `world-institutions-file-holds-no-hospitals-or-banks`, `world-one-clinic-bills-a-whole-city`, `world-regional-population-shrinks-too-fast`, `world-relatives-put-out-same-day-same-sum-one-person`, `world-weather-record-by-place-and-day`, `people-bereaved-counted-affect`, `people-counted-past-layoff-shift`, `people-impressions-from-witnessed-acts`, `world-estate-heirs-are-fixed-at-death`, `world-home-prices-past-buyers-and-sellers`, `world-rent-notices-miss-town-renters`.
  - **Done when:** "World (Neon): W1b posted" is on #10703.
- **W2 on: the deputy adds them here,** from W1, worst for the player first. Build only a numbered item: a branch `world-neon/<item>` from main, a draft PR at your first commit, one draft at a time (mark it ready, post, then start the next item; while three of your PRs are ready and not yet merged, work the last item instead), a test that fails on main and passes on the branch in drawn places (`.agents/skills/drawn-place-tests/SKILL.md`), the 3 places you played the fix in, a release note (`docs/release/changes/<id>.md`) and a Done-when table in the body. Mark it ready and post "World (Neon): W# up as #N".
- `up #11382 (back, CTO 11:03 p.m.: three points in one push, below)` **W2, people-kin-minor-placed-in-a-household-of-their-own** (CTO, Dec. 3, 10:15 p.m. ET; read on main). `src/core2/opening-kin.ts:631-639`: a sibling under adult age joins the parents' home only if a parent lives there, so with the father apart at `:576-583` and no mother in that home, the child gets a home of its own with no adult. Small: one condition, one file. **First** (deputy CTO, Dec. 3, 10:08 p.m. ET; the pool item still says "Needs cause."): at the item's seed, Bastrop, LA, follow its five households through `opening-kin.ts` and post whether this cause explains each. Then build with no wait; a household this cause doesn't explain gets its cause posted and fixed in the same PR. Done when the item's own "Done when" holds, proved in 3 drawn places (`.agents/skills/drawn-place-tests/SKILL.md`; the item's Bastrop seed is evidence, not your test). This one proves your whole pull-request path, so do it first.
  - **Back, first** (CTO, Dec. 3, 11:03 p.m. ET; the deputy's diff at `9340b124`). In one push: the teen co-parent's own parent's gender is drawn, never typed; the aunt or uncle made for a minor is related to that minor, not only to the in-town adult; and the adult kin home is found for each adult, inside the loop, so a minor is never placed with another adult's kin. The aunt-or-uncle branch ran 0 times at Bastrop, and the push changed no test: add a test at a drawn place where each new branch runs, and name the places. Then post "World (Neon): W2 up as #11382" again.
- **W3, coverage-lapse-and-return-each-month** (priority 1; read on main). `src/core2/modules/coverage.ts:336-345` drops a lapsed counted policy from the unpaid set once its row is closed, and `:486-492` counts a holder's weight before skipping an unpaid one, so the next review enrolls them again. Done when the item's own "Done when" holds in 3 drawn places: a lapsed plan stays lapsed until the record gives a reason it returns.
- `done (posted 03:54 UTC; next step W6)` **W4, read-only: Metrics shows a town at 888 people against 519 last year** (your W1 stop 1; deputy CTO, Dec. 3, 10:08 p.m. ET). Beverly Beach, Florida, seed `056313d2-bd4e-4ac8-96b7-f2397c2f35bc`, Metrics' city section on Apr. 15, 2025: 888 people, 435 households and 56 seekers, against 519, 276 and 0. World's trace (03:54 UTC): day 0 has 519 people, Metrics' "before", and the count really moved during play, to 696 on Feb. 1 and 790 on Mar. 1, every Feb. 1 arrival from abroad (W6). Post the count on the first day of play and on Apr. 15, and which count moved, with its file and line: the opening, counted moves (`src/core2/modules/counted-moves.ts`, pool item `world-counted-departures-under-arrivals`) or a reader that changed what it counts. No fix until the deputy numbers one; never clamp, cap or scale a count.
- **W5, world-relatives-put-out-same-day-same-sum-one-person** (read on main). `src/core2/modules/housing.ts:786-790` gives every opening lease one due date, and `:860-875` gives every renter with no income the same rent. Follow the item's own Fix: each household's rent, start and cash come from the world's spread, never a typed number. Done when the item's own "Done when" holds in 3 drawn places.
- **W6, read-only: 177 people arrive at Beverly Beach in one day, all from abroad** (deputy CTO, Dec. 3, 11:05 p.m. ET; your W4 trace, #10703, 03:55 UTC).
  - **What you found:** at Beverly Beach, FL (seed `056313d2-bd4e-4ac8-96b7-f2397c2f35bc`), the town went from 519 people on Jan. 20 to 696 on Feb. 1 and 790 on Mar. 1. `arrivals()` (`src/core2/modules/counted-moves.ts:1433-1439`, `:1474-1485`) weighs each place by the exponential of two work pulls: its region's gap (`conditionsAt(place).gap`) and its own share of working-age people without work against all counted places' (`withoutWorkPoints()`, `:1609-1646`). You put the town's sum at +9.57 log units, so it took about 97% of the county's arrivals from abroad. At 0.1 per point (`countedMovesUnemploymentPull`, documented per unemployment point), that is a gap of about 96 points.
  - **Post, read-only:** both terms of that sum for the town and for its county on Feb. 1; the town's share without work and the mean `withoutWorkPoints` takes it against; what `openWorkers` (`:1838`) reads for a counted household in the county and for a household in the town; and the cause, with its file and line. A counted group is read by the same rule as a full person, so a measure the two tiers don't share is a cause.
  - **Then:** the deputy numbers the fix from the posted cause, in the input that is wrong, routed to its family if it's another's. Never clamp, cap or scale the pull or a count.
  - **Done when:** "World (Neon): W6 posted", with both terms, the share, the mean and the cause.
- **W-last, never done (CTO, Dec. 3, 10:15 p.m. ET).** When no numbered item is left to start, play your engine at 3 new drawn places, a few months each, and post every stop you see on a screen (its own words, place, seed, record id) as "World (Neon): stops". A stop in your own files you may number yourself as the next W#: post "World (Neon): W# = <the stop>, starting" (your own numbers start at W7) and build it the same way. Only a stop a player sees wrong on a screen, never a missing feature from a pool item. A stop in someone else's files: post "World (Neon): for <owner>: <the stop>" and go on. This item has no end, so never post "done" and never stop to wait: your goal's done line is never reached.

## Story A (Ultra, Sonnet)

The owner, Dec. 3, about 7:50 p.m. ET: "I'm willing to open 2 Sonnet sessions to do story stuff." Story is out of usage, so Story A changes or deletes the failed lines that keep Story's work from landing, and Story B (the next section) brings lines to scenes that play with none.

**How Story A and Story B work** (on top of the rules at the top of this file):

- **Read first:** `.claude/skills/story-writer/SKILL.md` (its rules and gotchas), `.claude/skills/story-writer/references/his-words.md` and `.claude/skills/pre-grade/SKILL.md`. His newest rulings are at the top of `docs/coordination/OWNER-DECISIONS.md`.
- **A failed line is changed in place or deleted** (owner, Dec. 2: "No, don't block. Remove. Change. This is how we get bloat."). Never a pull rule, a skip or a verdict that keeps it.
- **The gates, in order** (story-writer rule 10): `npm run words:rules`, the tests, the sameness gate, the draw count, then every line you add or change read as played at three places.
  - **While the sameness gate is red on clean main** (CTO, Dec. 3, 10:20 p.m. ET; Story A's #11378 body: red in all five kinds on main): a batch that only deletes lines passes it. A batch that adds or changes lines shows numbers no worse than main's on the same inputs. SA7 turns main green, and then the gate holds as written.
- **A scene kind that gains lines** comes off `tests/guards/english/scene-kinds-without-lines-baseline.json` in the same PR, or `scene-kinds-have-lines` goes red.
- **Never push to a Story branch.** For lines in an open Story PR, cut `story-a/<item>` (or `story-b/<item>`) from that PR's head, merge main in, make your change and open your own draft PR. Its body names the Story PR it supersedes and lists every piece key you changed or deleted against that PR.
- **Your grader** is Congress, once its C9 to C11 are finished, with Speed as the backup after two hours (the grading rules at the top of their sections): read by Opus at medium effort or higher, in a session that didn't write the lines (pre-grade rule 10). You never grade your own lines.
- **An item is finished** when you post "Story A: <item> up for grading as #N" (or "Story B: ...") on #10703. When its grade comes back, change or delete every failed line on the same branch and post again. Mark the PR ready once its grade passes.
- **The advisor, a ton** (owner, Dec. 2: "very important for the story sessions to use the advisor button a ton, especially for skills and interpretations of my grades"): on every reading of his grades, every line you change and before every "up". Each PR body carries "Advisor: <what it changed or confirmed>".

- `done #11378 (merged 03:46 UTC, 9a84f7a4)` **SA1. Seven lines that announce a reason in other words** (moved from Story Speeches' SS8; Elections, 23:03 UTC; his rule `no-announced-reason`, on main from #11363: a speaker gives the view and the reason without announcing them). All seven are on main. On `story-a/sa1` from main, change or delete each in place: `outline-call.bridge.what-worries-me-most-is-themeshort-and-ill-tell-you`, `outline-theme.stand-reason.inaugural-i-m-against-and-i-ll-tell-you-why`, `outline-theme.stand-reason.inaugural-i-back-and-here-s-the-reason`, `scene-talk.reply-disagree.i-see-bill-differently-and-i-ll-tell-you-why`, `outline-local.stand.i-m-against-it-and-i-ll-say-why`, `opening-speech.ask.plain-here-s-the-reason-belief` and `opening-speech.ask.polished-here-is-my-reason-belief`. Elections' E9 widens the rule after this.
  - **Done when:** none of the seven reads as an announced reason, the gates pass, and you post "Story A: SA1 up for grading as #N".
- `up for grading #11383 (03:40 UTC; changes first, below)` **SA2. "Say it plainly" in #11230** (moved from Story Night's SN4). Of the 61 lines #11230 adds (Story Night's election night chains), three announce plain speech, the turn he failed on Nov. 16 ("I'll tell you plainly... Americans don't talk like that"): `scene-talk.follow-answer.it-s-enough-that-nobody-has-a-reason-to-argue-say-it-plainly-and-let-the-count-f`, `scene-talk.reply-answer.then-i-ll-say-it-plainly-and-i-won-t-say-more-than-the-count-for-office-does` and `scene-talk.reply-tell.then-i-ll-say-it-plainly-the-places-that-backed-me-for-office-came-out-and-the-o`. Supersede #11230 and change or delete each.
  - **Done when:** no line your PR adds announces plain speech, #11230's other lines are carried unchanged, and you post "Story A: SA2 up for grading as #N".
  - **Your three questions** (CTO, Dec. 3, 11:03 p.m. ET; #11383, 03:40 UTC):
    1. **The chain whose follow plays only where a town has no place:** `place` is set whenever the town resolves (`src/director/purpose-scene.ts:714`), so it never plays. Delete it with its dependents, and its "excludes a known place" gate with it, unless you show a played town that resolves no place. A fixture read with `place` removed by hand can't count.
    2. **#11230's eight `no` verdicts don't carry over.** A pair verdict added for a failed read keeps a failed line (the rule at the top of this file). Change in place or delete each follow a reader failed, and say in the body if a line is left with no partner.
    3. **Main's `{place}` twins** of the same follow and tell that still say "say it plainly", and the follow-accept "Right. Plain, and no more than the count...": change them in place in SA2, so one grade reads the whole chain.
  - Then post "Story A: SA2 up for grading as #11383" again. #11230 closes once the deputy has compared the two by piece key.
- `up for grading #11389 (draft, 04:09 UTC)` **SA3. "Say it plainly" in #11238** (moved from Story Home's SH3). Of the 145 lines #11238 adds (Story Home's homecoming beats), one announces plain speech: `scene-talk.follow-answer.homecoming-say-i-m-home-and-not-going-anywhere-say-it-plainly-and-let-the-questions-come`. Supersede #11238 and change or delete it.
  - **Done when:** no line your PR adds announces plain speech, #11238's other lines are carried unchanged, and you post "Story A: SA3 up for grading as #N".
- **SA4. Keep SL8's deletions, and supersede #11289** (moved from Story Speeches' SS5 and SS7). The Story lead's SL8 (#11335) deleted the lines he failed on Dec. 2 from main, the "plainly" outline lines and the three "here's why" lines among them. Story heads cut before #11335 still hold them, and merging main drops the ones a head left unchanged. #11289 (Story Speeches 12, 67 new lines) changed three of them after they were deleted, `outline-theme.value.inaugural-i-ll-keep-saying-it-plainly-on-even-when-it-costs-me` among them, so that merge asks: keep all three deleted. Where a deletion leaves a slot under its draw count, write new lines that argue without announcing.
  - **Done when:** no line under `data/english/parts/outline-*.json` on any of your branches says "plainly", the #11289 supersede is up, and you post "Story A: SA4 up for grading as #N".
- **SA5, after SA4: the rest of the announced reason, and the donor's `disagree` reply** (deputy CTO, Dec. 3, 10:08 p.m. ET; Congress's SA1 grade, 03:07 UTC; his rule `no-announced-reason`).
  - Change or delete in place the five pieces SA1 left: "I'd like to say why", the two "and I want to say why" bridges (`outline-call`), "My reason is simple:" and "The reason's simple:" (`opening-speech`), and "for one reason:" (`outline-theme`).
  - Also the two frames Congress's readers failed as played: "For me, any plan to X fails on one point:" (all four readers) and "I'd say that's the best argument I know against any move to" (two of four), both in `outline-theme`.
  - Write one plain `disagree` reply for `donor-ask` that says the player's view and its reason as speech.
  - E9 then adds a pattern for each turn changed.
  - **Done when:** none of them reads as an announced reason, the reply plays at three drawn places, the gates pass, and you post "Story A: SA5 up for grading as #N".
- **SA6, the two pulled `send-off` lines on `story-lead/sl3`** (deputy CTO, Dec. 3, 10:08 p.m. ET). A pull keeps a failed line, so change or delete each in place in `data/english/parts/`, and drop their two `pulled.json` rows. Elections' E11 then adds the rule `address-mood-names-no-side`.
  - **Done when:** neither line is pulled or left failed, the gates pass, and you post "Story A: SA6 up for grading as #N".
- **SA7, last: main's sameness gate, green, and C11's 217 orphaned lines** (CTO, Dec. 3, 10:20 p.m. ET). Story A's #11378 body reports the sameness gate red on clean main in all five kinds, cause not yet found. **First, read-only:** post which pairs and frames fail in each kind, and since which commit on main, with no line touched. Then the deputy numbers which lines to change or delete, through the gates and the pre-grade, never one of the liked lines he brought back on Nov. 27 (their `restoredFrom`) without his word. Also delete the 217 `conversation.json` lines #11380 leaves with no scene, once #11380 is on main.
  - **Done when:** the sameness gate is green on main in all five kinds, none of the 217 is left, and you post "Story A: SA7 up for grading as #N".

## Story B (Ultra, Sonnet)

Story A's rules (above) are yours too. Story B brings lines to scenes that play with none (`docs/coordination/wave-dec1/notes/review.md` line 82). Cut each branch `story-b/<item>` from main unless the item says otherwise.

- **SB1. The swearing-in has no lines** (moved from Story Night's SN5; Congress's C5 path, finding D, #10703, 00:09 UTC). The officiant's moves (greet, request, answer, congratulate, offer, thank, accept) have no lines in `scene-talk`; `scene-words` has only the narration leads `lead-swearing-in-other` and `lead-swearing-in-alone`. A player at Bruceton Mills, WV (seed `road-dda7966d2838`) took office with no oath. Write the `swearing-in` lines through the gates, from the oaths real officials take at each level.
  - **Done when:** the lines are up, read as played on a won seat at Bruceton Mills and two drawn places, and you post "Story B: SB1 up for grading as #N".
  - **Again, first** (deputy CTO, Dec. 3, 10:38 p.m. ET; Congress's grade, #10703, 03:26 UTC: not a pass). Change or delete each failed piece, and give the two failed reply sets and the three tiers an answer that hears the pick. 33 of the 78 pieces never played in Congress's five trees, and a pass counts only inside a played exchange: play them through dev mode's force route (the outgoing and stand tiers, the county executive, governor and president oaths), or cut them into a later batch. Ask Screens on #10703 whether the card shows the officiant's role (Congress saw a first name only). Then post "Story B: SB1 up for grading as #11381" again, before SB5 goes up.
- **SB5, second: a repeat filing at a race with no petition has no replies** (Elections' E8, #10703, 01:12 UTC). At Youngsville, LA (the mayor race after alderman) the next-day clerk scene is skipped, because no reply fits: it needs agree, ask and confront replies that don't talk about names or signatures. Write them through the gates. Cut from `elections/e8` until E8 is on main.
  - **Also rewrite #11377's two confront replies** (deputy CTO, Dec. 3, 9:30 p.m. ET), which Elections calls placeholders: "Does it matter if I've run before? I'm here to file." and "Is that your business?". Change them in place, and keep three stances in the set (`tests/src/bench/filing-counter-petition.test.ts` asserts it).
  - **Also, Speed's two E8 reader notes, which need new lines** (deputy CTO, Dec. 3, 10:38 p.m. ET): the `{seat}` said in full three times in one choice set, and the one first-filing statement that always plays.
  - **Done when:** the scene plays at Youngsville and two drawn places, and you post "Story B: SB5 up for grading as #N".
- **SB2. The mentor's 68 lines in #11299** (Story Filing's `mentor-advice`; no grade is posted for them). Supersede #11299 and merge main in. His Q9 note (`notes/sitting-1.md` line 251): "yes, but not always I mean you could also get that information from the clerk". The mentor is one way in, never every life's. The advice plays the morning after the party asks the player to run, which needs the Story lead's #11356 (Reader's R11). Until that is on main, merge #11356 into a local copy only to play it. #11299's one red test (`tests/src/director/political-asks.test.ts`, the advice case) is that staging, not the lines.
  - **Done when:** the lines are read as played in three lives where the mentor comes (Marpi, Northern Mariana Islands, from #11356's body, and two drawn), every failed line is changed or deleted, and you post "Story B: SB2 up for grading as #N".
- **SB3. The floor debate has no lines** (`notes/review.md` line 82; `notes/story-accounting.md`: 68 lines from Nov. 18 on `claude/story-lines-bank7-floor` never landed). Write `floor-debate` lines new, through the beats (`scripts/words/scene-beats.ts floor-debate`), from how real members argue a bill on the floor. The Nov. 18 lines are raw material only: they have the one-exchange shape story-accounting found doesn't play.
  - **Done when:** the lines are up, read as played in a floor debate at three drawn places, and you post "Story B: SB3 up for grading as #N".
- **SB4. The clerk's reason for one office per ballot** (moved from Story Filing's SF4; Elections' E6, #11371). E6 adds the rule `state-rule-one-office-per-ballot`: the clerk refuses a second filing on one ballot where the state bars it. Its facts are `required` and `actual` (the other race's title). Write the clerk's lines for the refusal. Also change the clerk's "back again, is this about another race?" greeting (Elections' E8 note) so it never invites a second race the rule will refuse. #11371 is on main, so cut from main. To play it before Elections' E8 lands, merge `elections/e8` into a local copy only, never into your pushed branch.
  - **Done when:** the lines are up, read as played on a barred filing at Mill Creek, OK (from E6) and two drawn places, and you post "Story B: SB4 up for grading as #N".

## From the Dec. 3 triage (deputy)

The deputy CTO's old-PR triage, Dec. 3 (#10703, 02:49 and 03:08 UTC). Each line is an old PR with a fix main lacks. The session named re-cuts it from main once its own section is empty. The deputy may close the old PR with the triage comment once its line is here and the table at the end of this section names its branch and head; the branch stays (CTO, Dec. 3, 11:03 p.m. ET). A line marked "a check first" is a read on main before any re-cut.

- **Elections:**
  - #10359: council form by town class, from state law.
  - #10508: petition-short draws its worlds through the campaign engine (pool item `petition-short-draw-a-filled-world`: draw, never pin).
  - #9512's engine part: a loss counts the votes short of the last winning seat (`src/director/family-stake.ts:178` counts from the top finisher).
  - #9921: lawmakers and the public read the world's own laws (`personStance` at `src/core2/campaign-views.ts:272` still reads the published axes).
  - #9922, then #9946: campaign money and outside donors from the race's own actors. `donorTypicalGiftMinor` and `outsideDonorShare` are still pins in `src/core2/data/campaigns/parameters.json`.
  - #10332: an announcement keeps how it was made and who heard it (`announced` in `src/core2/modules/candidacy.ts`, at `:153-158` before R11's merge `f0bed7da`, holds only the date, filing and reasons).
  - #10471: an RSVP to a party meeting that's over is kept (`answerMeetingInvite` returns first, `src/core2/modules/parties.ts:739`).
  - #10480's engine part: a hearing witness's child comes from parentage, not family and place (`src/core2/modules/interest-groups.ts:995-1006`).
- **Congress:**
  - #9612: an executive's bill through a member carries its phase-in. `src/bench/legislature.ts:438` still refuses it.
  - #11137 and #11139: one budget-season test re-cut, at main's path `tests/src/core2/office-day-budget-season.test.ts`.
  - #10617: the four desk tests pass over a place with no player, in one shared pass-over.
  - #10368 first: a town's budget lines carry forward by the world's prices (`budgets.ts:1096` and `:1659` still read drivers only at the federal level). Then #10200, then #10298, which is stacked on it.
  - #10200: a bargaining contract reaches each worker's pay. Nothing calls `payReach` on main.
  - #10201: the century's income-tax question follows the rate in force, by the CTO's Nov. 18 ruling (#9747, comment 6995081181), under a History stopgap that names family 4. `tests/src/core2/opening-income-tax-reversal.test.ts` was red on main on Nov. 29 (`docs/coordination/green-main/triage-2026-11-29.md:103`), and `laws.ts:365` still gives the century question `enacted?.value ?? 0`.
  - #9865 and #9932: pins, family 19. Layoffs come from each employer's review and each state's job market, not a fixed pace. `SG-LABOR-turnover-fixed-rate` in `src/core2/modules/jobs.ts` still sets it.
  - #9868: a law's take-up from the people it reaches. `preschoolEnrolledShare` and five more pins in `reach-group-b-parameters.json`.
  - #9943: every reader uses the live population. `budgets-treasury.ts:387` reads `referencePopulation`.
  - #10371, a check first: run `tests/src/core2/school-voucher-law.test.ts` at seed `4db396ca79500667` on main. If it's green, #10371 closes; if it's red, fix it at its cause.
- **Reader:**
  - #9960: dev mode's scene trace shows the director's board.
  - #9914: the two hallway circumstance rows get `afterDays: 1` and `keepsDays: 14`, approved on Nov. 17.
  - #10343: a job held at the window's start is told on its own day (`src/core2/person-life.ts:332` still stores the window's first day).
  - #10562: news back issues at every outlet.
  - Story B's note: a `took-office` record staged in dev mode stages `swearing-in`, so its force-map row (`src/bench/dev-views/scene-force-map.json:382`) should say how. Check it and fix the row.
  - #10340, a check first: a story a housemate opens a talk on isn't recorded as told to the player. `src/director/conversation.ts:6025` records it only on the "brought" path. Re-cut it if that's still wrong.
  - #10404, with `story-lead/dev-force-plays` and Story B's `swearing-in` row, read together against C11's change to the same file: dev mode's force builds each scene's cause for its own world's player, and `scene-force-map.json` still has a `justice.released` row with empty facts.
  - #10480's guard in `src/director/purpose-scene.ts`, an engine-only director fix, once its engine part (Elections, above) is on main.
- **Screens:**
  - #11134, the person card port, with S8.
  - #9853: the campaign board names your race, its election day and the money raised, re-cut onto main's rebuilt board.
  - #9878: a long ballot scrolls its races and keeps Leave in a fixed foot.
  - #9795: the warm-up and a loading bar that moves each day. `OPENING_WARMUP_DAYS` is still 31 (`src/bench/world.ts:435`); read it against the history from 1925 first.
  - #10324, a check first: play a loading card. `src/bench/loading.ts:338` still keeps the start year with no lines. If its heading sits over older years' lines, re-cut #10324 (its patch reads `headlines`, gone since Nov. 24).
  - #10374: each government's officers under its own name, with titles as written (main files them under one `whoRuns` section, `play.mjs:5025`, and lowercases every relation, `strips.mjs:199`). Check whether the 134 names run together on the State Representative's page at Excelsior, MN have the same cause.
  - #10398: the town's officers on the town's tab, the county's on the county's.
  - #10406, a check first: does M0-05 still fail when a town opens with nobody aged 17 or 18 and no player is given? `src/bench/progress.ts` keeps the strict filter. Re-cut it if so.
- **World (Neon), once its numbered items are built:** #10279's last piece: `priceLevel` (`src/core2/modules/counted-moves.ts:194`) reads each state's newest price level from a fixed table, a pin under his Nov. 16 rule. Read the world's own prices instead.
- **The session that holds Jobs** (none runs now): #10088's fixed list of 38 kinds in `town-workplaces.ts`, which `OWNER-DECISIONS.md` line 895 calls a defect. Towns open with the businesses their own economy holds, never one of each kind from a typed list. Re-cut from main; #10088 closes.
- **When the Story account is back:**
  - #9840: address lines.
  - #10606: asked-before lines.
  - #10287: the point comes home.
  - #9256: Ask out, Visit and Call, which need new lines.
  - #11132: re-sourced elements.
  - #11146: element PRs.
  - #11182: the mayor's address boxes (his Desk Q4 ruling, Dec. 1: 10 to 15 boxes).
  - #10126: donor-ask lines (main's are mixed, Nov. 11 to 24).
  - #10136: the emergency briefing and the ask to serve, reworded (main's lines date from Nov. 15, before the PR).
  - #9537: the donor's ask is a hearing, never a promise.
  - **The Codex writers' chains,** re-cut from main into `scene-talk.json` (main has no `scene-talk-office.json`), without `pulled.json` rows, each chain's code first:
    - The governor's emergency briefing and return: #10428 (main's 23 lines date from Nov. 15, before it), #10455, #10481, #10555, #10556, #10567 and #10568; and the desk visit on #10428's branch: #10486, #10490 and #10499.
    - Office-hours referrals and wage complaints, which are constituent service, not the player's job (main has 2 `constituent-help` lines from Nov. 15): #10440, #10442, #10446, #10459, #10460, #10462, #10463, #10484, #10559, #10560, #10564, #10565 and #10566. Code first: #10474's fact fix (`constituent-help-facts.ts:85-89` sets one of two problem facts for every case) and #10559's `looking-for-work` branch.
    - The budget cut's balance: #10465 and #10468 first, for their code (the line's amount before and after in `amendBudget`, and the restored and still-needed amounts in `purpose-scene.ts`), then #10470, #10475 and #10478, which fill slots only that code creates.
    - The fare desk visit: #10527, #10530 (its `desk-enact` and `desk-repeal` facts in `purpose-scene.ts` first), #10535, #10540, #10547, #10549, #10569, #10570 and #10574.
    - The road appropriation: #10503, its `empty-appropriation` fact in `purpose-scene.ts` first. Its 15 `pulled.json` rows don't carry over.
  - #10483: the study committee's news lede says "most members favor the bill" whatever the members said (`news.json:14294`).
  - #10489: the floor debate's lines know the chamber (`floor-debate-facts.ts:128`). It's stacked on #10158.
  - Reader's R5 "for Story" list (#10703, 03:28 UTC): the Journal repeats at Whitehall and Danby, a council candidate asked about handgun ages and power-plant carbon, and the day-one lines.

**The PRs these lines carry** (CTO, Dec. 3, 11:07 p.m. ET, read from GitHub): each PR's branch and head. A PR closes with the triage comment once its line above is on main; its branch stays.

| PR     | Branch                                          | Head         | State  |
| ------ | ----------------------------------------------- | ------------ | ------ |
| #9256  | `claude/project-thread-x53b5q`                  | `3aab65c983` | open   |
| #9512  | `claude/project-thread-sfqbmk`                  | `23f616a9cb` | open   |
| #9537  | `claude/project-thread-ofr4cj`                  | `cde9f9f8bd` | open   |
| #9612  | `claude/project-thread-8fxsy5-exec`             | `98c90febd8` | open   |
| #9795  | `claude/blockers-warm-up`                       | `6c2dc536d9` | open   |
| #9840  | `claude/story-addresses-unit4`                  | `2d6683095c` | open   |
| #9853  | `claude/screens-campaign-board`                 | `c9fbfbd493` | open   |
| #9865  | `claude/pins-labor-employer-review`             | `abfbebe216` | open   |
| #9868  | `claude/happy-bell-8rj52e-pins-27`              | `01c3100771` | open   |
| #9878  | `claude/screens-election-night`                 | `716acd37aa` | open   |
| #9914  | `claude/red-main-circumstance-holds`            | `6ceef41710` | open   |
| #9921  | `claude/happy-bell-8rj52e-pins-18`              | `ee02b11fad` | open   |
| #9922  | `claude/pins-books-campaign-money`              | `4efc4be30b` | open   |
| #9932  | `claude/pins-labor-wider-market`                | `66e3f6c387` | open   |
| #9943  | `claude/pins-population-live-count`             | `33d89ec483` | open   |
| #9946  | `claude/pins-books-cold-ask`                    | `68ed015b90` | open   |
| #9960  | `claude/story-board-devmode`                    | `65e4109e16` | open   |
| #10088 | `claude/project-thread-v3rl66`                  | `ffb8fd72a6` | open   |
| #10126 | `claude/story-lines-after-office-2`             | `665dece2d6` | open   |
| #10136 | `claude/story-lines-briefing-serve`             | `95f9b97322` | open   |
| #10200 | `claude/labor-law-wiring-bargaining`            | `487bb96574` | open   |
| #10201 | `claude/fixer-income-tax-question-follows-rate` | `a0dcb88bc9` | open   |
| #10279 | `train/nov18b`                                  | `472e340bb5` | closed |
| #10287 | `claude/story-point-home`                       | `30689d5cf4` | open   |
| #10298 | `claude/laws-labor-one-subject-nov23`           | `f48c1ec521` | open   |
| #10324 | `claude/pt-records-c1`                          | `eb700e6395` | open   |
| #10332 | `claude/project-thread-2j1a75-announce-ways`    | `266210bb73` | open   |
| #10340 | `red-main-told-story-said-as-topic`             | `7347cc3862` | open   |
| #10343 | `claude/labor-held-job-own-date`                | `db5ccc0dd9` | open   |
| #10359 | `claude/project-thread-2j1a75-council-form-2`   | `2d22b936dc` | open   |
| #10368 | `claude/labor-town-lines-carry`                 | `f341bec6c7` | open   |
| #10371 | `red-main-voucher-first-due`                    | `52ce410b72` | open   |
| #10374 | `claude/screens-county-officials`               | `2a6e495ee5` | open   |
| #10398 | `claude/project-thread-2j1a75-town-executive`   | `64b8d9335c` | open   |
| #10404 | `fixera/force-map-names-the-player`             | `7921e2a727` | open   |
| #10406 | `red-main-m0-05-adult-entrant`                  | `ccda722928` | open   |
| #10428 | `codex/writer-a-governor-briefing`              | `003c5c4a0f` | open   |
| #10440 | `codex/writer-a-office-hours`                   | `a5f26af127` | open   |
| #10442 | `codex/writer-a-workforce-services`             | `37ef8219e1` | open   |
| #10446 | `codex/writer-a-referral-closings`              | `4e390c929d` | open   |
| #10455 | `codex/writer-a-governor-defer`                 | `344054fea0` | open   |
| #10459 | `codex/writer-a-wage-intake`                    | `446f3dacdb` | open   |
| #10460 | `codex/writer-a-wage-closings`                  | `84e41297b7` | open   |
| #10462 | `codex/writer-a-wage-questions`                 | `3c3e21d2fb` | open   |
| #10463 | `codex/writer-a-wage-decision-date`             | `c7eaef1103` | open   |
| #10465 | `codex/writer-a-cut-balance`                    | `e75e7e3fba` | open   |
| #10468 | `codex/writer-a-partial-restoration`            | `78139d9e87` | open   |
| #10470 | `codex/writer-a-budget-replies`                 | `76e3b932a0` | open   |
| #10471 | `codex/writer-b-closed-party-invite`            | `ac26c896e5` | open   |
| #10474 | `codex/writer-a-case-problem-facts`             | `c49882eb8f` | open   |
| #10475 | `codex/writer-a-budget-answers`                 | `c44a56536b` | open   |
| #10478 | `codex/writer-a-direct-budget-bargain`          | `72318b3854` | open   |
| #10480 | `codex/writer-b-hearing-child`                  | `92a8126211` | open   |
| #10481 | `codex/writer-a-return-declaration`             | `9b2311903c` | open   |
| #10483 | `codex/writer-b-study-finding-news`             | `c72d75fd1a` | open   |
| #10484 | `codex/writer-a-job-search-answers`             | `a88d07bc7a` | open   |
| #10486 | `codex/writer-a-desk-roll-call`                 | `350f03d20d` | open   |
| #10489 | `codex/writer-b-debating-chamber`               | `a3713f1824` | open   |
| #10490 | `codex/writer-a-desk-report-back`               | `ad99e6ee7a` | open   |
| #10499 | `codex/writer-a-unopposed-desk`                 | `51a72aa0c9` | open   |
| #10503 | `codex/writer-a-highway-cut`                    | `b72bb94dc4` | open   |
| #10508 | `claude/pt-board-petition-short`                | `cab743ba45` | open   |
| #10527 | `codex/writer-a-desk-budget-wording`            | `37024825f8` | open   |
| #10530 | `codex/writer-a-fare-veto`                      | `9ad41b3840` | open   |
| #10535 | `codex/writer-a-fare-sponsor-requests`          | `a869a41d00` | open   |
| #10540 | `codex/writer-a-fare-answers`                   | `eeb776e07c` | open   |
| #10547 | `codex/writer-a-fare-petition-wording`          | `4f262a8a44` | open   |
| #10549 | `codex/writer-a-fare-budget-exchanges`          | `87edf656de` | open   |
| #10555 | `codex/writer-a-public-briefing`                | `cccafc26f4` | open   |
| #10556 | `codex/writer-a-governor-return-records`        | `0216ef1b90` | open   |
| #10559 | `codex/writer-a-wage-waiting-replies`           | `69a918772a` | open   |
| #10560 | `codex/writer-a-layoff-requests`                | `83bdcf2c54` | open   |
| #10562 | `claude/pt-records-news-back`                   | `ef0a14df94` | open   |
| #10564 | `codex/writer-a-workforce-referral-details`     | `d773368f74` | open   |
| #10565 | `codex/writer-a-worker-turnaway`                | `1b5e439761` | open   |
| #10566 | `codex/writer-a-workforce-followups`            | `fb5d1b8237` | open   |
| #10567 | `codex/writer-a-governor-questions`             | `f548801a40` | open   |
| #10568 | `codex/writer-a-signed-instructions`            | `ef7a7ecc83` | open   |
| #10569 | `codex/writer-a-fare-signature`                 | `700f357258` | open   |
| #10570 | `codex/writer-a-fare-rider-thanks`              | `4b40080b25` | open   |
| #10574 | `codex/writer-a-fare-doorway`                   | `bc6829ad83` | open   |
| #10606 | `story/ask-vote-asked-before`                   | `21faba4684` | open   |
| #10617 | `claude/pt-carryover-budget-desk`               | `cd20448d34` | open   |
| #11132 | `claude/pensive-shannon-swjz95-resource`        | `01e7d441a9` | open   |
| #11134 | `claude/pt-person-card-port`                    | `0bddfb4568` | open   |
| #11137 | `claude/pt-box-red-budget-season`               | `5d6c2bfc48` | open   |
| #11139 | `claude/pt-box-red-budget-amend`                | `c200c158bd` | open   |
| #11146 | `claude/pensive-shannon-swjz95-chair`           | `e52ecd6040` | open   |
| #11182 | `story-speeches/local-frame`                    | `64338231e1` | open   |

## Story (the Max account)

**How Story works the queue** (on top of the rules at the top of this file):

- **Your wake:** besides the limit chain in check-in.md, keep one recurring wake at minutes 22 and 52 of every hour, so a quiet queue never leaves you idle for hours.
- **At every wake, grade first.** Grade every batch waiting on you, then work your items.
- **A writing item is finished when you post "<session>: <item> up for grading as #N"** on its draft PR. Marking it ready after its grade passes is a chore for your next wake, not part of the item.
- **The ring:** Home grades Filing, Filing grades Campaign, Campaign grades Night, Night grades Speeches, and Speeches grades Home. The Story lead checks each grade.
- **The two-hour fallback** (CTO, Dec 2): when a batch's grader hasn't posted for two hours, the next session in the ring that didn't write it grades it instead.
- **A grade is the pre-grade** (the `pre-grade` skill): read on the played packet at three drawn places, the sameness gate where it applies, the owner's plain-sense test first ("would a plain person know exactly what this means and say it out loud?"), then his Dec 2 rulings in OWNER-DECISIONS. A lean read is not a grade. Post "<session>: graded <writer> batch #N", with a verdict per line. A grade posted is finished for you.
- **The advisor, a ton** (owner, Dec 2: "very important for the story sessions to use the advisor button a ton, especially for skills and interpretations of my grades"). Call it on every reading of his grades, every grade you give, every skill line and every batch you mark ready. Each grade and each skills PR carries "Advisor: <what it changed or confirmed>".
- **Mark a batch ready only after its grade passes** and the gates are green. The CTO merges ready, graded batches at check-ins.
- **A failed line is changed in place or removed** (owner, Dec 2: "No, don't block. Remove. Change. This is how we get bloat."). No pull rule, verdict or check keeps a dead line around. When the fault is the engine's (a slot, a fact, a frame), fix the engine too (Nov 25).

**Grades owed now:**

- **The read loop (#11296) is on main** (merged 2:57 p.m. ET), so full pre-grades on played lines can start.
- Story Night's six (#11214, #11230, #11259, #11291, #11301, #11313) and #11323: **Story Speeches**, a full pre-grade at their new heads.
- Story Filing's (#11173, #11222, #11231, #11234, #11237, #11292, #11299): **Story Home**, after its plain-sense reread.
- Story Campaign's open beats (#11245, #11248, #11249, #11250, #11251, #11263, #11295), #11187 (the town hall, SC4 done) and #11347 (the endorsement row): Story Filing has been quiet since 19:21 UTC, so by the two-hour fallback **Story Night** grades them on played lines, after the Speeches heads it's grading now.
- Story Speeches' (#11314 and the address batches as each is pushed): **Story Night**.
- Story Home's (#11164 at 5a545c77, #11171 at 17402211, #11238 at 948c5c7c): **Story Speeches**, a full pre-grade after Night's.
- Story Filing's #11320 (`invite-meeting`) and Story Home's #11321 (the `said` values): **Story Home** grades #11320, and **Story Speeches** grades #11321.
- **Story Home, now** (CTO, Dec. 3): the Story lead's SL13 letter lines (#11352). (#11334's invitation lines landed through E4, #11362.)

### Story lead

- `done #11286` **SL1. #11286** conflicts with main since #11285 merged. Merge main in.
- `done` **SL2. #11229** is red on `unit`, and **#11296** is red on `guards`. Fix both, or post that the red is main's, with the test name.
- `done #11327` **SL3. The bridge between boxes** (owner, Dec 2, on the inaugural: a jump from the storms to optimism is "a jarring transition"). The planner says how each point follows from the one before, and one address holds one stand per question (box 2 against more foreign aid, box 7 for it, failed).
  - **Done when:** a played inaugural at three drawn places has no point without its bridge, and no question said both ways; a test fails on main. Story Speeches waits on this.
- `done` **SL4. Today's readings, back through the advisor:** the ten cards (#11304), the address notes (`docs/coordination/wave-dec1/notes/2026-12-02-scene-player-addresses.md`) and the four line grades. Post what changed ("Story lead: SL4 posted").
- **SL5. The fourth export head**, with the forced kinds, the concession call included. Post it ("Story lead: SL5 posted").
- `up #11334` **SL6. The ways in, A and B, as one PR**, with the world change (who runs, in three drawn worlds) and whether a fresh player who goes to the meeting gets asked. That's once Story Filing's `invite-meeting` lines land, or with the stand-in reply record by 4 p.m. ET, labeled as one.

- `done #11329` **SL7. Say a slot once in a scene** (Story Speeches' 19:01 UTC grades). Three slots still repeat in full:
  - `{issue}`: "a higher minimum wage" about nine times in one rival-word scene, twice in one line. After the first time, it's "it" or "that".
  - Full names: "How many hours a week can you give, Pat Rivera?" A person is said by the tie after the first time (#11305's rule).
  - `{office}` standing in for a person: "{office} will hear it." A seat doesn't hear.
  - Give `{issue}` and the full-name slots the said-again short forms #11316 gives the office and the place.
  - **Done when:** the rival-word and offer-help scenes at three drawn places say each issue in full once and each person by their tie after the first time; a test fails on main.

- `done #11335` **SL8, first: his failed lines are gone** (owner, Dec 2, 3:55 p.m.: "No, don't block. Remove. Change."). Every line the owner failed on Dec 2 is changed in place or deleted from its bank, with the writer of that bank, and its replacement replaces it. No verdict, pull rule or check is added:
  - the A2v1 boxes (`docs/coordination/wave-dec1/notes/2026-12-02-scene-player-addresses.md`);
  - the this-or-that fails and the four line grades (OWNER-DECISIONS, Dec 2);
  - "this room tonight" outside a State of the Union.
  - Where the fault is the engine's, fix that too. Then cut a new export head on the same three worlds.
  - **Done when:** his failed lines are gone from the banks, the head plays their replacements, and its post gives the count of lines that differ against f5cf77f6.

- `done #11341 (6 line-rules rows left, see SL10)` **SL9. Main's five reds in the words tests** (your 23:37 UTC post): `line-rules` ("the grade notes no rule cites"), `opening-speech-ties` and `mined/conversation-bank` are yours. Fix them at the cause, with the remove-or-change rule. `bill-sections` (two tests) goes to Congress as C4.
  - **Done when:** the three pass on main, and the PR is up.

- `done #11344` **SL10. The last six `line-rules` rows** (your 00:28 UTC CTO?). Tighten the matcher: a stock phrase ("I don't like that", "I have to say") never counts as a citation. File those six notes in `data/english/notes-not-rules.json` as notes. They're his single-line dislikes, which today's ruling files as notes unless they repeat. No new rule is written to cite them.
  - **Done when:** `line-rules` passes on main, with the PR up.

- `done #11346` **SL11. Occasion and time in the address planner** (the engine half of SS6, the owner's A2v3 and A2v1 notes):
  - **The greeting:** a first address to Congress plays only a Congress greeting. "Fellow citizens. America spent the year answering fires" opened Tumalo's on March 4, 2025.
  - **The time:** "this year" or "the year" in an address needs the term to have run that long. "This year the worst disaster to hit the country was the fires" plays six weeks after the oath.
  - Gate both on the record's occasion and date, which Reader's R1 put on the record. Story Speeches changes or deletes the lines themselves (SS6).
  - **Done when:** at the four export worlds, no first address to Congress opens with an inaugural greeting, and no address before its first anniversary says "this year" about the term; a test fails on main.

- `done (posted 05:41 UTC, head 2c63b7f1)` **SL12. A new export head from today's main** (SL3, SL7, SL8, SL11 and #11337 are merged), plus the open Story PRs, on the same four worlds. Before you cut it, delete the last "I'll tell you plainly." (Cherokee Ridge, first address to Congress), his Nov. 16 complaint, the way SL8 deleted the rest.
  - **Done when:** the head is posted with its counts, and "I'll tell you plainly", "Fellow citizens. America spent the year" and "This year the worst disaster" each play 0 times.

- `up #11352` **SL13. The Journal goes quiet, then repeats** (Screens' S3, #10703 03:52 UTC):
  - A fresh life in Tice, FL (seed 1751af4b) went from Jan. 16 to November with no new Journal line: 4 lines in all, after 61 weeks. Bunkie, LA showed the same.
  - In King William, VA (c201bbff), "a law on the local income tax rate was in effect" is written five times between July and November.
  - His rule is that the Journal reads as a story, told looking back. Find why a life writes nothing for ten months, and why one fact repeats. Fix both in the engine.
  - **Done when:** in three fresh drawn lives played to November, the Journal has lines from across the year and no fact repeats; a test fails on main.

- `up #11355 #11356` **SL14. A waiting scene is never played** (Reader's R4, #11349): the mentor's advice can't build for two reasons. The board cuts it as "no-room" (`src/director/board.ts:844`). And its `next-together` timing is never opened by `registerWaiting` (`src/director/ledger.ts:2090`). That's fix 3 of pool item `director-a-waiting-scene-is-never-played`. The owner wants a mentor "but not always", so this is how the mentor reaches a player at all.
  - **Done when:** in a drawn life where the party asks the player, the mentor's advice plays once when the board picks it; a test fails on main.

- `dropped (CTO, Dec. 3, 10:45 a.m.: jobs happen in the background, his Nov. 24 rule; only the party's mentor plays the advice scene)` **SL15. The job mentor's lines** (was SF3; Story Filing has been quiet since 19:21 UTC, Dec. 2). In #11355, write the job mentor's `mentor-advice` lines to the slots in your first SL14 post, beside #11299's party-mentor lines. Use his rules: plain speech, names by tie, no riddle lines. Story Home grades them on played lines.
  - **Done when:** the lines are up for grading on #11355.
- `done #11362 (E4 took the padded names out on main)` **SL16. #11334's two failed `invite-meeting` lines** (Story Home's played grade, 03:37 UTC). #11320 merged into your branch on Dec. 2, so change the 2 in place there. Then judge the 12 reply pairs `guards` flags, and fix the reading line in the PR body.
  - **Done when:** both are changed, #11334's checks are green, and Story Home's re-grade is asked for.

### Story Home

- `up #11238 #11171 #11164` **SH1. The plain-sense reread of your open lines** (your 17:27 UTC plan): openers first. Rewrite the failures as new lines, with their replies tied to them. Post the counts.
- `done` **SH2. Re-grade Story Filing's batches** (above), with his test first.
- `moved to Story A, SA3 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SH3. "Say it plainly" in #11238** (CTO, Dec. 3, from the Scene Player's New lines): `scene-talk.follow-answer.homecoming-say-i-m-home-and-not-going-anywhere-say-it-plainly-and-let-the-questions-come` announces plain speech, the turn he failed on Nov. 16. Change or delete it in place.

### Story Filing

- `done (merged into #11334's branch, Dec. 2)` **SF1. `invite-meeting` lines** on `story-lead/party-meeting-invite-scene` (the lead's 18:45 UTC post): the chair calls to invite the player to the meeting on `{day}`. Replies are ask, agree and decline; after a no, press or accept. With `guest`, the chair says anyone's welcome and going doesn't sign them up. Open the PR from that branch.
- `done (printed read)` **SF2. Grade Story Campaign's beats** (above).

- `dropped (see SL15)` **SF3. The mentor's advice, for both mentors** (the Story lead's SL14 posts, #10703 09:07 to 10:04 UTC). Extend #11299's `mentor-advice` lines to the job's mentor as well as the party's, to the slots in the lead's first SL14 post. Use his rules: plain speech, names by tie, no riddle lines. Put it up for grading. Story Home grades it on played lines once SL14 makes the scene play.
- `moved to Story B, SB4 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SF4. The clerk's reason for one office per ballot** (Elections' E6, #10703, 00:10 UTC). E6 adds the rule `state-rule-one-office-per-ballot`: the clerk refuses a second filing on one ballot where the state bars it. Its facts are `required` and `actual` (the other race's title). Write the clerk's lines for it through the batch gates. Until they exist, the refusal plays with no spoken reason.
  - **Done when:** the lines are up, graded as played on a barred filing (Mill Creek, OK, from E6), and you post "Story Filing: SF4 up as #N".

### Story Campaign

- `up #11187` **SC1. #11187** (the town hall) is red on `repository` and `validate`. Merge main in and fix what's yours.
- `up #11187` **SC4. #11187 still holds a line he failed this morning:** "I came hoping you'd say something closer to my side on {issue}. Was it ever open for people in {place}, or was it settled before you walked in?" (his words: "Like, that's not how people talk", and "I get what it's trying to say, but that doesn't make any sense"). Change it or delete it. Then check the batch for any other line his four grades cover.
- **SC2. Merge main into your open beats PRs** so their checks run fresh once Actions is back.
- `up #11347` **SC3. The endorsement glossary row** (Story Filing's read of #11290 on #10377, after it merged). "A candidate asks someone, or a group answers on its own, and the answer is yes or no, and either is kept" is the game's record talking. Say what the word means first, a public backing, and claim no effect a record doesn't show. Put the new row up for grading.

### Story Night

- `up #11323` **SN1. The concession call's opening** (the lead's 17:05 UTC find): "{name} turns the television down, and the room goes quiet around you" describes a home, but the call happens at the returns party. Write new openers for that room. The rules pull the old one.

- `up #11301 #11259 #11214 #11230` **SN2. New lines for Story Speeches' fails** (19:01 UTC). Change or delete the failed lines; the new ones replace them.
  - #11301: three closes.
  - #11259: two calls that name the top vote-getter twice.
  - #11214: the "He said he did nothing for three days" line.
  - #11230: lines that use `{office}` as if it were a person. Use "the people" or "the room".
  - Six of #11301's 16 concession closes say "you handled {opponent} well". Add closes that say something else.
  - #11291's and #11313's repeats wait on SL7.
- `moved to Story A, SA2 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SN4. "Say it plainly" in #11230** (CTO, Dec. 3, from the Scene Player's New lines). Three lines in the winner's talk announce plain speech, the turn he failed on Nov. 16 ("I'll tell you plainly... Americans don't talk like that"): `scene-talk.follow-answer.it-s-enough-that-nobody-has-a-reason-to-argue-say-it-plainly-and-let-the-count-f`, `scene-talk.reply-answer.then-i-ll-say-it-plainly-and-i-won-t-say-more-than-the-count-for-office-does` and `scene-talk.reply-tell.then-i-ll-say-it-plainly-the-places-that-backed-me-for-office-came-out-and-the-o`. Change or delete each in place.
- `moved to Story B, SB1 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SN5. The swearing-in has no lines** (Congress's C5 path, finding D, #10703, 00:09 UTC; `notes/review.md` line 82 orders the silent scenes filing-clerk first, then swearing-in). The officiant's moves (greet, request, answer, congratulate, offer, thank, accept) have no lines in `scene-talk`; `scene-words` has only the narration leads `lead-swearing-in-other` and `lead-swearing-in-alone`. A player at Bruceton Mills, WV (seed `road-dda7966d2838`) took office with no oath. Write them through the batch gates, from real oaths at each level.
  - **Done when:** the lines are up, graded as played on a won seat at two drawn places, and you post "Story Night: SN5 up as #N".

### Story Speeches

- `done (lean read)` **SS1. Grade Story Night's six** (above). Then grade Story Home's three.
- `up #11289` **SS2. The inaugural, from his A2v1 notes** (OWNER-DECISIONS, Dec 2, "The President's addresses"): weight and imagery in the point lines, the event named ("which storm"), the speaker's record in their own voice, no riddle lines. The bridges are SL3.
- `up #11289` **SS3. The mayors' "the town"** left in three address boxes, from your `outlines.json` short forms. Use the place's own word ("here", the town's name, "the county").
- `can't build until SL3` **SS4. Bridge lines** for the planner's bridge step, once SL3 lands.
- `moved to Story A, SA4 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SS5. "Plainly" in the outline banks** (Story lead's SL4, 19:18 UTC). Eight outline lines say it, three of them his exact Nov. 16 complaint ("I'll tell you plainly"). The rule `address-argues-not-announces` covers only `opening-speech`, `address` and `speech-stages`. Write new lines that argue without announcing, and ask the lead to widen the rule to the outline banks, so the old ones are changed or deleted.
- `up #11348` **SS6. The four address lines still playing on his page** (head dd3fdc7c, version 12 of his page). Delete or change each one:
  - "I'll tell you plainly." (Cherokee Ridge, first address to Congress, box 8);
  - Tumalo's first address to Congress opening "Fellow citizens. America spent the year answering fires": an inaugural greeting, and "the year" two months in;
  - "This year the worst disaster to hit the country was the fires", in two March 2025 addresses.
- `moved to Story A, SA4 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SS7. Keep SL8's deletions when you merge main into #11289** (CTO, Dec. 3). The Story lead's SL8 (#11335) deleted eight lines your branch still holds, among them the three "here's why" lines he failed. Seven are unchanged on your branch, so the merge drops them. You changed "I'll keep saying it plainly" (`outline-theme.value.inaugural-i-ll-keep-saying-it-plainly-on-even-when`) after it was deleted, so the merge asks: keep it deleted.
- `moved to Story A, SA1 (CTO, Dec. 3, 8:10 p.m. ET: Story is out of usage)` **SS8. Seven lines that announce a reason in other words** (Elections, 23:03 UTC; his rule `no-announced-reason`, on main from #11363: a speaker gives the view and the reason without announcing them). Change or delete each in place: `outline-call.bridge.what-worries-me-most-is-themeshort-and-ill-tell-you`, `outline-theme.stand-reason.inaugural-i-m-against-and-i-ll-tell-you-why`, `outline-theme.stand-reason.inaugural-i-back-and-here-s-the-reason`, `scene-talk.reply-disagree.i-see-bill-differently-and-i-ll-tell-you-why`, `outline-local.stand.i-m-against-it-and-i-ll-say-why`, `opening-speech.ask.plain-here-s-the-reason-belief` and `opening-speech.ask.polished-here-is-my-reason-belief`. Then Elections widens the rule (E9).
