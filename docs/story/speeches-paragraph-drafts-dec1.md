# Address points as paragraphs: the drafts (Story Speeches, Dec 2, 2026)

Written by Story Speeches (W5) for the Story lead's paragraph step. The owner's Q4 (Dec 1): an address is 10 to 15 boxes with 2 or 3 points, each point a paragraph, modeled on real inaugurals. This file holds the paragraph drafts, one shape per beat, written to the facts the telling supplies today (`scripts/sameness/inputs/*-six.jsonl`). When the lead posts the step, I move each beat into the moves it reads, as appended pieces. Nothing here is under `data/english`, and nothing here plays.

## What a point is today, and what each beat maps to

Counted on the six recorded worlds (Dec 2): the inaugural prints one point in three of them and two in the other three, each as a context sentence, a stand and sometimes a value line, in separate paragraphs. The five beats of a point and the move that carries each today:

| Beat                    | What it does                                  | Move today                                                                 | Gap                                                                                                                                           |
| ----------------------- | --------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Name it                 | Says what the point is about, from the record | `today`, `anchor`                                                          | `anchor` only has 4 burdens (health, wages, safety net, justice); every other theme has none                                                  |
| Why it matters          | Who it reaches and what it costs them         | `creed`, `stand-reason`, `value`                                           | the reason is the question's own one clause (`belief`), so every speaker with the same stand gives the same reason                            |
| A story from this world | One person or place from the records          | `anchor`, `disaster`, `run`                                                | the local kinds do reach `anchorFacts` (through `tellingOfPlan`), but only 3 of 29 drawn campaign-speech inputs and 0 of 53 mayor's carry one |
| What I'll do            | The stand and the pledge, by law and stance   | `stand`, `pledge`, `stand-reason`                                          | fine for the national kinds, thin for the local ones (fixed in #11155 for the mayor and the stump speech)                                     |
| The turn                | Hands the listener to the next point          | none for a point-to-point turn; `bridge` only joins the story to the theme | needs a move, and a slot for the next point's subject                                                                                         |

The paragraph step needs one new move, `turn`, and one new slot, `next-theme` (the next point's `theme-name`). A point with no next point ends with its pledge, and the close follows.

## Drafts: the point as one paragraph

Each draft reads as one paragraph. Slots are the telling's. A bracketed gate is the facts the piece needs; a bracketed lean is the traits that pull it.

**Inaugural, a point on a law not yet in force, speaker for it** (about, to, belief, today, theme-name, stance-for, law-not-in-force; story from `anchor-*` where it exists)

1. {today} That is the part nobody on this stage can look away from. {belief-sentence} So I'll work to {to}, and I'll start now. [lean: duty-bound, sincere]
2. Think about what that means in one house. {belief-sentence} I won't make a speech of it. I'll {to}. [lean: tender-hearted, comforting]
3. Some people will tell you {theme-name} can wait. It has waited long enough, because {belief}. I mean to {to} before the first year is out. [lean: assertive, ambitious]
4. {today} I don't think that's good enough, and I don't think you do either. If {belief}, then {to} is where we begin. [lean: argumentative, blunt]

**Inaugural, a law in force, speaker for it** (law-name, law-in-force, stance-for, belief)

5. {law-name} is working because {belief}. I'll defend it for all {term-left}, and I'll say why every time it's challenged. [lean: duty-bound, persistent]
6. There are people who would take {law-name} away. They should know where I stand: {belief-sentence} It stays. [lean: assertive, proud]

**Inaugural, a law in force, speaker against it** (law-name, law-in-force, stance-against)

7. I think {law-name} was a mistake, and the reason is plain: {belief}. I'll ask the people who can undo it to do it. [lean: blunt, assertive]
8. For some people {law-name} has worked. For too many it hasn't, because {belief}. I'll work to see it undone, and I'll be honest about what comes next. [lean: fair-minded, analytical]

**Story with an anchor** (anchor-name, anchor-town, one of anchor-uninsured, anchor-sick, anchor-needs-care, anchor-low-pay, anchor-low-income, anchor-crime-victim): the existing `anchor` pieces carry it. It goes before the stand, never after. The draft shape the lead's step should aim at: a person (anchor), what happened to them (the burden fact), the stand (`stand`), the pledge (`pledge`).

9. {anchor-name} of {anchor-town} is one of them. {belief-sentence} That's why I'll {to}. [needs the anchor and the stand; the first sentence is the existing anchor piece, so the draft is the join]

**State of the Union, the same point with the ask to Congress** (about, to, belief, stance-for, law-not-in-force; asks go last in a point, to the level that can act)

10. {today} {belief-sentence} I'm asking Congress to {to}, and I'm asking now, while it's still on their desk. [lean: assertive, work-centered]
11. I know what the other side wants: to {other-side}. I'd ask them to look at who it reaches first. {belief-sentence} Send me a bill that will {to}. [lean: mediating, fair-minded; needs other-side]

**State of the State, a governor on the budget** (condition-budget-*, theme-name, about, to, belief)

12. The budget got tighter this year, and {theme-name} is where people felt it. {belief-sentence} I'm asking the legislature to {to}, and I'll tell you what it costs. [needs condition-budget-worse]
13. We took in more than we spent, and that gives us room. {belief-sentence} I'd put it into {about}, and I'd ask the legislature to {to}. [needs condition-budget-ahead]

**The turn** (needs the new move and the `next-theme` slot)

14. But {theme-name} is only part of it. [leaves {next-theme} unsaid; short]
15. I wish that were the whole list. It isn't, because {next-theme} can't wait either. [lean: sincere, humble]
16. And while we're talking about {theme-name}, I'd be wrong to skip {next-theme}. [lean: fair-minded, calm]
17. {next-theme} is next, and it's no smaller. [lean: blunt, practical]
18. The same people who feel {theme-name} feel {next-theme}. [ties the two by who they reach; lean: sensitive, tender-hearted]

## Things I found that bear on the step

- **The reason is one clause.** `belief` comes from `question-names.json` `reasons`, one per question and side. Two speakers with the same stand say the same why. A beat that differs by what it says needs a second reason per question (a cost, a person, a warning). That is `question-names.json`, which is not mine; I'll post "for Story lead" with the question list when I know which questions the drawn worlds use most.
- **A point that tells a story needs a fact that is not there.** The disaster and the run are national and always the same two stories. The anchor is the only person-level story, and it covers four themes.
- **Frames.** The sameness gate counts a frame as the grammar words of a sentence with the content words blanked (`scripts/sameness/skeleton.ts`). Drafts 1 to 4 differ in what they say and in how the sentence is built; drafts 5 and 6 open the same way ("{law-name} is ...") and will count as one frame, so write one more of a different shape before moving them.
- **A second point reads the first point's theme.** A second-section piece that says `{theme-name}` or `{theme-short}` names the first point's theme over the second point's question (seen Dec 2: "Most of us already know the facts on what work pays. The legal door to this country is open wider than it was."). Say `{today}`, `{about}` or `{belief}` there, never the theme.
- **Slot budgets.** `theme-short` and `term-left` are allowed once per address; draft 5 uses `term-left`, so no other piece in that address may.
- **Not used on purpose.** "Hold me to it", a belief followed by an ask to Congress ("Because I am convinced..."), "Call your member of Congress", paycheck-against-prices, and any figure. These are on `speech-writer`'s list of shapes he rejected.
