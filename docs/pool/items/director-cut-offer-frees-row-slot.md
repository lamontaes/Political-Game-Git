---
id: director-cut-offer-frees-row-slot
title: "A scene the board cuts as asked twice leaves its row free for the row's next record that day"
area: director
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
model: opus
effort: medium
root: none
source: Backlog's 1:37 AM post on #10703, Dec 11, 2026, from #11580's run at Wainwright, Oklahoma; the CTO's 8:58 PM post the same day ("file a pool item for ledger.ts or board.ts")
checked:
---

**What.** A circumstance row offers the player at most one scene a morning. When the board cuts that one offer as asked twice, the row's other records that are waiting get no offer that day, though one of them could have played. At Wainwright, Oklahoma (#11580, seed `5d0157b8afb6f15187b5b1f07392f2935bd65e98`, legislator draw), on 2025-03-24 the hallway-colleague row's offer went to a bill from 2025-02-15, the board cut it as asked twice, and the row's other held record waited another day. Seen: a scene the player was due waits a day for no reason they can see.

**Cause.** Found in code: `circumstancePicks` (src/director/circumstance.ts) keeps the best cast for each row, one pick per row, before the board reads the card's gate. The board's `cardCut` (src/director/card-facts.ts, `asked-twice` when the cast was refused twice before) then cuts that one pick in `pickTheDay` (src/director/board.ts), and nothing offers the row's next-best record or cast.

**Fix.** `circumstancePicks` returns each row's picks best first, not only the best, and the board offers a row's next pick when its first is cut by its card's own gate (`requires`, `excludes` or `asked-twice`); a row still stages at most one scene a day. No line changes.

**Time box.** 3 hours for one session.

**Rules.** No dice: the order is the picks' own scores. One rule, all 56 places: the test draws its places.

**Done when.** A second session, in the running game on main (dev mode allowed), plays a drawn place as a legislator, writes down the place and seed, and finds no morning where a row's offer was cut as asked twice while another of that row's held records was due and got no offer. In a played world, a row whose first offer is cut by its card's gate offers its next record the same morning (a test that draws places and names each passed over). Once it lands, the exemption in tests/src/director/circumstance.test.ts that passes a day whose row's offer "went to another record" is narrowed to the days that record was staged (the CTO's 8:58 PM post: the exemption follows this item's outcome).

**Waits on.** Nothing.

**Files.** src/director/circumstance.ts, src/director/board.ts, src/director/ledger.ts

**Notes.** Found while building #11580's kept-row check; it does not block #11580.
