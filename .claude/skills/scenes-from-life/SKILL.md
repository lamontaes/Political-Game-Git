---
name: scenes-from-life
description: >
  Grows scenes, speeches, talk, the Journal and the news from real lives through
  one shared element bank (docs/story/elements): research real moments into
  elements with turns, tie every line to an element, pick lines by the most
  specific match to the world, and turn each gap into a producer or a question.
  Never ships a real person's words or name. Use when writing or researching any
  line, adding elements, or when the owner says scenes repeat or a stretch is
  quiet in play.
---

# Scenes from real lives

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**Look first:** run the `look-first` search before building, fixing, filing or asking; a found ruling is built and cited, never asked again.

The owner, Oct 26 (recorded Oct 27 in `OWNER-DECISIONS.md`): "use real life people's as examples. It can be a known American, unknown American, president, congressman, mayor, city councilman, school member, anyone... It can be copyrighted material because, again, you're just using it as calibration, and take scenes from their life. See if the engine can produce it. If not, work the framework of the dialogue in, and that will affect other scenes." Real life is the calibration set for scenes, the way real rates calibrate the simulation (`research-habit`). Nothing from it ships: no real name, no quoted line, no copied text. What ships is a producer that fires from the game's own records and bank lines written for the game's people.

## The element bank (owner, Nov 24, 2026)

The owner, Nov 24: "all of these shouldn't be necessarily written independently... use real life for everything... There should be a place where they can all see, I guess, the elements." And: "every single line in the game right now needs to be go back and matched to an element or an element created if there's not one... the opposite of most of these elements should also be possible as well, just like the laws."

- **The bank.** It lives in `docs/story/elements/<kind>/<id>.json`, one file per element, so many writers can add at once without clashing. The kinds are moment, move, voice, situation, detail and consequence.
- **Fields.**
  - `id`, `kind`, and a one-sentence `summary` with slots.
  - `realLife`: what real people did or said, paraphrased, with no more than 15 words quoted.
  - `sources`: real https pages, with our own research notes as extra lines only.
  - `fits`: which systems can use it (speeches, journal, home, news, campaign, office, loading, work-community).
  - `inGame`: the records and mechanics that carry it, or `"needs: …"`, which goes to the owner as a question and is never built on a hunch.
  - `slots`, `gates`, `weights`, `usedBy`, and `turns`.
- **Turns.** Every element can go other ways: the opposite, neutral, partial or late. Each turn names what pulls it (traits, records, the situation, who is watching) and what it writes back. The director picks the turn from the world, never from a roll.
- **Every line cites its elements.**
  - A line in any bank that matches no element gets one, from real life or from the owner's own ideas (`docs/story/owner-ideas/`, `docs/coordination/voice-notes/`), turned into the general pattern and never a script.
  - A line nothing real stands behind is deleted, not reworded.
  - A line PR whose lines cite no element is sent back.
