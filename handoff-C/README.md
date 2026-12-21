# Handoff C: the officeholder's day

Unfinished work on task 1 (every coming duty on the calendar before it happens). Delete this folder before opening a pull request.

- `play.mts`: plays an office in a drawn place and prints the calendar, the stops and the acts.
  Run from the repository root: `node --import tsx handoff-C/play.mts <seed> <role> <days>`.
  Roles: mayor, council, commissioner, county-exec, legislator, governor, president, or `list` to count the offices.
  Seed `b3` draws Moreauville, Louisiana, which has every role but a county executive. `CAL=1` also prints when each line first showed.
- `tests/support/office-play.ts` is the same thing for tests.
