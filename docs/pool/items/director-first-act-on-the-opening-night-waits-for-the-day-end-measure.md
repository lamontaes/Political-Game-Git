---
id: director-first-act-on-the-opening-night-waits-for-the-day-end-measure
title: "An Ask for an interview as the first act on the opening night gets its call a day late (Mexico, Indiana: January 22 at 7:00 AM)"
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

**What.** An Ask for an interview made as a fresh life's first act, on the opening night, gets its call a day late: the interview comes back invited at once, and the call plays on January 22 at 7:00 AM, where the same ask made after Day is pressed once plays its call the same minute, on the first morning. Screens' S28 (#10703 comment 7438147586) saw it at Mexico, Indiana, on main 508d18edf96: a 1980-born candidate filed on day one, then Ask for an interview, and the call "The call is from Reuben." played on the 22nd; from 8 AM to 9 PM on January 21 the player's schedule held no entry for it, and it first appears at 10 PM that day. Screens counts it as about a day and a half after the opening-night ask. The call was not lost, it was late (Screens' own first script never advanced the clock, so its first "no call" was wrong). This is not the call's strip (#10383, #10334), which is about who stands where on the call, not when it plays. Screens reads the same delay for any first-day record whose scene stops the day; only Ask for an interview was seen. Seen: Screens replaying a fresh life at Mexico, Indiana in the bench and reading the player's director schedule hour by hour.

**Cause.** Measured: Mexico, Indiana, seed 8ad4bcba-5588-4ef9-aeb2-2b22618c1975 (Screens' S28, Dec 5, main 508d18edf96, read-only; the interview id is the same on every replay). The ask recorded on core date January 20 (the `interview-invited` record is dated 2025-01-20) and the player's clock after Go read Tuesday, January 21, 8:00 AM; from 8 AM to 9 PM on January 21 the player's director schedule held no entry for the call and the waiting list was empty; the call's moment (impact 0.28, "staged, and it stops the day") first appears at 10 PM on January 21 as `scene-now`, interrupt, with its stop at January 22, 7:00 AM. Found in code (Screens' reading; Reader read the cited lines of src/director/ledger.ts and src/bench/player.ts on main on December 5 and they say what Screens quotes): `rateNow` (src/director/ledger.ts:2207-2214) rates a moment when its record is made only if the player's clock stands on the core's date, `if (!now || now.date !== core.date) continue;` (line 2210); otherwise the moment waits for the day-end measure in `onAfterDay` (ledger.ts:2440-2450), and `registerInterrupts` stops the clock at the next minute the moment's setting opens (`openedAt`, ledger.ts:1897-1914; the comment at 1919-1921 says a moment measured as the day closes stops the clock "on the next morning its setting opens"). On the opening night the clock is a day ahead of the core: a fresh clock stands at the start of the next day (src/bench/player.ts:190-191 and :246-250, a first act's hours run "from the morning"), so the dates differ at the ask, `rateNow` skips it, and the call waits for the day-end measure. Screens' check, same seed and filing: with Day pressed once before Ask for an interview, the clock and the core are on the same date (January 21, 7:00 AM), the ask records on 2025-01-21 and the call plays at 7:01 AM the same minute ("Reuben is on the phone", schedule entry stop at January 21, minute 421). Screens' limit: it did not print the core's date at the ask; that comes from the record's id and the two runs, not a value read. Screens' first script had left the campaign sheet open over the Hour button, so it never advanced the clock and its first "no call" was wrong; that script's flaw is settled and is not part of this item.

**Fix.** The fix is not chosen; the two ways Reader sees are for the lead to pick. One: let `rateNow` rate a moment whose record is made on the core's date when the player's clock stands at the next day's start on the opening night (a clock a day ahead of the core), so the moment is rated as its record is made, the way it is on any other day. Two: make the player's first act run on the core's own date, so the two dates agree at the ask. Neither changes a line. The day-end case in general is `words-day-end-scene-opens-next-midnight` (its pull request merged November 11), which this item does not reopen. Prove it with a test that makes a fresh life, files, asks for an interview as the first act and fails when the call's first stop is later than the first minute its setting opens.

**Time box.** 3 hours

**Rules.** Wire to the world: a scene is staged from the record that causes it, at the first minute its setting is open. Ask why: the call's time comes from the record's date and the player's clock, by record. One engine per mechanic: the same rating path the other days use, not a patch for one act.

**Done when.** A second session plays a fresh life in a drawn place it names with its seed, files, asks for an interview as the first act and sees the call play at the first minute its setting opens on the first morning, not a day later, and reads the call's stop time to say so; and a test fails on main for that first act and passes with the fix.

**Waits on.** Nothing.

**Files.** src/director/ledger.ts,src/bench/player.ts

**Notes.** Filed by Reader, R44, Dec 5, from Screens' S28 (#10703 comment 7438147586) and the deputy's row 94. Twin search of docs/pool/items by file contents, no cut-off, for rateNow, day-end measure, onAfterDay, opening night and opening-night, first act, interview-invited and openedAt, and the nearest read by title and What: words-day-end-scene-opens-next-midnight (its pull request #8673 merged November 11 though the item says in-pr; the general case of the same `rateNow` test, a scene opening at midnight, not the opening night's extra day), world-opening-clock-reads-arrival-hour (in-pr, #9770 merged; the opening night's clock reads the household's arrival hour on the card), call-caller-not-on-the-talk-strip and phone-caller-not-staged-in-the-room (the call's strip, a different cause), press-first-week-interview-sittings-never-printed (printing, not the call's timing) and director-opening-claims-tested-once (tests). None names a first act on the opening night waiting for the day-end measure. Screens did not file an item and left it to the deputy; the deputy sent it to Reader (R44).
