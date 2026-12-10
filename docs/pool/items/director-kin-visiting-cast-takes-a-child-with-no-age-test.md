---
id: director-kin-visiting-cast-takes-a-child-with-no-age-test
title: "A new-baby scene casts the player's 4-year-old son as the visitor who asks to look after the baby, because the kin-visiting cast has no age test (Cody, Wyoming)"
area: director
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

**What.** A new-baby scene casts the player's own 4-year-old as the visitor who asks to look after the baby. At Cody, Wyoming (seed 70f53ff8b3d0, a creator life aged 29, played on main a0a4af0980f), on March 12, 2025 at 7 AM, the player's son Elias, 4, asks "Will you let me watch Emily one afternoon so you and Brian can sleep?" in a new-baby scene (piece scene-talk.state-ask.will-you-let-me-watch-kid-one-afternoon-so-you-and-partner-can-sleep), per Story A's SA20 (#10703 comment 7440494014, read-only). Story A matched Elias by name in a rebuilt world, so his age is not a read of the played record. In Story A's other four lives every teller of news was 13 or older. The cast is not the news-teller cast that the item director-small-child-cast-to-tell-adult-news fixed: Story A reads it as the new-baby situation's visitor role, filled by kin-visiting, which has no age test. The line is an offer and tells no news of politics, money, law or work, so whether it breaks the floor depends on which reading governs, which Story A left to the CTO. Seen: Story A's SA20 in the browser, a creator life played for 60 days, one scene read at 7 AM on March 12, 2025.

**Cause.** Found in code: src/director/scheduling.ts lines 628 to 645, the kin-visiting case, takes any living kin of the player that the cause record does not name (and who is not already taken), closest first, with no age test. The new-baby situation's visitor role fills from it (src/director/data/situation-types.json lines 4524, 4548 and 4566). The floor directorCircumstanceNewsTellerMinAge (13) is passed in at src/director/ledger.ts line 1742 and read only in circumstancePicks (src/director/circumstance.ts, lines 693 to 698), which the kin-visiting cast does not go through. Reader read these lines on main; Reader did not run it and did not trace the played scene's cast by record id.

**Fix.** The fix is not chosen, because whether a child may say an offer is the CTO's to decide. Reader's reading of two ways: add an age test to the kin-visiting case so a child under the floor is not cast as a visitor; or leave a child's offer to look after a baby as a scene a child can say, and say so where the floor is written. The lead picks.

**Time box.** 2 hours

**Rules.** No hand-written player text in code: the line is the bank's and the code only decides who is cast. One rule, all 56 places. Ask why: the cast is tied to the kin record that names who is not a parent.

**Done when.** A second session plays creator lives at a drawn place it names with its seed, where the player has a newborn and an older child under 13, for 60 days with Day pressed each morning, reads every new-baby scene, and sees no child under 13 cast as the visitor, or sees one and says whether the CTO ruled such an offer allowed.

**Waits on.** Nothing.

**Files.** src/director/scheduling.ts,src/director/circumstance.ts,src/director/data/situation-types.json

**Notes.** Filed by Reader, R50, Dec 5, from Story A's SA20 and the deputy's row 101 (#11550), which asks for this item after a twin search starting with words-new-baby-visit-cast. Twin searches of docs/pool/items by file contents, each counted in full: kin-visiting (1 file, words-new-baby-visit-cast, done, #8082: it added the fill so the visitor is never the baby or a parent, read by What and Done when; it names no age); kin-visit (2 files: that one and core-kin-visits-by-distance, open, visits to relatives falling with travel time, read by title, a different matter); new-baby (6 files, read by file name: director-no-scene-without-a-purpose, words-reads-wrong-nov10-b, words-scene-ending-writes-its-record, words-scene-ending-writes-its-record-part-3-keep-nothing-kinds, words-new-baby-visit-cast and words-played-talks-on-their-day); under the floor (13 files, by file name); NewsTellerMinAge (1 file) and under 13 (1 file), both director-small-child-cast-to-tell-adult-news (merged, #9037: the floor for news tellers in circumstancePicks, read by Done when and Notes, where Reader added SA20's result); 4-year-old (5 files) and young child (4 files), by file name, none a child cast in a scene; age test (7 files, by file name); Elias (0 files). No item names the kin-visiting cast taking a child, so this stands apart from #9037, whose fix runs through a different path.
