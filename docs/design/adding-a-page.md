# Adding a written page

A writer's page goes into the game word for word. You never type, fix or shorten a line. You bring the page in, say what each thing it asks means in the game, and run the check. If the check says no, the page isn't in.

A page has a short code, like `B006b`. A line's address is the code, its paragraph, and a fingerprint of its words: `B006b:19#1a2b3c4d`. The writers' names, the documents and where they're kept stay out of this repository, because it's public.

## 1. Bring it in

Download the page as a Word file, to a folder outside the repository.

```
npx tsx scripts/pages/import.ts <page.docx> <code> <private words> [paragraphs to leave out]
```

- **The code** comes from the team's list. Don't make one up.
- **The private words** are a file you keep outside the repository. Each line has what the page says, a tab, and what goes here instead. Use it for people's names in a page's notes, and for one page naming another by its title. Never use it to change what somebody says in the game.
- **Paragraphs to leave out** are numbers with commas between them, for a note to the builders that isn't part of the scene.

It writes `data/english/pages/<code>.json`. It stops if any paragraph doesn't come back exactly as written. If it stops, the reader (`scripts/pages/read-page.ts`) doesn't know that layout yet. Teach it the layout, or ask the writer to lay it out the way the others are. Don't edit the page's file: the check compares each paragraph with its fingerprint.

It also refuses a page on the out list, `refused.json`, once you run the check. Those are out for good.

## 2. See what it asks

```
npx tsx scripts/pages/show.ts <code>
```

You get a row for each thing the page asks, with its address and its meaning, or `NOTHING YET`. Every heading with a talk under it asks something too: when it can happen. That's `(part)`.

## 3. Say what each one means

Each asking gets a row in `data/english/pages/facts.json`. `says` is the writer's words, copied exactly. Use `at` when the same words mean something else in another place. Then **one** of these:

| Key       | Use it when                                                          | Example                                 |
| --------- | -------------------------------------------------------------------- | --------------------------------------- |
| `needs`   | it's only said if something is so. `!` in front means it isn't so.   | `"needs": ["audience.two"]`             |
| `fills`   | it's a blank                                                         | `"fills": "you.name"`                   |
| `lie`     | the line is a lie unless this fact is so                             | `"lie": "you.hold-office"`              |
| `shown`   | it's something the player sees                                       | `"shown": true`                         |
| `keeps`   | the game has to keep something after this is said                    | `"keeps": "left-early"`                 |
| `goes`    | it says which part comes next, and not with the usual `(go to NAME)` | `"goes": "SAID SO"`                     |
| `aside`   | it's a note to you, and nothing said depends on it                   | `"aside": true`                         |
| `missing` | the game has no record of it                                         | `"missing": "Whether they have a sign"` |
| `waits`   | the game has it, and nothing reads it for the pages yet              | `"waits": "When the player moved here"` |

`otherwise` goes with `needs`, when the paragraph has its own words for when it isn't so.

Be careful with `aside`. If the line would be wrong when the note isn't so, it isn't an aside.

**A fact** is a name in `facts`, with one sentence that says when it's true. A blank is a name in `fills`. Look for one that's already there before you add one. A new one has to be answered from a record the game keeps, by code that reads that record. A guess, a default or "probably" isn't an answer. If you can't point to the record, it's `missing`.

The code that answers them is `src/director/pages/speech-facts.ts`, one entry for each name. A name on the list with no entry there stops the scene with an error, and `tests/src/director/square-speech.test.ts` asks for every one of them.

A part about one thing a government does goes in `subjects`: its address, and the budget line or question it's about.

## 4. When the game doesn't know

Three answers are possible: it's so, it isn't so, or the game doesn't know.

- **It's so:** the line is said.
- **It isn't so:** the line isn't said. If the writer gave other words for that, those are said.
- **The game doesn't know:** the line isn't said, and the other words aren't either. If somebody's answer depends on it, the player isn't offered the reply that leads to it. If the opening line depends on it, the talk doesn't happen.

Nothing is ever said in its place. If a page says "if the game doesn't know, say this," the check refuses it. Send the writer the page and the paragraph, so they can take it out themselves.

## 5. Run the check

```
npx vitest run tests/guards/written-pages.test.ts
```

It says no when:

- the page is out, or a part of it is
- something it asks for has no meaning
- it has words for when the game doesn't know
- it goes to a part that isn't there
- a direction would be said out loud
- there are more than four things to say, plus the lie
- a paragraph isn't what the writer wrote, or an address points at words that moved
- the list names a fact nobody described, or has a row nothing asks for

A page of pieces, where the player puts a speech together, can have more than four that are true. The game shows four at a time and a different four the next time (`atOnce` in the list).

In a talk, more than four things to say isn't yours to cut. Report it, and leave the page out until somebody decides.

Three pages have one side held back: `B001b`, `O038` and `O039`. Leave them out until that's settled.

## 6. When a writer changes a page

Bring it in again, the same way. The check then names every row whose paragraph has other words now. Read the new paragraph before you copy the new address from `show.ts`: it may ask for something else.

## 7. Before you say it's done

Being in the list doesn't mean anybody says it. Play it in a town drawn at random, twice, with two different answers, and once with a fact missing, to see that it stays quiet. Name the town and the seed.
