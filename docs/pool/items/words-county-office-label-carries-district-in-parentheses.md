---
id: words-county-office-label-carries-district-in-parentheses
title: "A county office's label on election night reads County Commissioner (District 1), and four readers fail it (Sunriver, Oregon; Indialantic, Florida)"
area: words
kind: bug
priority: 3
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
source: added with npm run pool -- add
---

**What.** Speed's four blind readers failed every election-night line that prints a county office's label with "(District 1)" in it: "County Commissioner (District 1)" at Sunriver, Oregon (key 4171250, seed 0b06d41035c202ad821b4e2675c121eeb417a15f86abdf622877edd9793017b0) and "Commissioner (District 1)" at Indialantic, Florida (key 1233375, seed 698f5d42081fd7dac676bceba06127c4e47737c0debf407f40f80e6936a9bdd0). Speed's SP30 (#10703 comment 7440214675, read-only, on Story B's round 4, head da8b71084403) reads the label as the fault and not the lines around it: the same lines passed on the Mayor, Council member and Township board member pages, and an office label alone failed lines that otherwise passed. Speed's page 11 also puts a county's 87,271 votes for "Commissioner (District 1)" on a night set in a town (one of its readers noted it). Seen: Speed's four blind readers reading played and called election-night pages from Story B's round 4 in the bench.

**Cause.** Needs cause. Reader's reading of the nearest code, not a trace: the night's office fact is the race's contest title (src/bench/election-night.ts lines 144, 153 and 288), the same path gov-kansas-township-board-seats-are-called-township-officer reads for a bad office title. Reader checked that the county research data (data/research/local-government/county-governing-bodies.json) holds no "District" word and that src/core2/offices-local.ts line 421 copies the member title unchanged, so the "(District 1)" is added somewhere else, which Reader did not find. Reader did not run it.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** No hand-written player text in code: an office is said through the English engine's banks. One rule, all 56 places.

**Done when.** A second session plays a county race at a drawn place it names with its seed, reads the night's lines in the game, and sees a county office's label printed without (District N) in it, or sees it printed and says where the label's words come from.

**Waits on.** Nothing.

**Files.** src/bench/election-night.ts,src/bench/printed-words.ts

**Notes.** Filed by Reader, R48, Dec 5, from Speed's SP30 and the deputy's row 99, which names words-office-labels-and-counter-seat-said-by-area as the place to start. Twin searches of docs/pool/items by file contents, each counted in full: (District 1) (2 files: elections-night-returns-steps-add-up, where a Notes line names a County Commissioner (District 1) race as its test place, and play-filed-race-says-you-filed, where a Seen line names a council member (District 1) race, neither about the label's wording); District 1 (8 files, read by file name for the first 7); parenthes (7 files, read by file name: play-office-names-carry-their-data-notes, merged, strips a statewide office's seats and terms from its name, a different note in parentheses); office label (1 file, words-opponent-said-in-speech-carries-the-offices-gloss, a gloss in a speaker's mouth); label.*district (4 files, read by file name: play-filing-race-label-district-code, done, read by What and Cause, is the clerk's race list printing a district's raw padded code, 'U.S. Representative (05)', a different label and surface). Read by title and What: words-office-labels-and-counter-seat-said-by-area (merged, #9144), the vote word on the acts rows, a charter township's board name and the counter's seat said by area, which does not name a district in parentheses; words-election-night-lines-never-say-the-office-short-once-said (open), the office said in full three times on a night, not its label; and gov-kansas-township-board-seats-are-called-township-officer (open; Speed's Odin, Kansas), the nearest in kind, an office's title reading wrong in every night line, whose cause is a data row's title. None names the label (District N) on election night.
