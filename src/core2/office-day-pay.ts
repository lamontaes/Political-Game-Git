/**
 * What a local seat pays and how many hours it takes (office play,
 * OFFICE-LOCAL). A place's own pay ordinance is used where a body has enacted
 * one; every other seat is paid from the world's own economy (owner, Dec 7,
 * 2026: "Every number comes from the world's own simulation"): the hours the
 * seat takes, which rise with the people it serves, times what an hour of that
 * work pays against this world's average hourly pay on its first day. The
 * strengths are relationships fitted once to published local pay; each seat
 * sits at one fixed position in its place's spread, so the same seat in the
 * same world always pays the same.
 */
import { stableHash } from "./kernel/ids";
import { officeDayParameter } from "./office-day-calendar";
import { dollarsOfPayHours } from "./world-opening-scale";

/** The pay row each local office kind is paid by. */
const PAY_ROWS: Readonly<Record<string, string>> = {
  council: "council-member",
  "township-board": "council-member",
  mayor: "mayor",
  "county-board": "county-commissioner",
  // A county's elected executive is its mayor: paid like a mayor of its size.
  "county-executive": "mayor",
};
/** Each pay row's parameters' prefix in the office day's parameter table. */
const PREFIX: Readonly<Record<string, string>> = {
  "council-member": "councilSeat",
  mayor: "mayorSeat",
  "county-commissioner": "countySeat",
};
/** The place size each row's line is stated at. */
const REFERENCE_PEOPLE = 10_000;
const WEEKS_A_YEAR = 52;

/** The law series a town or county sets a local seat's yearly pay by, in dollars (its pay ordinance), by the seat's pay row. */
export const localSeatPaySeries = (row: string) => `local-official-pay:${row}`;

/** Every local seat pay law series, by pay row: what dev mode and a town or county can set. */
export const LOCAL_SEAT_PAY_SERIES: readonly string[] = [
  ...new Set(Object.values(PAY_ROWS)),
].map(localSeatPaySeries);

/** The pay row a local office kind is paid by (council-member, mayor, county-commissioner), or none. */
export function seatPayRow(officeKind: string): string | undefined {
  return PAY_ROWS[officeKind];
}

export interface SeatPay {
  readonly annualMinor: number;
  readonly weeklyHours: number;
  /** The seat is the holder's job; otherwise they keep theirs and are paid this besides. */
  readonly fullTime: boolean;
  readonly citation: string;
}

/** A local seat's pay and hours from the world's own pay, or null for an office no pay row covers. */
export function seatPay(input: {
  readonly officeKind: string;
  readonly officeId: string;
  readonly population: number;
  readonly worldSeed: string;
  /** The world's first day: its pay is the opening month's. */
  readonly startedAt: string;
}): SeatPay | null {
  const row = PAY_ROWS[input.officeKind];
  if (!row) return null;
  const p = (name: string) => officeDayParameter(`${PREFIX[row]}${name}`);
  const size = Math.max(input.population, 1) / REFERENCE_PEOPLE;
  // One position per seat and world, from -0.5 to 0.5: the place's own pay, not a draw for any person.
  const position =
    parseInt(
      stableHash(`${input.worldSeed}|${input.officeId}|pay`).slice(0, 8),
      16,
    ) /
      0x1_0000_0000 -
    0.5;
  const weeklyHours = Math.max(
    1,
    Math.round(
      p("WeeklyHoursAtTenThousand") *
        size ** p("HoursPopulationElasticity") *
        (1 + 2 * position * officeDayParameter("localSeatHoursSpreadShare")),
    ),
  );
  const payShare = Math.max(
    0,
    p("PayShareAtTenThousand") *
      size ** p("PayPopulationElasticity") *
      (1 + 2 * position * officeDayParameter("localSeatPaySpreadShare")),
  );
  const dollars = Math.round(
    dollarsOfPayHours(
      weeklyHours * WEEKS_A_YEAR * payShare,
      input.worldSeed,
      input.startedAt,
    ),
  );
  return {
    annualMinor: dollars * 100,
    weeklyHours,
    fullTime: weeklyHours >= officeDayParameter("fullTimeWeeklyHours"),
    citation: `${row}, ${input.population} people: ${weeklyHours} hours a week at ${Math.round(payShare * 100)} percent of this world's average hourly pay, $${dollars} a year (office-day parameters ${PREFIX[row]}*)`,
  };
}
