---
id: release-main-red-vote-asked-again-wilmont
title: "The second-ask check is pinned to Wilmont, Minnesota, which holds no second ask in its played year"
area: release
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: claude/rescue-10615
pr: #11579
after:
blocked-on:
lead: cto
model: sonnet
effort: medium
root: none
source: Coordinator and the tracer, Nov 25 (#10377, comment 7149297164)
merged-at: 2026-12-11T00:19:53.045Z
---

**What.** `tests/src/director/vote-asked-again.test.ts` at Wilmont, Minnesota (2770582, world seed 2cb5aaf1...) has never been green on main: "no second ask played: expected 0 to be greater than 0". Seen: in a state House, a colleague the player asked on an earlier bill about the same question is asked again and their no says they were asked before.

**Cause.** Measured: found by a probe of the played year at the pinned place, Wilmont, Minnesota (2770582, world seed 2cb5aaf15d55f6b06548834319221a87402931e3d1570c6e674f546d2ff2025f; main b8febe43 with #10606 merged locally): the player's asks at Wilmont are 56 asks of 56 different colleague-and-question pairs (no pair occurs twice), at five floor dates; no scene facts hold `asked-before`. The engine asks a colleague only where the count could carry the bill, so the redrafts reach the floor and no one is asked again. The pinned premise (a colleague asked twice on one question) no longer holds there; the fact reader is not at fault.

**Fix.** (CTO, #10377, Dec 10 5:18 PM ET: "build the labeled dev-mode case".) Dev mode's scene view forces `vote-sought` through the legislature's own calls (`sought` recipe in `src/bench/dev-force-legislature.ts`): the player's bill one vote short, the count asking the colleague it needs, their no at the roll; forced again, a bill of theirs reaches its roll with the player's yes and the player's next bill on the same question asks them again. The state House case draws its place (up to 6, from all 56), forces both asks through the scene view's route, and runs every assertion the pinned case had, the player's yes behind the second ask included, naming every place passed over and why. Banks, Idaho stays pinned and now passes, so it is no longer marked failing.

**Time box.** 1.5 hours

**Rules.** One rule, all 56 places. No assertion is loosened; no place is pinned for the state House case.

**Done when.** A second session runs vote-asked-again.test.ts at two fresh seeds; each names the drawn places passed over and the one where the forced second ask played, and passes; in dev mode's scene view, forcing "vote-sought" twice in a seated state House plays the second ask, which says the colleague was asked before.

**Waits on.** Nothing.

**Files.** tests/src/director/vote-asked-again.test.ts, src/bench/dev-force-legislature.ts, src/bench/dev-views/scene-trace.ts, src/bench/dev-views/scene-force-map.json
