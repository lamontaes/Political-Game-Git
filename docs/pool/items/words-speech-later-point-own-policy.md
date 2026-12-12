---
id: words-speech-later-point-own-policy
title: "A speech's second and third points play only lines for their own question"
area: words
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by: backlog
pr: #11747
after:
blocked-on:
lead: words
model: opus
effort: medium
root: none
source: the CTO, Dec 11, 2026, 8:28 PM on #10703 ("Backlog builds the fix, starting now"), from Story's 7:58 PM case at Woodland, Pennsylvania
checked:
claimed-at: 2026-12-12
branch: claude/speech-point-own-policy
merged-at: 2026-12-12T03:53:01.894Z
---

**What.** In a speech with two or more points, a line written for the first point's question plays in the second point's section. At Woodland, Pennsylvania (4286208), a governor running on the Medicaid work rule says, in the section on stand-your-ground: "The Medicaid work rule in Pennsylvania stays if you elect me." The rule is not law there and the speaker opposes it. Every kind the one planner plans with a further point (the inaugural, the State of the Union, the State of the State, the town address and the stump) does it. Seen: a speech's second paragraph says a line about the first question.

**Cause.** Found in code: `planSpeech` (src/director/speech-outline.ts) builds each further point's block with `turn-from` citing the previous point's question, and with the theme's facts, whose `theme-name` cites every point's question. `pointAt` (src/director/address-telling.ts) copies that block as the point's facts. `tellOnce` (src/english/outline-planner.ts) then ran `withPolicyFacts` over all of them, which adds `policy:question:<key>` for every question any fact cites, so the lead's policy came back beside the later point's own side and law, and a line gated on the lead's policy, side and law played there.

**Fix.** In `tellOnce`, a section on a further point is said with `pointSectionFacts`: the text's facts without its first point's (`withoutPointFacts`), the point's own facts over them, and only the policy of the question the point's stand (`about`) cites. No line changes. The turn, theme and figure facts stay for the lines that read them; only the policy facts they cite are left out.

**Time box.** 2 hours for one session.

**Rules.** No hand-written player text. One rule, all 56 places: the test draws its places.

**Done when.** A second session, in the running game on main, starts a life in a drawn place it writes down with its seed, hears a governor's or mayor's address or a candidate's speech with a second point (dev mode allowed), and reads no line in the second paragraph about the first point's subject. In every section built from a further point, the only `policy:` fact is that point's own, for every kind the planner plans (tests/src/director/speech-point-policy.test.ts, drawn places, each passed over named). Story's Woodland, Pennsylvania case plays clean: a governor's stump leading on the Medicaid work rule says no Medicaid line in its second section.

**Waits on.** Nothing.

**Files.** src/english/outline-planner.ts, tests/src/director/speech-point-policy.test.ts

**Notes.** Before the fix, at Bell Acres, Pennsylvania (4205216), the second point of each of the five kinds carried the lead's policy; the town address's second point carried `policy:budget:naturalResources` beside its own `policy:budget:parks`. A floor speech says one question and has no further point. At Woodland with seed `woodland-replay`, 6 of 12 stump draws played the Medicaid line on the stand-your-ground point before the fix and none after (on #11741's lines at `c41484fdf3a`).
