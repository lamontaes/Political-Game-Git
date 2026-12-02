---
id: elections-parties-members-count-counted-people
title: "The Parties page's Members counts only the full people tied to a party; counted voters hold no party"
area: elections
kind: wiring
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: governing
model: opus
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** The Parties page says how many members a party has here from the ties of full people only (Marietta OH, replay of Dec 1, 2026: Democratic 11 and Republican 57 in a town of 13,051). Counted voters carry a lean and a party activity but no party tie, and take a party only at the ballot from their lean. Seen: the Parties page's Members row, which counts only full people today.

**Cause.** Found in code: src/bench/government.ts:266 (members = partyMemberIds(api, row.id).length in partyFacts) and src/core2/modules/parties.ts:751 (partyMemberIds reads the ties of full people); src/core2/counted-groups.ts and src/core2/electorate.ts hold counted voters' lean and partyActivity but no party tie.

**Fix.** Give counted voters the party read the full people get (their lean to the party whose side it is on, as the parties module weighs a full person), counted by place, and let the page add that count to the full people's, so the one-model-two-tiers rule holds. Needs the Elections owner's design on whether the count is shown as an estimate.

**Time box.** 4 hours

**Rules.** one-model-two-tiers; no-dice: a counted voter's party follows their lean, never a roll

**Done when.** A second session opens the Parties page in the running game at a drawn place and seed nobody chose (named in the check) and the Members row equals the full people plus the counted voters whose lean puts them in that party, and the same count is the one the voting engine reads for that party's base.

**Waits on.** Nothing.

**Files.** src/bench/government.ts, src/core2/modules/parties.ts, src/core2/counted-groups.ts

**Notes.** Reader, Dec 2: found auditing the screens the Dec 1 audit never read (the 60-minute default of the CTO? asked at 12:06 AM ET on the crew thread). No screen shows a different number, so this is an engine gap, not two screens disagreeing.
