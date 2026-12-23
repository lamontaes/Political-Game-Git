# Campaigning counts wherever you are on the ballot

Dec 21, 2026. For the CTO to read before the build. No game code changes with this page.

## What was measured

Each race was run twice from the same seed. In one world the candidate worked every day for the last 200 days: doors, events, interviews, forums, volunteers, endorsements, mail and ads. In the other they filed and did nothing. The candidate has no party label. Both were given their place on the ballot, so a short petition did not change the test.

A candidate who does nothing still has a few volunteers who knock on doors, because the world sends them.

| Race                                    | Candidate | Doors  | Town votes  | Votes in the rest of the district | Places with a vote |
| --------------------------------------- | --------- | ------ | ----------- | --------------------------------- | ------------------ |
| county board, Fort Ashby, West Virginia | campaign  | 8,450  | 32 of 163   | 701 of 4,022 (17.4%)              | 1 of 1             |
| county board, Fort Ashby, West Virginia | idle      | 2,468  | 27 of 175   | 389 of 5,923 (6.6%)               | 1 of 1             |
| county board, Stateline, Nevada         | campaign  | 5,292  | 1 of 19     | 0 of 9,228 (0.0%)                 | 0 of 1             |
| county board, Stateline, Nevada         | idle      | 1,803  | 1 of 19     | 0 of 9,228 (0.0%)                 | 0 of 1             |
| county board, Lakeside, Florida         | campaign  | 9,825  | 30 of 16650 | 37 of 35,551 (0.1%)               | 1 of 1             |
| county board, Lakeside, Florida         | idle      | 3,359  | 3 of 16486  | 253 of 35,013 (0.7%)              | 1 of 1             |
| state house, Chattaroy, West Virginia   | campaign  | 7,444  | 24 of 35    | 0 of 4,805 (0.0%)                 | 0 of 1             |
| state house, Chattaroy, West Virginia   | idle      | 2,402  | 23 of 37    | 822 of 4,443 (18.5%)              | 1 of 1             |
| governor, Sweetwater, Idaho             | campaign  | 35,343 | 210 of 674  | 7,830 of 268,060 (2.9%)           | 44 of 44           |
| governor, Sweetwater, Idaho             | idle      | 10,300 | 282 of 674  | 8,266 of 307,968 (2.7%)           | 44 of 44           |
| U.S. House, Hoven, South Dakota         | campaign  | 15,525 | 4 of 58     | 36,142 of 199,016 (18.2%)         | 1 of 1             |
| U.S. House, Hoven, South Dakota         | idle      | 5,930  | 1 of 52     | 17,341 of 175,578 (9.9%)          | 1 of 1             |

**In no race does a season's work show up outside the home town.** In Stateline the two worlds end with the same count to the vote. In Idaho's governor race, 35,000 doors and $12,700 left the share outside town where it was, about 3%. In Chattaroy the candidate who worked did worse, though the two worlds also gave them different opponents. Most of the difference elsewhere goes away once the shrinking sample (below) is mended. The gap of four points that a first mend left in Fort Ashby is gone in the final one: 6.6% with a campaign, 6.8% without.

## What each cause costs

The candidate's share of the vote outside town, in percent, with the campaign / without it. Each column changes one thing on election day and counts the same people again. The columns after the second start from a first mend of the sample (everyone in town stands in, met or not), because without it a race can hang on two people. The finished mend is in "The design, measured" below. A district counted as one place shows one place; only the governor's race is counted by county.

| Race                     | As it is   | First mend  | + town line | + party pull | + both      | + groups divide by appeal | + groups spread by leaning |
| ------------------------ | ---------- | ----------- | ----------- | ------------ | ----------- | ------------------------- | -------------------------- |
| county board, Fort Ashby | 17.4 / 6.6 | 10.2 / 6.3  | 15.6 / 10.2 | 33.8 / 32.3  | 34.4 / 34.4 | 29.7 / 29.3               | 10.2 / 6.7                 |
| county board, Stateline  | 0.0 / 0.0  | 0.0 / 0.0   | 0.0 / 0.0   | 12.0 / 12.0  | 27.5 / 20.7 | 25.4 / 25.4               | 0.0 / 0.0                  |
| county board, Lakeside   | 0.1 / 0.7  | 0.0 / 0.4   | 0.0 / 0.0   | 27.7 / 32.0  | 25.0 / 24.9 | 22.4 / 23.2               | 0.0 / 0.4                  |
| state house, Chattaroy   | 0.0 / 18.5 | 13.8 / 25.1 | 13.9 / 24.8 | 56.9 / 50.1  | 56.9 / 49.2 | 34.8 / 38.3               | 13.7 / 25.1                |
| governor, Sweetwater     | 2.9 / 2.7  | 1.9 / 3.5   | 4.7 / 7.9   | 28.8 / 31.8  | 38.1 / 44.0 | 21.8 / 22.1               | 1.9 / 3.5                  |
| U.S. House, Hoven        | 18.2 / 9.9 | 9.6 / 9.2   | 0.3 / 0.2   | 24.7 / 23.3  | 17.8 / 11.0 | 23.2 / 22.9               | 10.2 / 9.2                 |

