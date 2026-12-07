---
id: core-long-run-cash-receipts-year
title: "Fold the cash journal's itemized receipts to a year for the circle and two calendar years for the player's household"
area: core
kind: bug
priority: 1
size: S
status: done
claimed-by: speed/fold-cash-receipts
pr: #7128
blocked-on:
source: added with npm run pool -- add
claimed-at: 2026-11-01T21:16:00.492Z
---

**What.** The cash journal keeps an itemized copy of every payment a followed person makes or receives (core.cashJournal.detailedReceipts, indexed by detailedByOwner), and never drops one. A long save of Ringgold, Louisiana held 209,046 of them at year 18, the fourth largest table, and Chamblee, Georgia gained 38,325 in its second year alone. Balances, account totals and the journal already hold the money itself, and no screen, scene or law reader reads itemized receipts older than a year.

**Rules.** Speed (owner, Oct 29; OWNER-DECISIONS Oct 30 01:55): old records fold once play no longer reads them, and years 97 to 100 hold at most 1.2 times the records of years 1 to 4. Folds are built once each reader's window is agreed with its owner (CTO, Oct 30 04:14): the play-first lane agreed 365 days for dev mode's ledger with the player and household keeping the current and prior calendar year, and the laws lead agreed no law reader needs more. A receipt an open obligation names, and every observer-mode receipt, stay.

**Done when.** A four-year run of the played world (npm run speed:year -- --seed long-1 --years 4, Ringgold, Louisiana) on main and the branch, one process each, keeps dev mode's records proof identical in every table except core.cashJournal.detailedReceipts and its index, with row counts in the PR body; dev-why.test.ts and the M0-04 check (m0-check.ts) pass in drawn places named with their seeds, and dev-why says in plain words when a followed person has no itemized payments in the last year.

**Files.** src/core2/journal-state.ts,src/core2/decision-detail.ts,src/core2/data/parameters.json,src/bench/dev-why.ts

**Notes.** lead: speed. Round four of core-long-run-tables-grow-with-history; reader map in the speed lead's scratchpad r4/round-four-map.json. Lane (Nov 1, 21:15) and laws (21:14) agreed the window.

Nov 2, 01:20 UTC (speed lead, handoff record; the first account is near its weekly limit): branch speed/fold-cash-receipts, head ae0a0d7047 (built on main 15059c66cc), built, reviewed and fixed; folds receipts older than the window into per-person, per-kind yearly totals as the CTO ruled. Its four-year proof against main 15059c66cc is running. Next: proof (only core.cashJournal.detailedReceipts, its index and the new totals may differ), PR, checker by PR number mod 5.

**Notes (Reader, R44, Dec 5).** Evidence only, from Speed's SP33 (#10703 comment 7437915889) and the green-main triage; no status changes and nothing is asked of this item. The test `tests/src/core2/journal-fold.test.ts`, whose own header names this item as its source, is red by seed on main: it fails at Augusta, Arkansas (base seed 581dfed80bd96638, `journal:2025-02-01:6842` named in the receipts but not registered, at the work of core-speed-journal-unposted-fund-changes and its parent, and a different record on main eb0a17a650) and at Portage, Utah (base seed 0a1b2c3d4e5f6071), and the November 29 triage lists it red at New Pine Creek, Oregon (base ca17c5efa6e00332, `journal:2026-02-01:57295`, `docs/coordination/green-main/triage-2026-11-29.md:153` (removed)). Searched `docs/pool/items` for `journal-fold`, the test's name, and for journal near fold: no item names the test except this one by its header; a search of `docs/pool/items` for the three base seeds, `JOURNAL_FOLD_SEED`, `journalIdsNamed` and `registerJournalIdReader` found this item, the speed item above (whose Notes carry the same seeds) and `director-cap-on-scene-repeats`, whose hit is a longer seed that contains one of them; `core-long-run-controlled-sources-required-forever` (in-pr, though its pull request #8440 merged on November 12) is about controlled sources never released and echoes the test's header, not its failure. No open item is about the red. The red is a test red by seed and the CTO's (row 94); Reader did not look for its cause.
