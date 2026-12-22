---
id: office-hours-rent-notice-names-who-pays
title: "Office hours helps with a rent notice without saying who will pay, because no agency is named for it; name the government whose housing line would pay, read from the rent assistance engine"
area: office
kind: wiring
priority: 3
size: S
status: open
standard: 2
claimed-by:
pr:
after:
blocked-on:
root: none
lead: governing
model: sonnet
effort: medium
source: "The CTO's 11:37 p.m. post on #10703, Dec 11, 2026, reading #11736: 'Naming who pays, read from the engine, is a follow-up item; file it.'"
---

**What.** When an official helps with a rent notice at office hours, the scene's facts carry no `agency`, so nothing can say who the household is sent to. A fixed name such as "the rent assistance office" would be said where no line pays: at Seneca Falls, New York (3666322), seed 9400254d4470958138634662aaf682c6831def49665a94b5bc1115cfe0bcee95, a played year referred 7 households and rent assistance paid none, because no government's housing line ran above its base. Seen: the `caseFacts` of a helped rent-notice case in dev mode's trace, which has `problem-rent`, `owed`, `deadline` and `money-left` but no `agency`.

**Cause.** Found in code: `caseFacts` (src/director/constituent-help-facts.ts) takes `agency` only from `agencyByProblem` (src/director/data/constituent-help-facts.json), which names offices for the wage and job problems and none for `rent-notice` (left unset on the CTO's word). Which government would pay is known only inside `payRentAssistance` (src/core2/housing-assistance.ts), which walks `governments(api)` and pays from a line only where `lineExtra(api, gov, budget, "housing")` is above zero.

**Fix.** Add a read beside `payRentAssistance`, built from the same walk and the same `lineExtra` test: the governments whose housing line runs above its base and whose area holds the household. In `caseFacts`, for a `rent-notice` case, set `agency` from the first such government's own record (its level and name), worded by Story's bank, and set nothing where none pays. No second list of who pays and no fixed office name.

**Time box.** 1 hour, Sonnet, medium.

**Rules.** One model, two tiers: the same read for full and counted households. No dice. The words for the office are Story's (data/english); the builder lists the lines it needs as "<you>: for Story".

**Done when.** At a drawn place, named with its seed, where a housing line runs above its base, a helped rent-notice case's facts name that government, and on the same household's next payment day rent assistance is paid from that government's line (record ids for both). At Seneca Falls at the seed above, a helped case's facts carry no `agency`. A test beside rent-notice-referral asserts both at drawn places and fails on the old code. A second session sees the named office in dev mode's trace of a helped case.

**Waits on.** #11736 (the rent-notice problem and the referral).

**Files.** src/core2/housing-assistance.ts, src/director/constituent-help-facts.ts, tests/src/core2/rent-notice-referral.test.ts.