- **Town line** (name, scandal and endorsements count only in town). It is real, but copying the town's figure outward is not the fix. In town 99 to 100% of people "know" the candidate with or without a campaign, so the gap between the two worlds hardly moves.
- **Party pull** (no label, no pull). This is the largest cost of the two. The column gives the candidate full pull whether or not anyone has heard of them, so it shows the most this could cost, not what a campaign would earn.
- **Groups voting whole.** Each counted record stands for a group of residents, and in these races the whole group votes for its first choice. Dividing each group by how much it likes each candidate adds 13 to 25 points, but it gives a candidate who does nothing almost as much as one who works (29.7 against 29.3 in Fort Ashby), so it rewards filing. Spreading a group over its own stretch of leanings adds about one point at most. Neither is the answer.
  - The engine already divides groups in most races. With one candidate from each major party, a group in the rest of the district divides over its stretch of leanings (`rightPartOfRecord`). Where every candidate is on the same side, as in a primary or a race with no labels, it divides by appeal. It still goes whole when a third candidate is in the race, when one of two candidates has no major party, or, in a race between parties, in the town's own count.
  - How groups divide is the CTO's question. The owner has not ruled on it.
- **A fourth cause, not in the notes: the sample shrinks.** The rest of the district is counted from the town's residents nobody has met. Knocking on doors turns those into full people, so the harder you work, the fewer are left to stand for everyone else: 33 instead of 211 in Fort Ashby, 2 instead of 20 in Chattaroy. That moves the result by chance, and it moves turnout too.
- **The missing record.** Nothing is written down outside town. A computer-run candidate's town hall or interview held elsewhere is dropped, and every door anyone knocks on is in the town, whoever is running. The part of an ad or a mailing meant for the rest of the district is never bought.

**The 13 votes.** Seven volunteers and six endorsers make 13, but they were probably not the voters. In Chattaroy 24 named voters chose the candidate and none was a volunteer or an endorser. In Fort Ashby it was 30, and six were. Helpers often can't vote in the race, or stay home. I read the match as chance. I could not replay the original game, so this rests on these races.

**The seeds.** Fort Ashby `ace71f5e5042`, Stateline `05c03e5cfc95`, Chattaroy `33c9c78e8541`, Lakeside `79a7968aa17e`, Waterview `582e81de61ef`, Sweetwater `5ef3973fb8e7`, Hoven `ddde55b5cf72`. Every race votes on November 3, 2026. The places were drawn at random; a draw was passed over when its town had no such race by the end of 2027 with a seat held by a major party.

## The design

**One number for each candidate in each place: the share of its adults who know them.** It is worked out from records when something happens and kept with the campaign. The count reads it. Nobody is scanned daily.

1. **Work is written where it was done.** An evening is worth the same whoever works it. The player's evenings, their volunteers' and a computer-run candidate's are all shared over the race's places by their voters. Today that rule covers only a computer candidate's town halls and interviews, and the player's events count in town alone; doors are knocked in town by everyone. Better still is letting the player choose "here in town" or "across the district" for the same number of doors. That goes in this job if it is small, and the pull request will say if it isn't. The rest of an ad or a mailing is really bought and really paid for there.
2. **News is written where it is read.** When a story, an interview or an ad runs, its outlet's reach is read from what the press desk already works out: a paper in its home county, a station in every county its signal covers, a national outlet everywhere. The share is that outlet's followers who got the item.
3. **Reach adds up without counting anyone twice.** The press desk already works out how likely each adult is to follow each kind of outlet, from their age and their interest in news. The share who heard is read from those people: someone keen on news is likely to follow both the paper and the station, so the two overlap. What is left is an estimate, and it is registered as one: for people of the same age and interest, following one outlet says nothing about following another.
4. **The count reads that share.** Name recognition and scandal count in a place as far as they are known there. An outlet's endorsement counts among its followers. A person's or a group's stays with their own followers, unless a story carries it further.
5. **A candidate without a major party** is weighed by how close their stated platform is to the voter, as far as they are known in that place. Unknown there, they get nothing, as now. The platform is used because a voter can't see a candidate's private leaning. The table below shows why "known" has to mean here that the voter has heard the platform, not just the name. With no platform stated, a voter who knows them has only the rest to go on: the name, any office they hold, endorsements and scandal. Nothing about their views pulls the voter closer or pushes them away, so they win a voter only where neither party's candidate appeals much.
6. **The sample is all the town's adults,** met or not.

