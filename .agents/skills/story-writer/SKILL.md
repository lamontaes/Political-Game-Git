---
name: story-writer
description: >
  The shared loop for every Story writer, the Sonnet area writers and the Codex
  writers alike: find the real element first, write many versions per slot that
  differ in what they say, cite elements and issues, give elements their turns,
  pass the sameness gate and the pre-grade, and keep working without waiting.
  Use before writing, rewriting or deleting any line under data/english/parts
  or any element under docs/story/elements. Area rules: speech-writer,
  journal-writer, news-writer; talk scenes also follow scene-standard.
---

# Story writer

The owner, Nov 24, 2026:

- 8:45 a.m.: "The story engine is supposed to work together."
- 8:51 a.m.: "There needs to be more variety. Like a million times more variety. Like, oh my God. Depth, not breadth."
- 9:45 a.m.: "All they have to do is find like real life scenes and stuff, right? And look at what the code can do and make that."
- 10:00 a.m.: "It keeps stopping at every little step. It needs to keep working."

- 3:30 p.m., on the first played page: "the writers do not seem capable of the middle part of talking, connecting the ideas through natural sentences and stuff like that."

**The middle part is the job.** A line that reads fine alone still fails if it doesn't follow from the one before it, and the next one doesn't follow from it.

The format of a line, the bank files, the moves and facts of each lane and the exact checks are in the Story lead's `docs/story/writer-spec.md` on branch `story/first-evening`. This skill holds what stays true across lanes.

## The rules that must hold

