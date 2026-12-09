# The docs

Two months of work left more than 5,000 files here. Most are history. This page says what to read.

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

## Current

| Read                                                                           | For                                                                                                                                     |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md` (root)                                                             | The rules.                                                                                                                              |
| `ARCHITECTURE.md` (root)                                                       | The engine as built.                                                                                                                    |
| `pool/README.md`, `pool/INDEX.md`                                              | All the work, and how to take it.                                                                                                       |
| `coordination/OWNER-DECISIONS.md`, then `coordination/DECISION-REGISTER.md`    | Rulings; read them before asking anything. The log's last section holds older digests by area.                                          |
| `coordination/wave-dec1/check-in.md`, `coordination/wave-dec1/queue.md`        | Who is running and what each owns ("Who's who"), and each session's standing goal. The crew thread is #10703.                           |
| `coordination/words.md`                                                        | The Words line's status.                                                                                                                |
| `ROADMAP.md`, `roadmap/political-process-baseline.md`, `roadmap/features.json` | Scope and the golden path (the golden-path suite reads `features.json`).                                                                |
| `design/core2-porting-plan.md`, `design/one-model-two-tiers.md`                | What has moved to the new core and what is left.                                                                                        |
| `reports/`                                                                     | Dated reports; the newest on a subject wins. Wiring matrices: `reports/law-wiring-*`, `reports/effect-web-*`, `reports/trait-wiring-*`. |
| `release/README.md`, `release/changes/`                                        | Release declarations.                                                                                                                   |
| `grading/`                                                                     | English-engine grading batches.                                                                                                         |
| `ui/kit13/`                                                                    | The approved look.                                                                                                                      |
| `packages/M7-early-access.md`                                                  | The early-access checklist.                                                                                                             |
| `FINDINGS.md`                                                                  | Bugs, conflicts and duplications noticed Dec 7, one entry each in the order found; look only, nothing fixed.                            |

## Reference

These are still accurate; read them when relevant:

- `GAME-CONSTITUTION.md`: product principles. Where it allows randomness or teaching steps, `AGENTS.md` wins.
- `packages/`: the other work-package specs. Their model, owner and branch lines are out of date; the pool replaced them.
- `research/` and `reference/`: sources and captures.
- `decisions/`: the old decision log.
- `systems/`: six art, scene and source docs that the skills link to.
- `writing/`: report-standard samples.

## History

Everything else describes the old engine or processes that ended in October 2026 (pillar sessions, status boards, Drive docs, lanes, overnight mandates). Don't follow it:

- `codex/`, `archive/`, `handoff/`, `plans/`, `integration/`, `audits/`, `findings/`, `playtest/`, `connectivity/`, `prose-inventory/`, `agent/`, `art/`, `mockups/`, `batches/`, `cto-findings/`, `appearance/`, `dehardwire/`;
- most of `systems/`;
- the session status files in `coordination/` (`BOARD.md`, `core.md`, `gov.md`, `play.md`, `world.md`, `people.md`, `fixer.md` and the rest), and `roadmap/PROGRESS.md`;
- the top-level `FIRST-BUILD-SPEC.md`, `UX-FLOW.md`, `ACCEPTANCE-TESTS.md`, `SYSTEM-DEPENDENCIES.md`, `ARCHITECTURE-INTEGRITY-AUDIT.md`, `LOCAL-REGISTRAR.md` and `DRIVE-PUBLISHING.md`.

Some history files are read by tests or scripts by path (for example `codex/ui-logo-packet/01_kit12_ui/kit12.css`, read at runtime, and `codex/audit-verified-2026-10-01.json`), so files here are marked rather than moved.
