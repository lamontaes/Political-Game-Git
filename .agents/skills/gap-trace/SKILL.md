---
name: gap-trace
description: >
  Traces a problem seen in play (a screen, line, Journal, history or list
  showing wrong, thin or repeated records) to its cause, its existing fix and
  the owner's ruling, and hands the lead a decision-ready row: the code,
  GitHub and the pool, the rulings. Use when a builder, reviewer or the owner
  reports a gap in play. Not for building the fix (session-start), a red on
  main (red-main) or an unread question (look-first).
---

# Gap trace

The owner, Nov 12, 2026: "A, look at the code, see what, where, and why it's occurring. B, look at GitHub, see if there's anything open or in the pool that will fix it. C, look at my rulings. See if you can automatically answer it, and maybe you can have like a Sonnet sub-agent or something fix it. And if you go through all those and you can't fix it yourself, then it comes to me... if you see something and you can trace it, it's fixable, or I've ruled on it, etc. You don't even need to ask the CTO about it. You can just start fixing it and just let them know what you found and how you're fixing it."

## The steps

**A. The code.** Find the reader that draws what was seen (the screen, card, talk or journal function), the record it reads, and the engine that writes that record. Name file and line for each. Say which of three it is: the record is **missing** (no engine writes it), **wrong** (written with the wrong value or too often), or **never read** (written, but the reader does not use it). If you cannot get there by reading, say exactly how far you got and name the one measurement that would settle it. Do not run the world to find out; read first.

**B. GitHub and the pool.** Search the open pull requests for the engine and function names and two words of what was seen: `gh api -X GET search/issues -f q='repo:lamontaes/Political-Game-Git is:pr is:open <terms>'`. Then `rg -i <terms> docs/pool/items`. Note the state of every match (open, claimed, in-pr, merged, done). A match gets evidence added to its Notes; never file a twin.

**C. The rulings.** Run the `look-first` search: `docs/coordination/OWNER-DECISIONS.md`, `DECISION-REGISTER.md`, `prior-rulings/`, `docs/play-first/LAW.md`, then `docs/` and the design file for the area. If a ruling or a standing rule in `AGENTS.md` answers how it should work, build that and cite it with its date. A ruling that the code does the opposite of is a defect, not a question.

## Then

- **Fixable and small:** fix it, or brief a Sonnet builder with the cause, the fix and its test, and tell the CTO what was found and how it is being fixed. No permission is needed.
- **Traced but needs a world run:** brief a builder on another machine through the CTO, with the cause and the one measurement.
- **Cause not found:** say how far you got and name the one run that settles it.
- **Only a design call about the player's own experience that no ruling answers** goes to the owner, in one sentence, ending with the reading line from `look-first`.

## Causes seen before

- **A remembered fact keyed by its container, not by its record.** A reader held one fact per outlet (`printed:<outlet>:story`), so the outlet's next story replaced the one before and the first could no longer be brought up or traced to its printer (Depauville NY, Auburn WY, Casper Mountain WY, Nov 15). When something seen is "forgotten" only where two records share a container on one day, look for a knowledge key that names the container; key it by the record (`news:<story>:outlet`).
- **A pinned person missing after a Train merge.** When a test's named person is no longer drawn at its place and seed, walk the Train's first-parent folds with a short world probe that only builds the world and checks for the person's id; the first fold where the id disappears names the cause (a cabinet secretary drawn from across the state, #9385, Nov 15). A re-pin needs a CTO line on that pull request (`done-proof`); with it, name the old premise and that fold in the test's comment.
- **A worth measured against the town when the actor serves a wider area.** Every outlet covering a town weighed a candidate by the share of the town that knew them, so three TV stations from a market of 286,000 each interviewed a village board candidate (Fairmont NE, Nov 15). When many actors that serve a market, county or state all act on one small place, look for a share computed over the town; measure it over the actor's own audience or area (`levelAudienceShare`, `raceAudienceShare` in src/core2/modules/press.ts).

## What a gap sheet row holds

1. What was seen and where (quote the screen or the owner).
2. **A:** the cause by file and line (missing, wrong or never read), or how far you got and the one measurement.
3. **B:** the open pull request or pool item, with its state, or "none".
4. **C:** the ruling or standing rule, quoted with date, or "none found" with the reading line.
5. The fix in two sentences.
6. Size: a Sonnet hour, a Sonnet afternoon or an Opus day.
7. Whether the fix needs heavy runs.
8. The verdict: FIX NOW, BRIEF A BUILDER, NEEDS MEASURING (name the run) or OWNER (the question in one sentence).

Write the sheet in plain American English (`civic-reports`); mark each claim measured or inferred. 9. **A move the arc lists is not always a move the scene plays.** The Nov 27 gap list named `ask-signature` "reply ask, reply deflect" as missing, but the resident's answer at a door comes from the petition record, so the door never offers them (the door walk shows it). Before writing lines for a gap, play the scene with `scripts/words/door-walk.ts`, `donor-walk.ts` or `ask-vote-walk.ts`, or `scene-samples.ts`, and read what is offered. 10. **A scene can compose and still never reach a person.** On Nov 27 the party's ask to run (`party-recruit`) composed, but in the pinned Rainelle world the director staged it for nobody, and the advice test that reads the same asks failed the same way on main and on the train. Label such a packet "composed with stand-in facts, not played" and list the producer as the open item.

