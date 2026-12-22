---
id: world-town-century-gross-moves
title: "A town's century counts people arriving and leaving each year, not only the net, so people born in other states settle in towns that lose people too"
area: world
kind: feature
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
model: opus
effort: medium
root: none
source: Duet, Dec 11, from #11693 (where a resident was born, from the world's own century)
lead: lives
claimed-at:
checked:
---

**What.** In this world only about 5% of people were born in another state (seed `probe-1`: Wisconsin 4.8%, Nevada 5.7%, West Virginia 4.2%), because a town gains newcomers only in years its count goes up. Real towns trade people with other states every year even when their count holds. With arrivals and departures counted, a town that loses people still takes in some from other states and loses some of its own. Seen: the residents list's birthplace, where a resident was born in another state.

**Cause.** Found in code: `runTown` in src/core2/town-century.ts moves each town by one net figure a year (`netMoves`), and #11693 adds people born in another state only from `Math.max(0, netMoves) * interstateShare`. Nothing in the century records the people who arrive and leave in the same year, so a town losing people never gains anyone from across a state line.

**Fix.** Split each year's move into arrivals and departures from the town's own pull and its neighbors' (the same engine that makes `netMoves`), with the net unchanged, so every existing count stays as it is. Add the arrivals who cross a state line to `bornOtherState` and take departures from every group in proportion. Prove that the net and every town's count are unchanged at two drawn places.

**Time box.** 6 hours for one Opus session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** Everything comes from the simulation: no share fitted to a survey; real data only sets how strongly pull moves people. Speed: a country's year stays under its bar. One model, two tiers.

**Done when.** A second session, on main in a drawn place in a state whose towns lost people in the century, and a seed the builder did not choose, opens the residents list in dev mode and finds residents born in other states, where at the same place and seed on main before the change there were none or almost none, and every town's century count is the same as before.

**Waits on.** #11693.

**Files.** src/core2/town-century.ts, src/core2/data/people/century.json, src/core2/person-birthplace.ts

**Notes.** Filed by Duet, Dec 11. #11693's body names this gap: the fitted share it replaced gave 26% to 27% born in another state everywhere.
