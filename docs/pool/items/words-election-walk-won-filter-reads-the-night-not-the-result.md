---
id: words-election-walk-won-filter-reads-the-night-not-the-result
title: "The election walk's --want won filter tests the night's lines for 'you won', so it passes over won nights that close with 'You take it.' (Independence, Indiana and Beaufort, North Carolina)"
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
source: Reader, R29, Dec 4 (Congress's SA14 grade, #10703 01:17 UTC, comment 7429131800; deputy R29 line)
---

**What.** The walk the Story graders use to find won nights decides whether the filer won by reading the night's text, so it throws away won nights that do not say "you won". In Congress's SA14 grade the walk passed over Independence, Indiana and Beaufort, North Carolina as "the filer did not win the race" because those nights close with "You take it.", although the scene's own record says the filer won. Once the new closers drop "for {office}" and "You won." is shut off at several seats, a words filter passes over every win at several seats, and the graders would see only one-seat wins. Seen: a `--want won` walk at Independence or Beaufort printing "the filer did not win the race" for a night whose call line reads "You take it."

**Cause.** Found in code: scripts/words/election-walk.ts (lines 317 to 321) passes a place over when no night line matches `/you won/i`, and the `family-loss` and `chair` wants (lines 310 to 314) test `/you (won|take)/i` the same way. A night's closer is Story's wording and varies, while the result is a record the night's own builder reads (src/bench/election-night.ts, the race's winners and `result.winnerId`). So the filter's answer changes whenever a closer is reworded, and is wrong whenever one does not say "won".

**Fix.** In the walk, decide that the filer won from the race's result record, the same winners list the night reads, not from the night's words, and do the same in the `family-loss` and `chair` checks. Leave the walk's printed lines as they are. Developer tooling only: nothing in shipped play changes.

**Time box.** 1 hour for one Sonnet session at medium.

**Rules.** One engine per mechanic: the walk reads the record the night reads. No hand-written player text in code. One rule, all 56 places: draw places and name those passed over, as the walk does.

**Done when.** In a drawn place where the filer wins and the night closes with "You take it." (named with its seed), the walk with `--want won` plays the place instead of passing it over, and a test shows the filter reads the result record: it passes a won race whatever the night's closer says and passes over a lost one. A second session runs the walk at five drawn seeds nobody chose and reads which places it played and which it passed over.

**Waits on.** Nothing.

**Files.** scripts/words/election-walk.ts, src/bench/election-night.ts

**Notes.** Filed by Reader, R29, Dec 4, from the deputy's find. Searched the pool for "election-walk": no item names it. It does not change what a player sees; it changes which nights the Story graders get to read. SB7b (#11469, up Dec 5, 04:48 UTC) deletes the closer "You take it." that the Done when above names. Once SB7 merges, a won night at several seats closes with "You are one of the {seats} winners." or a sibling, and a one-seat win with "You won.", so the place to name in the Done when is a drawn place where the filer wins and the night closes with one of those, not "You take it.". The fix stays as written: the walk reads the result record, so it does not depend on which closer the night uses (deputy R32, Dec 5; nothing else in the item changed).

**Notes (Reader, R44, Dec 5).** From Story B's post on #11469 (SB7 round 4, #10703 comment 7437974566, head `da8b7108440`): `scripts/words/election-walk.ts` (about lines 310 to 321) counts a won night by `/you (won|take)/i`, and round 4's new one-seat closer, "Your term begins on {date}.", does not match it; Story B asks Reader to read it. Reader read lines 305 to 325 of scripts/words/election-walk.ts on main on December 5: the `--want won` check passes a place over only when no line of any step matches `/you won/i`, and the `family-loss` and `chair` checks pass a place over when any line matches `/you (won|take)/i`. So this is the item's own cause: the filter reads the night's words, and a night whose closer changes changes what it plays. Whether a round 4 won night would be missed is not shown by this: the one-seat won openers Story B quotes, "You won the race for Mayor, and every ballot is counted." and "The race for Mayor is decided, and you won it.", contain "you won" and would match. But the unopposed won lines in the same post, "You ran unopposed for Sheriff and won it." and "Nobody ran against you for Sheriff, and the count is in.", match neither `/you won/i` nor `/you (won|take)/i`, so an unopposed won night whose lines are those and "Your term begins on {date}." would be passed over by `--want won`; Reader did not play one. No change to this item's Fix: the walk reads the result record, so it does not depend on which closer a night uses. Searched `docs/pool/items` for `election-walk`: this item and two victory-night items (supporters looked up by the seat won; a reply after a press) that mention the script and are about other causes.
