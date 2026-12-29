import type { ModuleRow } from "../core2/module-data";
import first from "../../data/english/pages/H122.json" with { type: "json" };
import repeat from "../../data/english/pages/B023.json" with { type: "json" };
import {
  campaignFor,
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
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
