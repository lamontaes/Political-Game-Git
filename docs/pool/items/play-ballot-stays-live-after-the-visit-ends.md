---
id: play-ballot-stays-live-after-the-visit-ends
title: 'A finished ballot kept live race buttons, so a later click raised "The polls aren''t open for this character."'
area: play
kind: bug
priority: 3
size: S
status: merged
standard: 2
claimed-by: T56
pr: 9208
after:
blocked-on:
lead: play-first
model: sonnet
effort: medium
root: none
source: "Account lead T56, Nov 14, 2026, from the Journal builder's six-month replay at New Haven, Vermont (/mnt/project-files/words-lead/journal/polls-error-repro.md)"
checked:
claimed-at:
---

**What.** After the player votes, the page's ballot stays in the document with every race button still live, only hidden. A click on one (a script or a replay that clicks what it finds) posts a mark to polls that are closed, and the page logs "The polls aren't open for this character.

Seen: on the election-day ballot panel of the page, in the replay at New Haven, Vermont (bench place key 5048550, seed c9053b03e98d459361bb0fc1feab0c7eaaa5f1ad789861d85de6bc69a18ad2f8) logged 40 marks after the March 4 vote, the first two real and the rest against a visit that was over.

**Cause.** Found in code: the finish function of atThePolls in src/bench/play.mjs (line 1370) ended with show("ballot", false) and never emptied the ballot paper, and its mark and leave handlers let a failed post escape as an uncaught page error.

**Fix.** Design: the ballot paper goes when the visit ends (finish empties the panel), and a mark or leave that fails because the visit is over closes the ballot instead of raising. One engine: the handler already refuses a mark with no visit; only the page stops offering one.

**Time box.** 1 hour for one Sonnet session at medium effort.

**Rules.** Replace, never layer; no new route and no new state.

**Done when.** A second session plays a drawn place to election day, votes, and finds no ballot race button left in the page and no "polls aren't open" error in the page's error list on later Day presses; tests/src/bench/polling.browser.mjs pins it (it fails with the old page and passes with the new one).

**Waits on.** Nothing.

**Files.** src/bench/play.mjs, tests/src/bench/polling.browser.mjs

**Notes.** Built by T56 on the Account lead's fault report.

**Notes (Reader, R45, Dec 5).** Elections' E42 (#10703 comment 7438967778, 13:42 UTC), the second session's check, read-only, on main `eb0a17a650` (not the newest); not seen, and `seen` is NOT recorded: it waits for the CTO (queue row 96), and this item stays `merged`. The played clause passed at one drawn place. Lomas, Puerto Rico (place key 7246626, drawn from all 56 with the label `e42-0`, world seed `e42-draw-1-world-0`, no place passed over): a new adult resident was made through the creator and the opening talk finished; dev mode skipped to November 4, 2028 (1,384 days); the normal Day button took the clock to election day, Tuesday, November 7, 2028; the election-day panel came up at 7:00 AM; "Go vote" opened the ballot (23 race sections, each with a leave-blank row); the first choice was marked, and the save response carried a vote record dated November 7, 2028, naming the voter and contest ids (Elections read only its start, so it cannot say it covered every contest); then Leave was pressed. After leaving, the ballot paper held 0 race buttons and was hidden, twice over; the page's error list stayed empty and the console showed nothing about "polls aren't open". Elections' script pressed Day six times each run, but the button stayed gray for long stretches after the vote, so real presses were 2 in the first run (clock to Wednesday, then Thursday) and 3 in the second (to Thursday), and time kept running. The "before" is not the real old page: Elections undid this item's three changes by hand in src/bench/play.mjs (working copy, restored) and replayed the same world and steps; the hidden ballot then held 130 live race buttons after leaving, and the error list was empty there too, after one real Day press, because the script never clicked a stale button (likely, not proven), so the old error itself was not seen; the after-leave screenshots look alike, since the stale ballot was hidden, and the evidence is the button count (130 against 0). Not met: the item's check, `tests/src/bench/polling.browser.mjs`, run unchanged on main at Hampstead, Maryland (seed 39ec0fdc-2c02-4e33-a7b7-e193551af953), never reached a ballot (last printed line "Filing open"; killed after 30 minutes; cause not found), and it was not run against the page from before this item, so "the test pins it" is unproven. No item matched the hang, and nothing was added elsewhere for it: the check pins this place and seed, so every run is at Hampstead; the open item `play-clock-refuses-to-cross-a-stop-nothing-shows` names the same place and seed but its symptom comes after the check's 304-day run (the "Dev run:" step, reached only after the filing step that follows the "Filing open" line), and its Fix (`passPlayerStopsV1`) is imported into src/bench/dev-mode.ts, so Reader does not match it; `tests-election-browser-checks-red-on-main` (in-pr, its pull request #8815 closed without merging) is about the party Join step earlier in the same script. Elections' own read is that E34's finding, that the filing counter's office choices are missing on main (the work of #11377, which names no pool item), could fit; Elections killed the run without finding the cause. Elections' side notes, not chased: the Puerto Rico ballot lists the municipal board as 23 separate races (Elections' own earlier pull request #11153, which made an at-large election one race, also touched this ballot), and the clock read 12:00 AM on Tuesday after leaving the polls at 7:00 AM; the first is noted on `elections-at-large-count-disagrees-with-per-seat-filing-and-ballot` and the second is filed as `play-clock-reads-midnight-after-leaving-the-polls`. This item was first seen at New Haven, Vermont (bench place key 5048550); Elections did not draw that place, and its check reached the ballot as a resident, which needs no filing.
