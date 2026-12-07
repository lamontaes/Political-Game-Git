---
id: play-player-job-is-forty-hours-nine-to-five
title: "The job the player takes carries the role's simulated hours (36, 22, 5.7 a day) instead of a full-time week, nine to five, and the screens show hours for openings"
area: play
kind: bug
priority: 1
size: S
status: merged
standard: 2
claimed-by:
pr: #11563
after:
blocked-on:
lead: jobs
model: sonnet
effort: medium
root: rc9-place-facts-one-default
source: "Owner's correction of Nov 24, about 8:50 p.m. Eastern, relayed by the CTO on #10377 (comment 7150014652): 'it should be 40 hours a week, 9 to 5. Like, what are we doing? Why is shit 36 hours?'"
checked:
claimed-at:
merged-at: 2026-12-07T09:57:11.315Z
---

**What.** The player takes a job and reads odd hours: a cook's opening shows 5.7 hours a day in one listing and 3.1 in another for the same role, and a weekly figure such as 36 or 22 comes from the role's own expected hours. The owner ruled the player's job is full time, forty hours a week, nine to five. Nothing the player reads should show anyone else's hours. Seen: Who, Jobs and school, in a new life, the open jobs list.

**Cause.** Found in code: the function hire in src/core2/modules/jobs.ts (line 5273) gave the new hire the template commitment's expectedWeeklyMinutes, which scheduleOf in src/core2/work-schedules.ts (line 215) builds from the role's expected-hours midpoint and a part-time cut to 5.5-hour shifts; the Jobs screen in src/bench/play.mjs printed hoursDaily per day and the openings view in src/bench/openings.ts carried each opening's hoursDaily.

**Fix.** In hire, a person the player controls gets a Monday-to-Friday week of nine to five on the commitment (parameters jobsPlayerWorkdayStartMinute, jobsPlayerWorkdayMinutes, jobsPlayerWorkdaysPerWeek), with hoursDaily following from it so the day's wage is the hour's pay times those hours; the card carries the commitment's week and the Jobs screen words it from the controls file; the openings view and list drop the hours row.

The job the player already holds when they are picked takes the same week through a new `reweekJob` seam (giveControlledJobFullWeek, called in buildBenchWorld after the identity is chosen).

**Time box.** 2 hours.

**Rules.** Wire to the world: the hours are on the job record and its work commitment, and pay, the commitment and the screen all read that one record; other people's jobs keep their simulated hours.

**Done when.** A second session starts a new life in a drawn place on main (named with its seed), takes a job through an application and the employer's offer, opens Who, Jobs and school and sees forty hours a week, nine to five, on the job and no hours on any opening; the jobs record shows the commitment's five weekday slots at nine and eight hours and a day's wage equal to the hourly pay times the job's hoursDaily, by record id.

**Waits on.** Nothing.

**Files.** src/core2/modules/jobs.ts, src/core2/data/jobs/parameters.json, src/bench/card.ts, src/bench/openings.ts, src/bench/play.mjs, src/bench/data/controls.json, tests/src/core2/jobs-player-offers.test.ts, tests/src/core2/jobs-player-week.test.ts (new), src/core2/work-state.ts, src/core2/state.ts, src/core2/types.ts, src/bench/world.ts
