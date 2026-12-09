---
id: history-past-elections-from-the-century
title: "Past election results come from the century's own elections, and the real 2024 tables are deleted"
area: elections
kind: feature
priority: 1
size: L
status: in-pr
standard: 2
claimed-by: claude/project-thread-3rl6y0
pr: "#11613"
after:
blocked-on:
lead: elections
model: opus
effort: high
root: rc1-world-outside-town
source: owner, Dec 9, 2026 (job 1 of 4): "the game still reads the real 2024 county presidential votes ... the 2024 House delegate results ... the 2024 state legislative results and the 2024 election calibration set. Make all of it come from the century's own elections and delete the real tables."
checked:
---

**What.** Counties, House districts, state legislative districts and past races were sized and leaned from real 2024 tables (the county presidential votes, the House and delegate results, the state legislative district results, the territories' ballot counts and the 2024 calibration set). The politics change note said they were no longer read.
Seen: Politics, past elections in dev mode, where a county race's ballots and a district's lean come from those tables.

**Cause.** Found in code: on main 07ac3b12, `src/core2/electorate-places.ts` `makePlace`, `publishedStatePlaces`, `readHousePlace` and `worldSeatParty` read the tables; `src/core2/past-elections.ts` `electorateBallots` read them for past races' ballots; `src/core2/offices-state.ts` read the calibration set for the governor's party.

**Fix.** A county holds the adult citizens of the world's own towns under it and leans apart from its state by one seeded opening shift, moved so the state stands where the century's last count left it. A district holds its state's eligible voters over its seats (the century's own district sizes where the century runs it). Votes are eligible times the state's turnout in the century's last count. Past races take their ballots from those voters. The tables and their readers are deleted.

**Time box.** 6 hours for one session. When it runs out, push what passes, set the item's state honestly with a one-line note, and stop.

**Rules.** No real figures (owner, Dec 7); no dice; one rule for all 56 places; replace, never layer.

**Done when.** A second session starts a new game at a drawn place, writes down the place and seed, turns dev mode on and sees the county's past races carry ballots from the world's own voters, and `rg` finds none of the deleted tables read in src/.

**Waits on.** Nothing. Overlaps the party data work (#11612) in the governor's party and the seat-party path; whichever merges second takes the other's version there.

**Files.** src/core2/electorate-places.ts, src/core2/electorate-century.ts, src/core2/past-elections.ts, src/core2/offices-past-results.ts, src/core2/modules/voting.ts, src/core2/modules/offices.ts, src/core2/offices-state.ts, src/core2/modules/parties.ts, src/core2/data/history/century.json, src/core2/data/stopgaps/hist.json

**Notes.** Filed by the session that built it, Dec 9, 2026.
