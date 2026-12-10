---
id: laws-federal-bill-first-section-repeals-a-rule-already-at-zero
title: "A federal bill's first section can repeal a rule already at 0 (Granite, Oregon and Kickapoo Site 1, Kansas)"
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
source: added with npm run pool -- add
---

**What.** A federal bill's first section can repeal a rule that is already at 0, so the bill is a repeal of nothing. Congress's C19 (comment 7437036329) read the played world to June 19, 2025 and found two: at Granite, Oregon, Senate bill S. 3 (failed) section 1 repeals shorter federal mandatory minimums a month after the enacted H.R. 3 set that rule to 0 (effective 2025-02-21); at Kickapoo Site 1, Kansas, H.R. 4 (dated 2025-01-26, failed) section 1 repeals the power-plant carbon limit after a Presidential order row set it to 0 (effective 2025-01-21), and `tests/src/core2/traded-sections-need-a-law.test.ts` fails there on main for exactly this. The test's Kickapoo failure is listed on the Nov. 29 green-main triage. Seen: Congress reading the bills of the played world to June 19, 2025 at Granite, Oregon, Ashland, New Hampshire, Liyu and Lino Lakes, and running the named test at Kickapoo Site 1, Kansas.

**Cause.** Measured: Congress's C19 read every bill through the bench's bill paper at Lino Lakes, Minnesota, Granite, Oregon (seed 72f8a9a8593f0f7231df63ce5ba7f021105668c1f4b285d4b088210c1b3f2b2d), Ashland, New Hampshire and Liyu, Northern Mariana Islands, and ran the test at Kickapoo Site 1, Kansas (seed 0cf71112d131311a0b418c26f0033c8fe15db50f63a33e4809aba42621e331ab); the two repeals above are the first section of a federal bill, and C19 evaluated `lawNeedsChange(federal, US, repeal)` at the end of its run, not at filing, and it was false for Granite's rule then; the row dates are the evidence for Kickapoo, where the Presidential order's row (effective 2025-01-21) predates the bill (2025-01-26) and for Granite, where H.R. 3's row (effective 2025-02-21) predates S. 3 (2025-03-21). `ownSections` (src/core2/modules/legislature.ts:5787) filters a bill's own sections with `lawNeedsChange`, and with the filter removed the test fails at Lino Lakes too, so the filter is what keeps the other sections clean; the first section of these two bills is not one `ownSections` offered. Reader read ten lines around two places: legislature.ts:6003, where `ownSections` picks a section a holdout member trades for, which is a section past the first, and world-legislating.ts:1611, where each filing group's `needsChange` is `lawNeedsChange` at the federal or state level, which is the filing-side check. Reader did not trace either bill's filing path and cannot say why a bill got past that check. C19 also saw that its Ashland case was an artifact of comparing with the run's latest row rather than the row at filing.

**Fix.** Trace how each of the two bills (S. 3 and H.R. 4) got its first section past the filing group's `needsChange` (src/core2/modules/world-legislating.ts:1611), then close that path so a bill never opens with a repeal of a rule already at 0. Add no second filter and no new engine.

**Time box.** 3 hours

**Rules.** One rule, all 56 places: a bill never repeals a rule its body's law does not hold, at any level and in any place. An effect is a read, not a record: the repeal reads the law in force at filing.

**Done when.** A second session runs tests/src/core2/traded-sections-need-a-law.test.ts at Kickapoo Site 1, Kansas (seed 0cf71112d131311a0b418c26f0033c8fe15db50f63a33e4809aba42621e331ab) and at a drawn place it names with its seed and sees it pass, and reads the bills to June 19, 2025 at Granite, Oregon (seed 72f8a9a8593f0f7231df63ce5ba7f021105668c1f4b285d4b088210c1b3f2b2d) and sees no bill's section repeal a rule already at 0.

**Waits on.** Nothing.

**Files.** src/core2/modules/legislature.ts,src/core2/modules/world-legislating.ts,tests/src/core2/traded-sections-need-a-law.test.ts

**Notes.** Filed by Reader, R41, Dec 5, from Congress' C19 (comment 7437036329). Twin search of docs/pool/items by file contents, no cut-off, for "repeal", "traded-sections-need-a-law", "Kickapoo", "limit-power-plant-carbon" and "mandatory minimums": core-world-files-repeals-of-rules-not-in-force (merged; the item whose check C19 ran, whose filter covers a bill's sections past the first), laws-federal-repeal-cannot-remove-a-value-that-was-not-there (merged; a repeal cannot remove a value, a different defect) and law-levels-starting-law-repeal-audit (done; an audit of starting laws) were read by title and Done when; none names a federal bill's first section repeating a rule already at 0 or the Kickapoo failure. For the CTO, not this item's fix: C19 notes the test compares with the latest row at the run's date, so a row that takes effect after a bill's filing could trip it; C19 did not see that at the test's two places.

**Notes (Reader, R43, Dec 5).** A possible town-level instance, from Congress' C20 (#10703 comment 7437442700): at Georgetown, South Carolina (seed 31684edae4d438e4, main eb0a17a6504) the council's Ordinance 2025-3 (Karen Stein) ended `moot` (run 5), and its paper shows `beforeValue 0` and `afterValue -1`, a repeal of a rule that was not in force; in run 4 Congress also saw the same repeal come up as a new ordinance at three meetings (2025-3, 2025-4 and 2025-5, each by Karen Stein). Neither was traced, so whether this is the same cause as the federal cases above (a first section that asks for a change the law does not need) or the town filers' own check is not known; this item's title says federal and its Fix names the federal filing group's check, so a builder reads this note first and widens or splits the item. Searched `docs/pool/items` for moot, repeal and the three-meetings repeat: laws-session-passes-moot-and-opposite-bills (done; a state session passing bills that restate the law in force) is the nearest and covers the state session, not a town ordinance.
