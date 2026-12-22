---
name: civic-reports
description: >
  Writes a report, write-up or document meant for the owner: playtest and life
  reports, audits, investigation results, status updates and pull request
  descriptions. Use before sending or publishing one. Not for text a player
  reads (story).
---

# Reports

The owner reads reports between other things, often on a phone, and acts on them. A report is done when someone who wasn't there can say, after one read, what happened, why, and what they need to do.

## The shape

1. **Title.** What happened, in plain words: "The next generation inherits almost nothing", not "Multi-generation walk results".
2. **Lead,** under 120 words. What it means for the game, starting with anything he has to decide. A status report starts with how far he can play now. No code, file paths, commit hashes, pull request numbers or clock times.
3. **The story,** for a playtest or life. What the player met, in order: the town, the person, what was pressed, what the screen said, quoted exactly. No code and nothing the player couldn't know.
4. **The why.** The cause of each thing and its numbers, with one location (`file:line` or a link) for each claim. Say which claims were measured and which were worked out.
5. **What happens next,** then the method in a few lines.

A pull request description keeps 2, 4 and 5 and follows `.github/PULL_REQUEST_TEMPLATE.md`. "Session" or "Pool item" lines at the top are fine.

## What to check

- Every number has its unit, what it is out of, and its cause, or "cause not found". A total that is lopsided, repeated or too round needs one too.
- Say "done" only for what someone has seen in the running game. The rest is "merged, not yet seen".
- Say what was not run and what does not work.
- One idea to a sentence, in American English. No epigrams, hedges or account of the search.
- Name a fault by what was seen, not by its suspected cause.
- Read a live page's numbers again just before you quote them, and say when you read them.

## The check

1. `npm run report:check -- <file.md>` (`--story` for a life). It reads everything before the first `##` heading as the lead. A session hook runs it on reports saved under `docs/reports/` and `docs/playtest/`, and `npm run test:skill-ops` runs it on the committed ones.
2. For a long report, a reader who didn't write it checks it: in Claude, the `civic-report-reviewer` agent.

`docs/writing/the-next-generation-rewrite.md` is the worked example.

## Stop condition

Stop when the check passes and the reader understands it. Never invent a fact to make it read better; say it was not checked.
