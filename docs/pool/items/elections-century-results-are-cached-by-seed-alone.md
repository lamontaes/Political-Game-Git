---
id: elections-century-results-are-cached-by-seed-alone
title: "The century's results are cached by seed alone, so two places built under one seed share them"
area: core
kind: bug
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
lead: governing
model: sonnet
effort: medium
root: none
source: added with npm run pool -- add
---

**What.** The century's results are kept in a cache keyed by the seed (and the last year) alone, so two towns built under the same seed share one set of results, including the played town's own offices. Found by Elections' E43 (#10703 comment 7439787374): an early scan that built several worlds under one seed string in one server run printed a county assessor race at Jeddito, Arizona with 142 ballots, a town-sized count, with source votes and no century id. Elections reads that as a chain: places that share a seed share the cached century, so the century held no race for that seat and year at that place, and the county lookup then fell back to the town's ballots (see elections-past-elections-county-ballots-looked-up-under-the-listed-words). Both halves are Elections' reading of one scan; Reader did not reproduce it. Elections did not check whether a player can reuse a seed at another town in one session, so it cannot say this never happens in play. Seen: Elections building several worlds under one seed string in a single server run and reading the news archive's county race at Jeddito, Arizona; not seen in clean play.

**Cause.** Found in code: src/core2/electorate-century.ts builds `const key = `${seed}|${years.at(-1) ?? ""}`` at line 1845 for `runCentury` (cache `centuries`, line 552, read at 1846 and written at 1972) and at line 2016 for the legislature and local runs (`legislatureRuns` and `localRuns`, lines 1976-1977, written at 2119-2120, with the local offices read back at line 2255 by the same seed and last year). Neither key names the place, though the local run holds the played town's own offices, and the module's own seed-keyed tables assume a seed names one town: `setHistoryMode` (lines 115-135) stores the played town's state and place key by seed (`townStates` and `townPlaces`, lines 105-113 and 129-130), and a second place built under the same seed would overwrite them and read the first place's cached results. Reader did not run it. So by the module's design this is a hazard for tools and tests that build several places under one seed, and a play defect only if a played world can reuse a seed at another place: Elections did not check, and Reader did not look at how the world's seed is made. Elections' 142-ballot row needs both this cache and the county lookup in the other item (the cache leaving the century with no race, and the lookup then falling back to the town); Reader did not reproduce it.

**Fix.** Put the place in the cache keys, or, if a played world can never build two places under one seed, say so where the keys are built and make the dev and test tools that build many worlds pass distinct seeds. The lead picks once it is checked whether a played world can reuse a seed.

**Time box.** 2 hours

**Rules.** One engine per mechanic. Speed: a cache key that adds the place keeps the cache; never scan the whole world.

**Done when.** A second session builds two places under one seed in the bench or a test, names both with the seed, and shows whether the second place's county and town races read the first place's results, by record id; or shows from how a world's seed is made that two places can never share one.

**Waits on.** Nothing.

**Files.** src/core2/electorate-century.ts

**Notes.** Filed by Reader, R47, Dec 5, from Elections' E43 (comment 7439787374) and the deputy's row 98. Twin searches of docs/pool/items by file contents: cached by seed, share a seed, century._cache, cache.*century, centuryCache, seed string and shared cache (0 files each); runCentury, localRuns, legislatureRuns and centuries (0 files each); same seed (144 files, far too many to read, so not read); electorate-century (16 files, read by file name only: the history-* and elections-century-_ items and words-addresses-open-on-the-world-story, none about a cache). No item names this cache. Nearest by subject, read by title and What: world-state-leaks-between-worlds-built-in-one-process (dropped; one world built after another in one process differed, and the builder's check found it did not reproduce on the train head, a different claim), and tests-realistic-past-races-share-counts-in-territory-at-large (open; two worlds of a Northern Marianas town sharing two past-race vote counts, a guard red by draw: the nearest by symptom, and Reader did not check whether this cache is its cause).
