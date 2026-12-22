# S3: one talk, played from whole written scenes

Dec 22, 2026. Checked against main at `2c2a6c4817`. No code in this pull request.

**Approved (CTO, Dec 22, 2026):** the one road, one file for each speech, `heard` lines, conditions the game can look up, nothing guessed when one is false, and a build that fails on a missing slot. No old line goes until no world is left without a speech.

**Changed the same night.** Where the page below says otherwise, this wins:

1. **The writer's file is the only master.** It stays under `docs/story/written/` (new). What the game loads is made from it by a script, and records the commit it came from. Nobody edits a second copy by hand.
2. **Conditions are plain sentences.** One table goes from each exact sentence to the check that answers it. A sentence that isn't in the table fails the build. It is never skipped and never counted as true. The list is `written-scenes-conditions.md` in this folder, on its way in from the branch `claude/dec22-conditions-list`.
3. **A fact opens a scene. An amount only makes it likelier,** and never opens or shuts one at a number.
4. **A scene may record what the player said, did or promised. It may not make something true about the world.** The game's own events do that, and the scene is about them.
5. **Notes for writers stay out of the game folder:** sources, patterns, and what each person wants and knows.
6. **The reader is built first, by session B,** in dev mode only, with one speech and one talk. Normal play changes when the owner has read the writing. The door faults and the spoken year are still their own small pull request.

I read the first four files on `claude/story-written` (two inaugurals, two talks after the speech). The writing side of the shape works: lines, replies, what follows, swaps and an end turn into the game's own tree almost as they are. What has to change is under "What the files need".

## The count, first

**A quiet year has little in it.** Wade Hampton, South Carolina (4573870), seed `rep1`, place seed `95a917e4ebd84cdd8d3571f6873d27d1648c5b27df66cab88fe65699dcb7284f`, January 20, 2025 to January 20, 2026. The player ran for nothing, answered every scene that came up, and tried to talk to someone in the room each day.

| Who          | Lines read | Read before |
| ------------ | ---------- | ----------- |
| Other people | 31         | 2           |
| The narrator | 8          | 0           |
| You          | 16         | 4           |

55 lines in a year. Most days the person in the room had nothing to say. So a life without politics has too few lines before it has repeats.

**Repeats come with campaigning.** Thirty days of door knocking in Oak Bluffs, Massachusetts (2550425), seed `cadc338d71559688a14c3578146add5e55a1d47a0a5b411bce936b81f4a0274c`, had nine door scenes. "Alright. I'll sign for the governor's job right here." opened three of them. In Sheridan, Wyoming it was three of six. Step 1 below adds a campaign to the year's script, so both are one number.

**Why door lines repeat.** Not because the bank has one line. For someone who doesn't follow the race there are nine that fit, and six for a yes to signing. Two faults:

1. The door scene marks every line in every branch as already heard, including replies the player never opened (`keepDoorPieces`, `src/director/purpose-scene.ts:3700`). Two or three outings use up the bank.
2. Once everything is marked, the pick goes back to the whole bank and ignores what was said last (`src/english/scene-talk-words.ts:609`). So the same line can come up three times running.

Fix: mark only what the player read, and when everything has been read, say the one read longest ago. It is small and can go before the rest.

**Why people say the year.** One function, `spokenDate` (`src/director/words.ts:75`), adds the year when the day is a year or more away. It fills the date in these spoken lines:

| Slot                        | Lines                    |
| --------------------------- | ------------------------ |
| a deadline                  | 55 in scenes             |
| election day                | 41 in scenes             |
| a due day                   | 29 in scenes, 12 in talk |
| the general and the primary | 16 in scenes             |
| a trial day                 | 3 in talk                |

Fix: the spoken form says "next November" past a year and never a number for the year. Written news keeps the year.

**Other faults to fix here.** Two donors in Urbana, Maryland asked in the same three sentences, and both said a law's title aloud.

**Scenes with no opening line, so they never play.** These wait for whole scenes:

| Scene                                  | Who starts it                        | Where                                   |
| -------------------------------------- | ------------------------------------ | --------------------------------------- |
| The reporter's call after a vote       | a reporter                           | phone, or the chamber                   |
| The scandal call                       | a reporter                           | phone, home                             |
| Asking someone to serve in the cabinet | the player, as governor or President | their office or the other person's home |
| Asking someone to be your running mate | the player, as a candidate           | the other person's home                 |

## What each talk does today

