---
id: core-long-run-tables-grow-with-history-part-2-durable-log-and-speech
title: "Fold the durable log and speech retellings"
area: core
kind: bug
priority: 1
size: M
status: open
claimed-by:
pr: #8292
after:
blocked-on:
lead: speed
source: split from core-long-run-tables-grow-with-history in the pool redo, Nov 10, 2026
standard: 2
model: opus
effort: medium
root: rc5-full-detail-every-day
checked: fable 2026-11-10
claimed-at:
merged-at:
---

**What.** Two tables keep a row per event forever: the durable log (10,438 to 149,782 rows between years 1 and 6 in Ringgold, Louisiana) and speech retellings (1,088 to 95,783). Fold what still grows into a summary once play no longer reads the detail; the speech half was folded after this was measured. Keep what the person card, the director, the journal and the trace read, and keep the player's own and the people they deal with whole.

**Cause.** Measured: `npm run speed:year -- --seed long-1 --years 100` (Ringgold, Louisiana) table counts at years 1 and 6; the durable log is in src/core2/state.ts and speech retellings are in src/core2/modules/speech.ts.

**Fix.** Speech retellings are already folded on main (`forgetOldRetellings`, src/core2/modules/speech.ts line 309; item core-long-run-speech-retellings-fold is done), so do not build that half. For the durable log, re-measure first on current main: `npm run speed:year -- --seed long-1 --years 6 --out <file>` and read core.durableLog per year. Then read the retention that already exists (src/core2/decision-detail.ts drops condensed circle decisions after `circleActRetentionMonths`) before proposing anything. If the log still grows year over year, name every reader of the rows that grow, agree each reader's window with its owner, and fold rows older than it into a summary those readers read instead. If it does not grow, write the per-year counts in this item's Notes and close it with no code change.

**Time box.** 5 hours for an Opus session.

**Rules.** Speed and the Oct 29 22:45 ruling (a country's year, for hundreds of years). Replace, never layer: a fold replaces the rows it summarizes. Whatever play reads (a screen, a decision, the director, the journal, the trace) still reads the same answer from the summary. Ask why: the player's own records and the people they deal with keep their reasons.

**Done when.** A second session runs `npm run speed:year -- --seed long-1 --years 6` in Ringgold, Louisiana (a drawn place) and sees the durable log and speech retellings flat across years, the card, journal and trace answering the same as before for the first year, and dev mode's records proof identical outside the folded tables.

**Waits on.** Nothing.

**Files.** src/core2/state.ts, src/core2/modules/speech.ts, tests/src/core2/speech-retellings-fold.test.ts, scripts/speed-years/run.ts

**Notes.** Not seen in the game (2026-12-05, Speed): Ringgold, Louisiana, seed long-1, main 07bc000abb: Recorded by Reader from Speed (SP32, comment 7437034252): six years at Ringgold, Louisiana (key 2264905), the train's fold of #8292 (555960a242) against its first parent (5592e3cba9), one process per commit, and main 07bc000abb for context. The durable log is not flat across years: with the work it rises from 5,450 to 41,176 rows over six years against 47,021 without it, and the retellings swing (139, 158, 453, 112, 853 and 34) without growing. The records proof differs in 4 of 594 tables, not only the folded ones: one table (the campaign queue's world part) in year one, and the durable log, logByKind, logByPerson and the campaign queue's world part in years two to six; the other 590 are identical. Not checked: the card, journal and trace in dev mode, and the item's own check of a year-old circle gift's id in the trace. Speed saw no effect from the speech half in this comparison, did not build the work, and ran the machine through two restarts that killed runs at year three, so the figures are from the third attempt and the seconds are not comparable
