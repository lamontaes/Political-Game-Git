---
id: gov-statewide-commission-seats-not-read
title: "A statewide commission with five members on the record is built as one seat"
area: gov
kind: bug
priority: 3
size: M
status: merged
claimed-by:
pr: #11575
blocked-on:
standard: 2
model: opus
effort: medium
lead: governing
root: none
source: Account lead, Nov 15, found while moving the notes out of office names
claimed-at:
after:
checked:
merged-at: 2026-12-07T09:19:40.696Z
---

**What.** The research record says the Corporation Commission of Arizona has 5 members elected in staggered 4-year terms, and the Public Service Commission of Georgia has 5, but the game builds each as an office of one seat. Feeds: gov-board-seats-that-are-separate-offices. Seen: Politics, Local, State, the commission's page.

**Cause.** Needs cause. Read first: `stateOffices` in src/core2/offices-state.ts sets `seats: 1` and one seat row for every entry of `executives`, though the entry holds `seats` and `staggered`; whether elections, filing and the ballot can take a multi-seat statewide office is not read.

**Fix.** None until the cause is found.

**Time box.** 2 hours for one session to find the cause and write it here. When it runs out, write what was read and stop.

**Rules.** One engine per mechanic; the seats come from the record's own `seats`.

**Done when.** A second session, in a played world at a place and seed nobody chose, sees the commission with its members on the Politics tab and in the filing lines.

**Waits on.** Nothing.

**Files.** src/core2/offices-state.ts, data/research/offices/state-offices.json

**Notes.** Evidence from Reader, Dec 5 (R36): one more place, the exact line, and its effect on a said line. North Dakota's record holds `public-service-commission` with `seats: 3` and `staggered: true` (`data/research/offices/state-offices.json`, `US-ND` executives; Alabama's is 3 and Georgia's 5 in the same file), and `executiveOffice` builds it with `seats: 1` and one seat row (`src/core2/offices-state.ts:579`). A scratch probe of `stateOffices("US-ND", ...)` (deleted, not committed) returned `office.seats` 1 and one seat row for it. `seatSaid` (`src/english/journal-words.ts:683`) says a one-seat office by its title in lower case with no article: probed with the office's title, level and seat count, it says "public service commission" at 1 seat and "the public service commission" at 3. That is what Congress's grade of SB2's rounds 6 and 7 read at Wahpeton, ND (draw `sb2h-6`; #10703 comment 7434843673): "The party asked you to run for {office}. Don't take that lightly." printed "run for public service commission" on 3 rows, all three readers failing it ("reads like a catalog label; it is missing 'the'"), and round 6 failed the same fill in another line. Not read: elections, filing and the ballot for a multi-seat statewide office (this item's own open question), Wahpeton's own world, and which caller fills `{office}` in that line (`seatFact`, `src/director/sitting-ties.ts:69`, returns `seat`; the line's fill was not traced). Not a line to change in SB2: the words are the data's fill. `words-seat-said-form-in-talk` measured federal seats (a United States Senate or House seat said as a ballot prints it) and proposes a said form for a federal or state body's seat and a title for a town or county office; it does not cover a one-seat build of a statewide commission; a pool search for "Public Service Commission", "Corporation Commission" and "statewide commission" found `play-office-names-carry-their-data-notes` (a statewide office's name carrying its seats in parentheses) and `gov-board-seats-that-are-separate-offices` (township boards), which are other causes, and no other item on a statewide commission's seats.

**Notes (Reader, R51, Dec 5).** More evidence from Congress' grade of Story B's SB2 round 8 (#10703 comment 7441517342, read-only; Story B's draft #11488, head `44b103c3f08`), on top of R36's rounds 6 and 7 above. At Wahpeton, North Dakota (public service commission; one of the ten places read, eight of them round 7's draws), the frame "The party asked you to run for {office}. Don't take that lightly." passed every row at the four places where the office is one a person names (Naples, governor; Elmira, state auditor; Palisade, state Senate; Hanna, Congress; 14 rows) and failed both rows at Wahpeton, reader B3 at 1.2: "run for public service commission" drops the article or the seat and reads as a filled slot, not speech. Round 7 failed the same line at the same place. This is the office's label coming from the data's fill, as R36 read it, and not a line Story B can change in SB2; Reader did not trace the fill again in this round.
