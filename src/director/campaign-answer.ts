/**
 * A person's own spoken yes or no to the player's campaign ask (volunteer,
 * endorse), in the one scene word maker (`wordSceneMove`): the line the
 * speaker's traits lean to, a friend's or a rival's where their tie with the
 * player is on record (`tieSide`), never narration of themselves
 * (words-campaign-asks-spoken-by-trait). The answer itself is the ask's own
 * recorded answer; this only words it.
 */
import { ELECTIONS_MODULE_ID } from "../core2/modules/elections";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { officeSaid } from "./cause-facts";
import type { CoreState, PersonId } from "../core2/types";
import { wordSceneMove } from "../english/scene-talk-words";
import { tieSide } from "./relation-facts";
import { spoken } from "./words";

export type CampaignAsk = "volunteer" | "endorse";

export function campaignAnswer(
  core: Readonly<CoreState>,
  input: {
    speakerId: PersonId;
    playerId: PersonId;
    ask: CampaignAsk;
    yes: boolean;
    momentKey: string;
    /** The player's filing, where the ask is a campaign's: the race's office and its other candidate become facts. */
    filingId?: string;
  },
): { text: string; pieceKey: string; sourceRecordIds: string[] } | null {
  const speaker = core.people.get(input.speakerId);
  if (!speaker) return null;
  const side = tieSide(core, input.speakerId, input.playerId);
  const town = corePlaceByJurisdictionId(speaker.placeId as never);
  // The speaker answers from their own town, the same fact every other scene
  // carries, so an answer can say why in more than three words (the insert
  // guard asks a longer line for one).
  // The race the ask is for: its office as people say it, and the other
  // candidate by name (the door's reads, door-facts.ts, do the same).
  const race = raceFacts(core, input.filingId, input.playerId);
  const facts = {
    ...race,
    ...(town
      ? { place: { text: spoken(town), sourceRecordIds: [speaker.placeId] } }
      : {}),
    ...(side
      ? {
          [`tie-${side.side}`]: {
            text: speaker.givenName,
            sourceRecordIds: [side.tieId],
          },
        }
      : {}),
  };
  const line = wordSceneMove({
    move: {
      step: "reply",
      move: input.yes ? "agree" : "decline",
      role: "asked",
      purpose: "campaign-answer",
      key: input.ask,
    },
    facts,
    seed: core.seed,
    speakerId: input.speakerId,
    traits: speaker.traits ?? {},
    momentKey: input.momentKey,
    said: new Set(),
  });
  if (!line || "unused" in line) return null;
  return {
    text: line.text,
    pieceKey: line.pieceKey,
    sourceRecordIds: [input.speakerId, ...(side ? [side.tieId] : [])],
  };
}

interface FilingRow {
  readonly id: string;
  readonly personId: string;
  readonly contestId: string;
  readonly status: string;
}

/** The office and the rival of the filing a campaign ask is made for; nothing where no filing is named. */
function raceFacts(
  core: Readonly<CoreState>,
  filingId: string | undefined,
  playerId: PersonId,
): Record<string, { text: string; sourceRecordIds: string[] }> {
  if (!filingId || !core.modules.has(ELECTIONS_MODULE_ID)) return {};
  const elections = coreAPI(core as CoreState).moduleState(ELECTIONS_MODULE_ID);
  const filing = elections.table("filings").get(filingId) as unknown as
    FilingRow | undefined;
  if (!filing) return {};
  const facts: Record<string, { text: string; sourceRecordIds: string[] }> = {};
  const office = officeSaid(core, { contestId: filing.contestId });
  if (office)
    facts.office = {
      text: office.text,
      sourceRecordIds: [filing.id, filing.contestId],
    };
  const rival = (
    elections
      .table("filings")
      .query("byContest", [filing.contestId]) as unknown as FilingRow[]
  )
    .filter(
      (row) =>
        row.personId !== playerId &&
        row.status !== "withdrawn" &&
        row.status !== "short",
    )
    .sort((a, b) => a.id.localeCompare(b.id))[0];
  const person = rival ? core.people.get(rival.personId as PersonId) : null;
  if (rival && person)
    facts.rival = {
      text: `${person.givenName} ${person.familyName}`,
      sourceRecordIds: [filing.contestId, rival.id, person.id],
    };
  return facts;
}
