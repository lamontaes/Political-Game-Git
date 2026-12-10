/**
 * A past race's winner share in a world, drawn inside the office's bounds
 * where neither a sitting term nor the century recorded the race. The 2024
 * corpus is read only for the states' presidential ballots that size a race's
 * votes cast.
 */
import corpus from "../../data/source/electoral-calibration-2024/corpus.json" with { type: "json" };
import { pastParameter, seededBetween } from "./past-reads";

type Corpus = {
  house: {
    seatKey: string;
    stateUsps: string;
    certifiedWinnerParty: string;
    democraticTwoPartyShare: number | null;
    totalVotes: number;
    electionDate: string;
  }[];
  senate: {
    stateUsps: string;
    certifiedWinnerParty: string;
    democraticTwoPartyShare: number | null;
    totalVotes: number;
    lastElectionYear: number;
  }[];
  presidentialByState: {
    stateUsps: string;
    democraticTwoPartyShare: number | null;
    totalVotes: number;
  }[];
};

export const CORPUS = corpus as unknown as Corpus;

/** The race as the lookup needs it: the office's kind, the seat, the state. */
export interface PastRace {
  readonly officeKind: string;
  readonly seatId: string;
  /** The state's postal code. */
  readonly usps: string;
  /** The holder's party. */
  readonly party: string | null;
  /** The general election's day. */
  readonly date: string;
}

/**
 * The winner's share in a world, on the world's one unit for the seat and date
 * (`<seat>:<date>:share`), inside the past race's bounds (`pastWinnerShareMin`,
 * `pastWinnerShareMax`): a winner holds more than half.
 */
export function worldWinnerShare(
  seed: string,
  race: Pick<PastRace, "seatId" | "date">,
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