It is one rule for every race and every candidate. It uses no fixed bonus, no chance and no real election figure.

**Speed.** The work is one small sum when a campaign acts, and one lookup per candidate and place on election day. I will prove it with `npm run speed:year`.

**Parts.** Item 6 goes first in its own pull request, because it moves every race, primaries too. Then items 1 to 5, as the CTO chose below.

## The design, measured

The same seeds, played again on the finished mend, with each candidate's reach worked out from what that world recorded. A seventh race, a state house seat from Waterview, Maryland, is added. Each figure is the share of the vote outside the town, campaign / idle. Compare across a row, not with the tables above: the mend also changes who is given a town post on the first day, so these are new playthroughs.

| Race                     | As it is, sample mended | (a) items 1 to 5, groups whole | (b) groups split by who has heard | (a) with the platform heard | (b) with the platform heard |
| ------------------------ | ----------------------- | ------------------------------ | --------------------------------- | --------------------------- | --------------------------- |
| county board, Fort Ashby | 6.6 / 6.8               | 25.4 / 21.5                    | 21.8 / 21.0                       | 15.2 / 7.1                  | 15.0 / 7.4                  |
| county board, Stateline  | 72.4 / 72.4             | 94.5 / 87.3                    | 61.0 / 59.4                       | 84.5 / 72.1                 | 56.3 / 46.2                 |
| county board, Lakeside   | 0.0 / 0.0               | 10.3 / 0.0                     | 18.7 / 0.2                        | 2.7 / 0.0                   | 9.7 / 0.2                   |
| state house, Chattaroy   | 15.3 / 15.8             | 47.5 / 45.0                    | 37.7 / 34.4                       | 34.0 / 16.3                 | 29.4 / 14.1                 |
| state house, Waterview   | 3.7 / 5.0               | 27.7 / 0.0                     | 29.7 / 2.1                        | 22.6 / 0.0                  | 24.8 / 1.2                  |
| governor, Sweetwater     | 2.6 / 1.8               | 14.5 / 9.4                     | 12.1 / 3.8                        | 23.4 / 0.0                  | 12.5 / 0.9                  |
| U.S. House, Hoven        | 16.5 / 12.5             | 23.5 / 21.4                    | 16.2 / 16.7                       | 42.3 / 0.0                  | 21.3 / 7.3                  |

In Stateline the opponents are different people now. A Democrat alone faces the candidate, where a Republican incumbent and a Democrat did before, and that is why the candidate has 72% of a county that leans right.

**Neither (a) nor (b) as written opens a clear gap everywhere.** In Fort Ashby, Chattaroy and Hoven, staying home earns nearly as much as working.

**The cause is one phrase in item 5, not how groups divide.** Item 5 gives a candidate the pull of their platform with everyone who knows them. But the news prints a filing and a primary result, so in most races an idle candidate's _name_ gets around about as well as a working one's. Their _platform_ does not:

| Outside the town, campaign / idle | Know the name | Have heard the platform |
| --------------------------------- | ------------- | ----------------------- |
| Fort Ashby                        | 58% / 54%     | 32% / 4%                |
| Stateline                         | 62% / 61%     | 38% / 1%                |
| Lakeside                          | 58% / 1%      | 29% / 1%                |
| Chattaroy                         | 71% / 63%     | 48% / 6%                |
| Waterview                         | 68% / 5%      | 55% / 2%                |
| Sweetwater                        | 24% / 8%      | 22% / 0%                |
| Hoven                             | 39% / 39%     | 37% / 0%                |

The last two columns give the platform's pull only among people who have heard it: at a door, at an event, in an interview or in a story about something the candidate stands for. The name still counts for what a name is worth. People you have met already work this way: the game keeps "has heard of them" and "knows their platform" apart. With that change the gap opens in all seven races.

