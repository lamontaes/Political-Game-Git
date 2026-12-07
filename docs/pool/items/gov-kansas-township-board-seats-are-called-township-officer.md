---
id: gov-kansas-township-board-seats-are-called-township-officer
title: "Every Kansas township board seat is named 'Township officer', which three readers fail in every line that says it (Odin, Kansas)"
area: gov
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: governing
model: sonnet
effort: medium
root: none
source: Reader, R28, Dec 4 (Speed's SP27, #10703 01:06 UTC; deputy R28 line)
---

**What.** In Kansas the three seats of a township board are named "Township officer", and every line that says the office reads wrong with it. At Odin, Kansas (a three-seat township race, played and called nights) all three of Speed's readers failed every line that carried the name, while two of the three passed every closer at every other place, among them Nickerson, Caney, Rocky Ridge and Tuscaloosa. It is a data row, not a line or a scene, so no rewording fixes it. Seen: a Kansas township night at any township, whose lines name the office "township officer".

**Cause.** Found in code: the one Kansas row in data/research/local-government/township-governing-bodies.json (line 51) gives `memberTitle: "Township officer"`, where every other state's row names a member of a body ("Township board member", "Trustee", "Supervisor"). src/core2/offices-local.ts (line 421) copies `board.memberTitle` onto the township board's office as `title`. Election night fills the `office` fact from the race's title (src/bench/election-night.ts, line 288, from the contest title at lines 144 and 153), and Speed's printed lines ("chose for Township officer") show the title arrives unchanged; the step from the office's title to the contest's title is read from those lines, not traced here. The row's own citation says why: the board is the township trustee, clerk and treasurer, three different offices, so one title for the three seats was a stand-in.

**Fix.** Give the Kansas seats words that read as an office. The smallest change is the row's text alone: "Township board member", the title three other rows use for a board of equal members. The statute's own three offices (trustee, clerk, treasurer) would need the one township body to title each seat, which is a design call for the Offices lead, not this item; if it is chosen, the same row feeds it. Search every row for a title that is not a person's office and list any other in the item's Notes.

**Time box.** 2 hours for one Sonnet session at medium. When it runs out, post what was found.

**Rules.** One engine per mechanic: the title stays in the township data row the one body engine reads, with no per-state code. One rule, all 56 places: a test over every township row, no state named in logic. Everything comes from the simulation, with the statute's seats as the research source, never a typed rule.

**Done when.** A test over every row of the township table fails on "Township officer" before the change and passes after it. In a played world at a drawn Kansas township (named with its seed), an election night's opener, call and closers say a title that reads as an office. A second session plays the night at a Kansas township nobody chose, in the running game, and reads the lines.

**Waits on.** Nothing.

**Files.** data/research/local-government/township-governing-bodies.json, src/core2/offices-local.ts, src/core2/gov-rules/township-governing-body-rules.ts, src/bench/election-night.ts

**Notes.** Filed by Reader, R28, Dec 4. Related: words-seat-words-again-rows-miss-most-offices-so-they-say-the-race, which covers how an office is shortened once said and has no row for any township title.
