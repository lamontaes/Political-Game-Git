---
name: nation
description: >
  Adds the rest of the country as results: a module keeping national opinion,
  other states' disasters, budgets, ballot measures, the President's acts or
  the federal courts as rows and counts, with detail built on open; the guards
  a new module trips; proving it in a played year. Use for any Nation item or
  another government's engine. Not for the town's own engines or timing a year
  (speed-work).
---

# The rest of the country, as results

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**The country tier (`docs/design/country-tier.md`, Fable, Nov 10).** Every state is people and firms kept as counts with a state treasury, stepped monthly by the rules the town already uses, and the nation is the sum of the states; time can skip with results first. A new national or other-government module reads and writes that tier's rows (and the `national:<state>` place record) and does not keep its own national number or a second formula beside it. This skill's pattern (a state table, a monthly run, detail built on open) is how a module sits beside the tier. Take work with `docs/pool/START-A-BUILDER.md`; an item that says `Needs cause.` is not built.

## The pattern

- **A module with a state table and a monthly run.** Register it in `src/bench/world.ts` next to its neighbors. A module needs at least one table ("Module state needs at least one table"). Schedule the next run with `api.moduleCalendar(ID).schedule`; its date must be strictly in the future, and `sourceRecordIds[0]` carries the row id when the work is for one row.
- **Results and counts, detail on open.** Keep a row per event or per year (a disaster, a budget year, a stock by group). Counties, cases, members and roll calls are built by a function that reads the record when someone opens it (`nationalDisasterDetail`, `rollCallOf`); never kept.
- **Read the latest by id.** A race, a day or a screen reads the current row with `table.get(latestId)` kept on the state row. A `rows()` scan inside a per-race or per-person call made a year 2.5 times slower before it was fixed (Nov 8).
- **One store.** Another state's budget is a `BudgetRow` in the budget store, built with `publishedBudgetFor` and moved line by line by that state's own base and the tax rates its law has in force (`stateLawInForce`); never one growth factor on the whole (owner's rule, Nov 8). Another state's law is a law row; its taking effect emits one `law-took-effect` event with `placeId: "national:<state>"`, which the press puts on the wire at level `nation`; handlers of the town's effects skip a `national:` event.

## The words

- An event with `news: true` reaches the press wire and is printed. The printed-words test fails any printed story with no words. Give it a builder in `src/bench/printed-words.ts` that reuses an existing bank piece (the hazard bank tells a disaster under its state), or keep it off the wire in `wireItem` (`press-topics.ts`) with a registered stopgap and list the pieces it needs on the pull request; only the Story session writes lines under `data/english/parts/` (owner, Nov 10). The cabinet kinds and another state's measure result are held this way.
- A bank with no place slot reads as local news; an outside story needs a place.

## The guards a new module trips

- **Zero-dice.** A seeded count or day is a roll and a list-pick; the allowlist may only shrink and its growth test refuses any new entry, GENERATION included. Take the draw out (a recorded history under one seeded starting shift) or ask the guard's owner; never edit the allowlist yourself.
- **Stopgap family file.** An entry `SG-<FAMILY>-...` lives in `src/core2/data/stopgaps/<family>.json` and the file is listed in `src/core2/stopgap-families.ts`. Write the JSON with `ensure_ascii=False` so curly quotes are not rewritten in a shared file.
- **Import cycles.** `office-day-federal` must load before `office-day-federal-president`; import it first in any file that imports both.
- **A driver for a played character.** A module that acts for the President skips a person the player controls: `core.playerId` is not enough, use `isExplicitlyControlledPersonV1(core, id)`.
- **Past elections.** A reader of a monthly record gives past (replayed) elections no value from before the record opened; pass the election date.

- **A country-wide result carried through the effect map.** A link whose cause or outcome is the whole country (warming, a hazard level) is a `links.json` row with `carriedBy` naming the module, read with `carriedLink(key)` (it throws without `carriedBy`); a link that is web-run (the carbon-price and power-plant rows) is read from `WEB_LINKS` instead. A `law:` cause is the law in force against the day the world opened, lagged by the row's `lagMonths`, never the law's own value. Every row needs a source quote and (for `ranges`) a bracketing `range` when it is a running link; a carried one may omit it. Twin worlds: `enactLaw` the same series in both worlds and compare signs, not sizes; a 26-month world is the least that clears a 24-month lag.

- **No steering, roles on every parameter row (owner, Nov 8; `tests/guards/no-steering.test.ts`).** Monthly code never pulls a measure toward a level (`L + k*(x - L)`), never closes a gap by a rate and never clamps an outcome: approval moves by this month's change in unemployment and inflation plus its pushes, and nothing else. A level such as 50 percent may be read (the race reads the gap from it) but not pulled to. Every numeric row tagged SOURCED, ESTIMATED or TUNABLE carries `"role"`: coefficient, level, opening or law, or the guard counts it.
- **Weather as an exposure, not a draw.** Each state or county and hazard keeps `expected` (the rate summed month by month, from the recorded history moved by the climate) and `fired`; a disaster happens when `floor(expected)` passes `fired`, taking the next recorded disaster's days and figures in turn under a number of its own (`recorded + 1,000,000 x (k + 1)`). No draw, no list pick, nothing for the zero-dice guard. A county's rate is a fraction of a disaster a year, so a proof that needs a particular template starts the cycle position there and says so (a fixture for the damage path only).
- **Cheap twin worlds.** A module that reads only laws and the calendar (the climate) is proved in a 30-person life core with `openLaws` and the module, one world at a time, keeping the row, not the world: 51 s and 2 GB against 26 minutes and 6 GB for three bench worlds. Print the run time and `rss` in the proof line.
- **A territory's town is a county equivalent.** Puerto Rico's municipio is `county:<fips>` on the `county-whole` base row. Every base row is one level row in `src/core2/data/budgets/world-base.json`, the same for every place, and `src/core2/budget-world-base.ts` makes its budget from the world's own wage bill and the taxes in force there, so a territory needs no row of its own (owner, Dec 7, 2026: no real figures).
- **A long test prints progress and screens first.** A search over drawn places with one print at the end cannot be told from a hang; screen the draw from the data (county, template, rate) before building a world, and kill and restart a run that shows nothing after twice its expected time.

## Proving it

- **Played world, drawn place.** `drawPlace(seed, label)` and `buildBenchWorld`, advance days, read the rows by id, and print one proof line (place, seed, record ids) with `process.stdout.write`; run with `--disableConsoleIntercept`. The wire drops old items, so check the wire the day the event happens.
- **Speed.** `npm run speed:year -- --seed <s>` on main and on the branch, one process alone, two to four runs each, and report means or medians per year. Runs that overlap your own typecheck or git work are noise; zeroing the new effect and getting main's times separates cost from outcome.
- **Fixes while the machine runs a long job.** Do not switch the main checkout under a running test or timing. Work in a sparse copy that shares git objects and links `node_modules` (`helper-checkout`); never `git worktree add` or copy the repository on the owner's Mac, and a full copy is about 3.3 GB (owner, Oct 29).
- **A treasury reads the country tier through the macro module's own table, never by importing it.** `budgets-treasury.ts` cannot import `modules/macro.ts` (an import cycle breaks at load: "Cannot access ... before initialization"), and a registration function called at the macro file's top level hits the same cycle. Read `api.moduleState("macro").table("countryStates").rows()` (rows are not cloned: 0.0 ms for 56 states). Each state's last `whatMoved` row is its rest, the town's own part already taken out before the state steps, so the tier's figure and the town's own people are never counted twice. `CountryWithheldLine.tax` says income, social-security or medicare. A line is calibrated as plan times the tier's figure now over its figure in the first month the treasury read it (`tierBases`), so the Census level holds and a law change moves it; a tax at nothing pays nothing and the month is recorded.
- **Budgeted revenue is read, not only reported** (Nov 15, order 8 of the metrics plan). A treasury's outside receipts are its budget's revenue lines (`outsideRevenueMonthly`, `budgets-treasury.ts`), so re-budgeting revenue from last year's collections feeds the next year's collections. Use the government's own receipts (`collectedMinor` less `borrowedMinor`: the nation's collected figure includes its borrowing) over the Census base for the fiscal year before, and compare against the other states' rows the country tier keeps in the same world.

## Gotchas (Nov 16 and 17)

One line each: what happened, its cause, and what to do. From the crew threads (#9747, #9750) and the CTO's log.

- Nov 17, 01:06Z: elections outside the town restarted from the 2024 county map every time. Cause: a real result used as each race's start. Each place's lean carries forward from its own last result.
- Nov 17, 01:06Z: crime, health, coverage and turnout were rebuilt from 2024 every month in the outcome web. Cause: a real level reloaded monthly. Carry each from last month and move it by the world's own causes.
- Nov 17, 01:05Z: the presidency's ballot fell back on a `fileNominees` stand-in. Cause: a fallback hides a race with nobody on the ballot (Cross Anchor, South Carolina). Candidacy alone fields the nominees.

## More in this folder

- `references/country-tier-played-part.md`: when a figure of the played state looks wrong, or you change `stepCountry`, `takeOutPart`, `putInPart`, `resolveCountryPart`, `townPartCounts` or `residentsPart` (the played state as a part and a rest; the Nov 17 traps).
