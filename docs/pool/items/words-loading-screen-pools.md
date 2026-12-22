---
id: words-loading-screen-pools
title: "The loading card shows a stream of dry lines about the machinery of government, one pool per step"
area: words
kind: feature
priority: 2
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: story
model: fable
effort: medium
root: none
source: owner, Nov 17, verbatim on #9750 ("I don't like how boring the loading screen is... skimming a little off the top, closing alphabet agencies, legislating bureaucracy... things that are kind of sarcastic."); the CTO's note of 21:25Z
claimed-at:
branch: story/first-evening
---

**What.** The loading card shows the step names and nothing else, and the "letting the world run two months" step sits for a long time. The owner wants a stream of short, dry, sarcastic lines about government and politics while each step runs. His three lines show the tone; they are not the list.
Seen: the owner's sitting on v0.113.0, Nov 17.

**Cause.** Design: the owner's words of Nov 17 on #9750 (docs/coordination/OWNER-DECISIONS.md, Nov 17). The controls bank (src/bench/data/controls.json) holds the step names only; no pool of lines exists for the card to cycle.

**Fix.** Story writes the pools into the controls bank: 15 to 25 lines per loading step to start, each step its own pool so the jokes fit what is being built (the economy, the elections, the budgets, the two months running), American English, no real people or parties named, nothing that punches at a group of voters, the joke always on the machinery. The Menus lane builds the cycling on the loading card and reads every line from the controls bank; the real step names stay readable. The lines go through the register guard like every other control string.

**Time box.** 3 hours, the Story lead at medium.

**Rules.** No hand-written player text in code: the lines are bank entries the card reads. American English everywhere. The one list and detail part: the card reads the one controls bank, no second list.

**Done when.** A second session starts a new game in a drawn place on main and, during the two-months step of the loading card, sees a new line every few seconds drawn from that step's pool, no line shown twice in one load, and the step names still readable; a screenshot of the card mid-load goes in the pull request body, and the register guard passes with the pools counted.

**Waits on.** The Menus lane's cycling on the loading card.

**Files.** src/bench/data/controls.json

**Notes.** Nov 24, Story lead: built on story/first-evening (#10390). W7's loading-steps bank (from 743df957; cut to 37 lines at ce58b11b after the owner's 'remove the old stuff', each tied to an element) replaces the old step pools. The plain step names stay in src/bench/data/controls.json, the warmup now 'Giving the world a head start'. The escalating 'Printing money' series plays in order (Stuck fixes' fifth item).

Released by next (2026-12-11): no push to story/first-evening since 2026-11-26 07:24 UTC, more than twice its 3-hour time box. Continue on branch story/first-evening.
