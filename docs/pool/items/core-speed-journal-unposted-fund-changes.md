---
id: core-speed-journal-unposted-fund-changes
title: "A cash posting builds account changes in play only for the accounts it posts to (one owner's 112 funds on every posting)"
area: core
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by: claude/pool-core-speed-journal-unposted-fund-changes
pr: #8433
after:
blocked-on:
model: sonnet
effort: low
root: rc5-full-detail-every-day
lead: speed
source: added with npm run pool -- add
claimed-at: 2026-11-11T01:29:09.178Z
checked: fable 2026-11-10
branch: claude/pool-core-speed-journal-unposted-fund-changes
merged-at: 2026-11-12T22:14:24.721Z
---

**What.** projectCashJournal (src/core2/journal.ts) builds a change record for every fund of every touched owner on each posting, though in play only the posted accounts' changes are read: the totals and latest records loop over the posted accounts, and since core-speed-journal-portfolios-in-play (#6131) the fund writes skip funds that did not move. In Long Hill, Connecticut (seed m7b) one jurisdiction owner with 112 funds gets 7,959 of 57,967 owner postings in 60 days, so the projection allocates about 111 unused records each time, some 5 million a year. The sums over every fund stay, since the residual needs them. With bookkeeping on, the checked path keeps every record for the receipt copy and its checks.

**Cause.** Found in code: src/core2/journal.ts `projectCashJournal` (line 192) builds a change record for every fund of each touched owner on each posting; the item reports 7,959 of 57,967 owner postings in 60 days in Long Hill, Connecticut (seed m7b) hit one jurisdiction owner with 112 funds, about 5 million unused records a year (sums over every fund stay, the residual needs them).

**Fix.** Build change records in play only for the posted accounts (keep one for a posted account with a zero delta, `deltas.has`); with bookkeeping on, keep the full checked path. Prove deep fingerprints identical in Long Hill (m7b) one year and Stanardsville, Virginia (cc91f5444b53bd47) three years.

**Time box.** 3 hours for one Sonnet session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** Speed: a town's year runs in under two minutes; an exact cut keeps every record identical. Bookkeeping is a debug switch: checks and copies run with it on, not in play. No dice: every engine reads the same records in the same order.

**Done when.** A second session, not the builder, plays buildBenchWorld in drawn places, Long Hill, Connecticut (seed m7b, one year) and Stanardsville, Virginia (seed cc91f5444b53bd47, three years) and every deep fingerprint is identical before and after; projectCashJournal's self time in a Long Hill CPU profile falls; tests/src/core2/journal-state.test.ts and the other journal tests and the accounts and finance tests pass.

**Waits on.** Nothing.

**Files.** src/core2/journal.ts, tests/src/core2/journal-state.test.ts

**Notes.** Filed Oct 26 by the speed lead while reviewing #6131. Build it on that branch (claude/speed-journal-portfolios-in-play): main's fund writes still read every fund's change record. A posted account can carry a zero delta, so the record is kept for every posted account (deltas.has), not only for those that moved.

Oct 29 (CTO, second account): claim released; the session that held it ended with the Oct 19 to 29 crews. Branch `claude/speed-journal-unposted-funds` is kept; claiming this item takes it over.

Claimed by next for sonnet-cbfb (Claude Sonnet 5.5 in Claude Code (cloud session), tier mid) (2026-11-11 01:22 UTC) on branch claude/pool-core-speed-journal-unposted-fund-changes.

Released (2026-11-11): the cut as written changes detailed receipts (records proof fails, Long Hill m7b); see the draft PR. Continue on branch claude/pool-core-speed-journal-unposted-fund-changes.

Claimed by next for sonnet-cbfb (Claude Sonnet 5.5 in Claude Code (cloud session), tier mid) (2026-11-11 01:28 UTC) on branch claude/pool-core-speed-journal-unposted-fund-changes.

Released (2026-11-11): re-offered by next after release; see draft PR 8433. Continue on branch claude/pool-core-speed-journal-unposted-fund-changes.

Claimed by next for sonnet-cbfb (Claude Sonnet 5.5 in Claude Code (cloud session), tier mid) (2026-11-11 01:29 UTC) on branch claude/pool-core-speed-journal-unposted-fund-changes.

**Notes (Reader, R44, Dec 5).** Speed's SP33 (#10703 comment 7437915889, 12:24 UTC), the second session's check of this item at the squash commit 6024155dc1 against its single parent 488a35d602, read-only, nothing pushed; not seen in full, and `seen` is NOT recorded: it waits for the CTO (queue row 94, as row 89 did for SP31). Speed ran `npm run speed:year` at those two commits, not on main (row 94 cites `.claude/skills/done-proof/references/seen-in-game.md:43` (removed), which asks for the run on main), and did not build the work (the commit's trailer names another session). Checked and passed: at Long Hill, Connecticut (key 0943580, seed m7b, one year) dev mode's records proof is identical before and after in all 589 tables, 397,762 records on both sides; at Stanardsville, Virginia (key 5175008, seed cc91f5444b53bd47, three years) it is identical in every year, 278,108, 412,200 and 499,526 records on both sides; the core seeds and final dates matched; and `projectCashJournal`'s own time in a Long Hill year-one CPU profile falls from 2,476 ms on the parent to 1,755 ms with the work (722 ms less, one profiled year each, run one at a time). Speed's reading: 722 ms of an 88 s year (87.6 s on the parent, 90.1 s with the work, profiler noise) is under 1 percent, so a small exact cut, not a speedup a player would see; garbage collection was 6.0 s and 7.2 s and Speed did not look into it. Not met, the tests clause: on the work's merge 21 test files ran, 600 tests, 599 pass; `journal-state.test.ts` and `journal.test.ts`, the two the work changed, pass; `journal-fold` fails at Augusta, Arkansas (base seed 581dfed80bd96638) with the receipt record `journal:2025-02-01:6842` not registered, and at Portage, Utah (base seed 0a1b2c3d4e5f6071), where on the merge and on the parent it names the same record. It fails the same way on the parent (the same record at Augusta, and at Portage the same record as the merge), so Speed reads that the work did not cause it; on main (eb0a17a650, where the tests live under `tests/src/core2`) 601 tests ran, 598 pass, `journal-fold` fails at Augusta with a different record and at Portage with a different record from the merge's, and two tests in the outcome-web public-finance file fail (one at Conway, South Carolina, a stopped person still reached and paid; one expects a stopgap row open and finds it resolved); Speed did not run that file against the work, did not read the test's setup and did not look for the cause. The November 29 green-main triage already lists `journal-fold` red at New Pine Creek, Oregon (`docs/coordination/green-main/triage-2026-11-29.md:153` (removed)). The fingerprint pairs ran side by side (two processes at once), which a digest does not depend on, so Speed gives no seconds for them; only the two profiles ran one at a time. Only the item's two seeds were used; no third place, and dev mode's card, journal and trace were not read, because the item does not ask. Two calls are the CTO's: whether a Done when's tests clause is met when the test is red the same way on the commit before (row 94 searched `seen-in-game.md`, `OWNER-DECISIONS.md`, `DECISION-REGISTER.md`, `docs/play-first/LAW.md` and `prior-rulings/` and found nothing on the clause; `OWNER-DECISIONS.md:820` gives a red on main to the standing red-main session), and the `journal-fold` red itself, a test red by seed, not bridged.
