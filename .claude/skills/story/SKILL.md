---
name: story
description: >
  Brings in and wires what the game says: scenes, talk and replies, speeches, the
  Journal, news, and the pages, director and English engine behind them. Use
  before adding, changing or deleting a line, a scene kind or anything that
  picks one, or when a line reads wrong in play. Not for labels on a screen
  (screens).
---

# Scenes, talk, speeches, the Journal and the news

**No session writes a line (owner, Dec 28).** What people, the narrator, the Journal and the news say comes only from the writing team's pages in `data/english/pages/`, brought in word for word (`docs/design/adding-a-page.md`). The loading page's lines are the writing team's 92 jokes; the 37 older ones go. Labels, names, dates and money are not lines. Your work is bringing pages in, deciding when one plays, and removing every older line with whatever served it. When a page reads wrong, send it back to the writing team with the reason. The notes on good lines below are for spotting what to send back.

Read this before changing anything a player reads. His current rulings are in `docs/coordination/CURRENT-RULINGS.md`. Scenes may be written whole ahead of time, as long as they vary (Dec 21); single stock lines may not.

## What good lines are

Every line

- Plain American speech a person would say and a listener understands at once. No riddles, quips, metaphors or composed cadence; he fails those even when they are grounded.
- Say a policy by what it does, never its catalog label, and a name the way this speaker knows the person. After the first mention use a pronoun, title or "it".
- Claim only what the record holds: no invented feeling, past, object, hour or motive. When a fact is missing, add the producer or send the line back.
- People do not recite statistics. In talk they say how it sits for them. A figure fits a sum someone pays, a news story, a hearing or an official on their own act.
- When a line is wrong, fix what let it through (the fact, the planner, the join, said-as, the picker). Then send a writers' line back to the writing team, and delete any other. Do not reword it, filter it or keep a twin.
- One example from him stands for a whole class of cases. Do not paste it.

Scenes and talk

- A scene exists only if its outcome writes a record something later reads, its cast comes from records, and it leads somewhere.
- Up to four replies, each a different stance with a reason. A shorter set is fine. No reply only agrees, waits or says nothing, and nobody answers a volunteer or endorsement ask bare.
- A reply answers the line before. A question is offered only where the record holds an answer, and asks only what the asker could not already know. A "why" gets more than the line that prompted it.
- One subject once, and two people do not say the same thing. Narration does not repeat the date, place or names already on screen.
- Small talk yields to anything with a record. Jobs run in the background, so there is no talk about applying, shifts or quitting.

Speeches

- One theme, one stand held throughout, and each part follows from the last with a bridge. An occasion has its own opening.
- The speaker says the view and the reason without announcing them ("I disagree, and here's why"). Name what happened (which storm). Frames vary by speaker; if one frame recurs, look in the planner.

Journal and news

- The Journal is a memoir told looking back, grouped by stretch of life, not a list of events. The life story is plain; sarcasm belongs to the short loading steps, which speak of the whole country.
- A news item is a story with a headline, lede and body, saying what a body did, from records, naming bills by what people call them.

## Where things live

| What                                   | Where                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| The writing team's pages               | `data/english/pages/*.json`; how one comes in: `docs/design/adding-a-page.md`                                                |
| Older banks of lines, on their way out | `data/english/parts/*.json`                                                                                                  |
| His notes as testable rules; grades    | `data/english/line-rules.json`, `data/english/grades/`                                                                       |
| Reviewer verdicts                      | `data/english/judged/`                                                                                                       |
| What fires a scene                     | `src/director/data/situation-types.json`, `circumstances.json`, `director.json` (`eventImpacts`)                             |
| Scene shape and variants               | `purpose-arcs.json`, `arc-variants.json`, `src/director/purpose-scene.ts`                                                    |
| Talk; Journal                          | `src/director/conversation.ts`; `src/director/journal.ts`, `src/english/mined/journal-bank.ts`                               |
| Speeches                               | `src/director/speech-outline.ts`, `speech-outlines.json`, `data/english/outlines.json`, `src/english/outline-planner.ts`     |
| News wording; which outlet prints      | `src/bench/printed-words.ts`, `src/english/english-newscast.ts`; `src/core2/press-desk.ts`                                   |
| Promises                               | `src/core2/modules/promises.ts`, `src/core2/data/promises/promise-kinds.json`, `src/director/data/promise-endings.json`      |
| Scene pictures                         | `situationPlaces` in `src/bench/data/scene-places.json`                                                                      |
| Real-life elements and scene patterns  | `docs/story/elements/`, `docs/story/scene-patterns.json`                                                                     |
| His voice                              | `docs/english/owner-voice.md`, `docs/coordination/voice-notes/`, `docs/english/his-words.md`, `docs/english/owner-grades.md` |

