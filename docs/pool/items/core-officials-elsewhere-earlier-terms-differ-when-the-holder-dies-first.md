---
id: core-officials-elsewhere-earlier-terms-differ-when-the-holder-dies-first
title: "A holder of another state's seat gets 0 earlier terms when opened on day one and 3 when opened after dying within a month, so officials-elsewhere-on-demand fails at seed 2f6f62200327aae1 (Hudson Crossroads, Virginia)"
area: core
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after: core-officials-elsewhere-part-1-past-terms-on-demand
blocked-on:
lead: speed
model: sonnet
effort: medium
root: none
source: Reader, R27, Dec 5 (Elections' E28 post, #10703 00:04 UTC; deputy R27 line)
---

**What.** The earlier terms of another state's seat holder are meant to be the same whenever the holder is opened, but they are not when the holder dies between the two openings. At Hudson Crossroads, Virginia (seed `2f6f62200327aae1`) the Alaska House seat 018's holder, born 1951, gets no earlier terms when opened on day one, and three (2021, 2019 and 2017 starts) in a world opened 30 days later, after a death on January 26, 2025 ended the term. That is the one assertion `tests/src/core2/officials-elsewhere-on-demand.test.ts` fails on main, and Elections carried the seed as its "one red in the officials tests" on its E25 and E28 posts. Seen: opening the Alaska House seat 018 holder's card in a world of that seed on day one and again a month later shows a different count of earlier terms.

**Cause.** Measured: at Hudson Crossroads, Virginia (place 5138785, seed `2f6f62200327aae1`, `drawPlace(seed, "officials-elsewhere")`), `OFFICIALS_SEED=2f6f62200327aae1` on the test fails with three extra rows, `term:seat:US-AK:lower:018:0:2025-01-20:past:1` to `:past:3`, in the later world only (reproduced Dec 5 on main `65930fd397`). A probe of that one seat: the serving term reads 2025-01-20 to 2027-01-19 on day one and 2025-01-20 to 2025-01-26 with `endedBy` death a month later. Found in code: `pastTerms` in src/core2/modules/offices.ts (line 1680) computes the term's start as the end date minus one term, so a death or loss after the opening, which rewrites `endDate`, moves the start by years and changes every later step of the career; `openPastTerms` (line 1895) runs it whenever the holder is opened, not at the opening.

**Fix.** Anchor `pastTerms` on the term's end as the opening scheduled it, which a death or loss after the opening cannot rewrite, in place of the live `endDate`. Tried and rejected (Dec 5, on main with a local patch, reverted): reading the serving row's own `startDate` for a term "in office at the opening". That start date is the same in both worlds at seat 018 (probe), but the test then fails its own check at `term:seat:US-AK:lower:001:0:2025-01-20:past:1`, which ends after the serving term began. That failure comes before the test's month-later comparison, so whether the patch fixes the death case was not seen. The reason read from the code, not printed, is that `startDate` is the date the opening seated the term and not the start of the term of record. The builder should keep the scheduled end on the row at the opening (one field written once, with no new table) or derive it from the office's term length and the opening's seating, then run the test at seed `2f6f62200327aae1` and print the day-one count of earlier terms for the 60 opened seats before and after, which must not move. The test already states the rule it checks and is not edited (a CTO line is needed for any test edit).

**Time box.** 2 hours for one Sonnet session at medium. When it runs out, push what passes with a note.

**Rules.** One model, two tiers: a holder opened later gets the terms the opening would have given. No dice: the earlier terms stay drawn from the world's seed and the seat. One rule, all 56 places: draw places and name those passed over. Speed: no new table and nothing written for seats nobody opens.

**Done when.** The test at tests/src/core2/officials-elsewhere-on-demand.test.ts passes at seed `2f6f62200327aae1` and at two other drawn places named with their seeds, and a played-world probe at Hudson Crossroads shows the Alaska House seat 018 holder with the same earlier terms opened on day one and after the holder's death. A second session replays the Done when at a place and seed nobody chose, and opens that seat's holder card in the running game on day one and a month later.

**Waits on.** Nothing.

**Files.** src/core2/modules/offices.ts

**Notes.** Filed by Reader, R27, Dec 5. It fails on main alone, so it is not a branch's regression. The open work in gov-opening-terms-end-before-the-start-date rewrites the same opening seating of terms, so the two should meet before either is built. Part of core-officials-elsewhere-part-1-past-terms-on-demand's merged work, which is why this is a new item and not a reopened one.

**Notes (Reader, R50, Dec 5).** Evidence only, from Speed's SP34 (#10703 comment 7441007113), read-only, main `2a5b7a0afe5`; this item stays `open`. At St. Paul, Nebraska (seed `d7648381d6e40ee8`, place key 3143265, world seed `1b9766b82af16afb652ac62826f626bb11d67124cc1668d037768caf023bb95f`), 9 of the 7,828 other-state serving terms ended inside 30 days, all 9 by death. Speed opened exactly those 9 holders in the day-one world and in the world a month later: five have earlier terms and all five differ between the two worlds (7 rows in each, none with the same dates); the other four have none. Speed's examples, day one against a month later: the Georgia House seat 009 holder (record `official:term:seat:US-GA:lower:009:0:2025-01-20`) has January 2023 to January 2025 and then January 2021 to January 2023; the Illinois House seat 007 holder moves by two years the same way; the South Carolina House seat 002 holder has three earlier terms, each one year earlier a month on; the Tennessee House seat 044 holder moves one year, and the Tennessee Senate seat 015 holder three years. Speed's post gives the record id for the Georgia holder only; the other four are named by seat, and Reader did not construct their ids. Speed's reading is that this is the failure the title names (Hudson Crossroads, Virginia), seen at a second place and in the world rather than only in the test, whose own draw there opened no holder that died; the symptom at St. Paul is shifted dates, not 0 earlier terms against 3.
