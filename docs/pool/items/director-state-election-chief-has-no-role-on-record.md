---
id: director-state-election-chief-has-no-role-on-record
title: "A state election chief who files a federal candidate has no role on record, so the oath says only their name"
area: director
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: elections
model: sonnet
effort: medium
root: none
source: Reader, R22, Dec 4 (read-only, comment 7421519311 on the crew's issue)
---

**What.** At two of three federal seats the officiant at the oath is the state's election chief, and the narration says "Paul Parsons raises a hand" with no role. At Powell, Wyoming the filing officer is the secretary of state and the role is said. Seen: Leedey, Oklahoma (Paul Parsons) and Aibonito, Puerto Rico (Bonnie García), `whyNamed` says `nothing-on-record`; the officiant is `person:election-chief:US-OK` and `person:election-chief:US-PR`.

**Cause.** Found in code: src/director/who-they-are.ts, the office reader (from line 80, and the appointed-post loop at lines 147 to 170), reads an elected official row, then a serving term, then an `official-appointed` history record. A chief made by src/core2/modules/filing-clerk.ts (`stateElectionChief`, basis `state-appointment`) has none of the three. The drawn-officer clerks I found earlier (Sundance, Utah, Turtle Lake, Montana, Privateer, South Carolina, Patrick AFB, Florida) fail the same read.

**Fix.** Either have the filing-clerk module write the post the chief holds as an appointed post the reader already reads, or have the reader read the clerk basis. One of the two, through the existing reader; no second one.

**Time box.** 1 hour for one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** One engine per mechanic: the office reader is the one place a role is read. One rule, all 56 places: draw places, name those passed over.

**Done when.** At three drawn federal seats whose filing officer is the state's election chief, the reader returns an office kind, and a test fails on main. A second session plays one of them in the running game and sees the role said.

**Waits on.** Nothing.

**Files.** src/director/who-they-are.ts, src/core2/modules/filing-clerk.ts
