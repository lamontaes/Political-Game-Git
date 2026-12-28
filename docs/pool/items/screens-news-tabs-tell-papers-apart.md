---
id: screens-news-tabs-tell-papers-apart
title: "Each News tab names its paper by the words that tell it apart"
area: play
kind: bug
priority: 2
size: S
status: in-pr
standard: 2
claimed-by: claude/news-tabs-tell-papers-apart
pr: #11692
after:
blocked-on:
lead: screens
model: sonnet
effort: low
root: none
source: CTO, Dec 11, from #10534's pictures (crew thread, comment 7609741088)
merged-at:
claimed-at: 2026-12-11T05:00:00.000Z
---

**What.** The News outlet tabs cut every long name to a few letters, so the player can't tell the town's papers apart. In `news-after.png` (Coral Bay, U.S. Virgin Islands, seed edce2c3e-6468-426c-b6d3-7404dcbfb73f, CI run 48707801597, main at #10534's head eeeb94f3cab) four papers read "Coral Ba…", "Coral …" and "Coral B…"; in the every-menu picture (Ironton, Wisconsin, seed 87f4848b-0e81-4041-b9a6-319ab7d6b3ce, same run) four read "Ironto…". The ui-look scan doesn't flag it, because a cut that ends in an ellipsis passes.
Seen: News, the outlet tabs above the paper, each tab a word the player can tell apart.

**Cause.** Found in code: a town's paper is named "{town} {masthead word}" (`src/core2/press-staff.ts`, `outletName`), so every paper's name opens with the same words; `src/bench/ui/news-board.mjs` (`newsBoard`) labels each tab with that whole name; and `src/bench/play.css` (`#sheet-body .news-board .tab`) keeps the tabs on one row by the owner's S24 ruling (Dec 1: "Nation" alone on a second line), shrinking a long name and cutting it with an ellipsis, which leaves only the shared town words.

**Fix.** Label each tab by the words that differ: a name drops the longest run of whole opening words it shares with another tab's name, as long as a word is left, and a label that would match another's keeps its full name (`src/bench/ui/tab-labels.mjs`, `tabLabels`). The tab's hover title and the masthead keep the full name. The tabs stay on one row; nothing in the press engine changes.

**Time box.** 2 hours

**Rules.** Screen to mock: the News mock shows the outlets as tabs on one row (owner, Dec 1, S24). No hand-written player text: the labels are the outlet records' own names, shortened. One rule, all 56 places: the rule reads the names, never a place.

**Done when.** A second session, in a drawn place and seed it names, opens News in a town with two or more papers and reads every tab whole, each one different from the others, with the paper's full name over its page; `tests/src/bench/news-tab-labels.test.ts` passes.

**Waits on.** Nothing.

**Files.** src/bench/ui/tab-labels.mjs (new), src/bench/ui/news-board.mjs, tests/src/bench/news-tab-labels.test.ts (new)
