---
id: words-victory-night-reply-after-a-press-is-a-tell-that-does-not-answer-it
title: 'At the victory night the asker presses ("Come on. Give us one thing you''ll do for {place}.") and the replies offered include a thank-you that does not answer it'
area: words
kind: bug
priority: 3
size: S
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
source: "Story A's SA16 body (Dec 5, 2026, Rensselaer, Indiana) and the deputy CTO's R36"
---

**What.** After a win, the asker answers the winner and may then press: "Come on. Give us one thing you'll do for {place}." The replies the player is offered after that press include a tell that thanks the room, "I couldn't have run for {office} without every one of you.", which does not say one thing the winner will do. Story A saw it at Rensselaer, Indiana (seed `65612a41241409e1e946eb2b98a2e0256df4be916f7a8b4ece880ecb534f7d7f`, a race-won scene the walk's `--want won` filter passed over), and Reader read the code and the data to find where the offering is decided; Reader did not replay Rensselaer.
Seen: the replies offered on the victory night after the asker's press, each one answering what was pressed.

**Cause.** Found in code: the victory-night arc offers replies by their move, and the reply that answers the press is not asked for. `again.press` is `["answer", "tell"]` (src/director/data/purpose-arcs.json:2004), so every `reply-tell` piece under the key `honor` is a candidate after a press. The tell piece's `uses` row carries the step, move, role, purpose and key and no `after` (data/english/parts/scene-talk.json:3498-3521), while the file holds 1,583 `"after"` keys on other rows. The one rule that keeps a reply to the ones that answer a question, `menu.answersTo` (src/director/data/purpose-arcs.json:4361), names two asks only (`news-ask-core`, `shared-school-ask-together`), and its reader `replyAnswersAsk` (src/director/scene-talk.ts:1077) is called from everyday talk alone (src/director/conversation.ts:7078), not from scene talk; "where the rules name none for the move, any reply may answer" (its comment, :1073). The judged "no" store, which keeps a reply from a line, (`data/english/judged/reply-follows.json`) holds no "no" verdict for the press piece or the tell piece, and `data/english/pulled.json` names neither (a grep of both files). The store lists only "no" verdicts and a hash of the yeses, so a grep cannot tell a pair never judged from one judged yes; a pair nobody judged follows (src/english/reply-follows.ts header). Not traced: how many tell, boast and ask pieces are offered after the press in a played tree, whether Rensselaer is the only tree, and what Story A's word "unkeyed" meant beyond the missing `after`.

**Fix.** Choose the smallest lever and say which in the PR: take `tell` out of `again.press` in the arc (the director's data); give the tell piece's `uses` row an `after` naming the lines it follows (Story's file); or judge the pair "no" in the one store that keeps a reply from a line (`npm run words:pairs -- --rule reply-follows-the-line-before`, then `npm run words:verdicts`; src/english/reply-follows.ts calls it the one way). Either way a reply offered after the press answers it or declines to; no line is deleted and no wording changes. A change to a bank piece's `uses` row is a lane builder's list for the Story session, which alone writes under `data/english/parts/`.

**Time box.** 2 hours for one Sonnet session at medium effort. When it runs out, push what passes, set the item's state honestly with a one-line note, and stop.

**Rules.** Wire to the world: the reply offered after a question answers it, and the offering is read from the arc's data. One engine per mechanic: the same answer rule for scene talk and everyday talk, not a patch for one scene.

**Done when.** A second session plays the victory night in two drawn places it names with their seeds, and reaches the press by choosing an answer reply (the arc's `follow.answer` is `["accept", "press"]`, src/director/data/purpose-arcs.json:1998; `scripts/words/election-walk.ts --want won` prints each tree). After "Come on. Give us one thing you'll do for {place}." every reply offered names something the winner will do or declines to, and none only thanks the room. A test over the arc fails on main for a thank-you offered after a press.

**Waits on.** Nothing.

**Files.** src/director/data/purpose-arcs.json, src/director/scene-talk.ts, data/english/parts/scene-talk.json

**Notes.** Filed by Reader, R36, Dec 5. Story A's sentence, word for word from SA16's body: ""Come on. Give us one thing you'll do for {place}." and "One more thing: they'll want to hear what you do first in {office}." have the shape of the press I deleted and were not read: at Rensselaer, Indiana (seed `65612a41241409e1e946eb2b98a2e0256df4be916f7a8b4ece880ecb534f7d7f`, passed over by the walk's filter, a race-won scene) a tell reply that does not answer it ("I couldn't have run for the council seat without every one of you.") follows "Come on…" in the played tree. ... The cause for the deputy: unkeyed replies are offered after any question." Searched the pool for "victory-night", "victory night", a press followed by a reply or tell, and "bare repl". Opened past their titles: words-everyday-talk-one-engine (open; everyday talk, not scenes), words-questions-answered-by-fitting-replies (done; everyday talk), words-victory-night-worded (done; an opponent fact for a winner), words-win-side-proof (done; a played year of the win side), words-filing-and-victory-replies-say-what-the-record-lacks (open; two replies the record does not back, a claimed earlier campaign and a "them" naming nobody, whose cause is a required fact, not the reply's move), play-a-moments-second-scene-is-skipped-unless-the-first-ends-on-a-bare-reply and dev-mode-why-a-reply-was-offered (other causes), and words-machine-part-3-checks-for-rules-that-judge-a-set-or-an-exchange (merged; its rule "a reply must answer what was said" is the rule this reply breaks, and the check that reads a reply against the line before it is `src/english/reply-follows.ts`). None covers which replies scene talk offers after a press, so this is filed and not added as evidence. Related: words-conversation-replies-read-the-one-reply-table (open; the same judged table for home and town talks).
