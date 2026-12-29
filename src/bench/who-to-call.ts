// Who the candidate can call for money: the people the campaign can reach who
// haven't given this race, closest first, each with who they are to the player
// and what the records say passed between them.
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { peopleToCall } from "../core2/campaign-day";
import {
  campaignFor,
  CAMPAIGNS_MODULE_ID,
  giftsToCampaign,
  type CampaignRow,
} from "../core2/modules/campaigns";
import {
  currentCloseness,
  familyFactsOf,
  lastMetOnRow,
} from "../core2/closeness";
import { jobTitleSaid, personWorkOf } from "../core2/person-work";
import { capitalized } from "../english/plain-words.mjs";
import { relationWord } from "./words";
import { fullName } from "../english/said-as";
import {
  ELECTIONS_MODULE_ID,
  type FilingRow,
} from "../core2/modules/elections";
import { faceOf } from "./scene";
import { facePlace } from "./government";

function workLine(core: CoreState, personId: string): string {
  const { offices, job } = personWorkOf(core, personId);
  return offices[0]?.title ?? (job ? capitalized(jobTitleSaid(core, job)) : "");
}

export function whoToCall(core: CoreState, playerId: string, filingId: string) {
  const api = coreAPI(core);
  const campaign = campaignFor(api, filingId);
  if (campaign.candidateId !== playerId)
    throw new Error("That is not your campaign.");
  const player = core.people.get(playerId as PersonId)!;
  const kin = familyFactsOf(player);
  const ties = new Map(
    [...(core.relationshipsByPerson.get(playerId as PersonId) ?? [])]
      .map((id) => core.relationships.get(id))
      .filter((row) => row !== undefined)
      .map((row) => [
        row.actorId === playerId ? row.otherId : row.actorId,
        row,
      ]),
  );
  // Every race this person has run, for what somebody gave them before.
  const mine = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .query("byPerson", [playerId]) as unknown as FilingRow[]
  )
    .map((filing) =>
      api.moduleState(CAMPAIGNS_MODULE_ID).table("campaigns").get(filing.id),
    )
    .filter((row) => row !== undefined) as unknown as CampaignRow[];
  const gifts = mine.flatMap((row) => giftsToCampaign(api, row.filingId));
  const calls = mine.flatMap((row) => row.callHistory ?? []);
  const people = peopleToCall(api, filingId).flatMap((id) => {
    const person = core.people.get(id as PersonId);
    if (!person) return [];
    const tie = ties.get(id as PersonId);
    const gave = gifts
      .filter((gift) => gift.donorId === id)
      .sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1))[0];
    return [
      {
        personId: id,
        name: fullName(person),
        givenName: person.givenName,
        gender: person.looks?.gender ?? "other",
        face: faceOf(core, id, facePlace(core, playerId)),
        relation: relationWord(core, id, kin.get(id as PersonId)?.relation),
        work: workLine(core, id),
        closeness: tie ? currentCloseness(core, tie) : 0,
        gave: gave ? { minor: gave.totalMinor, date: gave.lastDate } : null,
        asked: calls.some((call) => call.personId === id),
        talked: tie ? lastMetOnRow(tie) : null,
      },
    ];
  });
  return { people: people.sort((a, b) => b.closeness - a.closeness) };
}
