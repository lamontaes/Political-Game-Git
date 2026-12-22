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

**In no race does a season's work show up outside the home town.** In Stateline the two worlds end with the same count to the vote. In Idaho's governor race, 35,000 doors and $12,700 left the share outside town where it was, about 3%. In Chattaroy the candidate who worked did worse, though the two worlds also gave them different opponents. Most of the difference elsewhere goes away once the shrinking sample (below) is mended. A gap of four points stays in Fort Ashby, and I have not traced it; nothing the candidate did is recorded there.

## What each cause costs

The candidate's share of the vote outside town, in percent, with the campaign / without it. Each column changes one thing on election day and counts the same people again. The columns after the second start from the mended sample, because without it a race can hang on two people. A district counted as one place shows one place; only the governor's race is counted by county.

| Race                     | As it is   | Sample mended | + town line | + party pull | + both      | + groups divide by appeal | + groups spread by leaning |
| ------------------------ | ---------- | ------------- | ----------- | ------------ | ----------- | ------------------------- | -------------------------- |
| county board, Fort Ashby | 17.4 / 6.6 | 10.2 / 6.3    | 15.6 / 10.2 | 33.8 / 32.3  | 34.4 / 34.4 | 29.7 / 29.3               | 10.2 / 6.7                 |
| county board, Stateline  | 0.0 / 0.0  | 0.0 / 0.0     | 0.0 / 0.0   | 12.0 / 12.0  | 27.5 / 20.7 | 25.4 / 25.4               | 0.0 / 0.0                  |
| county board, Lakeside   | 0.1 / 0.7  | 0.0 / 0.4     | 0.0 / 0.0   | 27.7 / 32.0  | 25.0 / 24.9 | 22.4 / 23.2               | 0.0 / 0.4                  |
| state house, Chattaroy   | 0.0 / 18.5 | 13.8 / 25.1   | 13.9 / 24.8 | 56.9 / 50.1  | 56.9 / 49.2 | 34.8 / 38.3               | 13.7 / 25.1                |
| governor, Sweetwater     | 2.9 / 2.7  | 1.9 / 3.5     | 4.7 / 7.9   | 28.8 / 31.8  | 38.1 / 44.0 | 21.8 / 22.1               | 1.9 / 3.5                  |
| U.S. House, Hoven        | 18.2 / 9.9 | 9.6 / 9.2     | 0.3 / 0.2   | 24.7 / 23.3  | 17.8 / 11.0 | 23.2 / 22.9               | 10.2 / 9.2                 |

- **Town line** (name, scandal and endorsements count only in town). It is real, but copying the town's figure outward is not the fix. In town 99 to 100% of people "know" the candidate with or without a campaign, so the gap between the two worlds hardly moves.
- **Party pull** (no label, no pull). This is the largest cost of the two. The column gives the candidate full pull whether or not anyone has heard of them, so it shows the most this could cost, not what a campaign would earn.
- **Groups voting whole.** Each counted record stands for a group of residents, and in these races the whole group votes for its first choice. Dividing each group by how much it likes each candidate adds 13 to 25 points, but it gives a candidate who does nothing almost as much as one who works (29.7 against 29.3 in Fort Ashby), so it rewards filing. Spreading a group over its own stretch of leanings adds about one point at most. Neither is the answer.
  - The engine already divides groups in most races. With one candidate from each major party, a group in the rest of the district divides over its stretch of leanings (`rightPartOfRecord`). Where every candidate is on the same side, as in a primary or a race with no labels, it divides by appeal. It still goes whole when a third candidate is in the race, when one of two candidates has no major party, or, in a race between parties, in the town's own count.
  - How groups divide is the CTO's question. The owner has not ruled on it.
- **A fourth cause, not in the notes: the sample shrinks.** The rest of the district is counted from the town's residents nobody has met. Knocking on doors turns those into full people, so the harder you work, the fewer are left to stand for everyone else: 33 instead of 211 in Fort Ashby, 2 instead of 20 in Chattaroy. That moves the result by chance, and it moves turnout too.
- **The missing record.** Nothing is written down outside town. A computer-run candidate's evening elsewhere is dropped. The part of an ad or a mailing meant for the rest of the district is never bought.

