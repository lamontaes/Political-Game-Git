---
id: world-federal-defense-line-cut-to-zero
title: "A federal defense line cut to zero reads as every state losing its defense dollars, not as no change"
area: world
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
model: sonnet
effort: medium
root: none
source: CTO, Dec 11 12:44 a.m. on #10703, reading #11674 (defense reach from the world's own federal dollars)
lead: laws-effects
claimed-at:
checked:
---

**What.** When a bill cuts the federal national defense line to zero, each state's extra defense output (`federal.defense-boost-pct`) should read as the state losing all the defense dollars it drew, so the outcome web sees the cut. Since #11674 it reads nothing: the function returns null, and the web counts no change. The old code read the state's whole contracts as lost. Seen: the Trace line for a federal budget bill that zeroes the defense line, in dev mode.

**Cause.** Found in code: `defenseBoostPct` (src/core2/gov-measures.ts, as #11674 leaves it) takes the state's part of the line from the defense dollars the country tier sent it last month, scaled by (in force − base) ÷ in force, and returns null when the line in force is zero (`inForce <= 0`), because last month's dollars and the in-force line are then both zero and the state's share cannot be read from them.

**Fix.** Read the state's share of the line from the country tier's own split, the weight `country-law.ts` already uses to send each line among the 56 places (population times the place's stake in the line), so the change is (in force − base) times that share over what the state's sectors sold, defined at zero. Keep last month's dollars out of the formula so a line that was zero last month still reads.

**Time box.** 2 hours for one Sonnet session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** No dice. Wire to the world: the value is read by the outcome web's labor links. Estimate, never UNKNOWN: a zeroed line gives a number, not null. Everything comes from the simulation: the share is the tier's own, not a published contract table.

**Done when.** A second session, on main in a drawn state and a seed the builder did not choose, passes a federal budget in dev mode that sets the national defense line to zero, and the Trace line shows the state's defense boost below zero, equal to the state's share of the base line over its sales, where before it showed none.

**Waits on.** #11674.

**Files.** src/core2/gov-measures.ts, src/core2/country-law.ts

**Notes.** Filed by Duet, Dec 11, at the CTO's ask. Read from code at #11674's head `edf7fe48`, not yet run at a zeroed line.
