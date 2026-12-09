---
id: words-mine-empty-cells
title: "Order 3: mine the empty cells of the coverage table"
area: words
kind: research
priority: 2
status: dropped
claimed-by:
pr: #5701
blocked-on:
milestone:
source: "words-and-director order 3"
claimed-at:
---

**What.** The coverage table (`docs/grading/coverage.md`, built by `npm run words:coverage`) has empty or thin cells in golden-path order, meaning situations the records fire that have no words. For each, add a shape in `scripts/english-corpus/shapes/`, run the mining, write the bank script and its test. First targets: a town body's words to its chair, a chair's hearing questions, what a body says of an official's service, boasts, threats and alarms, a wedding and a pork-barrel ask. The player would notice those moments being spoken instead of silent or generic.

**Rules.** No hand-written player text: the words come from the English engine's banks in `data/english/parts/`, authored with `origin: authored`, author and date or mined from public-domain sources with the source recorded; nothing is typed into code or a screen; American English: spellings follow `tests/american-english-sweep.test.ts` (removed) (run `npm run spelling`); Research before building: shipping sources must be public domain, with their source recorded; real text only calibrates register; No dice: the director picks the line from the situation and traits, not a roll; Ask why: each part carries its source and move tag; Speed: mining runs offline in scripts; the game reads banks; One rule, all 56 places: no place or person named in parts; Look before you ask: check `coverage.md` and the words rulings before mining.

**Done when.** The coverage table's first named cells are filled (before and after counts in the PR body), and in a drawn place (named, with seed) a whole exchange composed through the real engine uses each new bank, with tests in `tests/english-parts-banks.test.ts` and the bank script's own test. The owner plays it: attends a council meeting and hears the chair and members speak in their own words. **On screen.** Nothing yet: it would show on Politics → Government, and nothing there reads it.

**Files.** scripts/english-corpus/shapes/, scripts/english-corpus/mine-shapes.py, scripts/dialogue-batch/coverage-table.ts, data/english/parts/, docs/grading/coverage.md

**Notes.** Blocked-on words-catalog-coverage is done as of 2026-10-15 (#4398), so the block can clear.
Sent back 2026-10-20 from PR #5187 (branch claude/political-game-pool-g08lgv): Parts in data/english/parts/meeting.json and hearing.json have origin: authored and shippable: true; finish on that branch, merge main into it first.

Sent back 2026-10-20 from PR #5187 (branch claude/political-game-pool-g08lgv): with the authored parts held (shippable false) the body-bank tests find no part and fail; finish on that branch, merge main into it first.

Sent back 2026-10-21 from PR #5701 (branch claude/political-game-pool-yucp92-bm): The date-note repair is present and the new authored parts remain held, which is correct. However, words-mine-empty-cells Done when requires before/after coverage counts, a drawn whole exchange using each new bank, and the owner being able to attend a council meeting and hear it. The body explicitly says nothing can reach play yet and supplies no before/after counts or full drawn place/seed. Keep these held parts, but track their bounded preparatory work separately or finish the named acceptance; add the required Done when evidence table. No local gate pass is claimed here.; finish on that branch, merge main into it first.

Claim released by the Oct 25 audit: no push in 72 hours (branch claude/political-game-pool-yucp92-bm last pushed Oct 20; PR #5701 stays open for the next builder).

**Notes (pool redo, Nov 10, proposed for the CTO).** Proposed: drop, replaced. Its tooling is gone: words:coverage is not in package.json, and docs/grading/coverage.md, scripts/dialogue-batch/coverage-table.ts and data/english/parts/meeting.json no longer exist. The owner's Nov 10 ruling "Who does words work: split by role" (docs/coordination/OWNER-DECISIONS.md: "Split by role." Fable builds the rules and checks, Story writes every line) replaces its mine-and-grade method, and its named first targets are separate items (words-hearing-chair-title-and-yes, words-meeting-minutes-from-the-record).

**Notes (CTO, Nov 10).** Dropped on Fable's pool redo proposal (`docs/pool/redo-2026-11-10/README.md`): replaced by a design or ruling (named in the Notes above).
