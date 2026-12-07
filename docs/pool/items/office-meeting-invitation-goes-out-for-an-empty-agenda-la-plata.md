---
id: office-meeting-invitation-goes-out-for-an-empty-agenda-la-plata
title: "A talk invites the player to a council meeting and offers "What's on the agenda", and the meeting then opens with a blank agenda and one Leave button (La Plata, Maryland)"
area: office
kind: bug
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: offices
model: sonnet
effort: medium
root: none
source: Reader, R30, Dec 5 (Elections' E30 play of three lives, #10703 comment 7430067391; deputy's R30 line)
---

**What.** Played by Elections' E30 at La Plata, Maryland (2445750, world seed 5451adbe8e6dea9ce0c07a0c46f066e4d84fbd8a990bd45a0766b410a8372156), on January 13, 2026 William Thomas says the council has a meeting coming up and offers the reply "What's on the agenda for the La Plata Town Council?". The meeting (meeting:office:gus2025:128034:council:2026-01-20) opens with "The agenda for the La Plata Town Council on January 20 is blank" and a single Leave button. The player is invited to a meeting with nothing to attend. Seen: the talk on January 13 and the meeting screen on January 20 in that world.

**Cause.** Found in code: the blank line is the screen's `meeting.empty-agenda.1` piece (data/english/parts/meeting.json near line 34), shown when the meeting's agenda has no items (src/bench/office.ts, lines 195 to 199). The invitation's producer, the thing that offers the talk reply for a meeting, is not traced. Probably related: opening-office-day-agenda-items-empty-after-a-year (core2-office-day-v1.agendaItems is empty after the opening warm-up), which would leave every meeting with no agenda at the start; not confirmed.

**Fix.** Offer the invitation and its agenda reply only for a meeting whose agenda has items, read from the record the meeting screen reads, and let a meeting with no agenda be skipped by name as other scenes with no cause are. The builder first finds the invitation's producer and confirms against the sibling item whether the agenda should have been filled.

**Time box.** 3 hours for one Sonnet session at medium.

**Rules.** One engine per mechanic: the invitation and the meeting screen read the same agenda record. The chain is the acceptance: the agenda item to the invitation to the meeting, by record id.

**Done when.** At La Plata, Maryland with the seed above, either the meeting on January 20, 2026 has agenda items the talk's reply names, or the talk on January 13 does not offer the agenda reply. A test builds a world with a meeting of no items and shows the invitation is not offered. A second session plays up to a council meeting in a place nobody chose and reads the invitation and the meeting.

**Waits on.** Nothing.

**Files.** src/bench/office.ts, src/core2/modules/office-day.ts

**Notes.** Filed by Reader, R30, Dec 5, from Elections' stop in the "another session" list. Searched the pool for "agenda": opening-office-day-agenda-items-empty-after-a-year (open) bears on it and is not a twin, since it is about the table at the opening; evidence is added there.
