# Facts for writing

What the game's records hold, checked by running the game. Nothing here is a line for the game. Each part says which copy of main it ran on.

## 1. What a President did in the term before

Ran on main `128f656b2e`, December 22, 2026.

**The short answer: nothing a speech should claim.** A second-term President has a first term in the records, with dates and an election result. The game kept nothing she decided in it.

### President Amy O'Brien

World `2289ebc81003c3e8`, Fairdealing, Missouri (2923248). Republican, from Alabama. First term January 20, 2021 to January 20, 2025.

**Everything on record that she did in that term:**

| Record | Date | In plain words | Date recorded or estimated |
| --- | --- | --- | --- |
| Law history, `medicaid-match`, `signedBy` her | January 7, 2024 | The federal government pays 64.65% of Medicaid in Missouri, from October 1, 2024 | Estimated |
| Law history, `snap-maximum`, `signedBy` her | January 21, 2024 | The most one person can get in food stamps in Missouri is $303 a month, from October 1, 2024 | Estimated |
| Office act, `town-hall`, "before-start" | August 4, 2024 | She held a town hall. No place, subject or crowd is kept | Estimated |
| Two campaign promises | September 21, 2024 | She is against a price on carbon, and against a limit on pumping groundwater | Estimated |
| Election result, and one news story about it | November 5, 2024 | She won again, with 52.2% (48.5% in 2020) | Recorded |
| Office act, `office-hours`, "before-start" | November 22, 2024 | She held office hours | Estimated |

**Don't write the two laws as things she passed.** Both numbers are worked out from a formula on the game's first day: one from the state's pay, one from food prices. No bill set either one. The game then fills in a vote, a sponsor and a signature so that the law has a history. Every second-term President signs the same two, and only for the player's own state.

**Orders, appointments and vetoes from that term: none.** Her first order and her 15 Cabinet choices are all dated January 20, 2025, the day of the speech. The order ends the limit on carbon from power plants, and takes effect January 21. There is no veto of any date.

**What Congress did while she was President** is on record, but the game keeps no signature, veto or word from her on any of it. The dates are estimated. A bill that passed one chamber isn't a law.

| Subject | Senate | House |
| --- | --- | --- |
| Statehood for D.C. | Passed 52-48, October 11, 2022 | Passed 226-209, December 25, 2022 |
| Letting in more immigrants | Passed 62-38, December 9, 2021 | Passed 231-204, May 26, 2023 |
| Against shorter minimum sentences | Passed 68-32, September 27, 2021 | Passed 259-176, January 21, 2024 |
| Against a work rule for Medicaid | Passed 83-17, April 26, 2023 | Passed 358-77, August 3, 2023 |
| Against higher tariffs | Passed 52-48, April 12, 2024 | Passed 224-211, April 12, 2023 |
| A higher federal minimum wage | Passed 54-46, April 17, 2023 | No vote in her term |
| Against legal cannabis sales | Passed 51-49, July 3, 2022 | Failed 209-226, August 17, 2024 |
| Against forgiving student loans | Failed 48-52, June 17, 2022 | No vote in her term |
| No stock trading by members of Congress | Failed 50-50, August 3, 2022 | Failed 211-224, April 10, 2023 |
| Spending cuts in return for a higher debt limit | No vote in her term | Failed 209-226, November 28, 2023 |

Five subjects passed both chambers and still left no law and no signature. A speech that says "we made D.C. a state" would be false: the game holds no such law.

### Two more second-term Presidents

| | David Hall, Democratic | Monica Lane, Democratic |
| --- | --- | --- |
| World | `a61874fcb9f40774`, Mermentau, Louisiana (2249870) | `49e8494fa66d32a9`, Narciso Pena, Texas (4850322) |
| Laws "signed" | The same two: food stamps at $302 (March 31, 2024), Medicaid at 67.86% (August 24, 2024) | The same two: food stamps at $307 (April 2, 2024), Medicaid at 59.1% (July 2, 2024) |
| Orders, appointments, vetoes in the first term | None | None |
| Other acts | A town hall (August 13, 2024), office hours (November 24, 2024) | A town hall (August 5, 2024), office hours (November 22, 2024) |
| Promises in September 2024 | A graduated income tax; voting rights after a sentence | On stock trading by members of Congress; on police use of face recognition |

