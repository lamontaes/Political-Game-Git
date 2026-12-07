---
id: tests-law-effect-scene-wants-cost-or-paid-but-line-says-took
title: "The law-effect scene test wants the word cost or paid, and two played bank lines say took from your household"
area: laws
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: laws
model: sonnet
effort: medium
root: none
source: Reader, Dec 4 (read while looking at the circumstance test's red)
---

**What.** `tests/src/director/law-effect-scene.test.ts` expects a line about a law that cost a household money to match `/cost|paid/`, and one about a refund to match `/back/`. In the bank, the law-effect scene's `effect-learned-self` pieces in `data/english/parts/scene-words.json` include four cost lines with neither word ("{law} took {cost} from your household.", "Your household is out {cost} because of {law}." and the two topic versions) and four refund lines without "back" ("returned" and "received", two each). Whether the filled-in dollar text ever carries those words is not checked. I did not run the test this hour. Seen: by reading tests/src/director/law-effect-scene.test.ts and data/english/parts/scene-words.json.

**Cause.** Found in code: tests/src/director/law-effect-scene.test.ts, where the direction check at the dollar line (lines 108 to 112) is a word list, and the bank has lines that say the same thing in other words ("took", "from your household"). A drawn household told by one of those eight lines fails the check, though the line is right.

**Fix.** Check the direction from the record, not from a word list: the test reads the learned record's moved amount and checks the told line came from a bank piece for a cost when the amount is below zero and a piece for a refund when it is above. Do not add words to the bank to satisfy the test. Editing a test needs a line from the CTO on the crew's thread for that exact pull request.

**Time box.** 1 hour, one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** Fix the cause, not the check: no skip, no loosened pattern that lets a wrong line through. One rule, all 56 places: the test draws its places and names the ones it passes over.

**Done when.** The test passes at two drawn places and names the places it passed over. The direction check also fails when run on a scratch copy that swaps the two directions of one told line. A second session runs the test on main and sees it green.

**Waits on.** A CTO line allowing the test edit.

**Files.** tests/src/director/law-effect-scene.test.ts, data/english/parts/scene-words.json

**Notes.** Dec 4. A different item from the cleanup in the item about enacting the law through dev mode (it changes how the test opens, not what it asserts). Searched the pool for "law-effect", "took" and "household" first.
