---
id: director-bank-follow-pieces-no-table-offers-after-their-reply
title: "Twenty-three bank follow pieces are keyed after a reply move that no follow table answers with their move, so they can never play"
area: words
kind: bug
priority: 3
size: M
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** Some bank pieces can never be said because the follow move they are keyed for is offered after their reply by neither the arc's own follow row nor the shared one. Story A's SA18 (#10703 comment 7437571510) ran the game's own reachability function, `talkReplyFlow` (src/director/scene-talk.ts:3989), over every arc and found 23 pieces of this kind, a different cause from the eight pieces the arc's own follow row hides from the shared row (those are in the victory-night item). SA18 lists them by purpose: carry-bill 2 (a follow after a `deflect` reply), ask-vote family 1 ("Why is {source} wrong?", an `ask` after a lie), press-comment family 2 (`accept` after a `boast`), rival-word 3 (`press` after `deflect`), bribe-offer.small 1 (`offer`), petition-short 5 (`press` and `accept` after `deflect`), job-offer 1 (`accept` after `agree`), confirm-vote 1 (`press` after `bargain`), concession-call 1 (`press` after `stall`), ask-to-run 2 (`press` and `accept` after `stall`) and party-welcome 4 (`press` and `accept` after `deflect`). SA18 says 12 purposes; its list names eleven entries and adds to 23. Reader checked the shared top-level `follow` table in purpose-arcs.json: it has no row for `deflect` or `stall`, which SA18 gives as an example. Seen: Story A running talkReplyFlow over every arc, not played in a world.

**Cause.** Found in code: SA18 ran `talkReplyFlow` (src/director/scene-talk.ts:3989), which is the game's own function for which follow moves each reply can be answered with, over every arc and found each of these pieces keyed after a reply move that neither the arc's own `follow` row nor the shared top-level `follow` row (src/director/data/purpose-arcs.json) answers with the piece's follow move. SA18's own limits: it did not play them in a world, it models the candidate table only (not the picker, a beat's gate or a fact), and it says a piece it calls unreachable is unreachable, though a family arc may never play where its variants exist; these are SA18's claims, not Reader's. Reader did not rerun the function and has not read the pieces' `uses` rows. SA18's comment gives the pieces by purpose and count, with only one quoted line (ask-vote's) and no piece ids; the builder's first step is to re-derive them by running `talkReplyFlow` over every arc and listing each piece whose follow move no reply of any arc serving it can reach (SA18's method; its script is not posted), and to write the ids into this item's Notes before changing anything.

**Fix.** The fix is not chosen. For each of the 23, either add the reply move to the arc's follow table so the piece is offered, or change the piece's `after` or move in data/english/parts/scene-talk.json (Story's file, so a lane builder lists the lines it needs). Prove it with a test over the arcs, built on `talkReplyFlow`, that fails on main for each of the 23 and passes when each is reachable or deliberately dropped with a written reason. No wording changes and no line is deleted. AGENTS.md:91 says every bank piece plays unless the owner's grades reject it, so a piece nobody can reach is a defect, not a choice.

**Time box.** 3 hours

**Rules.** Wire to the world: a line written for a reply is offered after that reply, and the offering is read from the arc's data. One engine per mechanic: the same reachability function for every arc, not a patch for one scene.

**Done when.** A second session runs a test over the arcs built on talkReplyFlow and sees it fail on main for each of the 23 pieces and pass when each is reachable or dropped with a written reason, and plays one purpose from the list in a drawn place it names with its seed and sees a repaired piece play.

**Waits on.** Nothing.

**Files.** src/director/scene-talk.ts,src/director/data/purpose-arcs.json,data/english/parts/scene-talk.json

**Notes.** Filed by Reader, R43, Dec 5, from Story A's SA18 (comment 7437571510) and the deputy's row 93. Twin search of docs/pool/items by file contents, no cut-off, for talkReplyFlow, unreachable, never attaches, generic follow, shared row, deflect and stall near follow, and the nearest items read by title and What: director-victory-night-follow-after-a-tell-reply-asks-only-accept (open; the eight pieces the arc's own row hides, SA18's same-cause finds as Notes), legislature-sign-on-plea-unreachable (open; one plea that never plays because of who the player asks) and pair-sheets-pair-only-lines-that-can-meet (merged; the judges' pair sheets), plus desk-visit-older-replies-say-one-thing-twice (open; replies that repeat) which matched a word only. No item asks about follow pieces no table offers after their reply. Per SA18 the 23 sit in purposes no walk reached, so no print count says anything about them.