All of those dates are estimated.

### A first-term President

World `a4d025df501c8bab`, Upton, Wyoming (5679125). President Deborah Hardy, Democratic, from Virginia, sworn in January 20, 2025.

- **From the office before, the game has its title and nothing else:** Governor of Virginia. There is no start date, no end date, no law, no vote, no order and no act.
- **The title isn't always there.** The game draws the kind of office for each President, and some have none.
- **A second-term President carries it too.** O'Brien's says Governor of Alabama, dated December 20, 2024, when she was already President. Treat it as "was once Governor".
- **Also kept:** two promises from September 2024, her election result (45.7%), her schooling, homes, moves, a marriage or partner that ended, and a hospital stay. These are private life, not a record in office.

### What a speech can use today

- The dates of the first term, and both election results.
- The two promises she ran on.
- What she does on the day: the order and the 15 Cabinet choices, with the date the Senate votes on each.
- Her approval that month (52% for O'Brien).
- The law as it stands, and what happened to the country lately. The game's own inaugural already draws on both.

### What the game would need first

For her to say "we did this, and we did this", the four years need things she did in them. The Congress votes above are the nearest thing. If a bill that passed both chambers went to the President who held office then, the game would have a signature or a veto to name. That is a change to `src/core2/past-laws.ts`, and I haven't made it.

## 2. A campaign, step by step

Played on main at `7475071617` in one drawn town: Pulaski, Iowa (1965055), seed `157a1d2ebb6d2ec801901704d4f90d34ed144f1c44d6c0ed70c387b4bce3bdd3`. The player is Melanie Pollard, running for mayor in the November 4, 2025 election. The run goes from January 20 to November 25. She lost to Willie Stephenson. One town shows what plays, not how often. Another race can differ.

"Scene" means people talk and the player answers. "Screen" means the player picks from a page and reads a result.

| Step | What happens | Scene kind | What the person knows, from the record |
| --- | --- | --- | --- |
| Announcing | Screen only | none | Nobody says anything about it at the time. |
| Taking a position | Screen only | none | Later doors, interviews and the debate read it. |
| Doors, first visit | Scene | `door-first` | The office, the vote date, the main rival, one question they care about and their side of it, and the player's position and whether the two agree. |
| Doors, for a signature | Scene | `door-petition` | The same, plus the petition's due date and whether they sign. |
| Doors, a return visit | Scene | `door-again` | The same as the first visit, plus that the player has knocked before. |
| Filing | Scene at the counter | `candidate-filed` | The clerk knows the office, the names needed (10 here), the due date, the vote date, and whether this is a first filing. |
| Signatures | Scenes at the door, then a count on the race page | `door-petition` | As above. |
| Donors | Screen only, for calls and for meetings | none | The result gives each person's reason, such as not knowing the player well enough or having no money to spare. Nobody says it. |
| Volunteers, when one offers | Scene | `volunteer-offered` | How they know the player (kin or a friend), the office, and the job they want (campaign manager here). |
| Volunteers and endorsements, when the player asks | Screen only | none | A reason per person, as with donors. |
| Interview, when the outlet asks | Scene, then a sitting with questions | `interview-invited`, then `interview-accepted` | The reporter's name, the outlet, the office. In the sitting, the questions and the rival's positions on them. |
| Interview, when the player asks | Screen only | none | The outlet said no here: not newsworthy enough. |
| Word of a rival | Scene | `rival-word` | Which rival, how the message came, the question it was about, the player's own position, and which way it moved the person who tells it. |
| Debate | Scene, then a sitting with questions | `debate-invited`, then `debate-accepted` | The outlet and the office. In the sitting, the rival's positions. The invitation's record holds how many candidates are asked (4 here), but the caller isn't given it to say. |
| Campaign event and forum | Screen only | none | A result with who came around and who didn't. |
| Rally speech | Screen: the player builds it line by line | none | The result counts who heard it, who warmed and who cooled, each with a cause. No one in the crowd speaks. |
| Election Day | Screen | none | The poll worker's name, the ballot, and the manager saying there's time for a few more doors. One person asks who has the player's vote. |
| Election night | Screen: the count comes in | none | The totals, a step at a time. |
| The day after | Scene | `election-result` | The winner, the margin (about 90 votes), the winner's share (80 percent), turnout (30 percent), no recount, and that the player's own paid poll had it closer. |
| Later days, to November 25 | No scene about the race | none | The results page stays. |

Three more things a writer should know:

- The party's chair phones about its meetings through the year (`party-meeting-invited`). They know the date and that the player isn't a member. They don't mention the race.
- Interviews and the debate use the talk engine, not the scene engine. Their questions are policy questions, one after another.
- A family scene after a loss (`family-loss`) exists. It didn't play in this run.

## 3. Four things confirmed on main

Read in the code. The first two were also played with a mayor in Silver Firs, Washington (seed `8dd4b8e4c0f54b2f`) and Ocoee, Tennessee (seed `81f5544edeaadcad`).

1. **Nobody comes to a mayor before a vote: true.** The scenes before a vote go only to members of the body that votes. The first person to see a mayor about a bill comes once it has passed and is on the desk.
2. **A promise to veto isn't remembered: true, with one exception.** Saying it in a speech leaves no record that anything reads later. The exception is a candidate who gives their word on a question to win a running mate. A later vote, signature or veto on that question keeps it or breaks it. Signing or vetoing during the desk visit is the act itself, not a promise.
3. **There's no way to put a vote off: true.** No motion, button or record does it. The vote's date comes from the calendar and the notice the law requires.
4. **There's no way to add a piece to a bill: true for the player, not for the game.** The player can only raise or lower an amount already in a bill. A member can get a section added by trading a vote for it (`section-bargain`). The player can ask for the same, "Carry my amendment onto {bill}", but the reply changes nothing in the bill.

## 4. One moment, ten people

**No script does this.** The closest is `scripts/words/scene-samples.ts`, which prints scenes from one drawn world for each run. The walks beside it follow one kind of ask through one world. The checks in `scripts/sameness/` compare speeches and Journal text, not one scene.

What's missing is one runner that draws ten players, puts each in the same scene, prints the words side by side and counts the repeats. Everything it needs exists: worlds can be drawn, and dev mode can bring on a scene.

A throwaway count did it once, for ten players in Maloata, American Samoa; Hagåtña, Guam; Rancho Viejo, Texas; Gas City, Indiana; Golden, Colorado; Big Lagoon, California; Pontotoc, Oklahoma; Mead, Nebraska; Washington, D.C.; and Sacred Heart University, Connecticut. A town's own name doesn't count as a difference. The last line before the player answers carries the ask, so it is counted by itself.

| Moment | Played | Different openings | Different last lines | Different sets of replies |
| --- | --- | --- | --- | --- |
| Asked for an endorsement | 10 of 10 | 1 | 1 | 4 |
| Asked to run by the party | 10 of 10 | 9 | 3 | 10 |
| A breakup | 10 of 10 | 9 | 3 | 10 |
| After a rescue | 10 of 10 | 10 | 4 | 10 |
| Asked for a vote on a bill | 9 of 10 | 9 | 9 | 9 |

- **The endorsement ask is the worst.** All ten heard the same words: "We don't know each other well. Your word carries here. I'm asking for it."
- The vote ask looks better than it is, because each one names a different bill. Eight of the nine open with "I'm down to one name on {bill}. It's yours." Without the bill's name, there are four versions.
- The party's ask gave six of the ten the same last line.
- The party's welcome and an apology couldn't be counted. The welcome never opened into a talk, and none of these worlds held a cause for an apology.
