import next from "../../../data/english/exchanges/A002-next.json" with { type: "json" };
import { addDaysText } from "../../core2/kernel/dates";
import { P } from "../../core2/parameters";
import { coreAPI } from "../../core2/state";
import type { CoreState } from "../../core2/types";
import { workSpansOnDateV1 } from "../../core2/work-spans-v1";
import { TALKS_MODULE_ID } from "../talks";
import type { PageMoment } from "./page-world";
import type { PageTalk } from "./page-format";

type Shift = {
  id: string;
  date: string;
  until: number;
  start: number;
  voice: number;
  choice: string;
  opening?: number;
  used?: boolean;
};
const routes: Readonly<Record<string, Readonly<Record<string, number>>>> =
  next.rows;
const parts: Readonly<Record<string, PageTalk>> = next.parts;
function pair({ core, playerId, themId, recordId, at, byPhone }: PageMoment) {
  if (
    !themId ||
    !recordId ||
    !at.roomId ||
    at.outing ||
    byPhone ||
    at.meetingId ||
    at.date !== core.date ||
    playerId === themId
  )
    return;
  const other = core.people.get(themId);
  const mine = core.jobs.get(recordId);
  const theirs = other?.jobId && core.jobs.get(other.jobId);
  if (
    !mine ||
    !theirs ||
    !other?.alive ||
    core.people.get(playerId)?.jobId !== recordId ||
    mine.endsAt ||
    theirs.endsAt ||
    mine.organizationId !== at.roomId ||
    theirs.organizationId !== at.roomId
  )
    return;
  const api = coreAPI(core as CoreState);
  const id = `next-shift:${playerId}:${themId}:${recordId}:${theirs.id}`;
  const heard = api.moduleState(TALKS_MODULE_ID).table("heard");
  return { api, id, heard, mine, theirs };
}

// Remember even an explicit silence, without counting it as a spoken introduction.
// Work spans can only be read prospectively. Reserve the next overlap now,
// so a missed shift cannot turn into this conversation weeks later.
export function rememberShift(
  moment: PageMoment,
  key: string,
  voice: number,
  choice: string,
) {
  const opening = routes[key]?.[choice];
  if (!opening) return;
  reserve(moment, voice, choice, opening);
}

// A campaign conversation carries the filing as its record. Keep its
// reservation separate from A002, tied to both jobs and this filing.
function shiftPair(moment: PageMoment, campaign: boolean) {
  if (!campaign) return pair(moment);
  const recordId = moment.core.people.get(moment.playerId)?.jobId;
  if (!recordId || !moment.recordId) return;
  const job = pair({ ...moment, recordId });
  if (job) return { ...job, id: job.id + ":H121:" + moment.recordId };
}

export function rememberCampaignShift(
  moment: PageMoment,
  voice: number,
  choice: string,
) {
  reserve(moment, voice, choice);
}

function reserve(
  moment: PageMoment,
  voice: number,
  choice: string,
  opening?: number,
) {
  const job = shiftPair(moment, opening === undefined);
  if (!job) return;
  const { api, id, heard, mine, theirs } = job;
  if (heard.get(id)) return;
  const week = api.parameter("daysPerWeek");
  for (let d = P.one; d <= week + week; d += P.one) {
    const date = addDaysText(moment.at.date, d);
    const spans = (jobId: string, who: string) =>
      workSpansOnDateV1(api, { controlledPersonId: who, date }).owners.find(
        (o) => o.job.id === jobId,
      )?.spans ?? [];
    for (const own of spans(mine.id, moment.playerId)) {
      if (own.originDate !== date) continue;
      for (const other of spans(theirs.id, moment.themId!)) {
        const start = Math.max(own.startMinute, other.startMinute);
        const until = Math.min(own.endMinute, other.endMinute);
        if (start >= until) continue;
        heard.put({
          id,
          date,
          start,
          until,
          choice,
          voice,
          ...(opening === undefined ? {} : { opening }),
        });
        return;
      }
    }
  }
}

// The spot reader also checks the actual room and both current shifts.
export function nextShift(
  moment: PageMoment,
  voice: number,
): PageTalk | undefined {
  const row = due(moment, voice, false);
  if (!row?.opening) return;
  const talk = parts[row.opening];
  const name = moment.core.people.get(moment.playerId)?.givenName;
  if (!talk || !name) return;
  return {
    ...talk,
    opens: talk.opens.map((line) => ({
      ...line,
      bits: line.bits.map((bit) =>
        "say" in bit
          ? { say: bit.say.replace(/\[first name\]/i, () => name) }
          : bit,
      ),
    })),
  };
}

export function campaignShiftDue(moment: PageMoment, voice: number) {
  return !!due(moment, voice, true);
}

function due(moment: PageMoment, voice: number, campaign: boolean) {
  const job = shiftPair(moment, campaign);
  if (!job) return;
  const row = job.heard.get(job.id) as unknown as Shift | undefined;
  const { date, minuteOfDay } = moment.at;
  if (
    !row ||
    row.used ||
    row.date !== date ||
    row.voice !== voice ||
    minuteOfDay < row.start ||
    minuteOfDay >= row.until
  )
    return;
  return row;
}
export function usedShift(moment: PageMoment, campaign = false) {
  const job = shiftPair(moment, campaign);
  if (!job) return;
  const row = job.heard.get(job.id);
  if (row) job.heard.put({ ...row, id: job.id, used: true });
}
