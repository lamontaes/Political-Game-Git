# Dec 1 wave: the assignments

Code read at main 6cd0c92b (v0.115.2, the build the owner played). Each section is one session's whole job: what's known, the stops it answers, the work in order, the done-when, and the files it owns. How every session works (replay, check-in, talking, helpers, advisor, rules) is `check-in.md` in this folder. Stop ids point into `notes/`: P and C rows are in `sitting-1.md` (P is the owner's words, C is what the CTO caught), S and G rows in `sitting-2.md`.

The owner's process ruling (Dec 1): each topic's session does "every reach-in related, every engine related" to its topic, as needed, "and once things function, we can remove the fat."

## 1 and 3. Story (Max account): from Start Game to election night

**The owner, Dec 1** (verbatim, in `OWNER-DECISIONS.md`):

- "the 3-word answers and the nothing and the no, like the scenes aren't alive."
- "it needs to be like a real game, like a web or like a tree with a ton of decisions."
- "once you click start game, like everything leading up to that. So conversations you have while you're filing, a bunch of different things that can happen while you're filing."
- "A lot of these don't need new systems. It's just writing and outcomes. Or personalities or memories, etc."

**Why the scenes are dead** (the CTO's accounting, `notes/story-accounting.md`; main 6cd0c92b):

- **One exchange per scene.** Every one of the 83 scene kinds in `src/director/data/purpose-arcs.json` is one exchange: a setup, one ask, 2 to 4 replies, one answer and a close.
  - Agree / ask / decline is typical, and two of the three end it. In both saves, every scene took 1 or 2 replies.
  - The person's closing line has a median of 3 words.
  - The Nov 24 removal of leave, deflect and stall took most of the "open" replies, and nothing with substance replaced them.
- **One sentence per move.** The one planner (`src/english/outline-planner.ts`) words every move as one sentence. It has no step that joins facts or builds a paragraph around a point, so every speech, news story and Journal page reads one fact per sentence.
- **The web between scenes was built Nov 18 and never landed.** That's the director's "board": #9819 (strings), #9841 (picks) and #9891 (weights: "a no on record takes the ask out and moves the next door up"). Its own code is about 2,500 lines in `src/director`, and none of it is on main.
  - It sits on the dead branches `claude/story-scene-tags` and `train/nov17b`, so it's moved over by hand, never merged.
  - The 179 real-life patterns in `docs/story/scene-patterns.json` (branches, unlocks, extends, "if no") are read by no code.
- **15 scene kinds have no lines,** filing-clerk and mentor-advice among them. The lines written for them Nov 18 to 23 never landed:
  - floor debate, `claude/story-lines-bank7-floor`;
  - the mentor, `claude/story-lines-on-ramp-2`;
  - election night, `claude/story-lines-election-night`;
  - a law reaching people, `claude/story-lines-after-office`.

  They're raw material: the same short shape, so they never go in as they are.

- **No check reads the played text.** The sameness gate reads assembled speeches, but it counts only repeated frames, skips talk scenes and no workflow runs it.

**Already there to use:**

- These scene kinds, with lines: ask-to-run, offer-to-run, party-welcome, family-filing, petition-short, ask-signature, ask-support, donor-ask, ask-endorsement, invite-debate, invite-interview, town-hall-question, concession-call, victory-night.
- The engine's `rounds` and `follow` tables, which already allow more than one exchange.
- The person's traits and the ledger of what passed between two people.
- The 27 real-life "on-ramp" patterns ("The party asks you to run", "Someone put your name in", "The mentor who makes a call"). "Register them first" is a campaign pattern, for Story Campaign.
- The sameness gate (`scripts/sameness/`), the pre-grade (skill `pre-grade`) and the played packet.

**Rules for all six:**

- A failed line is changed in place or deleted, and its replacement replaces it (owner, standing since day one; Dec 2: "No, don't block. Remove. Change. This is how we get bloat."). When the fault is the engine's, fix the engine too (Nov 25). The earlier line here ("never delete or edit a bank line") was the CTO's misreading and is withdrawn.
- Many writers append to `data/english/parts/scene-talk.json`. Only append, never reorder or reformat, and the CTO merges banks by key.
- Words land in batches after the sameness gate, the pre-grade and a played check at three drawn places (owner, Nov 26).
- **Who pre-grades whose batch** (the skill says a session that didn't write the lines): Story Home grades Story Filing's batches, Story Filing grades Story Campaign's, Story Campaign grades Story Night's, Story Night grades Story Speeches', and Story Speeches grades Story Home's. Story lead checks each grade before a batch's PR is marked ready. Post "<grader>: graded <writer> batch <n>" with the verdicts.
- **Until the read loop exists,** a talk batch is gated by the ring's pre-grade on the played packet at three drawn places, plus the English guards. The sameness gate covers speeches, news and loading only.
- **Landing:** the CTO folds each passed batch and asks the owner's yes for the merge.
- Elements and their ties stay his rule (Nov 18 and Nov 24). Ground each scene in its real-life pattern, and keep the element work to what the guards need.

### Story lead (Opus): the engine

**Job skill:** `.claude/skills/words-engine/SKILL.md` (removed); also read `scene-standard`, `pre-grade` and `story-writer`. You lead the five writers on the thread.

1. **The web inside a scene** (first, because four writers write into it).
   - Every reply opens a next beat. A decline, a question or "not yet" leads to a counter-offer, a condition, a worry, a story or a push-back with its reason; it never just ends.
   - Each beat reads what was said, what the person knows about the player and what they want, and the most specific line wins.
   - Each scene writes an outcome later scenes read: a promise, a grudge, a condition or a suggestion ("check out the county party").
   - Length scales with stakes. His Q12: interviews run 8 to 15 exchanges, and other talks scale with how much they matter.
   - It's one engine change for every scene kind, in `purpose-arcs.json` and the scene engine. Post the beat format as "Story lead: for writers" the hour it's usable.
2. **The planner's missing step** (unblocks Speeches). Join related facts into one sentence, link sentences, and build each point as a paragraph (his Q4: 2 or 3 points, each a paragraph). One change lifts addresses, news, the Journal and loading.
3. **The read loop, made a check.** Extend the sameness gate, the played packet and the pre-grade. Build nothing beside them.
   - One command plays 20 drawn lives from Start Game to election night and prints every scene, talk, speech, news story and Journal page in order.
   - Checks fail on what he keeps naming:
     - a scene that ends after one reply when it matters;
     - a reply or close shorter than the lines he graded good (`data/english/grades/`);
     - a bare yes or no;
     - a sentence that doesn't connect to the one before;
     - a frame repeated across lives.
   - Add a guard that fails when a scene kind that can fire has no lines.
   - Run it on every Story PR. Each writer's PR shows 10 printed scenes from it.
4. **Move the board onto main,** as three small PRs against today's `scheduling.ts` and `ledger.ts`: strings, picks, then weights. Its tests come with it. Then the 179 patterns' links get read, so what the player did decides what comes next, including which way into running a world offers. Your Sonnet helper may take this in parallel; it touches only the board's files.

**Done when:**

- In the read loop's 20 lives, no scene on the road ends after one reply when it matters, and a choice made in one scene shows up in a later one (show three).
- An address prints with 2 or 3 points, each a paragraph.
- The new checks fail on today's main and pass on yours.
- In a replay, which way in plays differs by world (show three lives).
- Also: ask the earlier Story session on #10703 to land or close its open element PRs (#11130, #11131, #11142, #11145) and stop.

**Files it owns:** `src/director/` (the scene engine, the board, `purpose-arcs.json`), `src/english/outline-planner.ts`, `data/english/outlines.json`, `scripts/sameness/` and the new checks.

### The five writers (Sonnet)

**Job skill:** `.claude/skills/story-writer/SKILL.md` (removed) (gotchas go here); also read `scene-standard`, and the area skill named below.

- Write whole exchanges, not single lines: the ask, every reply with its reason, the answer to each, the next beat and the outcome.
- Write many versions that differ in what they say (a different stake, a different fact), varied by the person's traits and what they remember of the player. Never only reworded.
- Start from his words (`.claude/skills/story-writer/references/his-words.md` (removed)) and the real-life patterns for your stretch.
- Until the lead posts the beat format, write into today's format and draft your beats. Then move the drafts into the new format.

| Writer | Session name   | Stretch                                                                                                                                                                                                                                                                        | First                                                                                    |
| ------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| W1     | Story Home     | From the first evening: family, neighbors, friends, the everyday talk between people (`conversation.json` and the talk scenes)                                                                                                                                                 | the first evening's talks                                                                |
| W2     | Story Filing   | **The ways in:** a friend; a party or two reaching out ("run for us"); the clerk suggesting the county party, and registering; "someone put your name in"; a mentor only sometimes (his Q9 note). **Then filing:** the clerk, and the many things that can happen while filing | **the filing clerk's lines:** post "Story: for Elections" with the branch when they land |
| W3     | Story Campaign | Doors, donors, volunteers, endorsements, gatherings, the debate, interviews of 8 to 15 exchanges (area skill `speech-writer` for the stump)                                                                                                                                    | the asks that dead-end today                                                             |
| W4     | Story Night    | Election day and night: the polling place, the returns (every winner named), the call, the win and the concession, and that stretch's news and Journal (area skills `news-writer`, `journal-writer`)                                                                           | the concession and victory talks                                                         |
| W5     | Story Speeches | The President's, governor's and mayor's addresses and the player's campaign speech, written as paragraphs once the lead's planner step lands, plus their news stories (area skill `speech-writer`)                                                                             | the addresses' points, drafted as paragraphs                                             |

**Done when** (each writer, for its stretch), in the read loop's 20 lives:

- every scene runs several exchanges;
- every reply carries a reason;
- every scene leaves an outcome;
- across lives the stretch plays in visibly different ways;
- the batch passes the sameness gate and the pre-grade.

**Story Filing also:**

- **The clerk's mechanism.** The counter builds its choices from `filing-clerk` lines for the moves `greet-counter` and `pick-office` (`src/director/filing-visit.ts`, `visitLine` and `wordSceneMove`); with no line, no choice is offered.
- **Done when:** `tests/src/bench/filing-walkthrough.test.ts` ("Not an offered choice.") and `tests/src/bench/filing-rule-office.test.ts` (expected text "with the board of elections") pass, after being red since at least Nov 26. And in Renee's save, replayed to the filing window, the clerk speaks and offers the filing.
- **Registering with a party:** no registration record was found for the player. Ask Story lead where that outcome is written before you write it.

## 2. Elections (Ultra): elections and campaign rules

**Job skill:** `.claude/skills/play-first/SKILL.md` (removed) (gotchas go here); also read `player-screen-text`.

**What's known:**

- **The Elections tab hides state and federal races.** `localRaces()` filters to the screen's own `LOCAL_LEVELS` (`src/bench/government.ts:71`, used at `:481`) before it works out the player's races. The engine's rule, `playerMayFileForKind` (`src/core2/modules/elections.ts:1300`, his Oct 29 list: city council, state legislator, mayor, governor, Congress, president), allows them. The tab was built local-only on Oct 26. The Calendar (`src/bench/calendar.ts:65`) and the government pages (`src/bench/government-bodies.ts:57`) keep their own copies of the same set. (S55)
- **The ballot keeps its own race rule.** `src/director/polling-place.ts` makes one race per seat. The count, campaigns, candidacy and results use `atLargeGroup` (`elections.ts:1232`, since Nov 4). So the ballot showed three uneven council races while the count was one. (P87, C20, S48, S50)
- **Announcing isn't filing, and nothing says so.** `play.mjs:4149` keeps them apart on purpose. The announced race's row says "Announced" where the others say "File for it" (S35). Nothing tells an announced player that filing has opened or is closing, and "Sim to" lands on the filing morning and offers nothing (`play.mjs:4257`). The Calendar's "Filing dates" and "Elections" filters start off (C21, S43; `controls.json:750`).
- **Disabled buttons give no reason** (S56). His ruling, Dec 1: "put the reason on the disabled button itself. but in the way where you hover over it and then it tells you." The engine's reasons are `playerFilingBar` (`elections.ts`, about `:1386`): not-your-office, not-your-town, window-not-open, window-closed, other-district, filed-elsewhere, at-large-elsewhere. `controls.json:1108` words only three.
- **Announce fills in the platform** (P55, P59, P71, S31): `government.ts:797` and `:829` call `platformForContest` (`src/core2/modules/candidacy.ts:945`). So voters cooled on stands he never picked.
- **Ask lists** come from `reachablePeople` (`src/core2/modules/campaigns.ts:4864`) and `peopleToAsk` (`src/core2/campaign-day.ts:306`), in id order. They drop only rivals who have already filed. So the reporter is asked to volunteer and endorse (P75, C17), a declared rival is asked for money (C15), and asks keep coming after the race (S54).

**Work, in order:**

1. **One who-can-run rule.** Every screen that lists races a player could run in asks the engine (`playerMayFileForKind` through the elections front door). The screens' own copies of the local-level set go, or read the engine's one set. State legislator and U.S. House races appear in the Elections tab and the Calendar, with dates and File for it.
2. **The ballot uses `atLargeGroup`.** An at-large election is one race: "vote for three", every candidate listed.
3. **Filing you can't miss.** The announced race says "File for it" while its window is open. A notice comes when filing opens for a race you announced, and again before it closes. "Sim to" lands on the filing morning with the filing offered. The Calendar's filing and election filters start on.
4. **The reason on hover.** Build one shared way, used by every disabled button, that shows the engine's reason when you hover over it. Use the menu look (`docs/play-first/LAW.md` section 1), never the browser's native tooltip: he has repeated many times that he wants no native pop-ups. Word every `playerFilingBar` reason in `controls.json`. Post "Elections: for Screens" when it lands, so Screens uses it too.
5. **His platform** (Q8): Announce stops filling in stands. A Platform page in Campaign lets him set and change them. The scene where he decides to run is Story's: post "Elections: for Story" with what it must record.
6. **The board** (Q10, Q11): a log on the campaign board (each action, its date and what it did, read from the records), and the time an action took, shown once on its box.
7. **Ask lists** leave out the press and declared rivals, and close when the race ends.

**Done when** (each line a screenshot from a replay, played forward through the screens):

- **Now, from Renee's save** (`life-1796160224962`):
  - The Elections tab and the Calendar list the 2026 Ohio House and U.S. House races with dates and File for it.
  - The Nov 4 ballot shows one council race, "vote for three", with every candidate.
  - The Calendar shows filing dates and elections on first open.
  - Hovering a disabled File for it shows its reason.
  - Announce leaves the platform empty, and the Platform page sets it.
  - The board's log lists her actions.
  - No reporter or rival appears in her ask lists.
- **Now, from Peter's save** (`life-1796156024479`) trimmed to Jun 22: the Mayor race he announced for shows File for it, with the notice that filing is open.
- **After Story's clerk lines land:** merge Story's branch into a local copy. Renee files for council and is on the ballot; Peter files for mayor. Post the result. A failure in the engine is yours to fix; missing words go "for Story". Never wait on this: build items 1 to 7 first.

**Files it owns:** `src/bench/government.ts`, `src/bench/calendar.ts`, `src/director/polling-place.ts`, `src/core2/modules/elections.ts`, `src/core2/modules/candidacy.ts`, `src/core2/modules/campaigns.ts`, `src/core2/campaign-day.ts`, `src/bench/election-night.ts` (not its words), and the Elections, Campaign, Calendar and election-day parts of `src/bench/play.mjs`, `play.css` and `src/bench/data/controls.json`. In `src/bench/government-bodies.ts` it owns only the `LOCAL_LEVELS` lines; Reader owns `recentVotesOf`.

**Queue to completion** (CTO, Dec 1, 10:55 p.m.; the owner: "IT NEEDS TO WORK TO COMPLETION. ALL OF THEM"). Work down this list without waiting. Post "Elections: complete" only when every item is built, every PR is merged or handed to the CTO green, and nothing of yours is open.

- **Done and merged:** items 1 to 7 (who-can-run, the at-large ballot, filing you can't miss, the hover reason, the Platform page, the board log, the ask lists).
- **Next:**
  1. Multi-member districts as one race with block voting (CTO answer A, 03:51 UTC). Post what moves in every state.
  2. **The filing done-when.** When Story Filing's clerk lines (#11173) land, or merged locally before then: Renee files for council and is on the ballot, and Peter files for mayor. Fix any engine failure.
  3. **The signature count and the requirement**, shown on the campaign board and at the counter (S38; `filing.ts` notes the clerk never says the count).
  4. **The hall's cost shown before you book a forum** (P49, P73a).
  5. **Announcing records the way and who heard it** (owner, Nov 17: "Elections records the way and who heard"). Story Filing writes the scenes.
  6. **One click, not two, for each trail action** (P47, P51: "Go out on the trail").
  7. Every other Elections or Campaign stop in `notes/review.md` nobody holds.

## 4. Reader (Ultra): screens that disagree

**Job skill:** `.claude/skills/gap-trace/SKILL.md` (removed) (gotchas go here).

**What's known:** the one reader of what happened is `historyOf()` (`src/core2/past-history.ts`, merged Nov 25 in #10634). The Journal, person cards, loading card and news read it, and the refactor moved most screens onto the engines' front doors. These stops show two screens telling different stories. **None is traced to a line yet.** Trace each one first and post what it is before you fix it.

**Work, in order:**

1. **House "Recent votes" misses H.R. 5** (S37, S53, S57). In Renee's world H.R. 5, the Budget Act, passed the House 299 to 132 and was signed in Sept 2025. The House page's Recent votes doesn't show it. `recentVotesOf` (`src/bench/government-bodies.ts:215`) keeps only votes whose body equals the page's office id. Find the id the floor vote carries.
2. **Ordinance 2025-3** (S58): the paper says "defeated", Bills says "enacted". Find which record each reads.
3. **Birthplace** (S9): Renee picked Marietta in the creator, and her life story has her born in Haskins ("packed up in Ohio, unpacked in Marietta"). Find what the creator's town sets and what the past reads.
4. **Journal chapter title** (S25): "Marietta 1981 to 2004" opens "I was born in Haskins".
5. **The clock runs backward after voting** (S49).
6. **The Journal pop-up repeats** on every screen (C12, S12).
7. **The morning-after paper carries no result** (S52).
8. **People with no stated tie:** strangers in her home (S13), and a mother who "worked with you" at two firms (C14).

**Done when:**

- Each stop has its traced cause posted: file and line on both sides, and a replay screenshot.
- Each wrong source is fixed so both screens read the same record. Show both screens after, from the same replay, with a test that fails on the old code.
- Each that's only words goes "Reader: for Story", with the record the words should read.
- Each that's by design goes "CTO?", saying what it does and why.

**Files it owns:** `recentVotesOf` in `src/bench/government-bodies.ts`, `src/bench/printed-words.ts` (which record it reads, not its words), and the creator's home and birthplace wiring. `src/core2/past-history.ts` is read by every screen: change it only with a test, and post "Reader: for all" first. `journal.ts` is Story's.

**Queue to completion** (CTO, Dec 1, 10:55 p.m.; the owner: "IT NEEDS TO WORK TO COMPLETION. ALL OF THEM"). Work down this list without waiting. Post "Reader: complete" only when every item is built, every PR is merged or handed to the CTO green, and nothing of yours is open.

- **Done and merged:** stops 1, 2, 3, 4, 5, 7, 8 and S47.
- **Next:**
  1. **S27:** confirm in a fresh replay that the board and the door scene agree.
  2. **S54:** your location stays at the polling place a week later.
  3. **S52/G12:** a debate was held and the player was never told.
  4. **The screens the Dec 1 audit never read:** Bills, Budgets, Parties, Issues, Metrics, You, Guide and the creator (`notes/review.md`, the screen audit's last row). For each, find where its information comes from and any rule it keeps its own copy of. Post the table, then fix each wrong source or rule copy the way stops 1 to 8 were fixed: trace first, test that fails on the old code, same replay before and after.

## 5. Screens (Ultra): the look, wave 2

**Job skill:** `.claude/skills/screen-to-mock/SKILL.md` (removed) (gotchas go here). **The look:** `docs/play-first/LAW.md` section 1, and the approved mocks in `docs/mocks/2026-11-07-approved/` with the menu rulings in `docs/coordination/OWNER-DECISIONS.md` (Nov 5 to 8: menu rulings). A screen with no mock follows the look of the set.

**Work, in order:**

1. **The creator** (Q1, Q2; P1 to P3, C1, S2 to S6).
   - "Random" becomes "Randomize".
   - Every row gets a lock: skin, head, hair, hair color, facial hair, top, name, birthday and town. Randomize skips locked rows.
   - The birthday is one date picker in the game's look, and the town is typed.
   - No native pop-ups or scrolling lists anywhere. The owner on Dec 1, a repeat: "the native Apple UI menu, I don't know how many times I have to say, I don't want any of that, or the scroll wheels."
   - The panel doesn't jump as rows appear, and the labels sit by their swatches.
   - **Repeats become checks:** add a check that fails when a player screen uses a native pop-up or a scrolling list.
2. **The rail buttons** (Q7, his follow-up: "Out of date"): redo the round buttons on the left in the current menu look.
3. **The talk corner.** His ruling: "Dark glass plate." One dark, see-through plate sits behind the people in the top-right corner, the same as the menu panels, with their names on it, and the names don't overlap (S20). The President's bust is on the talk box when he speaks (C4, S10).
4. **Travel** (his ruling: "Don't say why it's listed... it should say like people of interest. And it should be small.")
   - No subtexts.
   - A small "People of interest".
   - Names open their cards (P42 to P44). The candidate names on the board open their cards too (P40); post "Screens: for Elections" first.
5. **News:** one news look (P29). The pop-up doesn't cover the date card (C22). The tabs don't wrap (S24).
6. **Panels:**
   - No screen scrolls as a page (S1, S29: Options cut off, Travel collapsed).
   - Politics reopens where you left it (S41).
7. **Hover reasons:** once Elections posts its shared hover reason, every disabled button on your screens uses it.

**Done when:** each item has a screenshot from Peter's replay, played forward, beside its mock or his words.

- **The creator:** lock three rows and Randomize twice; the locked rows are unchanged.
- **The new check** fails on the old creator.

**Files it owns:** the creator, rail, talk corner, Travel, News and panel parts of `src/bench/play.mjs`, `play.css`, `play.html` and `controls.json`. Elections owns the Elections, Campaign and Calendar parts. In a part you don't own, post first.

**Queue to completion** (CTO, Dec 1, 10:55 p.m.; the owner: "IT NEEDS TO WORK TO COMPLETION. ALL OF THEM"). Work down this list without waiting. Post "Screens: complete" only when every item is built, every PR is merged or handed to the CTO green, and nothing of yours is open.

- **Done and merged:** the creator is in #11193 (open), the rail (#11197), the talk corner is in #11198 (open), and Travel (#11201).
- **Next:**
  1. **#11193:** fix its own reds (both package builds, `unit (1)`, the conflict).
  2. **#11198:** fix its `guards` red.
  3. **Item 5, News:** one look, the pop-up off the date card, tabs that don't wrap. Build on #11208's `editionDate`.
  4. **Item 6:** no screen scrolls as a page, Politics reopens where you left it, and stop 6 (a toast a stage took down doesn't come back).
  5. **Main's ui-look pager reds:** `div.candidate-pager` (Radisson NY), `div.members-pager.pager` (Malaga NM), `div.pager.roster-pages` (Milton MA). They fail on every PR. Fixing them turns ui-look green for everyone.
  6. **Item 7:** Elections' hover reason (#11180, merged) on every disabled button on your screens.
  7. **The glossary:** the missing terms (P62, P95: pro tem, endorsement). Their words go "for Story".
  8. **Busts pasted on furniture and the jarring drop-in** (P53, S16, S30).

## 6. Speed (Ultra): Continue and the screens

**Job skill:** `.claude/skills/speed-work/SKILL.md` (removed) (gotchas go here).

**The stops:**

- Continue takes 5 to 40 seconds and sometimes needs pressing again (P92, S34, S46).
- Screens take 3 to 10 seconds to open: Politics and its tabs (S26, S41).
- The long sims feel far too slow (P93, S8).

The owner saw these in the Mac app. The bench in the cloud serves the same handler (`src/bench/handler.ts`; the desktop app serves it in-process), so server time carries over. Browser draw time may not.

**Work, in order:**

1. **Time every request in both replays,** server and browser separately. Server: the time each command takes in the handler. Browser: from the click to the screen drawn, for Continue, Day, Week, Politics and each tab, People and News. Measurement code goes under `scripts/`, never `src/`. Post the 20 slowest, each with what it does.
2. **Name each cause** in one line with its file and line, from a CPU profile (see the skill). A read-only screen spends no game time (`AGENTS.md`, "Implementation boundaries"), so a screen that opens by simulating is a bug.
3. **Fix the top causes** without changing what the simulation decides. Prove that with the skill's records proof, and give before and after on the same replay.

**Done when:**

- The timing table is posted.
- Each of the three stops has its cause named.
- Each fix has before and after numbers from the same replay.
- `npm run speed:year` still meets the bar in the skill.
- If the cloud's numbers are far below what he saw, post that with your numbers.

**Files it owns:** measurement under `scripts/`. A fix goes in the file the profile names; if another session owns it, post "Speed: for <owner>" first.

**Queue to completion** (CTO, Dec 1, 10:55 p.m.; the owner: "IT NEEDS TO WORK TO COMPLETION. ALL OF THEM"). Work down this list without waiting. Post "Speed: complete" only when every item is built, every PR is merged or handed to the CTO green, and nothing of yours is open.

- **Done and merged:** the scene read (#11203), the pre-start history index (#11202) and `act()`/`busy` (#11206).
- **Next:**
  1. **Run the timing table again** on main with all three merged, both replays, server and browser. Post it beside the first.
  2. **The news-kind index** (`speed/news-kind-index`, posted 03:19 UTC).
  3. **Cause 4, the long sims:** a Marietta day's `runModuleCalendar`, the news desk's `countedNewsGroups`, coverage `onDay`, `weighContest`, and the world build's `preStartHistory`. Cut each with the records proof, before and after.
  4. **Government > Federal and the body pages,** timed and fixed if slow. He saw Politics take 3 to 10 seconds.
  5. **Re-time** until every cause in your table is fixed or posted as one that can't be cut without changing what the simulation decides.

## 7. Congress (Ultra): is Congress legislating

**Job skill:** `.claude/skills/governing-measurement/SKILL.md` (removed) (gotchas go here); also `gap-trace`.

**What's known:**

- The owner asked whether Congress passes laws (P94). In Renee's world it does at least once: H.R. 5, the Budget Act, passed the House 299 to 132 and was signed in Sept 2025.
- `src/core2/modules/world-legislating.ts` is how other governments legislate. When Congress's session opens (`src/core2/data/legislature/congress-sessions.json`), members file the changes their own reasons favor. Bills go through committee, the House, the Senate (cloture first) and the President. Nothing sets a count, and nothing is rolled.
- No test checks that Congress ever enacts a law.

**Work, in order:**

1. **Count.** Play one game year from the start date at three drawn places (seeds printed), plus both saves' worlds. For Congress, count each stage: members' filings, bills formed, committee hearings, House floor votes and passes, Senate cloture votes and passes, bills reaching the President, signed and vetoed, and acts in force. Count the same stages for each place's state legislature, as the control. Post the table.
2. **If a stage never moves,** or Congress passes far fewer laws than a real year, post the cause in one line with its file and line. Fix it at the engine, with a test that fails today: at a drawn place, a played year ends with an act of Congress in force, or the test names the stage where every bill stopped. Keep the file's own rule: no count of bills set and nothing rolled.
3. **Trace two stops from Renee's world:** bills that carry two subjects (S59), and an Ohio U.S. House delegation all of one party (S37; the real one is mixed). Post each cause. Fix it if the engine is wrong.
4. **After Reader fixes Recent votes,** check that the House page shows the floor votes you counted. If it doesn't, post "Congress: for Reader".

**Done when:** the table is posted, S59 and S37 are traced, and either the fix is in a PR or the post says Congress legislates, naming the acts.

**Files it owns:** measurement under `scripts/`, and `src/core2/modules/world-legislating.ts` for a fix.

**Queue to completion** (CTO, Dec 1, 10:55 p.m.; the owner: "IT NEEDS TO WORK TO COMPLETION. ALL OF THEM"). Work down this list without waiting. Post "Congress: complete" only when every item is built, every PR is merged or handed to the CTO green, and nothing of yours is open.

- **Done and merged:** committee seating and routing, the Senate floor trade (#11178) and the Senate budget roll (#11204).
- **Next:**
  1. **The 12-question cap.** List the federal questions with no reader, and add readers (each law's real effects, through the engines that exist) for the most common ones. Post the filings and acts at your same seeds, before and after. No count gets set.
  2. **Run the year count again** at three drawn places and both saves' worlds, after item 1. Post where each policy bill stops.
  3. **Trace each stage** that still stops every bill, and fix it when the engine is wrong.
