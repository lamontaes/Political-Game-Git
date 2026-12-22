---
id: dev-mode-ordinance-card-lists-other-states-laws
title: "A town ordinance's dev mode bill card lists dozens of other states' laws that share its number"
area: laws
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: claude/dev-mode-ordinance-card
pr: #11681
after:
blocked-on:
lead: laws
source: Laws thread's dev-mode gap list from the three industry-law traces and the Account lead's industry report (/mnt/project-files/laws/reports/dev-mode-gaps-from-industry-traces.md); filed on the lead's ruling, Nov 16, 2026, under the owner's rule of Nov 16 that whatever a session traces by script dev mode should show
model: sonnet
effort: medium
root: rc8-law-judged-by-paperwork
merged-at: 2026-12-22T09:12:59.062Z
---

**What.** Dev mode's bill card for a town or county ordinance lists law rows from other governments that carry the same bill number. A Teton County, Montana ordinance numbered 2025-1 showed 49 law rows from other states' legislatures. A budget bill's reach is read by number the same way, so it can mix in other bodies' bills. Seen: dev mode's bill card for a local ordinance.

**Cause.** Measured: Choteau, Montana (3014650), seed ilt-3014650, Teton County ordinance 2025-1 (farms-mines-energy.md finding 9). Found in code: `billOutcome` in src/bench/dev-mode.ts (about line 646 to 709) falls back to matching the bill number when a law row has no bill id, with no check of the jurisdiction, and reads budget reach with `this.reach(bill.number)`.

**Fix.** `billOutcome` in src/bench/dev-mode.ts matches law rows by the bill's id, and falls back to the number only for rows of the bill's own body and jurisdiction; budget reach is read by the bill's id. The card lists only the bill's own laws.

**Time box.** 2 hours for one Sonnet session at medium effort.

**Rules.** Every effect can be triggered from the game's own code in dev mode and its effect seen and traced there: this item is the trace a script needed. Wire to the world: the fix reads the reach and trace records the engines already keep and adds no second reader.

**Done when.** A second session, in dev mode in the running game at a place and seed it chose, passes a town ordinance whose number another government also used, opens its bill card and sees only that ordinance's own law rows and reach, named by record id, with no row from another state.

**Waits on.** Nothing.

**Files.** src/bench/dev-mode.ts, tests/src/bench/dev-mode.test.ts

**Notes (Reader, R43, Dec 5).** Evidence from Congress' C20 (#10703 comment 7437442700): at Georgetown, South Carolina (seed 31684edae4d438e4, main eb0a17a6504) dev mode's bill outcome for Ordinance 2025-3 also lists other states' laws ending in `:2025-3`, the same shape as the Teton County, Montana ordinance 2025-1 in this item's What. Reader read `billOutcome` (src/bench/dev-mode.ts:803-809); its law filter falls back to `row.terms?.enactedBy === bill.number && row.effectiveDate >= bill.introduced` when a row has no `enactedByBill`, with no check of the bill's jurisdiction, which fits; Reader did not run the route. Congress did not look into the rows. A second place and a second symptom for this open item.
