---
id: world-police-patrol-and-grievance-causes-part-1-patrol-hours
title: "A town keeps a monthly patrol-hours record that follows the police department staffing and budget line"
area: world
kind: feature
priority: 3
size: M
status: merged
standard: 2
claimed-by: claude/fable-b4-patrol-hours
pr: #8230
after:
blocked-on:
lead: laws-effects
model: opus
effort: medium
root: design-movements-and-unrest
source: split from world-police-patrol-and-grievance-causes in the pool redo, Nov 10, 2026
checked: fable 2026-11-10
claimed-at: 2026-11-10T19:57:37.451Z
merged-at: 2026-11-13T02:24:27.074Z
---

**What.** No module records how many hours a town's police are on patrol; the police department is only staff and a budget line. Add a monthly patrol-hours row per place: the paid hours of the staff whose post resolves to the police line through `lineForPost` (src/core2/budgets-treasury.ts), so that cutting or raising the police line, and the hiring or leaving of officers, changes the hours the next month. Follow src/core2/modules/crime.ts for the module pattern. This is the first of three parts of world-police-patrol-and-grievance-causes.

**Cause.** Design: docs/design/proposals/movements-and-unrest-2026-10-14.md (unrest and incidents arise from conditions that reach officials) and the owner's Oct 16 ruling in docs/coordination/OWNER-DECISIONS.md that the crime engine comes later, now met by src/core2/modules/crime.ts. No module keeps patrol hours; src/core2/data/budgets/treasury-spending.json maps the post service:police to the police line.

**Fix.** Add a module that writes one patrol-hours row per place and month (id patrol:<place>:<month>) from the hours of staff on the police line, with the police budget line's amount as its limit, and an accessor that returns the row. Counted groups carry no police staff of their own, so the row stands for the whole place.

**Time box.** 6 hours for one Opus session. When it runs out, push what passes, set the state honestly with a one-line note, and stop.

**Rules.** No dice: patrol hours follow the department's recorded staff and budget, never a roll. An effect is a read, not a record: part 3 reads the row. Speed: written once a month per place, read by index. One rule, all 56 places: the police line comes from the post-line table, no place named.

**Done when.** A second session, on main in a drawn place (place and seed named), amends the police budget line in dev mode, plays two months, and sees the place's patrol-hours row change by record id in the direction of the staff paid. A test in src/core2 names the place, the seed and the row ids.

**Waits on.** Nothing.

**Files.** src/core2/modules/police-patrol.ts (new), src/core2/budgets-treasury.ts, src/core2/data/budgets/treasury-spending.json, src/core2/modules/budgets.ts

**Notes (Reader, R49, Dec 5).** Not recorded as seen; the record is held for the CTO (queue row 85), and this item stays `merged`. From Congress' C22 (#10703 comment 7440687625), read-only, main `2a5b7a0afe5`; Congress read dev mode's routes by HTTP from a script, not the screens, so no screen was seen. Run at Goodwin, Arkansas, seed `dd37aa7d-d00a-4888-bd9c-d04d8fbfc816` (Advanced start; its government St. Francis County, `county:05123`, jurisdiction `jurisdiction_f2b16cfcc11e61de`, under Arkansas, `US-AR`). Row ids, read with dev mode's `/api/dev/trace?id=`: `patrol:jurisdiction_f2b16cfcc11e61de:2025-02`, `:2025-03` and `:2025-04`. With no cut, all three rows read 690.9 hours with 3 staff. With both the state's and the county's police lines cut in dev mode (budget bills at the state House and the Quorum Court, forced through to under 1 percent of each line), February stayed 690.9 and March and April read 410.5, which is 517.1 staff hours times 601,282 line wages over 757,436 staff pay: the Done when's change in the direction of the staff paid, when the line binds. With the county line alone cut, hours fell to 517.1 and the line did not bind (line wages 1,099,380,919 against staff pay 757,436). The row sums every government of the place (`governmentIds` `US-AR` and `county:05123`), so at a county place the state's police line, about 96 percent of the sum, is in it, and the Done when's "the police budget line" is two lines there. Staff fell from 3 to 2 after the cut in both cut lives and not in the no-cut replay; Congress did not trace why and does not say the cut did it by record. Not run: the state line alone, any screen a player sees the row on, and the item's grievance half. The test half: `tests/src/core2/police-patrol.test.ts` passed at `GOLDEN_PATH_SEED=93c4cf2ffcec4db4` (50 s), drawing Powers, Oregon (4159600, world seed `6d8d23689adc57f28551c299a2c0872107b8de699b2226816a307bb4f78ca3b2`) and printing `patrol:jurisdiction_3de4f949242623b4:2025-02` (4 staff, 864.7 hours) and `:2025-03` (3 staff, 469.7 of 690.9 hours); April was passed over because an emergency amended the line again, and staff fell there too, from 4 to 3. Open for the CTO, per the deputy's row 100: whether a route read counts as seen, whether "the police budget line" means the place's own government's line or every government's, and the staff fall.
