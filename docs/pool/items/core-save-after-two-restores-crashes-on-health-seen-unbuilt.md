---
id: core-save-after-two-restores-crashes-on-health-seen-unbuilt
title: 'Saving a world that was saved and restored twice throws "Snapshot can''t save a symbol" in the health runtime'
area: core
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: speed
model: sonnet
effort: medium
root: none
source: found by Speed while checking a news-engagement lead (SP4), Dec 2 2026
---

**What.** In a played world, saving, loading and saving again can stop saving. At Carolinas Heights, Northern Mariana Islands (seed b6b85ee9514f8f0a), `snapshotWorld` then `restoreWorld` on day 0, again on day 10, then a third `snapshotWorld` on day 40 throws "Snapshot can't save a symbol at $.parts.health-runtime.seenUnbuilt.key.marker." (src/core2/snapshot.ts:138). Seen: a player who saves, loads and plays on cannot save a third time, which breaks "saving a played life and continuing it" (owner, Nov 15).

**Cause.** Needs cause. Ruled out: a straight run to day 40 with a snapshot at days 0, 10, 25 and 40 and no restores saves fine; one snapshot and restore on day 0, then a snapshot on day 40, also saves fine (so it takes two restores). The failing key is the health runtime's `seenUnbuilt` map (src/core2/modules/health.ts:229, filled in `admitUnbuilt` at line 1028), which is keyed by each unbuilt-holder engine object (src/core2/husk-promoters.ts:118) that carries a `marker` function the snapshot cannot encode. Not yet found: why it saves with no restore or one restore and not after two. A likely shape for the fix, once found: keep `seenUnbuilt` out of the saved part, since it is rebuilt on the first day after a restore. Print next: the size of `seenUnbuilt` and whether the health part's save skips it, before and after each restore.

**Fix.** None until the cause is found.

**Time box.** 1 hour for one sonnet session, after the cause is found.

**Rules.** Wire to the world: a world saved, loaded and run on saves again through the same snapshot, at every place; saves stay working (owner, Nov 15).

**Done when.** A second session runs the new test in the running game's world: it saves, restores, runs 10 days, saves and restores, runs 30 days and saves again (a drawn place, seed named), with no throw, and the restored world's health records match a world that was never restored.

**Waits on.** Nothing.

**Files.** src/core2/modules/health.ts, src/core2/snapshot.ts, tests/src/core2/save-after-two-restores.test.ts (new)
