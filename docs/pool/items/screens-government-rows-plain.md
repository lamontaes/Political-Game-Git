---
id: screens-government-rows-plain
title: "Politics > Government and Local rows say the term in a voter's words and never a placeholder vote share"
area: play
kind: bug
priority: 1
size: S
status: done
claimed-by: screens/government-rows-plain
pr: #6383
blocked-on:
source: "the owner's v0.56.2 sitting, Oct 27, 3:30 PM Eastern (Carlos Washington, 35, Salida, Colorado), filed by the screens designer"
lead: play-first
milestone: play-first
claimed-at: 2026-10-27T19:49:05.098Z
---

**What.** In v0.56.2 every Politics > Government row said "Serving when your story began" (owner: "Like, what is that? No. Stop."), and Politics > Local showed all five council members at "60% of the vote", a placeholder number. Each row must show the term in words a voter would use ("Term ends January 2027") or nothing, and each member's vote share must be read from their election record or not shown.

**Rules.** Estimate, never UNKNOWN does not cover a made-up share: a vote share is a fact from the election record, and with no record nothing is shown. No hand-written player text: words come from the controls and English data. Replace, never layer: the opening-day line is deleted. One rule, all 56 places.

**Done when.** In a drawn place (name the place and seed), tests/src/bench/politics.browser.mjs passes on a restarted bench and asserts no row contains when your story began and that no two council members share a vote share unless their election records do; a 1440x900 screenshot is in the PR body beside the before shot.

**Time box.** 3 hours; if not done, push what exists, open the draft PR, write the handoff.

**You will see.** Government rows say when each term ends, and council members show their own vote shares or none.

**Screenshot.** Before and after, from a drawn place, in the PR body.

**Files.** src/bench/play.mjs, src/bench/government.ts, tests/src/bench/politics.browser.mjs, src/bench/data/controls.json

**Notes.** Reading: OWNER-DECISIONS.md (Oct 27 afternoon screens rulings), DECISION-REGISTER.md, prior-rulings/, docs/play-first/LAW.md section 1; docs/ searched for the screen name. Principles: docs/design/screens/principles-2026-10-27.md.

**Menu look (owner, Nov 5).** Menu screens follow the look the owner locked on Nov 5 (dark see-through textured panel, no boxes, glowing hover, lit selection, portraits in light, data not sliders or bar graphs, no checkboxes); the CTO holds the clickable mock, and no menu is built until the owner approves its screen.

**Notes (Reader, R38, Dec 5).** Evidence from Elections' E39 (comment 7435836767, main cced0f544c): the two labels commit e8ab87449a (Oct 27, "Politics: each term says when it ends...") put in src/bench/data/controls.json, "Elected {date} with {share} of the vote" (`electedWith`) and "Term ends {date}" (`termEnds`), have no reader in src/bench (a recursive search for electedWith and termEnds finds only those two rows and an unrelated `office.termEnds` record field in the opening dev view): at Country Club, Florida (seed fea96702-2dd5-445f-bbb5-32b9a12a7a35) the Politics screen showed no election date on a council seat, only a member's card line "has held the seat since <year>". This item stays done: Reader did not read whether the rows say when a term ends in other words, and did not open the screen. The two labels are either unused controls to delete or a line the screen should draw; a second session decides which when it reads the screen. Searched docs/pool/items for electedWith, termEnds, "Term ends" and "of the vote": this item, play-stop-02-developer-text-on-play-screens-b (the same Politics rows, v0.22.10) and gov-ticket-office-follows-governor-race (an unrelated research flag) matched.
