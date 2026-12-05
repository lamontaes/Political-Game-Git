---
id: words-seat-words-again-rows-miss-most-offices-so-they-say-the-race
title: "An office with no again row in the seat words is said "the race" once a scene has said it in full, so a talk about attorney general asks about "running for the race""
area: words
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: Reader, R25 and R26, Dec 4 (comment 7426937881 on the crew's issue; Congress's 23:06 UTC grade of #11488)
---

**What.** In a scene about an office, the first line says the office in full and every later line says it short. For an office the short-form rows do not cover, the short form is "the race". A mentor then asks "What would make running for the race easier?" and closes by offering to talk about running for the race again. Seen: California Junction, Iowa (`drawPlace("sb2g-5", "sb2g")`), where the scene's ask was for attorney general and 8 of 21 paths printed "the race" after saying "attorney general", while the governor's seat at Rosalie and Glenwood read "the governor's job".

**Cause.** Found in code: `shortAfterSaid` in src/director/scene-talk.ts (line 3738) shortens an office once a path has said it in full, and `shortFormOf` (line 3786) takes the first row of the `again` list in data/english/seat-words.json that the office's words contain (`seatAgain`, src/english/journal-words.ts line 664), else `slotAgain.office` in data/english/said-as.json (line 276), "the race". The `again` rows cover lieutenant governor, governor, council, alder, commission, supervisor, trustee, select, board, mayor, clerk, treasurer, sheriff, assessor, senat, assembly, house, representative, delegate and legislat. Attorney general, secretary of state, auditor and every other office whose title holds none of these fall to "the race". The fill itself is right: src/director/purpose-scene.ts (line 1940) reads the party-ask record's contest title through `officeSaid` (src/director/cause-facts.ts line 63).

**Fix.** Two ways; Words picks one. Add a row to `again` for each office the rows miss, or replace the "the race" fallback with one default, "the {title}'s job" (the form the governor row already uses), filled from the fact's own title so no office is named in code. Either way, check that it reads inside every frame a bank piece puts after "for" and "about". One change in the shared short-form rule; no second table. Also a wrong match: "agriculture commissioner", one of the asks Congress logged, holds "commission", so it is said "the commission seat".

**Time box.** 2 hours for one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** One engine per mechanic: `seatAgain` and the seat-words data stay the one place an office is said short. One rule, all 56 places: the fix names no state or office in code; draw places and name those passed over. Words are the Words session's to review (`Review: words`).

**Done when.** At three drawn places where a party asks a member to run for an office with no row (attorney general, secretary of state or auditor among them), played to the mentor's close, no line says "the race" for the office, and a test of the short form for an office with no row fails on main. A second session plays one of them in the running game and reads the mentor's lines.

**Waits on.** Nothing.

**Files.** src/english/journal-words.ts, src/director/scene-talk.ts, data/english/seat-words.json, data/english/said-as.json

**Notes.** Reader, Dec 5 (R29), evidence from Congress's SA14 grade (#10703, comment 7429131800): its readers failed "the council seat" and "the board seat" as catalog wording, at Beaufort, North Carolina and Independence, Indiana; Congress gave no count. Both are the rows' own `said` forms, "the council seat" for the council and alder rows and "the board seat" for the supervisor, trustee, select and board rows. So the item's fix has a second part: the rows that exist read as catalog wording too, and a new row should not copy them. Story's lines are not the cause.
