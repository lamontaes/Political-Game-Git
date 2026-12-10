---
name: wiring-audit
description: >
  Audits and wires a whole family of Our Civic Duty mechanics end to end (laws,
  outcome-web links, personality decisions and similar) with a twin-world
  checker, a matrix with one row per item, and per-family fix PRs; also the
  56-place trace audit, which views each place for a year and checks every why
  against the code. Use when a lead session must prove what really reaches
  people, money and records, when anyone is about to call a system "wired", or
  when the owner or CTO asks what the places actually did.
---

# Wiring audit

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**Look first:** run the `look-first` search before building, fixing, filing or asking; a found ruling is built and cited, never asked again.

**SMART and look first (owner, Oct 26; `.agents/rules/smart-and-look-first.md`).** Each per-family fix PR and each row's `Needs` line is SMART with a time box. Laws and effects share one checker and one matrix; traits rows live in the effects matrix.

The lead role itself is `crew-coordinator` (lead-session part) (an Opus lead with at most two helpers, status on the channel every two hours; owner, Oct 20 and Oct 24).

"Wired" means a played world shows it, row by row. A unit test, a catalog entry or a session's own claim is not proof. **Wired is not seen:** the links below are measured headless. Never tell the owner a law or link is wired without also saying whether a player can see it in play, on which screen or scene, by screenshot with place and seed, and that it counts as done only when a second session has seen it (`done-proof` (seen-in-game part); dev mode's bill card and "Follow the money" are the check; `dev-tester` proves laws through the real body) (Oct 26: the matrix read 55 of 89 laws wired while a player's own bill never got a vote all year and News reported no law). This is how the LAW-WIRING, EFFECT-WEB-WIRING and TRAIT-WIRING jobs work; follow it for any family.

## 1. Define wired, point by point

Write the standard before measuring. Each point is shown by record ids in a drawn place built the way the game builds it (`buildBenchWorld`, two-level, economy on). Existing standards:

- **Laws, nine links:** exists in all 56 places; can be enacted and repealed; reaches people and organizations; is read by the engine it changes; moves money between real accounts; fires its outcome-web links; is learned only through a read; stops on repeal; runs through one code path. See `docs/reports/law-wiring-2026-10-20.md`.
- **Outcome web, eight points:** cause read from a real record; researched size and spread; the owning engine multiplies its own rates; lands differently by a person's circumstances; feeds the next link through records; researched timing; noticed through a read; one rule for all places. See `docs/reports/effect-web-wiring-2026-10-20.md`.
- **Personality:** every decision runs in a played year, and its trait term turns choices at a research-calibrated rate. Trait-shaped outcomes read the trait. See `docs/reports/trait-wiring-2026-10-20.md`.

## 2. Build the checker first

Build twin worlds from one seed, with only the thing under test changed (a law enacted against a null law, a cause shifted, traits flattened or mirrored). First prove that unchanged twins match exactly; then report every record kind that moved. Existing checkers:

- `scripts/law-wiring/{catalog,check,matrix,year}.ts`;
- `tests/src/core2/outcome-web-twins.test.ts` with `scripts/outcome-web/effect-matrix.ts`;
- `scripts/traits/trait-wiring-{audit,matrix}.ts` with `trait-calibrate.ts`.

Reuse them; don't build a parallel one.

## 3. The matrix

Commit `docs/reports/<job>-<date>.md` plus a machine-readable matrix: one row per item, each point's status, its evidence (record id or `file:line`), and why each miss happened. The counts in your channel block come from this file. Typical reasons: no handler, a handler that only records, wrong key, no money flow, no measure, the engine never reads it, counted twice. Open it as its own PR early. Report counts from the matrix file, never from memory.

A declared file's `why` or `evidence` text (`scripts/law-wiring/declared/*.json`) is generated into `docs/reports/law-wiring-table.md`, which `npm run test:skill-ops` reads with `report:check`: keep its sentences under 40 words, and run `npm run report:check -- docs/reports/law-wiring-table.md` after regenerating (Nov 1: a 70-word sentence turned main red, fixed in #7042).

## 4. Fix by family

One family per helper (a Sonnet-level helper, at most two per lead), each with its own paths, branch and check. The lead (Opus) reviews every diff before it becomes a PR and sends back:

- narrowed, skipped or early-returning tests, `>= 0`, or loops over sets that can be empty;
- unexplained timeouts;
- dice;
- hand-written player text, or lines written under `data/english/parts/` by anyone but the Story session (owner, Nov 10);
- imports from `src/simulation` (removed) (deleted Oct 28; the `old-imports` guard refuses it);
- owner or date notes in data;
- claims the diff doesn't make.

Write one test per item that fails when nothing moved. When several PRs share a file such as `outcome-web-model.ts`, land them one at a time. A truly unbuildable point gets a specific stopgap row, never silence.

**Laws and the outcome web: what broke on Oct 29 and how it was fixed (laws lead).**

- **A twin test compares the two worlds' factors; it never asserts the twin reads zero.** The web measures a law from the place's real starting law. Where a place began with the law, the twin that removes it is the world whose months move. In Lamoille, Nevada, cannabis sales began legal, so the banned world read +0.04 and the legal one 0. A twin's own budget can also sit off its Census base: in Tamuning, Guam, the twin's natural resources months read -1.7e-5. Assert that each subject's share ratio equals the factor ratio, and that the factor moves the way the link's sign says.
- **A test that draws a place passes over a place that cannot show the read, with its reason, and takes the next draw.** It never asserts a precondition of the draw. Examples: a town with no local race in the window (civic, #6763); every stopped head having taken work past the requirement's hours (SNAP, Washington, D.C.).
- **A body in play can pass the same law the test sets.** In Richmond, Maine, the state passed LD 7 to take effect on the very day the test's repeal did. A test that repeals a law repeals every level whose law is in force on the repeal day, and takes effect the day after when they coincide (#6799).
- **Regenerate in order, never by hand:** `scripts/outcome-web/write-coverage.ts`, then `effect-matrix.ts`, then `write-unwired.ts`, then `effect-matrix.ts` again. Then `scripts/law-wiring/matrix.ts` over only the run files holding a `results` array (the `year-before-*` files do not, and crash it), and prettier on every generated file. A family's run file replaces older ones for the same place, so run `check.ts` with `--days 365` when the law has a lagged link (the overdose link needs a year). Otherwise its evidence drops out of the matrix.
- **Every run file, never the family files alone.** `matrix.ts` grades from the places in the files it is given. A run over `families/*.json` alone read two places and dropped 83 laws to partly: main's table read "3 of 89" for two hours on Oct 29, from a merge-main commit. Pass every file in `docs/reports/law-wiring/*.json` and `families/*.json` that holds a `results` array, and check that the table's first line did not fall before committing.
- **A law that moves money gets one skeptic on its payment path before the PR.** The medical-debt branch's tests passed through three review rounds that each found a real money defect: a cash stand-in left beside the new bill, a federal payment recorded against a line the federal budget lacks, and the coverage engine reading the same law a second time. The skeptic reads the path line by line against the budget lines and the two tiers.
- **A matrix cell cites a read where the read happens** (laws lead, Nov 1). Never grade a link from a place that cannot show it: a lender link from a state that begins with the cap and has no lender, or a town web row the engine leaves out for households whose coverage it keeps by person id. Grade it from the records that read it (bill or loan records by id) or mark it carried by the engine that does. A link whose lag is longer than the checker's one-year window cannot be shown by the checker when a legislature in play repeals the law first. Its evidence comes from a played test that holds the law, and the cell is declared partial with an open stopgap. `matrix.ts` takes a partial declaration that can only lower a grade, never raise one.
- **A merge conflict in the generated reports** is resolved by taking main's copy and regenerating; the source files (`src/core2/data/outcome-web/outcome-web.json`, the stopgap register) keep both sides' rows. Since Oct 29 a checker does this on an open pull request (`merger` (checker part)); the builder asks it before pushing, on the item's pull request.
- **Never hand-edit a generated report** (CTO, Nov 8, on #7404). `docs/reports/law-wiring-table.md` and `law-wiring-matrix.json` are written by `scripts/law-wiring/matrix.ts` from the checker's place runs. A proof that should move a law (a played test, a dev-mode run) changes its declaration in `scripts/law-wiring/declared/` and its stopgap, and the Dev Tester reruns the checker on main to regenerate the table; the PR body states what the regenerated row should read. Regenerating from only the few run files in the repo breaks the whole table.
- **A budget line is raised where the catalog lets it pass (laws lane, Nov 17, #9773).** Before #9773, `changeBudget` with no level put every line in the town's own budget, so the 11 federal lines were graded on a town treasury paying a line it never keeps. A budget line's reach of "full 0, counted groups 0, orgs 1" means the money reached no engine that pays people: read it as reaching nobody, never as wired.
- **A new read across families goes through the other family's entry file (laws lane, Nov 17, #9764).** `legislature.ts` importing `budget-stakes.ts` directly turned `guards` red on the families check. Import from the family's entry (`budgets-treasury.ts` re-exports what readers outside the budgets family need), and run `tests/guards/families.test.ts` before pushing.
- **Speed and space:** helpers work in `helper-checkout` copies and, under the Oct 29 "builders build" ruling, run only the tests they wrote. A played twin test builds two worlds, so at most one runs at a time on a crowded container; three runs were killed for memory on Oct 29.
- **Grade a federal line on the federal budget** (laws lead, Nov 17). Until #9773, `changeBudget` in `scripts/law-wiring/check.ts` raised the town's own line for a federal budget line: $0 to $100,000 for Medicare, reaching no member. Read a federal row's `change` field before trusting its reach and repeal cells; it must name the `US` government.
- **A link the bills carry needs a `BILL_CARRIED` rule** in `scripts/law-wiring/bill-records.ts`, naming which billed member the link priced, or no run can show it. A carried link grades wired without a size (`medicare-line-to-medical-debt`, #9844).
- **`matrix.ts` overwrites the table.** To read one law's grade from a local run, run it on a throwaway branch and `git checkout -- docs/reports/` after.
- **The `no-steering` guard reads `* (level - 1)` as a pull toward a target.** Write a line change's share as the bills' added dollars (`inForce - base`), which is what it is (#9789, Nov 17).

## 5. Finish

Rerun the checker on main after the families merge. Put a before and after played year in two drawn places (seed named) at the top of the report: items that reached people, moved money and moved measures, plus the year's run time. Then the final matrix summary: total, wired, partial, stopgapped. Never say "wired" without the row.

- **The matrix script writes unformatted files** (Laws and effects, Nov 17: #10025's `repository` check failed on prettier): after `matrix.ts` and `check.ts` write `docs/reports/law-wiring-matrix.json`, the table and a run file, run `npx prettier --write` on them before pushing. A run of only the rows a change moves (`--only`) added to the earlier runs is enough to move those rows; a full regrade is about 35 seconds a law.
- **A wiring test raises a line on the government that carries it** (Laws and effects, Nov 17: `law-wiring-health-schools` raised every line on the first city, and at Seymour the city carries no schools line, so the raise landed on a line `schoolsLineAboveBase` skips and the link never fired). Pick the lowest government whose budget has the line (`lineBudget(api, line)`).
- **`aidReceivedMinor` is one figure for federal and state aid** (Laws and effects, Nov 17, #10041): a county's or town's gain includes the state's larger pass-through, so assert the state's exactly and a county's or town's as relationships (at least the bill's dollars; the gap closes after an undo). It needs a CTO line, category c.

## More in this folder

Read each file here when its moment comes:

- `references/trace-audit.md`: when the owner or CTO asks what the places actually did.
