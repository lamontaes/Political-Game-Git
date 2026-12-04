---
id: words-swearing-in-says-the-officiant-by-first-name-before-the-role
title: "A scene with a purpose says its asker by first name, so the swearing-in card never says who the officiant is"
area: words
kind: bug
priority: 2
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
source: Reader, R22, Dec 4 (read-only, comment 7421519311 on the crew's issue)
---

**What.** On a council oath the officiant has a role on record (the city clerk, `whyNamed` says "the city clerk"), and the card shows "Crystal waits with the oath card for you." The role is in the scene's own narration, but the purposed scene replaces that narration with its own. Its asker is said by first name, so a player meets the officiant with no word of who they are. Seen: Powell, Wyoming (seed `d1df4617…`), Leedey, Oklahoma and McIntire, Iowa, drawn with base `a`, index 0 to 3, tag `r22c`; composed on Story B's head for the first round of the oath lines (the card's narration exists only there, since main skips the talk), where the officiant's narration has the role and the card's has none.

**Cause.** Found in code: src/english/said-as.ts lines 233 to 234 say a person present in the telling by first name before the role rules are reached. src/director/purpose-scene.ts (line 693) makes the asker the telling's speaker, and the speaker is present. src/bench/story.ts (line 296) swaps in the purposed scene's narration for the situation's, which is the one that says the role (src/director/scene.ts line 156). I called the reader three ways at Powell: as the telling's speaker it says "Crystal"; as a plain telling, not present, not known, "Crystal"; with a different speaker, not present, known, "Crystal Whitfield, the city clerk,". Only the first and third differ in who the speaker is, so the presence rule is the cause.

**Fix.** Have the reader say a person the listener has not met, who has a role on record, with the role once, before the rule that says a present person by first name. That is one change in the shared reader, so it needs a played check across scene types. If the engine stays as it is, the fix is a narration line that says the role, which is Story's. Build one of the two, not both.

**Time box.** 2 hours for one Sonnet session at medium. When it runs out, post what was traced.

**Rules.** One engine per mechanic: the shared said-as reader is the one place a person is said; no second phrase. One rule, all 56 places: draw places, name those passed over.

**Done when.** At three drawn places with a council oath, the reader's own call for the officiant as the telling's speaker says the role once, and a test of that call fails on main. When Story B's oath narration is on main, a second session plays the oath in the running game and sees the card name the officiant with the role.

**Waits on.** Nothing for the reader's change. The played check waits on Story B's oath narration reaching main.

**Files.** src/english/said-as.ts, src/director/purpose-scene.ts, src/bench/story.ts, src/director/scene.ts