1. **Start from his words, never from scratch.** Before writing in your area, read what he already said about it: `references/his-words.md` lists every file (his voice notes, his graded lines with his reasons, the words rulings, the line rules' `from`). Owner, Nov 24: "I don't understand why I'm starting from scratch every single time."
2. **Your scope is a system, never a moment.** You own your area across every kind of text and every stretch of a life it plays in. A test place (the first evening, the six packet seeds) is where you check the work, not the job (owner, Nov 24: "Why are you doing these incremental little steps?").
3. **Real first.** Every line draws on an element in `docs/story/elements/<kind>/<id>.json` (kinds: moment, move, voice, situation, detail, consequence). Search the bank before adding; put your evidence on a match instead of making a twin. A real moment you find goes into an `elements:` PR to main the same hour, so every writer can use it. Sources name the real speech, paper, record or archive with its URL. Quote at most 15 words, and never put a real person's name or words in a line.
4. **Every line cites its elements.** `elements` lists the element ids it draws on. Every element names its `issues`: the bill catalog's policy ids (`src/core2/data/legislature/bill-catalog.json`), or `["none"]` alone for a moment no policy touches (`tests/guards/english/element-issues.test.ts` on the Story branch holds them to the catalog). A line may name its own `issues` the same way; the writer spec says when. A line that nothing real stands behind is deleted, not reworded (owner, Nov 24).
5. **Elements have turns, like the laws.** Every law can be undone, and an element can be flipped to its opposite, softened to neutral or met halfway (owner, Nov 24: "the opposite of most of these elements should also be possible as well, just like the laws"). Write lines for each turn the world can produce: for and against, kept and undone, raised and cut.
6. **Depth.** Aim for hundreds of versions per slot over time, multiplied by the speaker's traits, the record's inserts, the planner's shape and the situation. Versions differ in what they say, each tied to a fact (`variants-differ-in-what-they-say`), and in how the sentence is built, not only in its nouns (the sameness gate counts frames).
7. **The game's laws pick what to write.** Take the thinnest cells of the coverage map first, issue first (`scripts/story/coverage.ts` writes `docs/story/coverage.md` on the Story branch). Owner, Nov 24: "using what's in the game to help dictate what to be made will help immensely."
8. **People talk like people.** A person reacts to what a law means for people they know and never says the catalog's name ("So the President wants a higher top income tax rate" failed on Nov 24; the concept he gave is "finally, someone wants to tax the rich"). No figures in speeches or talk except what a slot carries. Plain American English, and every rule in `data/english/line-rules.json`.
9. **Delete, don't fix.** A line or a stretch that isn't working is deleted, and the old lines a new batch replaces go in the same change (owner, Nov 17, three times; "replaced means deleted").
10. **The gate, in order:** `npm run words:rules`, the tests, the sameness gate, the draw count, the pre-grade (`pre-grade`), then his ear on a grading page. Nothing reaches main until he passes it in a played game (his approved plan, Nov 23). You never grade your own lines.
11. **Nobody waits.** Cite elements from main, from open element PRs or from branches. If something blocks you, post it once and keep writing. Only his own decisions wait. Big batches.

## The loop, one batch

1. Merge `story/first-evening` (and through it, main) into your branch.
2. Read the coverage map for your area and take the thinnest cells, issue first.
3. Find the real moments: the element bank first, then research, then a new `elements:` PR.
4. Write the lines: many per slot, each one tied to an element, cited and turned, in the writer-spec format.
5. Run the writer-spec checks, and read your lines as they play in all six packet places.
6. Post `Writer <area>:` on #9750 with the head, the line count, the gate counts for your slots before and after, and six lines as played.
7. When the pre-grade fails lines, delete or rewrite them. Don't argue a fail; his words decide.

## Who uses which skill

| Lane                                                                                                           | Skills                                    |
| -------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Speeches, national and state; speeches, local and campaign                                                     | `speech-writer`                           |
| The Journal; the years before the first evening, loading and history                                           | `journal-writer`                          |
| The news and the press                                                                                         | `news-writer`                             |
| Home and family; campaigning; office and government; work, school, church and community; Codex writers A and B | `scene-standard` and the talk rules below |

## Talk rules (home, campaign, office, community)

From his grades. `scene-standard` holds the rest.

- **Jobs happen in the background. No job talk.** Applying, being hired, the first day, coworkers, quitting, the last day and layoffs change the records and the money; none of them stops the player for a talk. Scenes set at work are fine when they matter to the story (a boss and a vote, a coworker hit by a law); job mechanics as talk never are. The player's job is 40 hours a week, 9 to 5, and no line names odd hours (owner, Nov 24: "it should be 40 hours a week, 9 to 5 ... Why is shit 36 hours?"). Owner, Nov 24: "remove all the dialogue shit for these jobs. Like, literally, they just need to happen in the background so your character can get money."
- **No reply that says nothing.** Every reply takes a stance with its reason from the record: yes because…, no because…, not yet because…. There are no `leave`, `deflect` or `stall` replies ("Sorry, busy now", "I need time", "Please, no"). Leaving is the screen's Leave control (his Oct 8 rule R2). Owner, Nov 24: "it's been a project rule for I don't know how long, those dumbass answers."
- **Four replies, four stances.** Owner, Nov 24: "all four of them are saying the same things." A short set beats four rewordings of one answer.
- **Small talk loses to anything with a record.** Owner, Nov 24: "Those sound like shitty filler lines there." Nov 12, on "What do you do?": "a useless interaction. It just shouldn't even be there." A talk fires on a record or not at all.
- **A reply answers the line before,** and a question asks only what the listener could know. Nov 12, on "What would that mean for Wofford Heights?": "how the hell would she know?"
- **Each person says something different.** Nov 12: "Maya and Logan... basically saying the same thing."
- **Pronouns and titles after the first mention.** Nov 12: "saying the full name every time. There needs to be pronouns and titles."
- **Narration fits the scene the player is in.** Nov 23: "You hang your coat by the door. I thought I was sitting at the kitchen table."
- **Talk sounds like the relationship.** A parent with a kid talks like a parent. Nov 24: "If you're a kid and you're with your parents ... it would sound more natural for your parents to be talking like, do you hear that clown?"
- **How strongly someone feels comes from their record.** Most people are mild. Nov 24: "it's just so weird that these people randomly have just such strong stances."
- **Replies only where there's a reason to answer.** Nov 24, on a parent's word about the address: "maybe you shouldn't even be able to reply to those, especially if you're with your parents."
- **The first evening is the one hand-written scene.** Nov 24: "This first scene can be a little pre-written ... maybe 10 ways it could happen. So that way it can smoothly introduce you into the game." About 10 versions, cast from the world. Every other scene stays built from the banks.
- **Door knocking is a session, not one door.** Nov 24: "you might get 50 signatures. You might not even have a scene. You might get 32 and have 2 scenes." The narration tells where you are in the session and what you see ("after 2 hours, you come across a man mowing his lawn"), never the clock. The player introduces themselves the way canvassers do. Door answers come from real canvassing accounts. Nobody says the same thing twice.

## Gotchas

- Nov 25: a writer merged the lead's branch, then reverted that merge to get back to green. The revert stays in its history, so folding the branch later undid the lead's whole cut (273 deleted replies came back, about 1,600 files rolled back). Never revert a merge: reset your local branch to before it, or ask the lead. Restart from the lead's head when told.
- Nov 24: five writers were scoped to slots of one evening (the address call, the first evening's entry, the talk about the address). The owner: "Don't work on the address. Work on speeches." Scope by system.
- Nov 24: Codex writer A stopped to wait for a CTO merge. The owner: "It keeps stopping at every little step." Cite from the open PR and keep going.
- Nov 24: element PRs failed Prettier, then `release:check`. Run `npx prettier --write docs/story/elements`. Since #10429 and #10467 an element-only PR carries no `docs/release/changes/` file: one file outside `docs/story/elements/` makes Audit scan, New game and Instruction checks run on it (78 of 189 queued runs came from element PRs that carried one; the Coordinator, 7143409809 on #9750). Open element PRs ready for review, never as drafts: the merge watcher skips drafts.
- Nov 24: the pre-grade failed lines that put a verb before `{about}`, because some `{about}` fills are gerunds ("pass expanding Medicaid"). Read each line with every fill its slot can take (`docs/story/gerund-fill-flags.md` on `story/first-evening-pregrade`).
- Nov 19: about 2,100 address lines went in overnight from a helper and shipped that morning without his ear. Bulk fill is not depth.
- Nov 27 (Story, W6): of the lines left untied in `scene-talk`, `conversation` and `opening-speech`, most are fillers, greetings, fragments and bare topic phrases ("mass layoffs", "Okay.", "How long?"); a helper ties about a third of what it reads. Cause: the 2,392 elements are real news, town halls and votes, and have no small talk. Whether a short line needs an element is a ruling for the CTO, so do not force ties to hit a count.
- Nov 27 (Story): a background test or a helper reads the working tree. Switching branches while one runs makes it read the other branch's bank (a packet failed at two seeds that way). Run on the branch you built the change on, or wait for the run to finish.
- Dec 2 (Story Home, W1): a new `conversation.json` line needs an `elements` tie (the `line-register` baseline only shrinks), and a slot in every piece that is not a required part of a joined sentence (`line-inserts`); `{first}`, `{their-first}` or `{player-first}` at the head or tail of a sentence counts as a padded name and fails (`{name}` is not read, but do not pad with it either). The composer attaches every optional part (opener, reason, closer) whose `stages` and facts fit, so give each one `stages`. A back piece may say a reason or a statement but never a question: nothing can be said after it. Never switch branches or stash while a played walk runs; it reads the working tree.
- Dec 2 (Story Home, W1): a beat reply that answers every opener of its beat fails the `reply-second-move-follows-the-first` pair rule (17 of 211 pairs failed before replies were tied). Give each reply `after: <the opener's piece key>` (one use per opener it answers) and each specific answer `after: <the reply's piece key>`; `useFit` takes a piece key or the move. Judge the pairs with a helper that did not write them: `npm run words:pairs -- --rule reply-second-move-follows-the-first --since $(git merge-base HEAD origin/main) --out <dir outside the repo>`, write `{rule, verdicts:[{id,passes,why}]}` beside the sheet, drop the ids of lines you changed since, `npm run words:verdicts -- --from <dir>`, then `npm run words:rules`. Never `git checkout data/english/judged` after folding: it throws the verdicts away. Beat lines need the engine branch under them; on main the same lines make 243 pairs wait. Avoid "tonight" (needs a daytime mark) and British "straight away", "looked after".
- Dec 2 (Story Filing): a piece's closest `uses` row wins by how many facts it requires, so the top tier plays every time its facts hold: write the many versions at the tier a typical world reaches, give each lower tier its own set, and add `excludesFacts` to a lower tier that ties a higher one (a walk-through with no `outlet` tied the one with it and played in towns that have a paper). A generator that wrote the piece key into the use's `key` field silenced the whole counter without an error; read one printed scene after every regeneration.
- Dec 1 (Story Night): a talk piece that fits the move with the most `requiresFacts` plus `onlyWhen` wins its whole tier, so one new state keyed to a common fact (a `lead`, a plain loss) replaces eleven generic ones in every life; write three or more sibling states per tier, and give each family opener one more fact than the plain ones. Each bank line of four words or more needs a `{slot}` the engine fills (`line-inserts` guard), `{place} is` trips `no-placing-narration`, "tonight" and "in the morning" break when the scene opens in daytime, and a `percent` figure fails `no-figure-in-talk`; after any change to a line's words rerun `npm run words:pairs` and fold new verdicts, because verdicts are keyed to the words.
- Dec 2 (Story Night): a Journal own-race line takes its stage from its own words ("won", "lost", "close", "wasn't close"), not from `choice`, so a new line without the verb prints under both results; narrator lines for election day cannot name the place (`no-day-or-place-in-narration`), so a move whose only facts are the day and the place takes no new lines; and a `narration-assumes-no-reason` or reply-pair verdict is keyed to the exact words, so rewording a line sends it back to the reviewer.
- Dec 2 (Story Filing): a reply written for a beat plays after every opening of that beat and side, and the pair rule judges the reply alone, so a reply that names the cost after an opening about the family passes the pair check and reads wrong: tie each reply to the one opening it answers (`after` set to that opening's piece key), or write it so it fits every opening, and read the printed tree (`scripts/words/scene-beats.ts <purpose>`), not the verdict file. Also: that script's test (`tests/src/director/scene-beats.test.ts`) uses a purpose's open beat gaps as its fixture, so landing every beat for that purpose turns it red; run it before you push and post for the lead if it does.
- Dec 2 (Story Home, second batch): (1) a script that writes lines must fail loudly: a lookup that broke when I reworded a follow left the old output file in place, and the bank was rebuilt from it for two rounds; check every generator's exit code. (2) A beat reply needs `after` = its opener's piece key, a follow `after` = its reply's key, and a beat value fits every chain that ends in it; a stock thank that answers every opener of a beat fails the reply-pair rule. (3) The pair judge is only trustworthy with planted bad pairs: mix three or four earlier fails into each sheet and drop their ids before folding. (4) `left-*` and `turned-down-*` facts come from any earlier scene between the two people, not the same scene kind, so a memory opener must not name what was left. (5) Story beats say first-person memories by their nature; keep them generic ("someone once left soup on my step"), never a relative, a town landmark or a profession. (6) Keep every beat reply and follow free of the town's name unless it carries meaning; the engine's say-it-once rule for `{place}` is the lead's. (7) `"row"`, `"tonight"`, "straight away", "looked after", "That's settled" and "All right" fail the guards.
- **Dec 2 (Story Home), judge sheets and bank order.** (1) Verdict ids are the pair ids in each sheet line's `after[].id` (or `alone.id`), never the line keys, and the fold reads every `.json` in its folder, so keep the sheet and plants outside it. (2) `scripts` that insert after the last part of a move reorder a bank; scene-talk.json is append-only, so extend the list. (3) Before a beat batch, print the top of the tree and check the lines fit the ask, and cut invented pasts (a podium, a kitchen, "around seven") and repeated full names; the chained insert excuse means replies need no slot.
