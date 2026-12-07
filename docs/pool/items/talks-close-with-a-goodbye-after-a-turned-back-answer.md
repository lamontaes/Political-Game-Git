---
id: talks-close-with-a-goodbye-after-a-turned-back-answer
title: "A stranger who answers the question the player turned back ends the talk with a goodbye"
area: director
kind: bug
priority: 2
size: S
status: open
standard: 2
claimed-by:
pr: #9719
after:
blocked-on:
lead: words
model: sonnet
effort: medium
root: none
source: Words builder A, Nov 16 (the second reader's played talks for #9697, 14 stops with nothing to press)
claimed-at:
checked:
merged-at:
---

**What.** A new acquaintance asks "Where do you work?", the player answers and turns the question back, the person tells where they work and what they do, and the talk stops with nothing to press and no goodbye. Played at South Haven, Minnesota (2761402), seed tw3, five talks (Ray Chavez, Carmen Robinson, Jorge Silva, Kayla Rocha, Emily Rose). Seen: the same five talks end on the person's goodbye.

**Cause.** Found in code: the answer to a question the player turned back is composed in `sayNow`'s tail (src/director/conversation.ts, the block that pushes the reply and calls `offerChoices`), which never closed the talk when no reply was left, unlike `raiseSubject`, which ends it with `endConversation`; the position line ("I work there as a shift supervisor.") is the last line and `conversation.choices` is empty.

**Fix.** One helper, `offerChoicesOrClose` (src/director/conversation.ts), offers the replies and ends the talk when there are none; `raiseSubject` and the answer to a turned-back question both call it, so no line that ends their turn leaves the talk open. A raised question whose `replyFacts` is null is not offered, for every question kind.

**Time box.** 3 hours for one Sonnet session at medium effort.

**Rules.** Wire to the world: the talk ends through the one `endConversation` that every other closing already uses, proven in a played world, with no second closing path. No line is added or changed.

**Done when.** At South Haven (seed tw3, `scripts/play-walks`-style walk of 28 talks) the five talks that stopped after a position reply end on a goodbye; a second session walks a talk in a drawn place from all 56 (name the place and seed) and sees no talk stop with nothing to press before a goodbye unless the other person is a housemate or the talk is about hard news.

**Waits on.** Nothing.

**Files.** src/director/conversation.ts, scripts/words/dead-end-talks.ts

**Notes.** Nov 16: built in this item's own PR. Test limit 40 s: alone 15.0 and 15.5 s, beside two other talk tests 17.9 s. Not fixed here: six talks at South Haven where a child or a retired person asks "What do you do for a living?", the player answers, and the talk ends on the player's line because an answered question gets no goodbye (item words-no-job-asker-says-where-they-stand); the housemate talks that end on a relative's statement (address-point-back, asked-kin-give) are by design, no goodbye at home (owner, Nov 12). `replyFacts` returns null today for their-work with an employer that has no name, their-position with no sayable title, their-tenure with no years, their-family with a dead relative and their-school with no school; the first four are answered or not offered, see the PR body.

**Notes (Reader, R45, Dec 5).** The cause, from Story A's SA19 (#10703 comment 7438671641) and the deputy's row 96; Story A read it in code and git, with one temporary log, reverted. `endConversation` (src/director/conversation.ts:7780) runs and `goodbyeSaid` says yes for the give-back stops, but the farewell composes nothing: the log printed `FAREWELL line? false` for both give-back talks Story A traced (Good Pine, Louisiana, Carrie and Nancy); the position replies and the Rutherfordton browser talks were not traced by log. The banks hold no face-to-face goodbye: `conversation.json` had no goodbye piece before `264a9d2a60b` (November 18), and that commit added four `farewell-core` pieces (and a fifth, `call-me-anytime`), all requiring `by-phone`. `docs/current.json:1453-1456` lists `src/director/goodbye-where.test.ts` (removed) as deleted with the bank lines it asserted (owner, November 17: delete everything the engine did not write), "no goodbye is said without its lines", and the deletion traces to `docs/coordination/OWNER-DECISIONS.md:147` (owner, November 17, the day after this item merged: "STOP TRYING TO MAKE SHIT SHINE JUST DELETE EVERYTHING THAT IT HASNT WRITTEN EBCAUSE THIS ISNT HELPING", recorded as every scene and line the English engine did not compose from the world's own records being deleted, "Fewer scenes play until the engine writes them"). So this item's code still closes the talk, but the Done when's second clause cannot pass until face-to-face goodbyes are written again, which is Story's work; the deputy searched for a ruling that says to leave them out (`OWNER-DECISIONS.md`, `DECISION-REGISTER.md`, every file in `prior-rulings/`, `docs/play-first/LAW.md`, seven `docs/` files that mention a goodbye or farewell) and found none; the owner's Drive search is incomplete (row 97: a later search returned September game files, 20 on its first page, that mention a goodbye or farewell, all from before the November 17 ruling, none read), so it is not counted. By line 147 they come back when the engine writes them. Writing them is new Story work, and whether a goodbye line can meet line 147's test (composed from the world's records) is a reading of the owner's ruling, so it stays with the CTO and is not assigned here. The reopen rests on `AGENTS.md`, "How every session works", step 5 ("a failed check reopens the item with what was seen"). Not settled by Story A: whether a ruling lets goodbyes stay out for now, and the ages and jobs of the askers behind Good Pine's 26 stops on the player's own answer, which a by-design rule covers (`goodbyeSaid`, src/director/scene-talk.ts:1319-1331, no goodbye after the person's own question was answered; SA19 writes that this item's Notes name it, `words-no-job-asker-says-where-they-stand`, open). This item's own "no goodbye at home (owner, Nov 12)" for housemates was not located by either search word.

Not seen in the game (2026-12-05, Story A): Rutherfordton, North Carolina, seed 918fbefc916b, main cce904e1ea: Recorded by Reader from Story A (SA19, #10703 comment 7438671641), read-only, on main cce904e1ea (a copy with pictures; Story A found src, data/english and scripts identical to main ee222573b0). The Done when's two clauses fail. At Rutherfordton, North Carolina (seed 918fbefc916b, random bytes, no place passed over), five browser talks at 1440 by 900 each ended on the other person's answer with only Continue and no goodbye: Patrick Salazar "Mostly I'm an office assistant.", Malcolm Webb "I work there as an office assistant.", Ryan Hendricks "At work, I'm a county clerk.", Timothy Long "I'm a teacher over at work." and Betty Patterson "I'm a teacher at work."; a headless run of 40 talks there had 0 goodbyes, all 40 stopping on the person's own line (topics home and own-work, no housemate or hard news). At Good Pine, Louisiana (seed tw3, no place named) the browser talk with Kyle Rutledge ("I work for the parish.") ended on Continue only, and 40 headless talks had 0 goodbyes, 14 stopping on the person's give-back and 26 on the player's own answer. At the item's own South Haven, Minnesota (place key 2761402, seed tw3; headless only, the seed alone draws Good Pine) 60 talks had 0 goodbyes, 15 ending on `position-reply/tell` (the shape this item fixed) and 45 on a give-back; none of the five people the item names exists in that world, and the item's 28-talk walk and its pinned test are not on main (Story A writes that the test went in bb437b6cedd, November 18, and did not check whether the walk's file was ever in the repository). South Haven was not played in the browser. Limits: two drawn or replayed places in the browser, three in the headless script, which opens each non-household person cold and shows only how the engine ends a talk. The cause is in this item's Notes.
