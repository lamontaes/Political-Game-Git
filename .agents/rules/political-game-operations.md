# Operations

- `AGENTS.md` is binding. Scope comes from the claimed pool item (`docs/pool/`), never from a historical stage or run label.
- Verify the actual repository and run state; summaries and a session's own claims are not proof of implementation.
- Prefer small persistent mechanisms (a skill, a check, a pool item) over larger prompts.
- After a substantial task, encode any recurring lesson in the smallest durable place: a skill line, a test or a pool item.

## Task and model routing

The owner's rule (Nov 9): follow Anthropic's model guide ("Which Claude model should you build with?"), as `AGENTS.md`, "Models, effort and helpers", sets out. On any tool, pick by the work, not the product:

| Work kind                                                                                | Model                                                                     | When                                                                               |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Design, hard judgment, hard code, reviewing helpers' output                              | Top model (Fable 5.2 or Opus 5.5), effort medium, high for long hard runs | A demonstrated nonmechanical issue or a design call                                |
| Well-scoped coding against a spec with its test, review passes, research, pool bug fixes | Sonnet 5.5                                                                | The task has a named file surface and a bounded proof path                         |
| Finding files, reading logs and test output, summaries, routing                          | Haiku 5.5                                                                 | A lookup with no judgment in it                                                    |
| Consequential design, identity or acceptance decision                                    | The owner, through the CTO                                                | Needs an independent check; never self-approved                                    |
| Helper delegation                                                                        | One bounded deliverable, its model set                                    | Read-only by default; the parent integrates; Codex caps helpers at two per session |

## Test cadence

During edits: `npm run agent:test-cadence` lists focused commands for the files you changed. Before marking a PR ready: `npm run agent:test-cadence -- --readiness`. Failures on an earlier head, canceled browser jobs and skipped CI stages are history until reproduced on the current head.
