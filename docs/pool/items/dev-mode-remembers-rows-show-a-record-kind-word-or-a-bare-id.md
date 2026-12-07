---
id: dev-mode-remembers-rows-show-a-record-kind-word-or-a-bare-id
title: 'Dev mode''s Remembers rows say a record kind as a raw word ("public-meeting") and, when the record is gone, its bare id: does dev mode word them?'
area: play
kind: cleanup
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: screens
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** In dev mode a person's card has a Remembers section, one row per event they lived through, and each row's first cell is the event's record kind as a raw word ("public-meeting"), or the record's own id when the durable log no longer holds the event ("speech:remark:bill:office:gus2025..."). Elections saw both on a card at Country Club, Florida (seed fea96702-2dd5-445f-bbb5-32b9a12a7a35, main cced0f544c) in dev mode, and did not check whether a card without dev mode shows them. The view was built that way on purpose (its header says "the event's record kind"), so the open point is a design question: whether dev mode words a kind and says "no longer kept" for a missing record, or shows the raw word and id as the trace does. Seen: a person's card in dev mode with each Remembers row saying what they lived through, in the game's words or as the trace says it, by the CTO's ruling.

**Cause.** Found in code: the Nov 8 build (commit 36f5960692, release note devmode-memory, "Dev mode shows what a person remembers") has src/bench/ui/dev-memory.mjs draw `row.kind ?? row.eventId` as the row's first cell, and its header says the row is "the event's record kind". `memory()` in src/bench/dev-mode.ts (around line 2799) builds `kind` from `core.durableLog.get(fact.value)?.kind ?? null`, so an event whose record is kept says its record kind (`public-meeting` is set at src/core2/modules/office-day.ts:1070) and an event whose record the durable log no longer holds says its id. The Remembers labels in src/bench/data/controls.json (`devMemory`) hold only the section title and the two keeper words. Searched OWNER-DECISIONS.md for "remembers", "raw kind" and "record id": no ruling on whether dev mode shows record kinds and ids raw.

**Fix.** Take the question to the CTO and build the answer: either word each record kind through a label row (a `kinds` map under `devMemory` in src/bench/data/controls.json, one row per kind the memory view can hold) and say a row whose record is gone as "A record no longer kept" with no id, or keep the raw kind and id as dev mode's trace does and close this item with the ruling. Do not hand-write the words in the view.

**Time box.** 2 hours

**Rules.** One engine per mechanic: the Remembers rows word a record the way the game's other views do, from a label row, not a second naming in the view.

**Done when.** A second session opens a person's card in dev mode at a drawn place it names with its seed, and each Remembers row says what the person lived through as the CTO's ruling says, with a row whose record is gone saying so without an id.

**Waits on.** The CTO's ruling on whether dev mode words record kinds (a line on #10703); not built until then.

**Files.** src/bench/ui/dev-memory.mjs,src/bench/dev-mode.ts,src/bench/data/controls.json

**Notes.** Filed by Reader, R38, Dec 5, from Elections' E39 (comment 7435836767), seen in dev mode only. Twin search of docs/pool/items (file contents, no cut-off) for "Remembers", "public-meeting", "dev-memory", "devMemory" and "what a person remembers": no item names this view or built it (the build is commit 36f5960692 with a release note only). Read as other senses of the words: director-circumstance-news-keeps-five-rows-lose-it (a circumstance row named lobby-remembers), core-life-record-part-2-a-talk-brings-up-a-remembered-event (what the life list lets a talk bring up) and life-a-dead-persons-own-card-says-they-died (a card's death sentence). The nearest sibling is play-talk-who-legislator-raw-office-kind (dropped): the talk box said a raw office kind, which is another screen. Reader did not open the card.
