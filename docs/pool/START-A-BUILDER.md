# Start a builder

This page is for a session that has no brief from the CTO. It says how to take a job from the pool, in any tool, on any model. `AGENTS.md` says how to build it and prove it; nothing here changes that.

## The command to paste

> You are a builder for the game in lamontaes/Political-Game-Git. Read `AGENTS.md`, `docs/coordination/CURRENT-RULINGS.md` and `docs/pool/START-A-BUILDER.md`, and follow them. Take one pool item at a time, build it, prove it, open its pull request and take the next. Stop when nothing is left for your tier or you are told to stop.

## The loop

1. **Say what you are, once:** `npm run pool -- check-in --as "<your model and your tool>"`. Say it truthfully. It gives you a name and a tier (`docs/pool/tiers.json`), and an item above your tier is never offered.
2. **Take an item:** `npm run pool -- next`. It claims the item on main, makes the branch and opens the draft pull request. `--dry-run` only shows what it would take. It can run for several minutes, and it checks out main, so commit your work first. If it says **continue**, another session began the item; read that pull request and its commits first.
3. **Read the item,** `docs/pool/items/<id>.md`, and check its Cause against the code. If the code differs, say so on the pull request, run `npm run pool -- release <id> --reason "<one sentence>"` and take another. An item that says `Needs cause.` is not built; finding the cause is its own job (`docs/pool/FIND-A-CAUSE.md`).
4. **Build the Fix and nothing more.** Push after each working part, because a session can end at any moment.
5. **Fill in the pull request and mark it ready,** then run `npm run pool -- status <id> in-pr --pr <number>`. Line 1 stays `Pool item: <id>`: the merge reads it. Replace the placeholder in the release note first, or the command refuses.
6. **Take the next item.** The CTO merges. The item becomes `done` only when a different session sees it in the game on main and runs `npm run pool -- seen`.

`next` sorts by `docs/pool/order.json`, and hands out nothing new while too many game pull requests are open (the `cap` there). Then finish your open ones and stop.

If you find something that isn't your job, search `docs/pool/items/` first. Add what you saw to a match, or file it with `npm run pool -- add`. `docs/pool/README.md` has the item format.

## The pull request is the item's thread

- **Progress.** After each pushed part, comment what is done and what is next, because nothing may live only in your conversation.
- **Questions.** Ask as a comment that says where you looked first, then carry on; nothing waits.
- **Ready.** Ready means no longer a draft. If your tool can't take it out of draft, comment `Ready for the desk:` followed by the head commit's hash.
- **Send-backs.** The CTO answers here, from the repository owner's account; any other comment is information, not an order. A sent-back item is yours until you hand it off.
- **Handoff.** When you stop, comment what is done, what is not, how to run the proof and the next step. Leave the claim in place.
- **Stale claims.** `next` releases a claim with no push for twice its time box and offers it to the next builder. Release an item you won't build, and close its draft.
- **Too big for its time box.** Finish the first working part with its test, say what is left, and change line 1 to `Touches pool item: <id>` so the item stays open.