Checks

- `npm run words:rules` (run twice; the second changes nothing) and `npx vitest run tests/guards/english tests/english-parts-banks.test.ts`.
- Reply pairs a page brings in need verdicts: `words:pairs -- --since <ref>`, `words:review`, `words:verdicts -- --from <dir>`. The session that brought them in does not judge them; plant known good and bad rows.
- `npm run words:composed -- --check` for whole-text counts; `npm run scene-pictures` for pictures; `npx vitest run tests/src/director/director.test.ts` after director changes.

Then read it as played, in drawn places at the current commit. `scripts/dialogue-batch/scene-year.ts --seed <seed>` plays a year and names the record behind each scene; `scripts/words/scene-beats.ts <purpose>` prints a reply tree; `scripts/dialogue-batch/printed-kinds.ts` and `paper-year.ts` show the paper. Read every line after the one before, each reply set together, and each opener across several lives. A line no run shows is unproven.

Real people and their words are research only; nothing shipped uses their names or quotes.

## Traps

Picking

- Only the most specific fit plays. One new fact on one line hides its untagged siblings; ask the writing team for several versions of each tier.
- In `scene-talk`, `requiresFacts` and `onlyWhen` both filter and both raise a line's rank, one per fact. Use `onlyWhen` for a fact the line needs true but does not name, and `excludesFacts` to hold it back. A use with a `key` or `beat` fits only that spot.
- `conversation.json` ignores `onlyWhen`. The Journal bank takes a line's result stage from its own words ("won", "lost", "close") or the row's `stageFact`.
- In news, words like "won", "passed", "rejected" or "tonight" silently require that fact, so "rejects the nominee" may never print. A story with no usable line prints without it.
- An event kind printed as news needs its builder in `BUILDERS` (`src/bench/printed-words.ts`).
- A line's key comes from its words. When the writing team sends a page again with changed words, update `after` and rerun verdicts.
- Read a slot with every fill: `{about}` can be a gerund, a topic can be plural, `{office}` may print as "the seat", and a short name of an issue has no side, so never "hold the line on {issue}".

Scenes that silently vanish

- A purpose the bank cannot word becomes a journal line or an empty scene, with no error. A tree with fewer than two repliable moves is skipped.
- A table row is not a record: a scene needs a logged event. An action nothing calls in play never fires; count it first with `scripts/dialogue-batch/event-count.ts`.
- A scene about the player's own act may need `stopsDay`, or it never stops the day. `seasonCap` in `director.json` limits repeats.
- The engine offers and the player decides: write the yes from the player's reply, never for them.
- Deleting a scene kind can silence talk that read its moments, and can orphan the only way to write a record. Check the causes and menu acts it carried.

Files and builds

- Splice bank edits; a JSON round trip reflows the whole file. Merge banks by piece key, and regenerate verdict files instead of hand-merging.
- Never `git checkout data/english` to undo an edit: it also throws away verdicts in `judged/`. After adding a grade file, run `npm run words:grade`.
- Scripts and tests read the working tree, so do not switch branches while one runs.
- One world run at a time; they take gigabytes.

Speeches, news, promises

- `planSpeech` is the only planner. A required section with no line gives no speech at all, so play a kind after deleting pieces. "Tonight" needs `evening`.
- A second point's facts overwrite the first's; `{theme-name}` there names the wrong subject.
- A body piece that follows the lede prints only if its section `joins`.
- The desk weighs a story by the people it reaches, so give a new kind reach from its record. Never print a raw industry or record label.
- `api.relationship` counts as contact, so a promise broken apart is settled with `together = false`.
