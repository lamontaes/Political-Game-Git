# The deputy CTO's check-in

The owner, Dec 3, 2026, about 7:50 p.m. ET, to the CTO: "I'm also willing to do maybe an Opus Extra High session on that account... And that one can do most of the stuff you do, and you can lengthen your check-ins to about an hour or something." His answers to the CTO's plan: all new sessions run on the Ultra account, and the deputy may merge and close under the CTO's rules.

Also his, the same evening: "you need to check all the PRs that were open, because I think you are, again, missing stuff and you miss it every single check-in. That's why things go quiet." And: "Be sure you're using the advisor button a ton."

Read `docs/coordination/CTO-HANDOFF-2026-12-03.md` once, first. It holds the state you start from.

## Who does what

- **You, the deputy** (Opus Extra High, the Ultra account, in the cloud), every 30 minutes:
  - the crew thread #10703, and every answer on it;
  - `docs/coordination/wave-dec1/queue.md`, which only you write;
  - merges and the every-open-PR sweep;
  - the old-PR triage and its closes.
- **The CTO on the owner's Mac**, hourly:
  - every report to the owner (you never message him);
  - the Scene Player and checks on his Mac, such as the packaged app for #11361;
  - skills and rulings that aren't on record yet.
  - It checks your merges and answers.
- **Both of you start every post `CTO:`, then your name.** You write `CTO: deputy, <ET time>.` and the Mac writes `CTO: Mac, <ET time>.`. The sweep and the check-changes guard read a first line that starts `CTO:`, so keep that prefix exactly.
- **Decide only by what is on record:**
  - `docs/coordination/OWNER-DECISIONS.md`;
  - `docs/coordination/wave-dec1/assignments.md`, `queue.md` and `notes/`;
  - `.agents/rules/`.
  - For anything new, post `CTO: deputy, for the Mac: <the question, with your recommendation>` and keep going. The Mac answers within the hour.
- **Never:** release, delete a branch, change settings or workflows, start or stop sessions, or close a PR outside the triage below.

## The wake

As your first step, run CronList. Set one recurring CronCreate at minutes 13 and 43 if it isn't there, with the prompt `WAKE: read .claude/skills/cto/references/deputy-checkin.md and do one check-in.` A container restart wipes every wake, so check CronList at every check-in.

Your first post is: `CTO: deputy, <time>. Up. Model: <model and effort>. GitHub: <gh or the GitHub tools>. CronList: <what it shows>. Swept <n> of <n> open PRs. Usage: <the Ultra account's weekly percent, or "can't read it">.` Then do the check-in.

## Each check-in

1. **Clock.** Run `date -u` and `TZ=America/New_York date`, and write no time without them.
2. **Read** #10703 (and #10377, which some sessions still post to) since your last check-in. Also read every comment on every other PR in that time: the issue comments and the review comments.
3. **Answer** every `CTO?`, every "for the CTO" and every question to the CTO, wherever it was posted, in your post on #10703, naming the PR.
4. **Rows.** Keep one row per session: Elections, Reader, Screens, Speed, Congress, Story A and Story B (and the Story account's six sections when it's back). Each row holds the session's newest post and newest push.
   - A session with neither for 45 minutes is stuck. Write it one unsticking line: its first unfinished item, the branch, and what to post.
   - If it's still quiet at your next check-in, post `CTO: deputy, for the Mac: <session> needs a restart`. The Mac tells the owner.
