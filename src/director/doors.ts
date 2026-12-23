/**
 * The doors a candidate knocked themself today, from the campaign engine's
 * own records of who it reached (its causes table): each door that opened,
 * and whether the candidate had knocked there before. Of the day's doors,
 * a door whose resident has a cause on record first (a variant other than
 * the plain one), then the one whose resident most agrees or disagrees with the candidate's
 * platform (the cause's own agreement) is the household with a stake: the
 * owner's porch scene in a day of door knocking (Oct 8). While the
 * candidate's petition circulates, each door says whether its resident signed.
 */
import {
  CAMPAIGNS_MODULE_ID,
  causeSummaryOf,
  impressionOf,
  petitionAsksAtDoors,
  type CauseRow,
} from "../core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  petitionCirculating,
  petitionSignerIds,
  type FilingRow,
  contestOf,
  filingsOfPerson,
} from "../core2/modules/elections";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { QueuedRecord } from "./circumstance";
import { chooseVariant } from "./arc-variant";

/** The door families' variant with no cause of its own (`arc-variants.json`). */
const PLAIN_DOOR = "plain";

/** The doors with a stake, the strongest first: each as the record `doorsKnocked` marks for the day. */
export function doorsRanked(
  core: Readonly<CoreState>,
  personId: PersonId,
): QueuedRecord[] {
  return doorsToday(core, personId)
    .filter((door) => door.staked)
    .map(({ record }) => ({
      ...record,
      facts: { ...record.facts, stake: "true" },
    }));
}

/** Every door that opened today, the strongest marked as the day's (`stake`). */
export function doorsKnocked(
  core: Readonly<CoreState>,
  personId: PersonId,
): QueuedRecord[] {
  return doorsToday(core, personId).map(({ record }) => record);
}

function doorsToday(
  core: Readonly<CoreState>,
  personId: PersonId,
): { record: QueuedRecord; staked: boolean }[] {
  if (!core.modules.has(CAMPAIGNS_MODULE_ID)) return [];
  const causes = coreAPI(core as CoreState)
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("causes");
  const door = (row: CauseRow) =>
    row.act === "door" && row.actorId === personId;
  const api = coreAPI(core as CoreState);
  // A door knocked on the race's own day or later asks for nothing: the
  // vote is in (golden-door-ask: a door scene came after the count).
  const before = (row: CauseRow) => {
    const contestId = impressionOf(api, row.voterId, personId)?.contestId;
    const contest =
      contestId && core.modules.has(ELECTIONS_MODULE_ID)
        ? (contestOf(api, contestId) as unknown as
            { electionDate?: string } | undefined)
        : undefined;
    return !!contest?.electionDate && contest.electionDate > core.date;
  };
  const today = (
    causes.query("byCandidate", [personId]) as unknown as CauseRow[]
  ).filter((row) => door(row) && row.date === core.date && before(row));
  const strength = (row: CauseRow) => Math.abs(row.agreement ?? P.zero);
  // A door whose resident's own records give the scene a cause (a layoff, a
  // rent notice, an illness at home, a tie to the candidate: any variant but
  // the plain one) is staged before a plain door (Words lead, Nov 14, ruling
  // 62); among them, the strongest agreement or disagreement, as before.
  const caused = new Map(
    today.map((row) => {
      const knock = knockFacts(core, row);
      const choice = chooseVariant(core, {
        family: knock.petition === "true" ? "ask-signature" : "ask-support",
        askerId: row.voterId as PersonId,
        askedId: personId,
        cause: { id: row.id, date: core.date, facts: knock },
        setting: "other-home",
        ...(knock.first === "false" ? { nextDown: true } : {}),
      });
      return [row.id, !!choice && choice.variant !== PLAIN_DOOR] as const;
    }),
  );
  const staked = (row: CauseRow) => row.agreement !== null;
  const ranked = [...today].sort(
    (a, b) =>
      Number(staked(b)) - Number(staked(a)) ||
      Number(caused.get(b.id)) - Number(caused.get(a.id)) ||
      strength(b) - strength(a) ||
      a.id.localeCompare(b.id),
  );
  return ranked.map((row, rank) => ({
    staked: staked(row),
    record: {
      id: row.id,
      kind: "campaign.door",
      direct: true as const,
      personIds: [row.voterId as PersonId],
      witnessIds: [],
      facts: {
        ...knockFacts(core, row),
        stake: String(staked(row) && rank === P.zero),
        candidateId: personId,
      },
    },
  }));
}

/**
 * What one knock says of its door, from the campaign engine's records:
 * whether the candidate knocked there on an earlier day (`first`, a closed
 * race's door among them by its folded summary), and whether the
 * candidate's petition circulates (`petition`) and the resident signed it
 * (`signed`). The director's door record and the door scene read the same.
 */
export function knockFacts(
  core: Readonly<CoreState>,
  row: CauseRow,
): Record<string, string> {
  const api = coreAPI(core as CoreState);
  const personId = row.candidateId as PersonId;
  const petition = petitionAtDoor(core, personId, row.voterId as PersonId);
  const firstDoor = causeSummaryOf(api, row.voterId, personId)?.firstDoor;
  const before =
    (!!firstDoor && firstDoor < row.date) ||
    (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .query("byVoter", [row.voterId]) as unknown as CauseRow[]
    ).some(
      (earlier) =>
        earlier.candidateId === personId &&
        earlier.act === "door" &&
        earlier.actorId === personId &&
        earlier.date < row.date,
    );
  return {
    first: String(!before),
    petition: String(!!petition),
    ...(petition ? { signed: String(petition.signed) } : {}),
  };
}

/**
 * While the candidate's petition for the race they asked a resident about
 * circulates, a door is also asked to sign (the campaign engine's
 * `askToSign`): whether that resident signed, from the petition record. Null
 * where no petition circulates for that race.
 */
export function petitionAtDoor(
  core: Readonly<CoreState>,
  candidateId: PersonId,
  voterId: PersonId,
): { signed: boolean } | null {
  if (
    !core.modules.has(CAMPAIGNS_MODULE_ID) ||
    !core.modules.has(ELECTIONS_MODULE_ID)
  )
    return null;
  const api = coreAPI(core as CoreState);
  const contestId = impressionOf(api, voterId, candidateId)?.contestId;
  const filing = contestId
    ? (filingsOfPerson(api, candidateId) as unknown as FilingRow[]).find(
        (row) => row.contestId === contestId,
      )
    : undefined;
  if (!filing || !petitionCirculating(api, filing.id)) return null;
  // Past the target plus the cushion the doors ask for the vote, not a
  // signature; a resident who signed before the switch still signed.
  const signed = petitionSignerIds(api, filing.id).has(voterId);
  return signed || petitionAsksAtDoors(api, filing.id) ? { signed } : null;
}