|                         | Scenes (`scene-talk.ts`)                                                    | Everyday talk (`conversation.ts`)                                                               | Interviews and debates (`sitting.ts`)                                |
| ----------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Lines of code           | 4,008, and 4,091 in `purpose-scene.ts`                                      | 8,748                                                                                           | 854                                                                  |
| Decides what comes next | builds the whole tree before it opens                                       | one turn at a time                                                                              | a list of questions, then follow-ups                                 |
| Only it can do          | endings that write a promise, a vote or a tie; versions picked from records | hold any subject both people know; lie and be caught; carry on a talk after the subject is done | ask about the player's own votes and platform, and print the answers |
| Can't do                | change subject                                                              | end in a decision                                                                               | end any way but print                                                |

## The one road

A talk is a tree: lines, up to four replies, what follows each, an ending. `SceneTalk` in `scene-talk.ts` already is that tree. The talk box, the reply route, the promise engine and the Journal all read it. So a written scene is read into that same tree, and nothing after it changes.

- **Scenes:** the tree comes from a file.
- **Interviews and debates:** the tree comes from a file too. The question's subject is filled from the player's record.
- **Everyday talk:** stays one turn at a time, because nobody can write every subject in advance. It moves onto the tree's reply step, as `talk-merge-plan.md` sets out (slices 4 to 7 there).

## How a whole scene is stored

One file for each kind: `data/english/written/scenes/<kind>.json`. The story session writes in its own shape, and a script turns it into this one.

```json
{
  "kind": "press-comment",
  "slots": { "reporter": "asker", "bill": "bill", "town": "place" },
  "versions": [
    {
      "id": "press-comment/caught-in-the-hall",
      "place": "chamber",
      "needs": ["voted-on-bill", "vote-was-close"],
      "suits": { "history": 0.4, "closeness": 0.2 },
      "opens": "ask-why",
      "beats": {
        "ask-why": {
          "says": "reporter",
          "text": { "by": "met-before", "yes": "...", "no": "..." },
          "replies": ["own-it", "walk-off"]
        }
      },
      "replies": { "own-it": { "text": "...", "then": "follow-up" } },
      "endings": { "quoted": { "keeps": "on-record" } }
    }
  ]
}
```

- **Which version plays.** First, only versions whose `needs` are all true. Then the highest score, read from records the way `arc-variants.json` does it today: the tie between the two, what passed between them, money pressure, the setting. A version the player has read lately scores lower. No roll.
- **Different structure, not different words.** Versions of one kind must differ in who opens, how many turns, where it is and how it can end. A check compares their shapes and fails two that match. The world still decides who comes, when, where and why.
- **Lines that swap.** A line names the record that changes it (`by`) and has words for every value of that record: close, known, stranger; met before or not; said yes last time, said no. This is where the second history goes.
- **What it writes at the end.** Each ending names one thing an engine already reads: a promise, a vote pledged, a tie strained, a gift taken, a line on the record. An ending nothing reads fails the check.

## When a record is missing

| Case                                            | What happens                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------- |
| The file uses a slot its kind never fills       | The build fails                                                           |
| A line has no words for one value of its record | The build fails                                                           |
| A version needs something untrue in this world  | It isn't offered. Nothing is guessed                                      |
| No version of a kind fits                       | The scene doesn't start, and dev mode lists the kind and what was missing |

## Names, places and numbers in the drafts

The writer uses example names, so the text reads like a real speech. The script swaps them.

1. Each file starts with a list of its examples and what each stands for: "Dana Whitfield: the Vice President", "Millbrook: the player's town".
2. The script puts a slot where each example is, and pronouns with it, through the one naming rule (`src/english/said-as.ts`).
3. It fails on any name, place, year or number that isn't on the list. Money and counts come from this world's records or aren't said.
4. A person who is nobody in this world (a nurse the President met) needs a real resident whose record fits. With none, that box's version isn't offered.

## How a talk refers to a speech

Each speech file carries a `heard` block with four kinds of whole line: `gist`, `picture`, `liked` and `doubted`. A talk never holds words about one speech. Where it wants one, it points:

```json
{ "says": "partner", "heard": "liked" }
```

- The game reads which speech was given from the address's own record and says that speech's line, whole. Nothing is spliced into a sentence.
- Every speech must have all four, or the build fails. So a talk that points at `liked` always has words, whichever speech was given.
- Each needs two or three lines. What a person has already heard today is kept (`talk-heard.ts`), so a second person says another one. With one line each, a couple and a neighbor would say the same sentence.
- A line must be right from any mouth, the player's or a stranger's. The President's name and pronouns are slots.
- This replaces the 173 pieces that build talk about the address today (`talk-address-point`).

## Can a scene add to someone's past?