**The 13 votes.** Seven volunteers and six endorsers make 13, but they were probably not the voters. In Chattaroy 24 named voters chose the candidate and none was a volunteer or an endorser. In Fort Ashby it was 30, and six were. Helpers often can't vote in the race, or stay home. I read the match as chance. I could not replay the original game, so this rests on these races.

**The seeds.** Fort Ashby `ace71f5e5042`, Stateline `05c03e5cfc95`, Chattaroy `33c9c78e8541`, Sweetwater `5ef3973fb8e7`, Hoven `ddde55b5cf72`. Every race votes on November 3, 2026. The places were drawn at random; a draw was passed over when its town had no such race by the end of 2027 with a seat held by a major party.

## The design

**One number for each candidate in each place: the share of its adults who know them.** It is worked out from records when something happens and kept with the campaign. The count reads it. Nobody is scanned daily.

1. **Work is written where it was done.** An evening is worth the same whoever works it. The player's evenings, their volunteers' and a computer-run candidate's are all shared over the race's places by their voters, which is the rule that already decides the town's share. Better still is letting the player choose "here in town" or "across the district" for the same number of doors. That goes in this job if it is small, and the pull request will say if it isn't. The rest of an ad or a mailing is really bought and really paid for there.
2. **News is written where it is read.** When a story, an interview or an ad runs, its outlet's reach is read from what the press desk already works out: a paper in its home county, a station in every county its signal covers, a national outlet everywhere. The share is that outlet's followers who got the item.
3. **Reach adds up without counting anyone twice.** The press desk already works out how likely each adult is to follow each kind of outlet, from their age and their interest in news. The share who heard is read from those people: someone keen on news is likely to follow both the paper and the station, so the two overlap. What is left is an estimate, and it is registered as one: for people of the same age and interest, following one outlet says nothing about following another.
4. **The count reads that share.** Name recognition and scandal count in a place as far as they are known there. An outlet's endorsement counts among its followers. A person's or a group's stays with their own followers, unless a story carries it further.
5. **A candidate without a major party** is weighed by how close their stated platform is to the voter, as far as they are known in that place. Unknown there, they get nothing, as now. The platform is used because a voter can't see a candidate's private leaning. With no platform stated, a voter who knows them has only the rest to go on: the name, any office they hold, endorsements and scandal. Nothing about their views pulls the voter closer or pushes them away, so they win a voter only where neither party's candidate appeals much.
6. **The sample is all the town's adults,** met or not.

It is one rule for every race and every candidate. It uses no fixed bonus, no chance and no real election figure.

**Speed.** The work is one small sum when a campaign acts, and one lookup per candidate and place on election day. I will prove it with `npm run speed:year`.

**Parts.** Item 6 goes first in its own pull request, because it moves every race, primaries too. Then items 1 to 5, once the two columns below are in.

**Two columns still to come.** The table does not yet show the design itself. I am adding it from the same pairs of worlds, with reach worked out from what each one records:

- **(a)** items 1 to 5, with groups still voting whole.
- **(b)** the same, with each group split by who has heard of the candidate. Those who have choose among everyone; those who haven't choose among the rest. That divides a group by a recorded fact.

If (a) opens a clear gap between working and idle, I build (a). If only (b) does, I build (b). If neither does, I stop and say why.

## Turned down

- **Give every place the town's figure, or divide every group by appeal.** Both reward filing, not campaigning.
- **A fixed boost for each door or event.** It is a picked number.
- **Simulate voters in every county.** It breaks the speed rule for no more than this gives.
- **Use the candidate's private leaning.** No voter could know it.

## What this leaves

- A county, state house or House race has one place outside town, so "nowhere else" can only be tested in a statewide race, among counties an outlet does and doesn't reach.
- Inside the town nearly everyone knows any candidate who files. This page does not change that.
