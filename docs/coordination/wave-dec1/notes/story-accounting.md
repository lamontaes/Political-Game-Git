# Story: a full accounting (Dec 1, 2026, 6:15 to 6:45 p.m. ET)

His ask, 6:12 p.m.: "take a full accounting of story and stuff. Look online for games or systems... Look at our approach. See if any AI places are giving any guidance on this... I just don't understand how AI can't even get a good-looking speech."

Code read at main 6cd0c92b (the v0.115.2 he played), plus all 174 Story and words branches, fetched into local refs.

## Why the scenes are dead: the shape, not the lines

**1. Every scene is one question deep.**

- `src/director/data/purpose-arcs.json` gives each of 83 scene kinds the same shape: a narrator line, the person's opening, what they want, the player's 2 to 4 replies, one answer, and a close.
- A reply is either "resolved" (accept, agree, answer, promise, tell, thank...), "refused" (refuse, decline, withdraw) or "open" (ask, bargain, confront...). Resolved and refused end the scene.
- The common menu is agree / ask / decline: friend-ask, ask-to-run, ask-support, introduction, ask-signature, offer-to-run, party-welcome, invite-debate, invite-interview and more. Two of the three choices end it.
- `rounds: 5` exists, but almost no path uses it. **As played:** across both saves, 10 scenes took 1 or 2 replies each, never more (`/api/story/reply` per moment: 2, 2, 1 in his; 2, 2, 1, 1, 1, 1, 1 in Renee's).
- 7 kinds have no reply that keeps the talk going, and 1 has no replies at all.

**2. The lines are short by construction.**

| Who speaks, and when | Lines | Median words |
| -------------------- | ----- | ------------ |
| The player's replies | 1,469 | 9            |
| The person's answer  | 969   | 8            |
| The person's close   | 433   | **3**        |

New lines written for the silent scenes after the cut read the same way: "Time, mostly." "Don't wait long." "I'll go on." The format asks for one move per line, so writers write one small move.

**3. Nov 24 removed the empty "keep talking" replies, and nothing replaced them.**

- His order ("those dumbass answers") removed leave, deflect and stall. Those were right to go: they said nothing.
- They were also most of the "open" moves. Nothing substantive took their place: a push-back with a reason, a real question about the record, a condition, a story, a worry. So scenes got shorter.

## Why speeches read one fact per sentence

- `src/english/outline-planner.ts` builds every address, news story, Journal page and loading story the same way. A text has sections, a section picks a "shape", a shape is a list of moves, and **each move is one sentence**, worded from one bank piece. A piece is said once per text.
- A piece may lean on the one before (`after`, `joins`), so sentences can follow each other. What's missing is the step that **joins two facts into one sentence and builds a paragraph around a point.** The textbook model (Reiter and Dale) calls it microplanning (aggregation). Without it, each fact is still its own sentence. **That's the "one fact per sentence" he has named since Nov 12.**
- The planner has been touched once since Nov 24. His Q4 ruling today (2 or 3 points, each a paragraph) can't be met by writing lines. It needs that middle stage.

## Where the work went

**Lines written and never landed.** After the Nov 17 cut, writers wrote new lines for the silent scenes, and none reached main. They were built on `claude/story-cut-before-nov15`, a base that could never land. On Nov 26 at 12:15 p.m., with his yes, I closed #10158 (floor), #10165 (mentor) and #10161 (election night) as stale for that reason. #10125 and #10286 (law reaching people) closed the same week. No line from them is on main (checked with `git log -S`).

| Lines    | Scene                 | Branch                                                                     |
| -------- | --------------------- | -------------------------------------------------------------------------- |
| 68       | floor debate          | `claude/story-lines-bank7-floor`, Nov 18                                   |
| 95       | mentor                | `claude/story-lines-on-ramp-2`, Nov 18                                     |
| 108 + 52 | a law reaching people | `story-lines-after-office` (Nov 18) and `story-lines-law-reaches` (Nov 23) |
| 58       | loss in the family    | `story-lines-election-night`, Nov 18                                       |

The 177 clerk lines on `story-cut-bank-lines` are the old pre-cut ones, which he said no to. No new clerk lines were ever written.

**Story's time since Nov 24.**

- Proof that each line came from real life:
  - 2,460 element files on main, each citing real pages;
  - "ties" from each line to its element;
  - a strict reader that dropped 1,013 ties on Nov 30;
  - a register count of untied lines that has to stay at or under its baseline.
- Moving tables between files: the talk merge, then the story split.
- Today's Story posts are about one element's web pages and a +2 on the register. (The elements are his rulings of Nov 18 and Nov 24. This is where the time went, not the cause.)
- Since Nov 24: 19 commits to elements, 34 to the lines, 10 to the scene shapes, 1 to the planner. **Nothing on main deepened a scene's structure or the planner.**

**What reads the result.**

- **The sameness gate does read assembled speeches** (`scripts/sameness/gate.ts`, over 20 drawn sixes). But it measures only repeated sentence frames and skeletons, not sense, not one fact per sentence, and not short answers. It covers speeches, news and loading, not talk scenes, and no workflow runs it.
- **The pre-grade** (skill `pre-grade`) is a session reading played lives by hand. The Nov 27 split ledger says no part had passed it.
- The build's checks read lines: slots, spelling, his 110 line rules, ties and the register.
- **So nothing in the build plays lives along the road to office, prints whole scenes and speeches, and fails when they come out dead.** That's his question: "you can't run the system... and see that these sentences make no fucking sense?" The pieces exist, but none is a check.

**The web he describes was designed, then never wired.**

- `docs/story/scene-patterns.json` has 179 real-life patterns. Each has branches, choices, what it unlocks, extends and merges with, and what a no sets up later (`ifNo`). **No game code reads those links:** nothing in `src/` names `mergesWith` or the patterns file.
- **The director's "board",** the web between scenes, was built Nov 18 in three steps:
  - #9819, strings: each scene hangs on the records and moments that can call it;
  - #9841, picks: a few scenes come up each stretch, the player's own record first, more as standing grows;
  - #9891, weights: a scene gates on facts and weighs by what happened, and "a no on record takes the ask out and moves the next door up".
- It doesn't read the patterns file either.
- #9819 closed Nov 25 as unmergeable. #9841 and #9891 are still open, stacked on #9819, on `claude/story-scene-tags` and the dead `train/nov17b`.
- **Their own code is small,** all in `src/director`:
  - strings: about 290 lines, plus the new `strings.ts`;
  - picks: about 1,480 lines;
  - weights: about 730 lines, plus the new `card-facts.ts`.
- None of it is on main (`git log -S`). It can't merge as-is, because merging would drag the 35,000-line scene-tags stack and the old train with it. It ports onto main as three small PRs, against today's `scheduling.ts` and `ledger.ts`.

## What others do (research, with sources)

Only sources the helper opened are here; anything it marked unverified is left out.

- **Wildermyth** ([wiki, Event](https://www.wildermyth.com/wiki/Event); [interview with Nate Austin](https://turnbasedlovers.com/10-turns-interview/with-wildermyth-developer)).
  - Most of its stories turn on a single choice. The life comes from elsewhere:
    - events cast from who fits the roles by personality, hooks and relationships;
    - lines that vary by trait and relationship inside one sentence;
    - history carried from story to story;
    - each repeat made a quarter as likely.
  - Many short, connected scenes, not one deep tree.
- **Valve's dynamic dialogue** ([GDC Vault](https://gdcvault.com/play/1015317/AI-driven-Dynamic-Dialog-through); [Emily Short's write-up](https://emshort.blog/2012/03/16/gdc-2012-talk-on-dynamic-dialogue/)).
  - Every line is a rule with conditions on the world's facts, and **the most specific matching line wins**. A general line is the fallback, so nothing goes silent.
  - It remembers what was said, so it doesn't repeat.
  - The result is a strong sense that the person knows the situation.
- **Storylets in Fallen London** ([Short, "Beyond Branching"](https://emshort.blog/2016/04/12/beyond-branching-quality-based-and-salience-based-narrative-structures/); ["Storylets: You Want Them"](https://emshort.blog/2019/11/29/storylets-you-want-them/)).
  - Each scene has what it needs, what it does, and named "qualities" it changes. Later scenes unlock from those qualities.
  - The web is made of state, not of an authored tree.
- **ink, inkle's language** ([Writing with Ink](https://www.github.com/inkle/ink/blob/01898140be43d29baac70c1cb6544bdb10164209/Documentation/WritingWithInk.md)).
  - The "weave": choices fan out for two or three exchanges and come back together. Each choice colors what follows without multiplying the tree.
- **Disco Elysium** ([PC Gamer](https://www.pcgamer.com/why-i-love-failing-in-disco-elysium)).
  - A failed check opens its own branch, never a dead end. A "no" moves the story.
- **Caves of Qud** ([Grinblat and Bucklew](https://pcgworkshop.com/archive/grinblat2017subverting.pdf)).
  - Events leave a record, and the text is built over that record, so a line can name what really happened.
- **Template text's known failure** ([Compton, "oatmeal"](https://arxiv.org/pdf/2305.02131v1.pdf)).
  - A million combinations can all read the same, because every bowl is still oatmeal.
  - The fix is to vary what is said (a different stake, a different fact), not the wording. This is the "a million times more variety" problem.

**What they share:**

1. Every beat reads and writes state.
2. The most specific line wins.
3. Many short, linked exchanges, not one deep tree.
4. People are cast by who they are.
5. Repeats decay.
6. A "no" opens something.

## What AI makers say (research, with sources)

The core: an agent needs the real output in front of it, a pass or fail check it can run, and a standard calibrated on the human. Rules kept in notes drift; checks that fail the build hold.

- **Anthropic, ["Building effective agents"](https://www.anthropic.com/engineering/building-effective-agents):** one pass writes and a second evaluates against written criteria, in a loop. The writer here has no evaluator that reads the assembled text.
- **Anthropic, [long-running agent harnesses](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents):** keep a feature list in JSON where every item starts "failing", and agents may only flip it when the check passes. Agents marked work done after unit checks that missed what a user sees. Testing like a human (playing it) caught much more.
- **Anthropic, [evals for agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents):** use code graders for what's checkable, a model grader calibrated on the human expert for taste, and regression sets built from fixed failures.
- **Claude Code [best practices](https://code.claude.com/docs/en/best-practices):** most failures come from the agent having no way to check its own work. A rule in a notes file is advisory, and a rule with no exceptions belongs in a check that blocks.
- **Hamel Husain on [LLM judges](https://hamel.dev/blog/posts/llm-judge/):** one expert gives pass or fail plus one sentence of why on about 30 assembled samples. That becomes the judge's examples, and you tune the judge until it agrees with him. His "never grade line by line" fits, because these are whole talks and speeches.
- **The classic text-generation pipeline** ([Reiter and Dale](https://ar5iv.arxiv.org/html/cmp-lg/9605002)): one message per sentence gives choppy text, and the "aggregation" step fixes it. That's our planner's missing step.

## Recommendation for Story (Max)

**Scope (his words):** "everything that happens election night and before... winning the election and before." The fix goes in the engine for every kind of scene. It's proven on the road from the first evening through deciding to run, filing, the campaign, election night, the win and the concession.

**The Opus lead, engine first:**

1. **The read loop, made a check.** Build on the sameness gate, the played packet and the pre-grade; nothing new beside them.
   - One command plays 20 drawn lives along the road to office and prints every scene, talk, speech, news story and Journal page in order.
   - Checks fail the build on what he keeps naming:
     - a scene that ends after one reply when it matters;
     - a close or reply shorter than the lines he graded good;
     - a bare yes or no;
     - a sentence that doesn't connect to the one before;
     - a frame repeated across lives.
   - A judge is tuned on his graded lines. Every Story PR shows 10 printed scenes.
2. **Scenes become a web.**
   - Every reply opens a next beat. Decline, a question or "not yet" leads to a counter-offer, a condition, a worry or a story, never just the end.
   - Each beat reads what was said, what the person knows about you and what they want. The most specific line wins.
   - Each scene writes something later scenes read: a promise, a grudge, a condition.
   - The 179 patterns' unlocks, extends and "if no" links finally get read by code. That's #9819's idea, rebuilt as small PRs on main.
   - Length scales with stakes. His Q12: interviews run 8 to 15 exchanges, and other talks scale with how much they matter.
3. **The planner's missing step:** join facts and build each point as a paragraph (his Q4). One change lifts addresses, news, the Journal and loading.

**Revised at 6:40 p.m., after his note on the road to election night.**

**Scope.** In his words: "once you click start game, like everything leading up to that." That covers conversations while filing, the speeches, and the talk between people. "A lot of these don't need new systems. It's just writing and outcomes. Or personalities or memories, etc."

**Five Sonnet writers, one stretch each.** They write whole exchanges into the existing scene kinds, each with an outcome that's remembered, varied by the people's personalities and what they remember of you.

1. **Home and people,** from the first evening: family, neighbors, friends and the everyday talk between people.
2. **The ways in, and filing.** This stretch has many ways in, and the board picks the one this world offers:
   - a friend;
   - a party or two reaching out ("run for us");
   - the clerk suggesting the county party, and registering;
   - "someone put your name in";
   - a mentor only sometimes (his Q9 note).

   Then the filing counter (the clerk first, to unblock Elections) and the many things that happen while filing.

3. **The campaign:** doors, donors, volunteers, endorsements, gatherings, the debate and interviews (8 to 15 exchanges).
4. **Election day and night:** the polling place, the returns, the call, the win and the concession, and that stretch's news and Journal.
5. **Speeches:** the President's, the governor's and the mayor's addresses, and the player's campaign speech, in paragraphs once the lead's planner step lands, plus their news stories.

**Other notes:**

- **The Nov 18 to 23 lines** (95 mentor, 58 election night, 68 floor, 160 laws reaching people) are raw material only. They're the same short shape, so they go through the new beats, never in as-is.
- **The running Story session** lands or closes its open element PRs (#11130, #11131, #11142, #11145), then takes the lead goal or stops.
- **Words land in batches** after the read loop and the pre-grade (his Nov 26 rule).
