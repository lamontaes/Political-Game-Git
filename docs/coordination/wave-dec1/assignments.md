# Dec 1 wave: the assignments

Code read at main 6cd0c92b (v0.115.2, the build the owner played). Each section is one session's whole job: what's known, the stops it answers, the work in order, the done-when, and the files it owns. How every session works (replay, check-in, talking, helpers, advisor, rules) is `check-in.md` in this folder. Stop ids point into `notes/`: P and C rows are in `sitting-1.md` (P is the owner's words, C is what the CTO caught), S and G rows in `sitting-2.md`.

The owner's process ruling (Dec 1): each topic's session does "every reach-in related, every engine related" to its topic, as needed, "and once things function, we can remove the fat."

## 1 and 3. Story (Max account)

Their goals come separately. Ultra sessions need to know two things:

- **Story owns the words:** every line under `data/english/`, `src/english/` (the one planner, `outline-planner.ts`), `src/director/journal.ts` and the filing counter's talk (`src/director/filing-visit.ts`). Post "<you>: for Story" with what you need.
- **The filing counter is silent.** The Nov 17 cut (commit 2a58871d) left the `filing-clerk` purpose with zero lines in `data/english/parts/scene-talk.json`, and the counter builds its choices from those lines (`filing-visit.ts`, `visitLine` and `wordSceneMove`). So no player can file anywhere until Story's new clerk lines land. Story posts "Story: for Elections" with the branch name when they do. Fourteen other purposes are silent too (`notes/review.md`).

## 2. Elections (Ultra): elections and campaign rules

**Job skill:** `.claude/skills/play-first/SKILL.md` (gotchas go here); also read `player-screen-text`.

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

## 4. Reader (Ultra): screens that disagree

**Job skill:** `.claude/skills/gap-trace/SKILL.md` (gotchas go here).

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

## 5. Screens (Ultra): the look, wave 2

**Job skill:** `.claude/skills/screen-to-mock/SKILL.md` (gotchas go here). **The look:** `docs/play-first/LAW.md` section 1, and the approved mocks in `docs/mocks/2026-11-07-approved/` with their `RULINGS-nov5.md`. A screen with no mock follows the look of the set.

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

## 6. Speed (Ultra): Continue and the screens

**Job skill:** `.claude/skills/speed-work/SKILL.md` (gotchas go here).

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

## 7. Congress (Ultra): is Congress legislating

**Job skill:** `.claude/skills/governing-measurement/SKILL.md` (gotchas go here); also `gap-trace`.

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
