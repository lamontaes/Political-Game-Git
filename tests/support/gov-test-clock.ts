/**
 * Test helper: a world opens on the game's start date, and a place whose
 * filing windows open later (the nomination calendar's own dates) has nothing
 * to file for that day. A test that needs a contest to file for moves the
 * clock to the first day one opens, as a player there would wait for it.
 */
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { advanceCore } from "../../src/core2/life";
import { coreAPI } from "../../src/core2/state";
import {
  openContests,
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../src/core2/modules/elections";
import { makeIsoDate } from "../../src/core2/kernel/dates";
import type { CoreState } from "../../src/core2/types";

/**
 * The wait runs with the debug bookkeeping off (bookkeeping only throws on a
 * broken invariant and writes nothing the records read). Under a test's
 * default bookkeeping a place whose first window is months away took 157 s of
 * a 160 s test (Palma Sola, Puerto Rico, golden-path M2-06) and 89 s at
 * Leadore, Idaho (the M2-03 filing test). Bookkeeping is back on when the
 * wait ends, for everything a test then asserts.
 */
function waitUntil(core: CoreState, day: string): void {
  const previous = setBookkeeping(false);
  try {
    advanceCore(core, day);
  } finally {
    setBookkeeping(previous);
  }
}

export function advanceToFilingOpen(core: CoreState): string {
  const api = coreAPI(core);
  if (openContests(api).length) return core.date;
  const today = core.date;
  const rows = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as {
    filingOpens: string | null;
    filingDeadline: string;
  }[];
  const next = rows
    .filter((c) => c.filingOpens !== null && c.filingDeadline >= today)
    .map((c) => c.filingOpens!)
    .sort()[0];
  if (next && next > today) waitUntil(core, next);
  return core.date;
}

/**
 * Play the world to the next day a filing window opens after today, whether or
 * not one is open now: a place whose open window holds nothing a test needs
 * (a state race that runs for months) waits for the next one rather than a day
 * at a time. A window opening after `notAfter` is not waited for (a large
 * place's next one can be years off, and each year of it costs minutes).
 * Returns the day reached; today where no window opens in time.
 */
export function advanceToNextFilingOpen(
  core: CoreState,
  notAfter?: string,
): string {
  const today = core.date;
  const next = (
    coreAPI(core)
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as {
      filingOpens: string | null;
      filingDeadline: string;
    }[]
  )
    .filter(
      (c) =>
        c.filingOpens !== null &&
        c.filingOpens > today &&
        c.filingDeadline >= today,
    )
    .map((c) => c.filingOpens!)
    .sort()[0];
  if (next && !(notAfter && next > notAfter)) waitUntil(core, next);
  return core.date;
}

/** Play the world to the day a race's filing opens, if that is later. */
export function advanceToRaceFiling(core: CoreState, race: ContestRow): void {
  if (race.filingOpens && race.filingOpens > core.date)
    waitUntil(core, makeIsoDate(race.filingOpens));
}
