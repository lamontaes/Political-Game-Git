/**
 * A past race's winner share in a world, drawn inside the office's bounds
 * where neither a sitting term nor the century recorded the race.
 */
import { pastParameter, seededBetween } from "./past-reads";

/**
 * The winner's share in a world, on the world's one unit for the seat and date
 * (`<seat>:<date>:share`), inside the past race's bounds (`pastWinnerShareMin`,
 * `pastWinnerShareMax`): a winner holds more than half.
 */
export function worldWinnerShare(
  seed: string,
  race: { readonly seatId: string; readonly date: string },
  base: number,
  halfWidth: number,
): number {
  const share = seededBetween(
    seed,
    `${race.seatId}:${race.date}:share`,
    base - halfWidth,
    base + halfWidth,
  );
  return Math.min(
    pastParameter(null, "pastWinnerShareMax"),
    Math.max(pastParameter(null, "pastWinnerShareMin"), share),
  );
}
