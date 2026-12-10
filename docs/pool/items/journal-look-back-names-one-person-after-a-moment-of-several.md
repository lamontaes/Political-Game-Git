---
id: journal-look-back-names-one-person-after-a-moment-of-several
title: "Journal: a look-back sentence says one person came back after any moment that shares people with an earlier one"
area: words
kind: bug
priority: 2
size: M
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

**What.** The Journal adds a look-back sentence ('Robert and I crossed paths again after that.', 'Laila turned up in my life again later.') to a moment that has an echo link to an earlier moment. A moment with several counterparts has one link per counterpart, so the sentence names one person out of several, after a line that says nothing about that person coming back. Story B's SB6 (#11460) gated the sitting row only, with the row field lookBack none. Other rows print the same kind of tail in played runs (a house bought, petitions). Whether each tail is false needs a read of each row; the sitting row is the clear case. Seen: the Journal entry for a petition, a sitting or another moment of several people, where a second sentence says one of them crossed paths with the player again.

**Cause.** Found in code: src/director/ledger.ts lines 1450 to 1470: for each counterpart of a new moment the ledger links the strongest earlier moment that shares that person and the same strongest channel, reason same-pair-channel. src/director/journal.ts line 2205 (the block Revised by what came after) renders the memoir look-back at line 2246 for any moment that carries an echo to an earlier moment. At Winslow NE (draw sb6r3-1) the sitting carried four echo links to one January 27, 2025 town hall, one per board member.

**Fix.** For each journal row that has several counterparts or no one person who returned, decide in the row whether it looks back: add lookBack none to the row in src/director/data/journal-rows.json (the field and the gate in src/director/journal.ts and src/english/journal-words.ts come from #11460). Leave a row that is about one person looking back. Do not touch the ledger's links, which other readers use. Play a year at a drawn place and list each row's printed tails before and after.

**Time box.** 3 hours

**Rules.** One engine per mechanic: the row decides, the ledger is unchanged. No hand-written player text. One rule, all 56 places: draw places and name those passed over.

**Done when.** A second session plays a year at a drawn place and reads the Journal entries for every row kind that has several counterparts. None says one of the people came back unless the record shows that person in two moments. The session names the place, the seed and the entries.

**Waits on.** #11460 (the lookBack row field) merging.

**Files.** src/director/data/journal-rows.json, src/director/journal.ts, src/director/ledger.ts, src/english/journal-words.ts

**Notes.** Filed by Story B (SB6 round 3, deputy's order Dec 4). Searched docs/pool/items for same-pair-channel, look-back and memoir-revise: the only near match, words-journal-memoir-revise, is dropped and is about writing the sentence, not when it prints.