**No, not today.**

- The past is written once, by the engines that own it, as a person is made or first met. `recordPreStartLater` (`src/core2/pre-start-history.ts:324`) can add rows later, but only of 18 kinds: moves, schools, jobs, time out of work, military service, partnerships, arrests, prison and hospital stays. A father's trade, a client or a visit home isn't one.
- Nothing checks a new row against what the record holds. That function checks only the date.
- A President has a birth date, a state, a party, traits, the office before, the election and the states they campaigned in. No home town, no family, no earlier work. I read one to be sure: Kevin Alexander of Texas, 50, in a world drawn at North Light Plant, New Mexico (seed `pres1`). So "grew up in a small town" and "used to be a lawyer" can't be found true of any President today.
- A stand has the same limit. The game words 60 policy questions, and none is about breaking up or limiting very large companies, so no President can hold the railroad speech's main stand. Story needs the list of questions a President can hold.

**What it would take:** a new kind of row for each kind of fact, a rule for each that says what it may not contradict (a parent's work, where the person lived, other jobs, dates), and something besides the scene that reads it. It would also let a story decide who somebody was.

**What we do instead:** the scene reads the past and never writes it.

1. A fact the world has: the file names it under `needs`, and only a person whose record fits is picked.
2. A fact the world should have: the engine that makes the person makes it for everyone, by the same rule. A President's home town and earlier work belong there. That is engine work outside Story, and it opens up the most of these speeches.
3. Anything else: the box leaves it out, or tells it about somebody unnamed ("a man I knew").

Until 2 is built, neither inaugural can play as written.

## What a scene leaves behind

Every reply is kept as one record, `scene.reply`: who, what was said, how it ended. An ending only counts when an engine reads it.

| What the ending says                                                                                                                     | Where it goes today                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| A vote promised, a meeting with a friend, a debt paid on time, showing someone around, reaching someone, seeing a doctor, a side held to | The promise engine, which later says kept or broken                                              |
| Any other promise ("I'll look into it")                                                                                                  | **Nowhere.** The Journal tells it and nothing settles it                                         |
| The two fell out, or trust was lost, or it ended warmly                                                                                  | The tie between them                                                                             |
| A favor owed                                                                                                                             | A debt in the legislature, only for a vote given after you pleaded. Otherwise **nowhere**        |
| What you told a reporter                                                                                                                 | The paper prints it                                                                              |
| A bribe taken, turned down or reported                                                                                                   | The corruption engine                                                                            |
| Help given or refused at office hours                                                                                                    | The resident's case                                                                              |
| A meeting set                                                                                                                            | **Nowhere.** The Journal says a meeting is on the calendar and it isn't. That is S1's third part |
| You learned somebody's side on a policy                                                                                                  | What you know about them, on their card                                                          |
| "You told your partner you liked the speech"                                                                                             | **Nowhere.** The line is kept, but nothing can ask what it meant                                 |
| A bad haircut, a ruined cake                                                                                                             | **Nowhere**, and it should stay so                                                               |

For opinions and small confidences I'd add one thing: a `remembers` note on the reply record, from a short fixed list ("liked the speech", "doubted the speech", "told them about the job"). A later scene's swap can ask for it. A note no scene asks for fails the check, so the list can't fill with facts nobody uses.

## What the files need

| In the files now                                                                                | What the game needs                                                                                                |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `needs` mixes conditions with notes to the reader ("the unswapped lines work after any speech") | Conditions only, each from a list of things the game can look up. I write that list first and Story writes from it |
| A swap's `when` is a sentence                                                                   | One of the same conditions                                                                                         |
| The plain line plays whenever no swap fits                                                      | Each plain line says its own condition too ("father living"), so a third case can't fall into it unnoticed         |
| A speech has no list of its stands                                                              | `stands`: the policy and the side                                                                                  |
| No line marked to be quoted                                                                     | `quote`                                                                                                            |
| `writes`                                                                                        | Moves to `needs`, or goes                                                                                          |
| Named people nobody meets: Pete, Curtis, Bernice                                                | A real coworker from this world's records, or no name. The town's hospital has real staff                          |
| "she" and "he" typed in                                                                         | A slot, from the person's record                                                                                   |

The tags for the pictures are right: all eight in use are in the montage's table.

## How much a talk box holds

At the smallest window the game allows (960 by 640, `desktop/main.mjs:268`), measured in the browser with the game's own styles:

| Words | Lines | Box height |
| ----- | ----- | ---------- |
| 36    | 3     | 152        |
| 72    | 4     | 173        |
| 84    | 5     | 194        |
| 100   | 6     | 215        |
| 120   | 7     | 236        |
| 150   | 8     | 257        |

The box is 680 wide at every size and grows upward. It has no scroll bar. 36 to 100 words fits, with the speaker standing above it. Keep 100 as the most: past six lines it covers the picture and stops reading like speech. A reply is a button, so keep those to two lines, about 30 words. I measured the box by itself, not with the date card under it, which can push it up by the card's height.

## Speeches

One file for each speech: `data/english/written/speeches/<id>.json`.

- **10 to 15 boxes, one for each Continue.** Each box says who it talks to. That tag picks the picture, through the table the montage already has (`src/bench/data/opening-montage.json`): the room, the country, the people, Congress, the Vice President, the states, families, the close. A tag not in the table fails the build.
- **`needs`.** What must be true: the occasion, the speaker's side on each policy it takes a stand on, the state of the economy, who holds Congress, a disaster or none. If one isn't true, that speech isn't offered.
- **`heard`.** Four kinds of line for the talks after it, as above.
- **`stands`.** Each policy the speech argues and which side. The household argues the policy from this (`addressPoints`), and so does the paper.
- **`quote`.** The one sentence people remember. The paper prints it.
- **Which speech.** Of those whose `needs` hold, the best fit to the country and the speaker, scored by the six kinds in `address-kinds.json` (crisis, combative, hopeful, victory, mourning, policy). A speech already given in this world is not given again.

**The danger.** If no written speech is true for a world, there is no address. So the inaugural and the first address need enough speeches to cover every party, every kind and a good or bad year. A count over a few hundred new worlds will say how many worlds have none, before anything old is deleted. I'd hold the switch until that count is zero.

**Moving the opening address.** Today `planSpeech` picks the subjects and `tell` builds each sentence from pieces.

1. The reader loads a written speech into the same record the address has now: a part for each box, its tag, its words, the records it cites. The montage, the Journal, the paper and the talk at home read that record, so they don't change.
2. Main plays written speeches for the inaugural and the address to Congress.
3. Then these go: the 312 pieces only those two kinds use (198 in `outline-call.json`, 60 in `outline.json`, 54 in `outline-theme.json`), their two rows in `outlines.json` and `speech-outlines.json`, `composeAddressOf` in `opening-story.ts`, `inauguralTelling` and `tellInaugural`, and the rule that splits a box in two to fit more pictures (`stagedAddress`).
4. `planSpeech` (`speech-outline.ts`, 2,494 lines) stays while governors, mayors and candidates still use it. It goes when their speeches are written too. `tell` stays: the Journal, the news and the loading story use it.

## What gets deleted

| When                                | What goes                                                                                                              |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A scene kind has its whole versions | that kind's pieces in `scene-talk.json` (his liked lines go into a version or stay) and its arc in `purpose-arcs.json` |
| All scene kinds have moved          | the part of `composeSceneTalk` that builds a scene move by move                                                        |
| Interviews and debates have moved   | `sitting.ts`, `interview-sitting.ts`, `debate-sitting.ts` and their rows                                               |
| Everyday talk is on the reply step  | the 21 functions `talk-merge-plan.md` lists                                                                            |

From `arc-variants.json` I keep the scoring and drop the arcs, because a version now carries its own.

## Order

1. The two door faults and the spoken year. One small pull request.
2. The list of conditions for Story. Then the reader, the script, the checks, and the inaugural as the first speech played. This needs a President's home town and earlier work in the record, or an inaugural that asks for neither.
3. The rest of the opening address, then the deletions above.
4. The four scenes that can't open today.
5. The other scene kinds, most often played first.
6. Interviews and debates.
7. Everyday talk.

Steps 2 to 4 only need tonight's files. Nothing waits for step 7.

## How repeats are measured

A script plays one life for a year through the same routes the screen uses, talks to one person a day, and writes down every line the player reads, who said it and where. It reports how many lines were read before, and the worst ten. It runs again after each step above, same place and seed, and the number has to fall.

## Settled (CTO, Dec 22, 2026)

- **Lines with no slot.** The November check stays, with no exemption for written scenes. A written line is registered through its scene: what starts it, and what it needs. A written line no scene can reach still fails.
- **A President's home town, family and earlier work.** Not Story's. `officials-past-plan.md` in this folder has the steps. Until those land, a speech that leans on the speaker's own past isn't offered.
- **When a kind's old pieces go.** No fixed number of versions. They go when the year's script, in places drawn at random, shows fewer repeats with the whole scenes than with the pieces, and never comes up with no scene at all.