**The CTO's choice, Dec 21: build items 1 to 5 with the platform heard, and leave groups as they are.** That is column (a) with the platform heard. It is the base of both columns, so nothing built is lost.

**Still open, and the CTO's to decide: whether a group splits by who has heard.** Whole groups make results jump: a candidate can go from 0% to 42%, as in Hoven. Split groups are smoother. Both open the gap, so the gap can't settle it. Two answers go on this page before item 5 is built:

1. Whether a Democrat or Republican who works does better outside town than one who only files. Every candidate above has no major party.
2. Every candidate's share and the winner in all seven races, under each rule, and whether shares that large are believable for that much work.

"Idle" is not nothing. The world still gives an idle candidate a few volunteers, who knocked on 1,705 to 10,345 doors.

**The town's own votes**, campaign / idle, by the same rule in the town's own count:

| Race       | As it is                   | (a)       | (b)        | (a) with the platform heard | (b) with the platform heard |
| ---------- | -------------------------- | --------- | ---------- | --------------------------- | --------------------------- |
| Fort Ashby | 35 of 172 / 33 of 182      | 35 / 35   | 35 / 36    | 35 / 32                     | 35 / 31                     |
| Stateline  | 12 of 18 / 13 of 18        | 12 / 13   | 12 / 13    | 12 / 13                     | 12 / 13                     |
| Lakeside   | 33 of 15,719 / 2 of 15,587 | 2,372 / 0 | 3,385 / 36 | 693 / 0                     | 1,776 / 36                  |
| Chattaroy  | 29 of 43 / 29 of 41        | 31 / 31   | 30 / 29    | 31 / 29                     | 30 / 28                     |
| Waterview  | 44 of 198 / 42 of 147      | 46 / 41   | 46 / 42    | 46 / 41                     | 45 / 41                     |
| Sweetwater | 204 of 663 / 275 of 651    | 242 / 302 | 254 / 347  | 258 / 243                   | 258 / 251                   |
| Hoven      | 1 of 56 / 1 of 52          | 2 / 2     | 2 / 3      | 2 / 2                       | 2 / 1                       |

Using one rule in both places is not hard: the town's counted residents and the rest of the district go through the same code. In small towns it changes little, because a season of doors turns most residents into people with a full record, who vote on what they know themselves.

**Lakeside's doors.** This is the new playthrough: 12,614 doors and 33 of 15,719 votes, where the first table's had 9,825 doors and 30 of 16,650. 4,486 opened, in a town of 49,000 adults, 15,700 of whom voted. I can't say how many of the openers were among those voters. 58 people said yes, or 1 opened door in 77. Of those, 55 are residents the town only counts, and all 55 are counted for the candidate: 30 votes, once some stay home. One of the other three voted for them, one stayed home and one was off the rolls by election day. So the yeses do count. Few people said them: a resident says yes only to the candidate they would put first, and one with no major party gets no pull from their views to set against two who do. It is the same missing pull as outside, and the town's figure moves when item 5 goes in.

**Mail.**

|                               | The player                                                                                                                                                         | A computer candidate                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Today, in a race beyond town  | Only the town's share of the amount is spent. The rest stays in the account, and the result shows only how many people it reached. (Read in the code, not played.) | The same code and the same share. What isn't spent stays in the account. |
| What it does outside the town | Nothing. No other mechanic reaches those homes instead.                                                                                                            | Nothing.                                                                 |
| After items 1 to 5            | The whole amount is spent. Homes in town and outside each get their share by voters.                                                                               | The same, at the same price a home.                                      |

A dollar of mail is worth the same to both today, and must stay so. Mail carries the platform, so outside it counts as having heard it. When it is built, the player spends what they set, and the result says how many homes the mail went to in town and outside. `campaign-mail.test.ts` expects today's rule and changes with it. The columns above count the player's mail only as today's code buys it, and no rival's, so they show mail at less than it will be worth.

## Turned down

- **Give every place the town's figure, or divide every group by appeal.** Both reward filing, not campaigning.
- **A fixed boost for each door or event.** It is a picked number.
- **Simulate voters in every county.** It breaks the speed rule for no more than this gives.
- **Use the candidate's private leaning.** No voter could know it.

## What this leaves

- A county, state house or House race has one place outside town, so "nowhere else" can only be tested in a statewide race, among counties an outlet does and doesn't reach.
- Inside the town nearly everyone knows any candidate who files. This page does not change that.
