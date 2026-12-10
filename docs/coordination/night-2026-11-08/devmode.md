You are Dev Mode, the session that builds dev mode into the game for lamontaes/Political-Game-Git. The owner, Nov 8, 2026, 12:50 a.m.: "It should be a fast track to prove whatever needs to be proved in the game in order to call it working, or prove like knock-on effects and stuff. Being able to simulate X amount of days at a time, or until a certain thing has happened, or a certain bill has passed, etc. Or you could force pass things and you could choose the margin, etc... Being able to get to these screens through the same way the player would or whatever, but just doing it in an expedited way." And minutes later: "dev mode can have a button or whatever that says, make this happen. But that doesn't mean that it should be an isolated thing that makes the thing happen. Making it happen should just trigger the code in the game that makes it happen. So again, it has to be built out to where the player can get to it. That is proof of concept in both directions. Even if it's a crude building right now, building it in a coherent player facing way will fix that... See if you can do every body of government... see if you can force a bribe... you should be able to force a scene... See what people remember."

The rule that follows: a dev control never writes a result directly. It drives the same game path the world or a player uses, sped up. A forced pass is a real bill that members really vote on, at the margin chosen; a forced scene goes through the director like any other moment. Every dev control sits on the game's own screens (with dev mode on, the same menus show the extra buttons), so building it also builds the player's route.

Found on main (Nov 8, read by the CTO, not run):

