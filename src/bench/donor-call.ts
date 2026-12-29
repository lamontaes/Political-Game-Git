import type { ModuleRow } from "../core2/module-data";
import first from "../../data/english/pages/H122.json" with { type: "json" };
import repeat from "../../data/english/pages/B023.json" with { type: "json" };
import {
  campaignFor,
  contributionLimit,
  giftOf,
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
import { ELECTIONS_MODULE_ID } from "../core2/modules/elections";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { WrittenPage } from "../director/pages/page-format";
import { pageWorld } from "../director/pages/page-world";
import { donorReceipt, donorRequest } from "../director/pages/donor-receipt";

const h = first as unknown as WrittenPage,
  b = repeat as unknown as WrittenPage;
export function donorAsk() {
  return donorRequest(h, { fact: () => undefined, fill: () => undefined });
}
export function nextCall(core: CoreState, filingId: string) {
  return campaignFor(coreAPI(core), filingId).callHistory?.length ?? 0;
}

// Freeze eligibility on the completed call. Reads and replies never re-evaluate it.
export function noteDecline(core: CoreState, filingId: string, index: number) {
  const api = coreAPI(core);
  const c = campaignFor(api, filingId);
  const history = c.callHistory;
  const row = history?.[index];
  if (
    !history ||
    index !== history.length - 1 ||
    !row?.single ||
    row.declinePart !== undefined ||
    row.replyAt !== undefined ||
    row.date !== core.date ||
    row.givenMinor !== 0 ||
    !["not-warm", "small", "at-limit"].includes(row.why) ||
    history.slice(0, index).some((r) => r.personId === row.personId)
  )
    return;
  const donor = core.people.get(row.personId);
  if (
    !donor?.alive ||
    !donor.givenName ||
    !donor.familyName ||
    c.candidateId === row.personId
  )
    return;
  const filings = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .query("byPerson", [c.candidateId]);
  const limit = contributionLimit(api, c.contestId);
  // Require known living ties and only this first filing before using plain No.
  const ties = new Set([...donor.familyIds, ...donor.knownIds]);
  let known = true;
  for (const id of core.relationshipsByPerson.get(row.personId) ?? []) {
    const tie = core.relationships.get(id);
    if (!tie) {
      known = false;
      break;
    }
    ties.add(tie.actorId === row.personId ? tie.otherId : tie.actorId);
  }
  const plain =
    row.why !== "at-limit" &&
    !limit.estimate &&
    (limit.minor === null || limit.minor >= 100) &&
    filings.length === 1 &&
    filings[0]?.id === filingId &&
    !giftOf(api, filingId, row.personId) &&
    known &&
    [...ties].every((id) => core.people.get(id)?.alive);
  api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("campaigns")
    .put({
      ...c,
      callHistory: [
        ...history.slice(0, index),
        { ...row, declinePart: plain ? 698 : 1114 },
      ],
    } as unknown as ModuleRow);
}

export function readCall(
  core: CoreState,
  campaign: CampaignRow,
  index: number,
  replyAt?: number,
) {
  const call = campaign.callHistory?.[index];
  if (!call?.single) return null;
  const page = campaign
    .callHistory!.slice(0, index)
    .some((r) => r.personId === call.personId)
    ? b
    : h;
  const moment = {
    core,
    playerId: campaign.candidateId as PersonId,
    themId: call.personId as PersonId,
    byPhone: true,
    at: { date: call.date, minuteOfDay: call.minute, outing: true },
    contestId: campaign.contestId,
    recordId: call.recordId,
  };
  return donorReceipt(
    moment,
    pageWorld(moment),
    campaign,
    index,
    page,
    replyAt ?? call.replyAt,
  );
}
/**
 * One sitting's calls so far, from the call history: how many, and what they
 * gave. `from` is the sitting's first call; without it the sitting is the last.
 */
export function callSittingSoFar(
  core: CoreState,
  filingId: string,
  from?: number,
) {
  const history = campaignFor(coreAPI(core), filingId).callHistory ?? [];
  const start = from ?? history.length - 1;
  const rows = history.slice(start);
  return {
    from: start,
    calls: rows.length,
    raisedMinor: rows.reduce((sum, row) => sum + row.givenMinor, 0),
  };
}
export function lastCall(core: CoreState, filingId: string) {
  const c = campaignFor(coreAPI(core), filingId);
  const index = (c.callHistory?.length ?? 0) - 1;
  return readCall(core, c, index);
}
export function answerCall(
  core: CoreState,
  playerId: string,
  params: URLSearchParams,
) {
  const api = coreAPI(core);
  const table = api.moduleState(CAMPAIGNS_MODULE_ID).table("campaigns");
  const c = table.get(params.get("filingId") ?? "") as unknown as
    CampaignRow | undefined;
  const history = c?.callHistory;
  const index = Number(params.get("index"));
  const replyAt = Number(params.get("at"));
  const row = history?.[index];
  if (
    !c ||
    !history ||
    !row?.single ||
    c.candidateId !== playerId ||
    index !== history.length - 1 ||
    !params.has("index") ||
    row.personId !== params.get("personId") ||
    row.date !== core.date ||
    !Number.isInteger(replyAt)
  )
    return null;
  if (row.replyAt !== undefined)
    return row.source === params.get("source") && row.replyAt === replyAt
      ? readCall(core, c, index)
      : null;
  const answer = readCall(core, c, index, replyAt);
  if (!answer || !answer.reply || answer.source !== params.get("source"))
    return null;
  table.put({
    ...c,
    callHistory: [
      ...history.slice(0, index),
      { ...row, replyAt, source: answer.source },
    ],
  } as unknown as ModuleRow);
  return answer;
}
