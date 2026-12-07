---
id: dev-mode-lists-a-persons-registration-precinct-and-poll-day-rows
title: "Dev mode lists no person's registration, precinct or poll-day row, so the voting records can't be found from the game (Carl, Georgia)"
area: elections
kind: wiring
priority: 3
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
source: added with npm run pool -- add
---

**What.** Dev mode shows no person's voter registration, no household's precinct and no poll-day row, so the records the voting engine keeps for who is on the rolls, where they vote and who was turned away or registered at the polls can't be found from the game. Elections' E40 (comment 7436283020) opened a townsperson's dev card with all 153 record groups expanded (the county board's District 1 member in the Country Club, Florida game) and found no registration, precinct or poll-day group; the rows exist (Carl, Georgia, seed f9cbf40cf41afdef:1: registration:person_15ec8b0b6f3490cc and poll-day:2025-11-04:person_31156aa4c17c0822) and could be read only through a scratch test. Seen: Elections opening a townsperson's dev card with every record group expanded and finding no registration, precinct or poll-day group.

**Cause.** Found in code: a case-insensitive search of src/bench for `registrations` and `pollDays` finds no file; the word registration appears only in play.mjs, in a comment about a tie's record, and `election-night.ts` reads a precinct only through `pollingPlaceOf` for the player's own polling-place visit (lines 160-171), a scene and not a dev view. The voting engine keeps the rows in its `registrations` and `pollDays` tables (src/core2/modules/voting.ts, state at lines 519 and 525). The Trace opens any row by id through `moduleRow` in src/bench/dev-trace.ts (it reads every module's tables), so a registration opens once someone has its id, but no card, list or view gives the id. Reader did not run dev mode.

**Fix.** Add one voting group to a person's dev card, built through the dev views registry that dev-mode-views-register-from-their-own-files sets up (its `person` slot, the end of a person's card, is held on main: `src/bench/ui/dev-views.mjs:11`), reading the person's registration row (status, address, since, how), their household's precinct row and any poll-day row, each as an id the Trace opens. Read the rows through the voting engine's own readers, and add no second table and no route that writes.

**Time box.** 3 hours

**Rules.** Every effect can be triggered from the game's own code in dev mode and its effect seen and traced there: registration, precinct and poll-day rows are the records the turnout rule reads. One engine per mechanic: the group reads the voting engine's own rows.

**Done when.** A second session opens a person's dev card in a drawn place it names with its seed, and again at Carl, Georgia (seed f9cbf40cf41afdef:1), sees their registration, their household's precinct and any poll-day row as ids the Trace opens, and matches each to the voting tables by record id.

**Waits on.** Nothing.

**Files.** src/bench/dev-views.ts,src/bench/dev-mode.ts,src/bench/ui/dev-views.mjs,src/core2/modules/voting.ts

**Notes.** Filed by Reader, R40, Dec 5, from Elections' E40 (comment 7436283020). Twin search of docs/pool/items by file contents, no cut-off: files naming registration, poll-day or precinct near dev mode, a dev card or the Trace were three (dev-mode-views-register-from-their-own-files, director-stop-reason-says-impact-for-every-stop, dev-mode-traces-a-promise); each matched on the word registration, which in them means the dev views' registration point or a scene's registration of a type, not voter registration (Reader read the matching lines of the second and third; in the first the word is in its Fix line, read in full). `dev-mode-views-register-from-their-own-files` is the registry this item's fix would use; its pull request #9619 is merged though the item still says in-pr. No item asks for a registration, precinct or poll-day view.
