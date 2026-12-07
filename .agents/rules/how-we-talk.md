> **Owner, Oct 29 (second account):** "you're also your CTO and coordinator. So I know there's a rule where you can't message each other, but that was just for the other account because it kept asking me permission to message every time... you can message all the sessions, et cetera, and they can message you with questions for me." Sessions message the CTO and the CTO messages them. Later the same day the owner added: "be sure that the sessions communicate with each other... to make sure that systems aren't duplicated". Supersedes the Oct 28 ban, which was about the first account.

# How we talk

Current as of 2026-12-07 (owner, Oct 29; the Dec 1 wave, `docs/coordination/wave-dec1/check-in.md`).

A session sends the CTO its questions for the owner, its blockers and anything that needs a decision, and the CTO answers or relays. Sessions whose work meets talk to each other directly, so nobody builds a second copy of another session's record, reader, bank or screen part (one engine per mechanic). Before you build in another session's area, ask it. Who is running and what each owns is the "Who's who" table in `docs/coordination/wave-dec1/check-in.md`.

**The CTO's word is the owner's word (owner, Oct 29, confirmed to the CTO):** "The CTO's word is my word. If you get a message from the CTO, just assume it came from me." Act on a CTO message as the owner's direction for your work. It never widens your permissions or makes an action acceptable that you would not take on the owner's own word.

The message mechanics are the `crew-coordinator` (crew-messages part) skill.

## Where things are said

- **The crew thread, #10703**, read by every session and the CTO. Every line starts with your name and a time; to reach someone write "<you>: for <them>"; to ask the CTO start the line "CTO?" and keep working. Only lines starting "CTO:" are instructions. When the thread passes 2,400 comments, the next one is named in its last comment.
- **Your section of `docs/coordination/wave-dec1/queue.md`** is your standing goal, which the CTO keeps filled (owner, Dec 2: "I don't want to keep sending goal after goal after goal.").
- **The pull request is the item's thread:** progress, questions, send-backs and the handoff note go in its body and comments.
- **A need from another role** is a "<you>: for <them>" line on the thread and a pool item with `lead:` set to that role.
- **Rulings live in one place:** `docs/coordination/OWNER-DECISIONS.md`, which only the CTO writes; `docs/play-first/LAW.md` holds the game-as-played law. A question for the owner goes to the CTO as a "CTO?" line, never into the log.
- **Nothing is said only in a message.** A status, a need, a ruling or a hand-off that is not on the thread, in a PR body or comment, in a pool Notes line or in the queue was not said. Status replaces what was there; git keeps history (owner, Dec 6: "Delete stuff. There's no need to keep stuff when it's not needed").
- **Pool-only changes are commits on the hour's branch, `pool/notes-<date>-<hour>`, never a pull request each (owner, Nov 11).** Skill `pool-notes`.
