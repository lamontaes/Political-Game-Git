---
id: core-officials-elsewhere-part-1-past-terms-on-demand
title: "Officials elsewhere, part 1: another state's earlier terms are written when the holder is opened, not at the opening"
area: core
kind: feature
priority: 1
size: S
status: merged
standard: 2
claimed-by: claude/pool-core-officials-elsewhere-built-as-full-people-at-the-opening
pr: #8390
after:
blocked-on:
lead: speed
model: opus
effort: medium
root: none
source: added with npm run pool -- add
claimed-at: 2026-11-11T01:02:21.813Z
merged-at: 2026-11-16T00:32:09.484Z
---

**What.** On day one the offices engine writes, for every seat of every other state, the holder's earlier terms of the seat: about 12,700 of the 20,600 term rows in a drawn world (Hagåtña, Guam, seed oe1; Greenwood, Delaware, seed 1f0206147ad606b1). Nobody reads them until the player opens that holder's card. This part keeps the serving term with the holder's whole service on it and writes the earlier terms the first time the holder is opened, from the world's seed and the opening date, so they are the same whenever they are opened. It is the first slice of core-officials-elsewhere-built-as-full-people-at-the-opening. Seen: on the bench, a legislator of another state opened from the government screen shows a card that tells every term they served in the seat.

**Cause.** Found in code: src/core2/modules/offices.ts line 822 (seatOutsideOffices) calls pastTerms (line 900), which writes a :past:k term row for each earlier term of every outside seat at the opening, and pastTerms read the current date as the opening (line 910, const opening = api.state.date), so it could not be run later the same way.

**Fix.** Give pastTerms a withPast switch and have seatOutsideOffices write only the serving term. Add openPastTerms(api, termId), which writes an outside holder's earlier terms once (an opened table), reading the world's opening date (api.state.startedAt). Call it from openWholePast for an official id and from the official card (src/bench/card.ts officialCard). Test it in tests/src/core2/officials-elsewhere-on-demand.test.ts.

**Time box.** 3 hours

**Rules.** Speed: the first year keeps only what play reads, and nothing is written for seats nobody opens. One model, two tiers: a holder opened later gets the terms the opening would have given them, matching the seat's record. Replace, never layer: the opening's writing of outside earlier terms is replaced, not kept beside the on-demand writer.

**Done when.** A second session runs tests/src/core2/officials-elsewhere-on-demand.test.ts in a drawn place (named with its seed) and sees no earlier term of another state's seat on day one, opened holders' earlier terms written, and the same terms in a second world opened a month later; then on the bench opens a legislator of another state from the government screen and sees their card tell every term they served in the seat.

**Waits on.** Nothing.

**Files.** src/core2/modules/offices.ts, src/core2/modules/people.ts, src/bench/card.ts, tests/src/core2/officials-elsewhere-on-demand.test.ts (new), tests/src/bench/card-history-story.test.ts

Reader, Dec 5 (R27): its test fails on main at seed 2f6f62200327aae1 (Hudson Crossroads, Virginia) because earlier terms are read from a term's end date that a death rewrites; filed as core-officials-elsewhere-earlier-terms-differ-when-the-holder-dies-first.

**Notes (Reader, R50, Dec 5).** Not recorded as seen; the record is held for the CTO (queue row 101), and this item stays `merged`. From Speed's SP34 (#10703 comment 7441007113), read-only, main `2a5b7a0afe5`; Speed did not build this item. The test `tests/src/core2/officials-elsewhere-on-demand.test.ts` at its own drawn place, St. Paul, Nebraska (seed `d7648381d6e40ee8`, place key 3143265, world seed `1b9766b82af16afb652ac62826f626bb11d67124cc1668d037768caf023bb95f`), passed in 52 seconds: 7,919 term rows on day one, 7,828 other states' serving terms, 0 earlier terms, and the 60 holders it opened wrote 4 earlier terms, the same a month later. None of those 60 changed in 30 days, so the test's month-later check never saw a death. At Hudson Crossroads, Virginia (seed `2f6f62200327aae1`, place key 5138785, world seed `6238313144a7e23e822827bc0caff467990afd26641b830d3c7e49027dca3d0a`) it fails on main with nine rows against six, three more earlier terms of the Alaska House seat 018 holder in the later world only: the failure the open item `core-officials-elsewhere-earlier-terms-differ-when-the-holder-dies-first` files, unchanged. Speed then opened the 9 holders at St. Paul whose terms ended by death inside the month in both worlds: five have earlier terms and all five differ between the day-one and month-later worlds (7 rows in each world, none with the same dates). On the bench at Banks, Oregon (seed `d70f5c53-06dd-4f83-a20c-8947aa9b530f`; Politics, Government, State, Alaska, Senate; Speed's choice of state and chamber), Speed opened all 20 senators' cards. By clause: no earlier terms on day one, seen by the test only; earlier terms written when a holder is opened, seen by the test and the bench; the same terms a month later, not seen, it fails when the holder dies first; the card tells every term, seen in part: the earlier terms are told (for example seat 00H's holder, record `official:term:seat:US-AK:upper:00H:0:2024-12-20`, "since 2015", with two earlier terms named by their records), and no line tells a term that began in 2023, which Speed read from the other 17 senators' cards and not from those holders' own rows (SP37 is to read them). Speed attached no picture, did not replay Hudson Crossroads on the bench, and did not read the summary lines of 40 Alaska House cards in another world.