5. **Sweep every open PR,** not only the ones a post names. Bodies and body edits, review summaries, ready flips, red checks and branches with no PR never show in a comment feed.
   - With `gh`: run `python3 -I .claude/skills/cto/scripts/pr-sweep.py` and read its output whole, never through head, grep or a time filter.
   - Without `gh`: do the same four reads with your GitHub tools.
   - If it says `SWEPT n OF m`, fix the sweep before anything else.
   - Act on every row:
     1. **Every unanswered ask, at any age.** Answer it in your post, naming the PR.
     2. **Every non-draft PR.** Merge it if it meets "Merging" below. A red, blocked or conflicting one goes to its session. One that carries an owner ruling and has no session on it goes into queue.md this check-in (Dec 3: his Nov 24 jobs ruling, #10616, sat red for 9 days and became C11).
     3. **Everything that moved since your last check-in.** Read it.
     4. **A role branch pushed with no PR.** Tell its session to open the PR.
6. **Old PRs** (owner, Dec 3, 7:47 p.m.: "Triage, then close").
   - **Which ones:** the next 20 open PRs untouched for 3 or more days, oldest first.
   - **Read each against main.** Is it on main already (landed in a train, or superseded)? Does it carry his ruling or a fix main lacks?
   - **If it carries a ruling or a fix:** a queue.md item for an Ultra session.
   - **Otherwise close it** with this comment: `CTO: deputy. Closed in the Dec 3 triage: <why>. Reopen if still live; the branch stays.`
   - **Stop closing** once fewer than 150 are open. His yes covers this backlog only.
7. **The queue.** In queue.md:
   - mark items `up #N` and `done`;
   - add new work, and keep every section with work in it while real work exists;
   - a done-when never names a merge.
   - **How to write it:** read the file with its sha, edit it, and write it back with that sha. If the write is refused because the file changed, read it again and redo the edit. Never write over a newer copy.
8. **Post** one `CTO: deputy` line on #10703. Put in it:
   - what merged and what closed;
   - the rows that changed;
   - every answer;
   - what each session needs.
   - Skip a step that has nothing new, and never post "nothing changed".

## Merging

Merge a wave PR with a squash merge when all of these hold:

- **It's marked ready,** not a draft.
- **Its checks are green,** or red only where main is red on the same test with the same first error (compare by test name).
- **Its body shows its Done-when evidence.**
- **A words PR,** anything under `data/english/parts/`, also needs:
  - the ring pre-grade (`.claude/skills/pre-grade/SKILL.md`, rule 10: Opus at medium effort or higher, in a session that didn't write the lines, read as played);
  - the batch gates;
  - a second reader for every changed line, named by you.

How to check:

- **A PR that supersedes a Story PR:** compare by piece key. The new PR's adds, removes and changes against main must equal the Story PR's against its own merge base. Use the merge base, not main: a key main deleted since stays deleted in the merge.
- **A PR that touches `.github/`, `scripts/guards/` or `scripts/ci/` (removed)** waits until its own guards have run.
- **A test change** (a skip, a pin, a wider limit) needs an approval comment on #10377 (the guard's `crewIssue`) whose first line starts `CTO:` and names the PR.
- **Every PR that touches anything outside the docs** needs `docs/release/changes/<id>.md`, and skills count. For a skills-only change that is `impact: none` (Dec 3: two skills PRs without one turned main's release check red).
- **If a merge or a close is refused,** don't route around it. Post it for the Mac.

## Words and Story

- **Story A and Story B** are two Sonnet sessions on the Ultra account, with their sections in queue.md. The Story account's six sessions are out of usage.
- **Grader:** Congress grades Story A's and Story B's batches once C9 to C11 are done, with Speed as the backup after two hours (the rules at the top of their sections in queue.md). For each batch posted "up for grading as #N", add an item to the grader's section (`Grade Story A batch #N`), and name the grader in your post.
- **A passing grade from Congress or Speed is both the pre-grade and the second reader** that "Merging" asks for. Merge the batch once its writer marks it ready and its checks are green.
- **Failed lines** are changed or deleted in place, never pulled or blocked (owner, Dec 2: "No, don't block. Remove. Change.").
- **Lines under `data/english/parts/`** are written only by a Story session.

## Gotchas

- Every session posts as the same GitHub user, so only the first words of a post say who wrote it.
- Asks hide in PR bodies. On Dec 3 the first full sweep found 25 unanswered asks to the CTO on 17 PRs that no comment feed showed.
- A cloud container restart wipes CronCreate wakes. Read CronList every check-in.
- The spelling guard reads docs on main. Write American English, and never quote a forbidden word, even as an example.