- **Picking: the most specific match wins** (Valve's dynamic dialogue, Elan Ruskin, GDC 2012). The director holds the facts a moment can test. The element, turn or line whose conditions match the most facts plays, with general ones as the fallback. A line just used is down-weighted.
- **Depth, not breadth** (owner, Nov 24: "a million times more variety"). Aim for hundreds of whole versions per slot, multiplied by the speaker's voice, record inserts, turns and the situation. The sameness gate measures it across many drawn lives.
- **Element PRs** are docs only, titled `elements: …`, with the JSON formatted by Prettier and no release declaration (element files need none since #10429; see the Nov 24 gotcha). The CTO checks the sources and merges them.
- **Nobody waits** (owner, Nov 24: "It keeps stopping at every little step. It needs to keep working."). Cite an element that is still in review. If you are blocked, post it once and move to the next element, slot or turn.

## The scope (owner, Oct 27)

The owner's examples are a floor. Any record the simulation keeps can call a scene when the circumstances fit: a constituent stops the player in the street after a law passes; news of a war the game does not model is still talked about at a location; a hallway holds legislators, lobbyists and reporters. Write situation types for kinds of circumstance (who has a reason to be here, after which record, at which kind of place), cast and worded from whatever records exist, never for one named moment. Research is the Sonnet side; the director and scene code is one Opus session at high effort; they talk through the item's pull request and, where their work meets, directly (`crew-coordinator` (crew-messages part)).

## The loop (one episode, one SMART item, under 4 hours)

1. **Pick an episode, not a person.** One moment with a beginning and an end from a real political life at the level the game needs: a first filing, a party chair's visit, a bad story in the paper, a debate, a lost primary, a vote traded in committee, a constituent at the door, a resignation. Any American, any office, any era; biographies, oral histories, local news, campaign memoirs, C-SPAN, court records and school board minutes all count. Read the source; quote it in your notes with its citation.
2. **Write the fact packet.** Who was there and why (their office, tie to the subject, what they wanted), what had happened on the record before the moment (the trigger), what each person said in substance (not the words), the choice the subject faced, and what changed after (a relationship, a promise, a record, a line in a history). Five to fifteen lines.
3. **Ask the engine.** In a played world (`buildBenchWorld`, a drawn place and seed you did not choose), find the records that would stand for each line of the packet: the trigger record, the people the roles would be cast from, the outcome record. For each line answer one of: the record exists and a situation type fires on it; the record exists and nothing fires; the record does not exist. Name the record ids and the situation type (`src/director/data/situation-types.json`).
4. **Turn each gap into work.** A record that exists with nothing firing is a producer (a situation type with its cast rules and outcome writes), built to `scene-standard`. A record that does not exist is an engine item for the lead that owns that engine (`lead:` set), filed at the item standard (`.agents/rules/pool-item-standard.md`: a Cause that begins `Found in code:` or `Measured:`, a Fix, a time box, a model and an effort), never built by the words line. A scene that fires but reads wrong is lines: the Story session writes the bank pieces (owner, Nov 10: only Story writes under `data/english/parts/`), several per speaker by top trait and tie to the player, four replies that are four stances, in the game's own voice (`civic-prose`); the packet's PR lists the lines and moves needed. Scenes also tie to the effects of a term and differ in English by kind of scene (owner, Nov 8: "a good term except for education... a strike"). The event the scene writes back goes on the person's life record (`docs/design/life-record.md`).
5. **Check it plays.** The scene is reached in ordinary play on the golden path in a second drawn place, writes its outcome back by record id, and its lines pass `player-screen-text`. Then the general case: name two other episodes from two other lives the same producer now covers. A producer that covers one life is a hand-written scene, not a producer.
6. **File the trail.** The episode's packet, the gaps, and what shipped go in `docs/design/scenes/from-life/<slug>.md` (packet and citations; never the real name in any player-facing file), and the item's Notes name that file.
   A packet PR (research only, no scene firing) opens with `Touches pool item: <id>`, never `Pool item: <id>`: line 1 flips the feature item to merged on the merge (Oct 27: #6304 and #6314 were sent back for it).

## Building out many classes at once (owner, Nov 15, 2026)

When the ask is breadth ("keep adding a bunch of scenes... use people's real lives"), work as a catalog, not one episode at a time. The Nov 15 catalog is `docs/design/scenes/scene-catalog.md`, read by machines as `docs/design/scenes/scene-catalog.json` (37 classes, the form below); add rows to it rather than starting another.

- **One row per class, never per episode.** Each row names: the real lives behind it (cited), who, where, the cause record (the file and line you read), depth (turns, where the player steers, the long form), what it writes, which later scenes read that ending, whether the engine can do it now, with a small addition or only with a new mechanism, and the thread that owns it.
- **The outcome rule first** (owner, Nov 15 02:32Z): a class whose ending writes nothing another engine reads is dropped or folded into a scene that does, unless it is a step inside an event's arc that unlocks later scenes. Run every row through it before proposing.
- **Look for an engine that already does it for everyone but the player.** The cheapest scenes are acts the world already performs between people and skips for the player by name: on Nov 15 every candidate asked their closest people for an endorsement each turn, except the player (`campaigns.ts`, `id !== playerId`), and a favor the player owed was a stopgap. Search `playerId` exclusions and `SG-*-player-*` stopgaps in the engine you are reading.
- **Look for traits nobody decides with.** A trait read only by wordings (`arc-variants.json`, `grading-profiles.json`) and by no decision is a missing mechanism (Nov 15: `truthfulness` decided nothing, so nobody could lie to the player).
- **Look for causes the director already hears but no scene plays.** An `eventImpacts` row in `src/director/data/director.json` whose event kind no cause in `situation-types.json` matches is a scene with its record and moment already built. Check this before a brief says a step waits on another thread. On Nov 15 the plan said the clerk's signature scene waited on the voter roll thread, but the clerk's check against the roll was already on main (`checkPetition`, voting.ts) and emitted `petition-checked`, a cause moment with no scene.
- **Design questions go through `look-first` across every area of the earlier rulings in `OWNER-DECISIONS.md`** before they reach the lead; all three of the Nov 15 catalog's questions were already ruled.
- **Sources that worked from a cloud session (Nov 15):** WebFetch reaches the Miller Center's "Life Before the Presidency" pages, Wikipedia, History.com, the Encyclopedia of Arkansas, Flatland KC, Atlanta Magazine and BlackPast; `curl` from the container does not reach most of them. Ask the fetch for numbered episodes with who, trigger, choice and consequence.

## Many scenes inside one situation: arc variants (door scenes, Nov 14)

When one situation (a knock at a door, a visit to office hours) needs many scenes, do not add situation types or a picker: add a family to `src/director/data/arc-variants.json`, one variant per scene, each scored from reads of the asker's own records (`person-rows`, `household-case`, `care-need`, `closeness`, `shared-party`; a new read kind in `arc-variant.ts` only where none fits). The highest score plays, a tie goes to the name first in the alphabet, the plain arc plays where no record beats its base, and a second meeting (`nextDown`) plays the next variant down only where it holds its own against the plain arc. A family whose purpose another situation also plays needs `onlyFor` on each variant (the door families read the knock's `petition` fact), or its arcs leak into the other situation. Lines go under the variant's purpose id; the family's pieces fill any spot the variant lacks. Every line of four words or more names a slot (`tests/guards/english/line-inserts.test.ts`): reach for `{place}`, `{office}`, `{self}` and the records' own slots, never a stock sentence. Prove it with a test over drawn places that checks each variant played against the record that caused it, apart from the engine's own read (`tests/src/director/door-variants.test.ts`), and read the scenes whole through `purposeScene` (`scripts/dev-tests/door-scenes-played.ts`). Pictures are not built here: list each scene type's setting and wanted picture for the pictures line, and no scene waits on one (owner, Nov 14: "do not let pics hold it back").

## SMART shape of a scenes-from-life item (it also carries `standard: 2`)

- **Specific:** the episode (by slug), the producer or bank it adds, the files.
- **Measurable:** the scene fires in a drawn place from named record ids, writes a named record, and covers two other episodes; lines pass the screen-text check; a test fails when the trigger record is absent.
- **Attainable:** the engine items it waits on are filed with `lead:` and the scene lands without them where the record already exists.
- **Realistic:** Sonnet for tests, Opus for a producer with new cast rules, Story for lines; no helpers unless the brief says.
- **Time-bound:** 4 hours an episode; what passes is pushed at the box.

## Where to start (owner's examples)

`docs/design/scenes/owner-scene-examples.md` lists every scene the owner has asked for, by where it happens in play, with what exists on main. Work a season at a time in the order the owner meets it: home and family, meeting people, filing, the campaign season, election day and night, holding office. Each pass picks the quietest stretch of a played year and finds the real-life episode that belongs there.

## Never

- Ship a real person's name, words or likeness, or a scene that only a real event's details could produce. Calibration only.
- Invent a cause the records do not carry (`no-dice`, `ask-why`). A quiet stretch gets a new record from its engine, not a timer.
- Write one line per scene. Every spoken line has versions by trait and tie.
- A new scene or setting the gap turns up gets its picture row (skill `scene-pictures`); if no painted place fits, ship on the fallback and list what it wants in `wantedScenes`. Pictures are generated later.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 03:47Z: the owner found the real-lives scene bank "a little too specific" (dinner at home, the party's meeting room, a senator who comes to campaign). Cause: scenes tied to one place and one office. Write patterns with slots for the role ("a powerful officeholder") and the setting, and let a pattern feed or merge into others.
- Nov 24: the first eight element PRs failed `repository` twice: once on Prettier, then on `release:check`, which counted element JSON as changed paths. Format the JSON in the first push. Since #10429 element files need no declaration, so an element-only PR carries no `docs/release/changes/` file: one file outside `docs/story/elements/` makes Audit scan, New game and Instruction checks run on it (Nov 24: 78 of 189 queued runs came from the 34 open element PRs, each with a declaration; the Coordinator, 7143409809 on #9750).
- Nov 24: a Codex writer stopped work to wait for its elements to reach main. Cite elements from open PRs and keep writing; the owner called the stopping "why nothing is getting done".
- Nov 24: the first Claude writers' elements cited only our own research notes as sources. Every element names the real speech, paper or record behind it.
