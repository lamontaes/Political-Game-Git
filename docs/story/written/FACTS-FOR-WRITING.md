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

## 2 to 4. Unfinished

**Paused December 22, 2026.** These are notes, not checked findings.

**The campaign, step by step.** Pulaski, Iowa (1965055), seed `157a1d2ebb6d2ec801901704d4f90d34ed144f1c44d6c0ed70c387b4bce3bdd3`, mayor's race on November 4, 2025. Played from January 20 to August 5 so far.

- Announcing: no scene. The race page records it.
- Doors, filing at the counter, an offer to manage the campaign, an interview invitation and word from a rival's campaign: a scene plays (`door-first`, `door-petition`, `candidate-filed`, `volunteer-offered`, `interview-invited`, `rival-word`).
- Donor calls, asking for volunteers, a campaign event and a forum: a result on a screen so far. No scene played.
- Not reached yet: a debate, a rally speech, election day, election night and the days after.

**The four things.**

- Nobody comes to a mayor before a vote: looks true. The asks before a vote go only to members of the body. The executive's visit comes after the bill has passed.
- A promise to veto isn't remembered: looks true, with one exception. The word a candidate gives to win a running mate is settled by a later signature or veto.
- No way to put a vote off: looks true. No motion or button for it was found.
- No way to add a piece to a bill: true for the player only. The player can raise or lower an amount in a section. The game does add a section when a member trades a vote for it. The player can say "Carry my amendment", and nothing found so far acts on it.

**One moment, ten people.** No script does this. A throwaway count of ten drawn players was under way and isn't finished.
