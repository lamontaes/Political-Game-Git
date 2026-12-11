---
id: director-small-child-cast-to-tell-adult-news
title: 'A 4-year-old son "has been reading who filed for town board member" and tells his mother "Kiara, sit down a second"'
area: director
kind: bug
priority: 2
size: S
status: merged
standard: 2
claimed-by: opus-lr
pr: #9037
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: Playtester P1, Nov 13
claimed-at:
merged-at: 2026-11-13T08:31:30.998Z
---

**What.** Commack, New York (creator life, age 29, bench seed 84f2626c-06e2-4b64-95cc-ab59382b866b, main 5e68cde1). On Feb 4, 2025: "Oscar Wise has been reading who filed for town board member before you did." / "Kiara, sit down a second. Before you filed, incumbent Idris Rivas put in for town board member." People shows "Oscar Wise / Son · Age 4 / … Born in Commack, New York in 2021." A preschooler reads the filing list and briefs his mother on it.
Seen: the talk at home in which a household member tells the player news from the records.

**Cause.** Found in code: src/director/circumstance.ts `poolOf`, source `own-household` (about line 466), returns every member of the player's household but the player, with no age check. `circumstancePicks` then scores them on tie and sociability, so a close young child can be cast. Every circumstance row that draws on `own-household` (src/director/data/circumstances.json: `rival-known-late`, the news read at home, the race told) can cast a child too young to have read or heard the record.

**Fix.** Cast a person for a circumstance only if they are old enough to know of its record. Add one age floor to the director's parameters (TUNABLE, with its spread) and apply it in `poolOf` to every source. A row whose record a child can know (a birthday, a school year) may lower it on its own row. The `{who}` of the lead and the speaker of the talk come from the same filtered cast.

**Time box.** 2 hours for one Sonnet session.

**Rules.** scene-standard: roles are cast from the world, and the cast must be able to know what they say. One rule, all 56 places: the floor is a parameter, read for every row.

**Done when.** A second session, on main, plays new lives in a drawn place each (creator lives with young children, and 17-year-olds with young siblings) for two months, takes a screenshot of every talk at home, and finds none cast to a household member under the floor. tests/src/director/circumstance.test.ts checks the cast's age on every scene it opens.

**Waits on.** Nothing.

**Files.** src/director/circumstance.ts, src/director/data/circumstances.json, tests/src/director/circumstance.test.ts

**Notes.** Built by the Life records builder (opus-lr), Nov 13, to Fable A's rule 28 (07:51Z): under 13, never cast to tell news of politics, money, law or work. The floor is `directorCircumstanceNewsTellerMinAge` (13), read in `circumstancePicks` where every source's cast is checked; rows whose news a child can know say `childMayTell`. The check is `tests/src/director/child-teller-floor.test.ts`, not circumstance.test.ts, so it runs in minutes.

**Notes (Reader, R50, Dec 5).** Not recorded as seen; the record is held for the CTO (queue row 101), and this item stays `merged`. From Story A's SA20 (#10703 comment 7440494014), read-only, no branch. The lives ran on `a0a4af0980f`, whose `src`, `data` and `scripts` match main `3805450f214`. Story A played five lives in the browser at 1440 by 900 for 60 days each (January 20 to March 21, 2025), pressing Day each morning: two creator lives aged 29, Cody, Wyoming (seed `70f53ff8b3d0`; spouse Brian 31, son Elias 4) and Thomson, Illinois (seed `29883ea9945e`; parents Daniel 49 and Kelly 47, Morgan 8, Dakota 17), and three drawn adult starts aged 18, Glen Dale, West Virginia (seed `468a920903ca`), New London, Iowa (seed `3ef2dad3fbb6`) and Enfield, New Hampshire (seed `74799ceb5fd9`). Nine of its first twelve drawn places had no child under 13 and were passed over. In four of the five lives every teller of news was 13 or older (Lucia, 13, is at the floor). In the fifth, at Cody on March 12, 2025 at 7 AM, the player's son Elias, 4, asks "Will you let me watch Emily one afternoon so you and Brian can sleep?" in a `new-baby` scene (piece `scene-talk.state-ask.will-you-let-me-watch-kid-one-afternoon-so-you-and-partner-can-sleep`). Story A matched Elias by name in a rebuilt world, so his age of 4 is not a read of the played record. Story A reads the cast as the situation type's `visitor` role filled by `kin-visiting` (`src/director/scheduling.ts`, lines 628 to 645, which Reader read on main: it takes any living kin the cause record does not name, with no age test), not through `circumstancePicks` (`src/director/circumstance.ts`, where the floor is read around line 696). The line is an offer and tells no news of politics, money, law or work, which is what this item's Notes say the floor covers; by the Done when's own words ("none cast to a household member under the floor") it is a failure. Story A did not decide which reading governs; that is the CTO's. Two clauses cannot be done as written: a 17-year-old start is impossible (Story A cites `PLAYER_MIN_AGE`, 18, `src/bench/world.ts` line 151; Reader did not read it), and `tests/src/director/circumstance.test.ts` has no age check, so the Done when's last sentence does not hold as written; it also gave no verdict in 20 minutes on main (started 14:47:40 UTC, stopped by `timeout` at 15:07:40, exit 124), which Story A reads as a red for the CTO and not a verdict. Story A also lists a case it calls overtaken, not failed: the item's own place, Commack, New York (seed `84f2626c-06e2-4b64-95cc-ab59382b866b`), has drifted, so the 29-year-old creator there lives alone and there is no Oscar Wise. The check this item's Notes name, `tests/src/director/child-teller-floor.test.ts`, passed on main at Bienville, Louisiana (seed `96edf5f9d43f1b195de3:0`; 1 test, 28 s), where without the floor a 10-year-old tells the notice and with it an adult aged 34 does, from a cast built by hand. The `kin-visiting` cast is filed apart as `director-kin-visiting-cast-takes-a-child-with-no-age-test`. Story A's pictures are under `test-results/proof/sa20/`, out of Git.