- **A screen that asks a record by one id when its writer used another (Dec 1, Reader).** The House page's Recent votes asked for votes by the state seat's office id (`office:US-OH:us-house`) while the floor writes each roll under the nation's chamber id (`federal:us-house`), so a vote taken in play never listed though the Bills tab, which reads the chamber id, showed it passed. When two screens disagree about one bill, compare the id each passes to the reader (`recentVotesOf`, `floorCountOf`) before looking for a missing record, and take the chamber's id from the data row (`bodyRow(kind).chamberId`). Also: curl `/api/government/bodies` with the page's own key (`US-OH`, not `OH`) or you read an empty list; and a record written before `chooseIdentity` (the creator's birthday) stays on the resident's drawn value, so a past row and the card can differ by days.
- **A guard red on your PR may be the base's, and a diff with no code shows it (Dec 1, Reader).** `families` and `engine-tables` failed on three PRs at once, one of them skill files only; a PR that changes no code and fails the same way is the proof the red is on the base (read the CI log's file names against your diff first). Then look for the open PR that fixes it before building one: #11144 had already lowered the baseline, so the "lower 12 rows" PR the CTO asked for turned out to need no change (the guard passed on main, 5 of 5). And `ui-look` draws a fresh place every run, so one red and one green on the same base is the place, not the PR.
- **A list of people with no stated tie can be a record that was never kept, not a missing line (Dec 1, Reader).** Four unrelated adults in one home looked like a bug on the Journal and the card; the town had drawn "housemates" on purpose (`partnerAgedHousehold`), but the household kept only its members, so no screen could say why. Before adding a tie or a rule, read what the generator drew (`plan.skeleton.shape`) and check that the household record keeps it through every store, including the counted tier and its fill-in (`counted-groups.ts`, `residents.ts`, `counted-demotion.ts`), as `since` is copied.
- **A "who came with me" line must read the move record, not every child born before it (Dec 1, Reader).** The Journal said "My daughter Alexis came with me" for a grown daughter who lived elsewhere; the moves engine writes who came (`personIds`, `facts.childIds`, `past-moves.ts` `withThem`) and `journal.ts` ignored it. When a line names people for an event, find the event record's own list of people before filtering the person's ties by date.
- **A time the card shows can be a view's own number beside the real clock (Dec 1, Reader).** Election morning showed 7:00 AM from the route's own `at` while the player's clock stood at 12:00 AM, so the card ran backward when it was redrawn. Compare a route's made-up moment with the session's real one (`packet.at`), and read the save's command order (`/api/wait?hours=1` from 00:00 gave the 1:00 AM) before blaming a screen.
- **A person listed twice by two records of one day (Dec 2, Reader).** A poll worker who also had a housemate voting at the same place was shown at the polls twice, once as the worker and once as the voter who "went along"; the voting engine keeps the poll-worker roster (`pollingPlaceOf(...).pollWorkers.ids`) and the director's visit built `withIds` from the household alone (`polling-place.ts`). When a scene lists someone in two roles, find the engine's own roster for the role and subtract it from the other list in the one place both are built.
- **Two bodies number their bills alike, so a list that shows only the number tells two stories (Dec 2, Reader).** Ordinance 2025-3 of the council and of the county board both read "Ordinance 2025-3" in the Bills list, one enacted and one defeated, and the paper named the body that voted. The row had no body field; the bill carries `bodyOfficeId`, and the body's name is `bodyName` on its office row, else the office title (`bill-stage.ts` `bodyNameOf`). A "same name, different outcome" report is two records with a shared label: show the key that tells them apart before looking for a wrong outcome.
- **A masthead date is the clock, the stories under it are not (Dec 2, Reader).** The News tab's paper printed "Tuesday, November 4" over a lead dated October 31 because `news-board.mjs` printed `today()`; the rows carry `date: story.date`. Two screens can show the same paper (the News tab's board and the opening evening's reader in `openNewsReader`): find every place that prints the paper's date before fixing one, and shoot the screen the owner named, not the one you could reach first (the reader only opens on a life's opening evening; the first fix landed on that one by mistake).
- **A chapter title read the town you live in now, the line under it read the record (Dec 2, Reader).** A Journal chapter that opens "I was born in Haskins, Ohio" was headed "Marietta, Ohio" because `journal.ts` fed the `first-title` render `placeName(person.placeId)`, the current place, while the line read the birth record's place. A title and its first line must read one record: look up the place of the chapter's own first record (`placeOfRecord(moment.causeId)`: the log row's `placeId`, else the history reader's past row) and fall back to where they live only when the record names none.
