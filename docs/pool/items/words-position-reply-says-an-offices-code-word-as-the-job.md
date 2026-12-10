---
id: words-position-reply-says-an-offices-code-word-as-the-job
title: 'A person''s position reply says an office''s code word as their job ("I''m an us-house over at work.", South Haven, Minnesota)'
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
source: added with npm run pool -- add
---

**What.** At South Haven, Minnesota, in the position replies of a talk, a person says their job as an office's code word: "I'm an us-house over at work." and "I work there as an us-senate.", in all 15 position replies Story A's headless script printed there. It is a raw kind where a job should be said as people say it. Story A's SA19 (#10703 comment 7438671641) saw it at South Haven (place key 2761402, seed tw3, main cce904e1eac) in a headless run only; it did not see it in the browser and did not trace it. Seen: Story A running a headless script that opens each non-household person at South Haven, Minnesota and reads the position replies.

**Cause.** Needs cause. Reader's reading of the nearest code, not a trace: the position reply is the piece `conversation.position-reply-reply-at.i-m-position-at-employer` ("I'm {position} at {employer}.", data/english/parts/conversation.json:8742), whose `position` fact is stored from `mine.job.id` (src/director/conversation.ts:2894); if an office holder's job id is the office key, that would say `us-house`. Not checked: Reader did not look at job ids, did not run it, and did not see it in the browser; Story A did not trace it.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** No hand-written player text in code: a job is said through the English engine's banks as people say it, never a raw kind. One rule, all 56 places.

**Done when.** A second session plays talks at South Haven (place key 2761402, seed tw3) in the game, or at a drawn place it names with its seed, reaches a position reply, and sees the job said as people say it, not an office's code word; and says what put the code word there.

**Waits on.** Nothing.

**Files.** src/english/said-as.ts,src/director/conversation.ts,data/english/said-as.json

**Notes.** Filed by Reader, R45, Dec 5, from Story A's SA19 (comment 7438671641) and the deputy's row 96. Searches of docs/pool/items by file contents: us-house (29 files) and us-senate (11), narrowed by I'm an, said as, said-as, job word and their job, left no item; position reply and over at work each name only talks-close-with-a-goodbye-after-a-turned-back-answer (the same headless run, a different defect); code word names only words-news-brief-prints-a-code-name (in-pr; a News brief printing a code name, a different surface). Nearest read by title and What: words-i-work-for-a-public-employer-is-said-as-people-say-it (open; a government employer said as "the government of Ohio" and a second "work" in a line that already says work, a different slot and cause). None names an office's code word said as a job.
