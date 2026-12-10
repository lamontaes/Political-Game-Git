---
id: speech-state-stand-needs-own-revenue
title: "A state or territory seat can offer a stand on a tax its own budget doesn't collect"
area: laws
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
blocked-on:
source: CTO, Dec 10 (Duet's 5:00 PM finding on #10703)
claimed-at:
after:
lead: laws-effects
model: sonnet
effort: medium
root: none
checked:
branch: claude/pool-speech-state-stand-needs-own-revenue
---

**What.** A town's or county's seat offers a stand on the grocery sales-tax exemption only where its own budget collects a general sales tax. A state or territory seat has no such check. Today every world's states collect one, so nothing shows. But laws are reversible, and a world whose laws end a state's sales tax would still let its governor speak for the exemption.
Guards: a governor's or territorial governor's speech never offers a stand on a tax that state's own budget no longer collects.

**Cause.** Found in code: by Duet (#10703, Dec 10, 5:00 PM). `contestStands` in src/core2/contest-positions.ts reads src/core2/data/campaigns/local-question-records.json, which needs `revenue: generalSalesTax` for this question, but only for local seats. `contestStands` and `standsAt` (src/director/speech-outline.ts) read no such line at the state level.

**Fix.** One rule at every level: a seat offers a stand on a revenue question only where its own budget collects that revenue. Make `contestStands` and `standsAt` read the same `generalSalesTax` line (and any other `revenue:` requirement) for state and territory seats.

**Time box.** 2 hours for one Sonnet session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** The engine decides from the world's own budget, never a list of places. One rule at every level.

**Done when.** A second session, not the builder, checks this in a played world (buildBenchWorld) at a drawn place. After the state's general sales tax is repealed through the game's own law path, the governor no longer offers the grocery exemption. With the tax in force, the governor still does. The test names the place and seed.

**Waits on.** Nothing.

**Files.** src/core2/contest-positions.ts (`contestStands`), src/director/speech-outline.ts (`standsAt`), src/core2/data/campaigns/local-question-records.json, data/research/powers-catalog/question-powers.json.

**Notes.** Dec 10: Story's Guam example (a governor speaking on the grocery exemption) matches the world, since Guam collects a general sales tax there. This is the empty-today gap Duet named.
