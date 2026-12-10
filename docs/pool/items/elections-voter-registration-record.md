---
id: elections-voter-registration-record
title: "Voters are registered or not, at an address, and a move leaves the old registration behind"
area: elections
kind: feature
priority: 2
size: L
status: merged
standard: 2
claimed-by:
pr: 9323
blocked-on:
source: "coordinator, Nov 14, after the polling-place scene items found no cause behind a problem at the polls"
lead: elections
claimed-at:
after:
model: opus
effort: medium
root: design-story-director
---

**What.** Every adult in town has a registration the engine keeps: on the rolls or not, at which address, since when, and how. A move leaves it at the old address until the person registers again, after a wait that comes from their own sense of duty; a state with automatic registration registers them at the move, and a state with same-day registration lets them register at the polls. On election day a person not on the rolls registers and votes where the state allows it, or is turned away, and the day keeps a record of each. A precinct is assigned to a household and kept until a move on record changes it. Seen: in who is turned away at the polls and who registers there, with the record behind each.

**Cause.** Found in code: `precinctMap` in src/core2/modules/voting.ts read a voter's polling place from the sorted order of the town's households on every call, so it shifted whenever a household came or went, and `electionLawTurnoutCost` in src/core2/law-reach/group-a-voting.ts subtracted flat cost parts for automatic and same-day registration and logged "registers-at-polls" for everyone on the roll; nothing kept who was registered, so nobody could be unregistered, at an old address or at the wrong place.

**Fix.** Registration rows and the monthly review in src/core2/electorate-registration.ts and src/core2/modules/voting.ts; the turnout rule reads them in `decideTurnout` and divides the calibrated propensity by the survey's registered share; the flat automatic and same-day parts leave the town's cost (places counted from afar keep them); the precinct is kept in the household precinct rows. The opening is drawn already in motion: the share who keep off the rolls is the survey's by state and age band (CPS, November 2024), and a person who moved lately is still at the old address by the same wait rule.

**Time box.** 8 hours.

**Rules.** No dice: nobody's registration is rolled; their own duty sets the wait and the survey's share is spread over people from their id as a starting carry is (`no-dice`). One model, two tiers: a counted record reads the same wait rule as a share times its weight (`one-model-two-tiers`). Estimate, never UNKNOWN: the wait and the deadline are tagged estimates until `research-registration-lag-source` finds a source (`estimate-not-unknown`). An effect is a read, not a record: the turnout rule, the polling place and the law's record read the rows (`wire-to-the-world`).

**Done when.** A second session, in a drawn place's played world (place and seed named, any of the 56), finds the town's registered share within a few points of the survey's for its state, a named person who moved lately registered at the old address until the wait ends and then at the new one by record id, an election day whose poll-day record names who registered at the polls or was turned away, and a household's precinct unchanged after another household arrives.

**Waits on.** Nothing.

**Files.** src/core2/electorate-registration.ts, src/core2/modules/voting.ts, src/core2/law-reach/group-a-voting.ts, src/core2/data/campaigns/parameters.json

**Notes.** No player lines in this item: scene-trouble-at-the-polling-place and words-run-poll-problem-lines-are-composed build on the poll-day record. No provisional ballot (an owner-decision for the polling-place scene item).

**Notes (Reader, R40, Dec 5).** Elections' check of this item (E40, #10703 comments 7436283020 and 7436286713), recorded here as Elections' account and not as a second-session `seen`: Elections posted it as "records met, not seen in the game" and the CTO holds `npm run pool -- seen` (row 90), so this item stays merged. Main `1b00239257`, read-only, seed `f9cbf40cf41afdef`. Elections used a scratch test on a played world (`buildBenchWorld`, two levels, the game's start date), not committed and not the running game, and it moved ten adults into homes of their own in each world, so those moves are in each world's election-day record. The place is Carl, Georgia (1313184, seed `f9cbf40cf41afdef:1`), with neither automatic nor same-day registration. (1) Share: the roll reads 67.0 percent registered against the survey's 70.8 for Georgia, 3.8 points under; at Gwinner, North Dakota (same-day registration) 75.4 against 78.6, 3.2 under; at Tustin, California (same-day) 72.7 against 72.9, 0.2 under. Elections' first reading was wrong (its probe fell back to the national figure) and this is the corrected one. (2) A mover: `registration:person_15ec8b0b6f3490cc`, a move on February 6, 2025 that was the world's own, read at the old address on March 21 (`prior:person_15ec8b0b6f3490cc`, the wait running from February 6) and at the new one by April 25 (`household_d813a10a996ca7dd@2025-02-06`, how "form", since March 29); the registration took effect March 29 and the monthly review wrote it later. Elections followed that one person to the end of the wait. At the eight non-automatic places nobody sat at an old address on opening day, so that clause shows only after a move in play. (3) Election day, November 4, 2025: the poll-day record has 19 rows, 18 naming a person, all "not-on-the-list"; two that are not staged moves are `poll-day:2025-11-04:person_31156aa4c17c0822` (moved September 6, 2025, never registered) and `poll-day:2025-11-04:person_3a4d9b63a12191f6` (never registered); Elections did not count how many of the 18 are its ten. At Gwinner 3 and at Tustin 10 registered at the polls on June 2, 2026 (how "at-the-polls"), counts that include the people it moved; nobody was turned away at either. (4) Precinct: the 60 households with a precinct before the staging kept it two days after ten adults left (0 changed) and all ten new households were assigned one; Elections did not compare the 39 households with a precinct on opening day against the end. Limits: no screen or dev view shows a registration, precinct or poll-day row (Elections opened a townsperson's dev card with all 153 record groups expanded and found none; see dev-mode-lists-a-persons-registration-precinct-and-poll-day-rows), so the Done when's route through the screens a player reaches could not be taken and the voting module's tables were read in the played world instead; the existing test pins Sherrodsville, Ohio by seed and was not touched. For the CTO (comment 7436286713, Elections' words): the Done when's first clause, a registered share within a few points of the survey's, predates the November 16 rule that real figures set only a relationship's strength, so whether that clause is met or should be worded away is the CTO's call; Elections reports the other three clauses as met in the records and reports them apart from it. Reader adds, and Elections did not say, that this item's Fix also divides the calibrated propensity by the survey's registered share, which the same rule may touch; Reader did not check it.
