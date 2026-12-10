---
id: words-journal-job-line-names-the-employer-five-times-in-four-sentences
title: "A Journal line names the employer five times in four sentences: Hamilton Family Clinic (Clearview, West Virginia)"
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

**What.** A Journal line at Clearview, West Virginia says the employer's full name five times in four sentences. Screens' S29 (#10703 comment 7439074944) saw it as the newest line of a played life (seed f22c0b66-3f4b-4e1a-bb2d-3a14b814c9df, January 20, 2025, 9:00 PM, main ee222573b08, 1440 by 900): the pop-up opens on the line's plain form, "I took a job with Hamilton Family Clinic. Hamilton Family Clinic paid me about $30 an hour. Two months after that, ...", and Screens counted "Hamilton Family Clinic" five times across the four sentences (Reader read only the first two sentences and the count as quoted, and did not see the rest). Screens marked it "words lane, not mine". Seen: Screens playing a life at Clearview, West Virginia in the bench and reading the Journal's newest line in its pop-up.

**Cause.** Needs cause. Reader's reading of the banks, not a trace (git shows these two pieces came in with commits cea681ba35 and 74b028dad6): two pieces in data/english/parts/journal.json each take the employer's full name, `journal.work-line-started.i-took-a-job-with-employer` ("I took a job with {employer}.", line 712) and `journal.memoir-firstPay.employer-paid-me-wage-an-hour` ("{employer} paid me {wage} an hour.", line 6726), which would give the first two names in that line; which pieces made the other sentences, and whether anything in src/director/journal.ts says a name already told in the same line by a short form or a pronoun, Reader did not look at. Reader did not run it.

**Fix.** None until the cause is found.

**Time box.** 2 hours

**Rules.** One rule, all 56 places. Ask why: each sentence of the line is tied to its record by id.

**Done when.** A second session plays a life in a drawn place it names with its seed, reads the Journal's newest work line in the game, and sees the employer's full name not repeated in every sentence of a work line, as it was five times in four sentences at Clearview, West Virginia (seed f22c0b66-3f4b-4e1a-bb2d-3a14b814c9df); and says which pieces put the repeats there.

**Waits on.** Nothing.

**Files.** data/english/parts/journal.json,src/director/journal.ts

**Notes.** Filed by Reader, R46, Dec 5, from Screens' S29 (comment 7439074944) and the deputy's row 97. Twin searches of docs/pool/items by file contents, each counted without a cut-off: Hamilton (2 files, both other senses: a person named Hamilton in a date line, and New Hamilton, Mississippi in a school-question measure); took a job with and paid me about (0 files); firstPay (1 file, this one) and work-line-started (1 file, this one); memoir (19 files) and {employer} (22 files), read by title for the Journal ones; five times (14 files, read by file name only, none about the Journal); and a regex for an employer or name repeated, said twice or five times (37 files, read by file name only, among them words-life-story-has-one-wording-for-each-kind-of-event, core-life-record-part-13-a-raise-or-promotion and past-work-journal-line-missing-ozan, which Reader read by title and What: a life story told one way, raises never told, and a past job with no Journal line, three other faults). Nearest by title and What: words-journal-as-stories (done; its What describes work lines with the employer named in the event line and follow-on sentences carrying the span and pay; Reader did not check that its pull request, #8118, is where these pieces came from, and git shows other commits introduced them, so it is the nearest item by subject, not a twin, since it describes the lines and not a repeat), words-first-journal-note-says-the-same-sentence-twice (merged; a parent's work spells worded with no employer, the opposite fault), play-journal-says-one-thing-three-times (in-pr; a mother's job said three times in a household paragraph) and words-employer-named-like-a-size-label (open; a business name reading as a size label). None names an employer's full name repeated inside one work line.
