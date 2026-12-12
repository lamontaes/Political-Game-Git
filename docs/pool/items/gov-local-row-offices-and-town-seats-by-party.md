---
id: gov-local-row-offices-and-town-seats-by-party
title: "County row offices and town seats run under party labels where the state's law elects them by party"
area: gov
kind: feature
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
model: sonnet
effort: medium
root: none
source: '#11682''s follow-ups (county boards under party labels), CTO Dec 11 12:44 a.m. on #10703: "Duet, file one."'
lead: governing
claimed-at:
checked:
---

**What.** Since #11682, a county board elects by party where its state's law record says `partisan`. A county's row offices (sheriff, clerk, treasurer, assessor, prosecutor) and a town's council seats still open with no party everywhere, even where the state elects them by party, so the parties never recruit for them and their members are never Democrats or Republicans. Seen: a county sheriff's or a town council's race in a state that elects them by party, with party candidates on the filing list.

**Cause.** Found in code: `boardOffices` in src/core2/offices-local.ts sets `byParty` only on the county board (`level === "county" && schedule?.body?.partisan === "partisan"`). The row offices are built from `county-row-offices.ts` and the town seats from `cityOffices`, and neither reads a partisan field, because the county election schedule's rows (data/research/government/county-election-schedule-by-state.json) carry one only for the board, and no record holds it for row offices or towns.

**Fix.** Read, for each state, whether its law elects county row offices and town councils by party (statute or the state's election office), add it to the state's schedule row with its source and status, and set `byParty` from it in `county-row-offices.ts` and `cityOffices` as the board does. A state with no reading takes the board's own answer and is marked ESTIMATED FROM AVERAGE.

**Time box.** 6 hours for one Sonnet session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** One rule, all 56 places: the law is a data row per state, never a state named in code. Law in force is kept by the real-tables guard's law ruling. Estimate, never UNKNOWN.

**Done when.** A second session, on main in a drawn place in a state whose law elects its sheriff or its town council by party, and a seed the builder did not choose, opens the filing list in dev mode and sees that office's candidates under party labels, and in a drawn state whose law does not, sees them with none.

**Waits on.** Nothing.

**Files.** data/research/government/county-election-schedule-by-state.json, src/core2/offices-local.ts, src/core2/gov-rules/county-row-offices.ts

**Notes.** Filed by Duet, Dec 11, from #11682's body ("County row offices (sheriff, clerk) and town seats still open with no party, even where a state elects them by party"). The same body found party asks at 4 of 12 drawn places before and after, because most towns' first partisan filing falls after the first year.
