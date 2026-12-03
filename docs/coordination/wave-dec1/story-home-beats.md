# Story Home: beats for the first evening at home (draft, Dec 2)

Written by Story Home (W1) in today's format until the Story lead posts the beat format. Each beat names four things (the lead's brief): what the person says next after a yes, a no or a "not yet"; the reason they give; what they want from the player; and what it leaves for later.

## What plays today (main 3f2fa4df, three drawn places)

The first talk at home is a chain of topics the engine opens one after another: the address point (`address-point`), then where the person stands (`own-view`), then a government story (`government-news`). Each link is one line of theirs, two to four short replies, and one answer of 3 to 8 words. Examples from the drawn places:

- "Same here, Mom." then "Now if Congress sees it that way, we're fine."
- "Couldn't agree more." (the whole reply to a stand)
- "We need it, if you ask me." then "You won't talk me into it."

One place in three had no housemate with anything to say. That is the engine's (the lead's), not a line's.

## The tree, beat by beat

### Beat 1: the point of the address (`address-point`)

They say what the President said and where they stand (for, against, or not sure), with a reason from their own life (work, money, the town) or a plain view.

| The player says                            | They answer next                                                                               | The reason they give                                  | What they want                     | What it leaves                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------- | ------------------------------------------------------- |
| Yes, same side, with a reason of their own | Glad it isn't only them, then the reason from their job or money or town                       | `employer`, `place` (their own pay, rent, jobs)       | That the player say it when asked  | The stand the player took is known to them (`pointKey`) |
| No, other side, with a reason              | "We don't have to agree", the reason they see it their way, then "ask me again after the vote" | the same record, said as theirs                       | To hear it argued, not dropped     | They know the player's side; a later talk can raise it  |
| Not sure                                   | They don't push; "neither of us has to decide tonight"                                         | their own unsure stand                                | Nothing yet                        | Nothing written                                         |
| "What does it mean here?"                  | The state's law or the town's figure, once                                                     | `state`, `town-figure` (only if the record holds one) | That the player see the local cost | The figure is "heard today" and is not said twice       |
| "What would you do instead?"               | Their own plan from their job or money, said plainly                                           | `why-work` or `why-money`                             | A hearing, not agreement           | Their stand is on the record for the next talk          |

Written this pass: reasoned replies for yes, no, not sure, "here" and the new "instead" ask; answers that add a reason and a close that names what comes next ("Ask me again after Congress votes").

### Beat 2: where they stand (`own-view`)

They say their side on the one question they care about most and why. The player may ask why, agree, or disagree. Today the answer is the bare "Couldn't agree more." and the reasons ride the one clause per side, so a reply, an opener and an answer can say the same sentence three times.

To write next: replies that give the player's own reason from a different record (job, town, a law in force) than the opener's, answers that take the player's side up ("You'd say that at the table?") and a "not yet" that lands on a condition ("Ask me again when it reaches {place}").

### Beat 3: a government story (`government-news`)

Their reaction to something a body did, with their stake. The player's four replies (for, against, unsure, uneasy) are one to four words today. To write next: each reply carrying its reason, and an answer that moves the talk on instead of ending on "You won't talk me into it."

## Needs from the Story lead

- **A beat after the answer.** The home talk has no beat inside a topic: it moves on through the topic chain (`carryOn` in `src/director/conversation.ts`) and nothing can be said after a back line, so my closers are statements, never questions. The lead's beats (`story-lead/scene-beats`, `terminalFollow`) cover the scene kinds in `scene-talk.json` (homecoming, new-baby, care-visit, move-in-ask and the other home purposes). My beats for those come next, in the lead's format.
- **The 10-word cap on `conversation.json`** (`maxWords`). A reason needs a clause; the slots carry the long part today. I am not raising it.
- **Most specific wins.** The composer prefers a wording it has not said lately. The old short replies stay eligible, so appending reasoned lines raises their share but cannot make every reply carry a reason.
