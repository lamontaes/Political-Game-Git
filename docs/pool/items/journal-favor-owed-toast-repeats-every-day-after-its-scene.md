---
id: journal-favor-owed-toast-repeats-every-day-after-its-scene
title: "The Journal's favor-owed toast prints on ten to fourteen consecutive days (Georgetown, South Carolina)"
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

**What.** A Journal toast, "{other} helped me, and I owe it.", printed on each of ten consecutive days in Congress' run 5, and on fourteen days and then twice a day in its run 4, where once would be expected. Congress' C20 (#10703 comment 7437442700) saw it at Georgetown, South Carolina (seed 31684edae4d438e4, main eb0a17a6504): in run 5 the toast "Karen Stein helped me, and I owe it." printed every day from February 5 to February 14 (ten days), and run 4 showed it for fourteen days and then twice a day. Congress saw only the toast, not what produced it (in run 5 a scene from Karen Stein before the February 4 meeting asked for the player's vote and the walk pressed its first reply, and the toast began February 5; Congress did not tie the two), and it was seen while checking another item and was not traced; it is not part of that item. That the toast follows a scene that ended with a favor owed is Reader's reading of the bank piece's kind prefix, not something Congress saw. Seen: Congress playing the Advanced start at Georgetown, South Carolina and reading the Journal toast on consecutive days.

**Cause.** Needs cause. The toast's words come from the Journal bank piece `journal.scene-line-favor-owed.other-helped-me-and-i-owe-it` (data/english/parts/journal.json, for a record whose kind starts `scene-ending:favor-owed`), per Reader's read of the bank. Two readings fit and neither was checked: the same favor-owed record is shown again on each later day, or a new favor-owed scene ending is written each day (in run 4, the one with the fourteen days, the same Karen Stein repeal also came up as a new ordinance at three meetings, which fits a new ending each time). Reader read neither the journal code that picks the record nor the records themselves.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** Ask why: every proof answers why by record, and a line the Journal prints more than once should name the record that made it print again.

**Done when.** A second session plays a scene that ends with a favor owed in a drawn place it names with its seed and sees the toast print once per favor, or sees which record makes it print each day and why.

**Waits on.** Nothing.

**Files.** data/english/parts/journal.json,src/director/journal.ts

**Notes.** Filed by Reader, R43, Dec 5, from Congress' C20 (comment 7437442700). Twin search of docs/pool/items by file contents, no cut-off, for the toast's words, favor-owed, scene-ending and a toast printed on consecutive days: gov-favor-owed-only-when-it-carried (in-pr; a favor spent once, a different defect), words-scene-ending-writes-its-record and its parts 1 to 4 (open; a scene ending writes its record), play-journal-pop-up-appears-over-a-scene (in-pr; a pop-up over a scene) and words-journal-household-lines were read by title and What; none names a favor-owed toast printed on many days.
