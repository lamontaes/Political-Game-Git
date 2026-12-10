---
name: civic-reports
description: >
  Writes or reviews any report, write-up or document meant for the owner:
  playtest and life reports, audits, investigation results, status updates,
  handoff summaries and pull request descriptions. Use before sending or
  publishing one; not for player-visible game text, which is civic-prose.
---

# Civic reports

**Design answers are already in the record (owner, Dec 6, 2026: "Anytime you ask a question to me about this game, look at GitHub first"; "Most design things have been answered already").** Before you ask the owner anything about the game, read `docs/coordination/OWNER-DECISIONS.md` (every ruling, newest first; his earlier rulings by area are its last section) and `docs/coordination/DECISION-REGISTER.md`, then run the `look-first` search. Ask only what they do not answer, and say where you looked.

**Look first (owner, Oct 27):** run `look-first` before building, fixing, filing or asking; a found ruling is built and cited, never asked again.

**Play first (owner, Oct 24):** every status report leads with how far he can play now toward the one acceptance. **Only done counts (owner, Nov 3):** a report counts an item as done only when a second session has seen it in the running game (`done-proof` (seen-in-game part)); everything else is "merged, not yet seen" or "in review".

The owner reads reports between other things, often on a phone, and acts on
them. A report is finished when a reader who was not there can say what
happened, why, and what they need to do, after one read. Passing the
mechanical check is the floor; it is not the standard.

## The shape

1. **Title.** Name what happened, in the owner's words: "The next generation
   inherits almost nothing", not "Multi-generation walk results".
2. **Lead**, under 120 words, before the first section. What happened and
   what it means for the game. If the owner has to decide or do something,
   that goes first. A status report leads with the play-first lane: how far
   he can play now toward its one acceptance (owner, Oct 24). No commit hashes, pull request numbers, file paths, clock
   times, or how the test was run.
3. **The story** (playtest and life reports; the first section). The life as
   the player met it: which town, which character, what was pressed, what the
   screen said, in the order it happened. Quote the screen exactly. Nothing
   the player could not know: no code, no test machinery, no "I ran". Let the
   defect show itself the way the player meets it: the list calls his teacher
   "someone they taught", and the story says what that was.
4. **The why**, the third-person half. Why each thing happened or did not,
   what could have happened, and the numbers. One location per claim as
   evidence (`file:line` or a pull request link), written in a sentence that
   says what the code does. Mark every claim as measured or inferred.
5. **What happens next**: which defects went to which lane, what is fixed,
   what is open. Method (build, date, route, anything that went wrong with
   the tools) goes last, in a few lines.

Reports that are not about play (audits, investigations, pull request
descriptions) keep steps 1, 2, 4 and 5. A pull request description follows
`.github/PULL_REQUEST_TEMPLATE.md`: its first lines are the pool item and the
gate line, which the tooling reads, and its lead then says what changed for
the player, with "Before:" and "After:" where that helps.
`report:check` reads everything before the first `##` heading as the lead,
the pool line and the gate line included: put the body's sections under
`##` headings, keep the lead under 120 words, and keep code, hashes, PR
numbers and clock times out of the gate line and the player paragraph
(Nov 17, Speed: a body of bold paragraphs with no headings read as a
705-word lead).

## What every report carries

- **Plain words before PR numbers.** Say what changed for the player first.
  Numbers of pull requests come after, never instead.
- **Every number carries its why.** Name the cause with file and line, or
  write "not found". A number with neither is not ready to send.
- **Grade each level** as works, works with the gap named, or doesn't.
- **The furthest step a player reaches** on the golden path is reported,
  never an audit percentage.

## Sentences

- American English: labor, color, center, license, labeled, catalog, period,
  miles and pounds, and dates as September 22, 2026.
- One idea per sentence. Split anything over 45 words.
- Say the thing. No epigrams ("What was missing was a walk of it, not the
  feature"), no hedging preambles ("I am not reporting this as a defect"),
  no filler ("notably", "it is worth noting").
- Name defects after what was observed, never after the suspected cause.
- Do not narrate the investigation. The reader wants the result.
- Numbers are sentences with their unit and denominator: "40 names were
  offered; 1 was someone she knew."

## The check

1. Run `npm run report:check -- <file.md>` (add `--story` for a life or walk
   written outside a playtest folder). Every error is a required repair.
2. Have a reviewer who did not write the report read it against this skill (in Claude, the `civic-report-reviewer` agent in `.claude/agents/`; any other tool gives a fresh session this skill and the report).
   It returns PASS or the specific sentences that fail and why. Repair and
   ask again; do not argue a FAIL into a PASS.
3. Then publish. The session hook in `.claude/settings.json` runs step 1
   automatically on every owner-facing markdown file written under
   `/mnt/project-files/` or `docs/playtest/` and `docs/reports/`, and refuses
   a failing markdown upload to Drive. It cannot run step 2 for you, and it
   doesn't cover pull request bodies. Where the hook does not run (another tool, a pull request body), run step 1 yourself.
   A report about an item goes on the item's own pull request, which is the item's thread (owner, Nov 10); the owner's Drive or `docs/reports/` holds the ones meant for him alone.

A count or a build quoted from a page that other sessions keep publishing (the Scenes page, a tracker) is re-read from the live page just before the report is saved, and the report names the build and the time it was read. On Nov 15 a read made half an hour earlier gave 183 scenes, while the live page had 281 and then 229 after a republish. Ask the thread that owns the page for its newest head and count rather than trusting your own earlier read. Stamp every refresh of a report with the real time it was saved, never the time it is due.

`npm run test:skill-ops` runs `report:check` over every report under
`docs/reports/` written after the standard, so a report pushed without its
own check turns every skills PR red (Nov 1, the U2 build spec, fixed at
a44c7b833d). Run step 1 before any push.

A pull request body written from a shell goes through a quoted heredoc (`cat > body.md <<'EOF'`), or a script that edits it does (`python3 - <<'PYEOF'` with the script in its own file when it holds backticks). With an unquoted delimiter the shell runs every backticked command in the text: on Nov 17 the Blockers lane's edit of a PR body ran the browser check and a vitest run it only named. The check reads everything before the first `## ` heading as the lead (under 120 words, no code, clock times, pull request numbers or how a test ran), so the template's sections after the opening paragraph go under `## ` headings, and the method goes there.

`docs/writing/the-next-generation-rewrite.md` is the worked example: the
report that prompted this skill, and the same facts rewritten to the bar.

## Stop condition

Stop when the mechanical check passes and the reviewer returns PASS. This
skill never invents facts to make a story read better: if the walk did not
establish something, the report says it was not checked.

## Gotchas

- Nov 26, 2026 (#10643): `npm run report:check` reads everything before the first heading as the lead (under 120 words, no code, no file path), so a pull request body that follows the template with its sections as bold paragraphs fails. Keep line 1 `Pool item: <id>` and line 3 the gate line in plain words, then give every template section a `##` heading.
- Dec 3, 2026 (Story lead, #10703): `report:check` refuses a pull request number in the lead, and a queue's form ("<session>: <item> up as #N") asks for one; putting the form in a heading left the post with no lead. Open with the plain lead ("<session>: **<item> is up.**" and what it means), then a `## Up as` section whose first line is the queue's form with the number.
