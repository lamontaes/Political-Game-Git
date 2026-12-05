---
id: screens-journal-pop-up-carries-lead-in
title: "A Journal pop-up that follows another line carries the line it follows"
area: play
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by:
pr: #10345
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
merged-at: 2026-11-24T06:47:37.801Z
---

**What.** The owner Nov 23 (P20) said: this strip at the bottom that says here, and then it says 2 years after that. What is this random stuff popping up? The pop-up at the bottom right shows only the newest Journal line, so a line like "Two years after that, my son Jose was born." appears with nothing before it.
Seen: the Journal pop-up at the bottom right of the room at 1440 by 900. Seen: the Journal pop-up bottom right with two sentences, after. Guards: journal-pop-up-lead-in.browser.mjs

**Cause.** Measured: `node tests/src/bench/journal-pop-up-lead-in.browser.mjs (new)` against `npm run bench` on main 2b7b3b28 fails "the pop-up shows the line alone". renderJournalNote in src/bench/play.mjs sets the pop-up to chapters.at(-1).lines.at(-1).text and ignores the line link.earlierId that the Journal record keeps for the line it follows.

**Fix.** In renderJournalNote prefix the line named by link.earlierId (found among the chapters lines) to the newest line; the words stay the Journal bank. Add journal-pop-up-lead-in.browser.mjs. The HERE strip is the room people label from controls.here and is unchanged; the line itself is the Words lane.

**Time box.** 1 hours

**Rules.** Screen to mock: the Journal pop-up shows the lead-in line the record links to it. No hand-written player text: both sentences are the Journal own lines, unchanged.

**Done when.** A second session, in a drawn place and seed it names, sees the Journal pop-up carry the earlier line before a line that links to it; journal-pop-up-lead-in.browser.mjs passes.

**Waits on.** Nothing

**Files.** src/bench/play.mjs,tests/src/bench/journal-pop-up-lead-in.browser.mjs (new)

**Notes (Reader, R46, Dec 5).** Not recorded as seen; the record is held for the CTO (deputy row 97: by row 95's bridge, #10345's own `seen` record is the one held, and row 97 notes that Screens' post reads the hold as the S5 item's, #11373). From Screens' S29 (#10703 comment 7439074944), read-only, main ee222573b08, 1440 by 900, each in a new game with the Place field empty; Screens did not build this item. `journal-pop-up-lead-in.browser.mjs` passes at Mansfield Center, Connecticut (a83c999d-4a1e-4d0d-a5d3-3f7dee43a396), Branford Center, Connecticut (f18cfca8-97e0-4f33-95e9-c792cd7e756b) and Oostburg, Wisconsin (2dbc2567-efe6-4ce6-97b4-786d519a7a4f); its lines are injected through a route, so Screens also played two lives. At Clovis, New Mexico (seed 1bd91e7b-36ca-4328-8a7f-89fd161d49c9, Monday, January 20, 2025, 7:00 PM) the real Journal's newest line links to an earlier one by time (4528 days), and the pop-up shows both with the lead sentence first ("When I was 5, I began school at Clovis Public Schools. I turned eighteen."). At Clearview, West Virginia (seed f22c0b66-3f4b-4e1a-bb2d-3a14b814c9df, January 20, 2025, 9:00 PM) the record's lead line is "Thirteen years afterward, I took a job with Hamilton Family Clinic. ..." with a `plain` form without the opener, and the pop-up opens on the plain form ("I took a job with Hamilton Family Clinic. ..."), with no "Thirteen years afterward" opening it; Screens reports that this is the S5 form (#11373) showing in real play; that it is therefore not this item's lead-in failing is Reader's reading, not Screens' word. Screens' post does not say whether the Done when's "carry the earlier line before a line that links to it" is met by a pop-up that opens on a plain form; whether that meets the Done when is Reader's open question for the CTO. The Clearview line's repeated employer name is filed apart (`words-journal-job-line-names-the-employer-five-times-in-four-sentences`).