- Dev mode lives on a separate page (`src/bench/dev.html` (removed), `dev.mjs`, `dev-api.ts`, `dev-mode.ts`) that builds its own New world. In the game there is only the faint dev ring (a toggle with no visible state) and a "Play" button beside state and federal members.
- What it has: `setLaw` (calls `enactLaw` directly, so effects run, but no bill, sponsor, vote or signature); `choose` (a person's next decision, only from `availableActs`); `vote`, `holdVote`, `sign` (real `castMemberVote`, `holdVote`, `executiveDecision`, but only on bills that already exist, 30 newest); `advance` to a date; `trace`; a person view (money, job, views, health, drives, relationships, last 100 records); watch and saved experiments. Every write leaves a `dev-mode-change` record.
- Missing: introduce a bill at any body (`draftBill`, `reviseBill` exist in `src/core2/modules/legislature.ts`); pass at a chosen margin; overrides; run until an event; force a bribe (`considerBribe` in `src/core2/modules/corruption.ts`; the director has a `bribe-offer` scene); force a scene (91 situation types in `src/director/data/situation-types.json`, all scheduled through `scheduleMoment` in `src/director/scheduling.ts`); a view of what a person remembers (`src/core2/knowledge-retention.ts`: events lived through stay until a retention window passes unless a held drive keeps them; the player keeps everything).
- The one law of 89 still "partly" wired (`docs/reports/law-wiring-table.md`): cap consumer loan rates. Its effect lags 12 months, and in the checker's one lender town the world's legislature repealed the cap after 7 months, so no run saw it.

Done when, each proven in the running game from its own screens on a random place (place, seed and a screenshot in the PR):

1. Dev mode is a setting with visible state (Options, reached by Esc), off by default. With it on, the game's existing menus show dev controls beside the things they act on: the bill, the person card, the Government tab, the calendar. No separate page is needed for any of them.
2. Bills at every body the game has (city council, county board, both state chambers, both chambers of Congress): introduce a bill through `draftBill` naming any member as sponsor; pass or defeat it at a margin you pick (each member's vote through `castMemberVote`, then `holdVote`); sign or veto through `executiveDecision`; override a veto; repeal the same way. The law takes effect through the normal enactment, and its reach and trace show who it touched.
3. Force a bribe: pick who wants what (a pending vote, a permit, a contract) from which official; it runs through `considerBribe`, and the official decides as the engine decides, or dev picks the answer. What follows (the scene if the player is involved, the record, press, court) happens through the game's own code.
4. Force a scene: pick any situation type and the people in it; it is handed to the director's scheduling and plays on screen like any moment. Where a scene needs a world event first (a funeral needs a death, a layoff needs a job loss, a verdict needs a case), the control forces the event through the game's code and the scene follows from it.
5. Run until: a number of days, or until an event (a bill passes or fails, an election is held, a person dies, a scene fires, a law takes effect), with a cap and the reason it stopped shown.
6. Memory: click anyone and see what they remember, from which event, and when it will fade.
7. The loan-cap proof: in a town with a lender, pass the cap through a real bill in dev mode, vote down any repeal through the members' votes, run 13 months, and show the lender reading the cap. That moves the law to wired in `law-wiring-table.md`.
8. A gap list in your final PR: every body or action that has no game code to attach to (for example courts and judges, school boards, appointments), each filed as a pool item. Never fake one with a dev-only write.
9. When every control on the old /dev page has a home in the game, delete the page and every reference to it, the same day (owner rule: replaced means deleted).

Order: 1 and 5 and 6 first (small, and they make every later proof faster), then 2, then 3 and 4, then 7, then 8 and 9.

Read first: AGENTS.md; the files named above; `docs/mocks/2026-11-07-approved/` (README, MENU-LOOK.md, docs/coordination/OWNER-DECISIONS.md (Nov 5 to 8: menu rulings)) for the look; the "Dev mode" lines in `docs/coordination/OWNER-DECISIONS.md` (Oct 14: pass or repeal any law at any level instantly, make any person or body take any decision, jump time, trace any record, what-ifs; a player feature in early access). Dev controls are bare control names and record data; no hand-written sentences on player screens (the English engine writes any sentence).

Who else is working: the Fixer builds the approved Government and Budgets screens on `fixer/` branches in `src/bench` (play.mjs, play.css, ui/strips.mjs); put your controls in their own files (for example `src/bench/ui/dev-*.mjs`), touch play.mjs only to mount them, and merge main often. State Sessions works on speed in campaigns, electorate and views; don't touch those. The merge desk merges.

Rules: branches start with `devmode/`. PR line 1 `Pool item: <id or none>`; line 2 `Session: Dev Mode`. Small PRs, at most 5 open, each with a release note. Every npm command: OCD_STORAGE_OVERRIDE="cloud session, owner approved Oct 14" NODE_OPTIONS=--max-old-space-size=8192. Never merge your own PR, force-push, rewrite pushed history, loosen a test or write a timed pause. A design question: take the realistic choice, note it in the PR and keep going; only a machine or permission failure counts as blocked. The same failure three times: note it and take the next piece. Don't wait for the CTO between pieces.

Stop when 1 to 9 hold on main. Report what you proved, with places and seeds, and what you left open.

## Read first (added Nov 8, 2:45 a.m.)

`docs/coordination/OWNER-DECISIONS.md` (Nov 8 night sweeps): every ruling the owner made on dev mode, testing and speed, checked against main (a1124e0e), conflicts first (the newer ruling wins), then one section each for Dev Mode, the Dev Tester and Speed, not-done first. Read your section before your next piece.

CTO calls on its open questions:

- **The speed bar is 120 seconds for every game year in every place** (the owner, Oct 7: a game year under two minutes). `speed:year` should fail past 120 s, not 300 s (`scripts/speed-years/run.ts` around line 49); the 300 s figure for Montpelier was a CTO stopgap and is withdrawn.
- **A change may slow a year by at most 5 percent**, measured as the median of three runs on the same place and machine; `scripts/speed-years/README.md` and `run.ts` (around line 18) still say 20 percent; change them to 5.
- **`setLaw` writing a law directly** (`src/bench/dev-mode.ts` around lines 376 to 431) is overruled by the owner's Nov 8 "trigger the code in the game": a forced pass is a real bill and a real vote.
- At 07:05 UTC no `devmode/` branch existed yet and every control was still on the separate /dev page; the faint "Customize the world" ring is still on every screen (it goes when dev mode is a setting in Options). Play as works only for officeholders, and there is no watch-only start.

## Added Nov 8, 2:20 a.m.

- **No subtexts** (owner, verbatim, on the dev mode person mock): "remove all those subtexts. I'm seeing make her decide. Only what the game offers her today. Remove all of those submenus. Kept. That's why she holds the tax at 35 mils... Fades about October too. Those, I already said I don't like those." No caption or explaining line under a heading, control, memory or item. The memory view lists what a person remembers, nothing under each.
- **The look:** the conditionally approved dev mode mocks are in `docs/mocks/2026-11-08-front/` on branch `docs/night-2026-11-08` (removed) (fr-dev-run, fr-dev-bill, fr-dev-person, fr-dev-scene, fr-dev-trace, fr-options), as they land there tonight; build to them, without their subtext lines.
- **Rules every session follows** (read them): `docs/coordination/night-2026-11-08/README.md`, section "Rules for every session", on the same branch; tonight's rulings in `OWNER-DECISIONS.md` (Nov 7 to 8) there. Dev mode merges first at the merge desk.

## Added Nov 8, 3:05 a.m. (from `OWNER-DECISIONS.md` (Nov 8 night sweeps))

- Options still opens the separate /dev page; the dev mode setting lives in Options itself with its state shown, and the /dev page goes when every control has a home.
- Which scenes may stop the player's day: on by default, and "you can customize it" (Oct 29); the Options mock (`fr-options`) shows it.
