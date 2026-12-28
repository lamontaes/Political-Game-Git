// What the Campaign page shows beside the race itself (the approved Dec 28 drawing): what each act
// costs and what the campaign holds, who is with the player, what is coming up and what they have
// done. Everything here is read from the campaign's, the elections', the press's and the calendar's
// own records; nothing is worked out twice.
import type { CoreAPI, CoreState } from "../core2/types";
import { campaignParameter } from "../core2/campaign-data";
import { campaignLog, type CampaignLogEntry } from "../core2/campaign-day";
import {
  campaignFor,
  endorsementsOf,
  freeMinor,
  townShareOfRace,
  unitPrice,
  type PollRow,
} from "../core2/modules/campaigns";
import type { ContestRow, FilingRow } from "../core2/modules/elections";
import { petitionOf } from "../core2/modules/elections";
import { debatesIn, DEBATE_ACCEPTED_EVENT } from "../core2/modules/meetings";
import { interviewsFor, outletsHere } from "../core2/modules/press";
import { historyOf } from "../core2/past";
import { parameter } from "../core2/parameters";
import { officeDayParameter } from "../core2/office-day-calendar";
import { capitalized } from "../english/plain-words.mjs";
import { fullName } from "../english/said-as";
import { jobTitleSaid, personWorkOf } from "../core2/person-work";
import { calendarItems } from "./calendar";
import { outletSaid } from "./office-duties";
import { faceOf } from "./scene";
import { facePlace } from "./government";

const CAMPAIGNS = "core2-campaigns-v1";

/** Someone on the page: their name, their work in words and their face. */
export interface CampaignPerson {
  readonly personId: string;
  readonly name: string;
  readonly work: string;
  readonly face: ReturnType<typeof faceOf>;
}

/** A person as the page shows them; undefined when no record holds them any longer. */
function personShown(
  core: CoreState,
  viewerId: string,
  id: string,
): CampaignPerson | undefined {
  const person = core.people.get(id as never);
  if (!person) return undefined;
  const { offices, job } = personWorkOf(core, id);
  return {
    personId: id,
    name: fullName(person),
    work:
      offices[0]?.title ?? (job ? capitalized(jobTitleSaid(core, job)) : ""),
    face: faceOf(core, id, facePlace(core, viewerId)),
  };
}

/** What each thing the campaign can buy costs today, and the money there is to pay it, all in cents. */
export function campaignPrices(
  core: CoreState,
  api: CoreAPI,
  filing: FilingRow,
) {
  // The town's outlets and addresses are sold the town's share of a wider race.
  const share = townShareOfRace(api, filing.contestId);
  return {
    cashMinor: Math.max(0, freeMinor(campaignFor(api, filing.id))),
    ownMinor: Math.max(
      0,
      core.people.get(filing.personId as never)?.liquidMinor ?? 0,
    ),
    adMinor: Math.floor(campaignParameter("playerAdBuyMinor") * share),
    adBuyMinor: campaignParameter("playerAdBuyMinor"),
    /** The people a poll asks. */
    pollSample: campaignParameter("pollSampleSize"),
    /** The most a poll costs: a campaign that can't pay for every interview asks fewer people and pays less. */
    pollMinor:
      campaignParameter("pollSampleSize") *
      campaignParameter("pollCostPerInterviewMinor"),
    pollEachMinor: campaignParameter("pollCostPerInterviewMinor"),
    /** One home's mailer: its printing and its postage. */
    mailerMinor: Math.ceil(
      (unitPrice(api, "mailer-print") + unitPrice(api, "postage")) / share,
    ),
    signatureMinor: unitPrice(api, "petition-signature"),
  };
}

/** The player's own last poll: how many named each candidate and how many named none of them. */
export function lastPollOf(
  api: CoreAPI,
  filing: FilingRow,
  candidateIds: readonly string[],
) {
  const poll = (
    api
      .moduleState(CAMPAIGNS)
      .table("polls")
      .query("byContest", [filing.contestId]) as unknown as PollRow[]
  )
    .filter((row) => row.campaignId === campaignFor(api, filing.id).id)
    .at(-1);
  if (!poll) return null;
  const named = Object.fromEntries(
    candidateIds.map((id) => [id, poll.answers[id] ?? 0]),
  );
  return {
    date: poll.date,
    contacted: poll.contacted,
    named,
    undecided:
      poll.contacted - Object.values(named).reduce((sum, n) => sum + n, 0),
  };
}

/** The people with the player: who runs the campaign, who helps, then who said they back them. */
export function withMe(core: CoreState, api: CoreAPI, filing: FilingRow) {
  const campaign = campaignFor(api, filing.id);
  const seen = new Set<string>();
  const rows = (
    [
      ["manager", campaign.staffIds],
      ["volunteer", campaign.volunteerIds],
      [
        "supports",
        endorsementsOf(api, filing.id)
          .filter((row) => row.answer === "yes")
          .map((row) => row.speakerId),
      ],
    ] as const
  ).flatMap(([as, ids]) =>
    ids.flatMap((id) => {
      if (seen.has(id)) return [];
      seen.add(id);
      const person = personShown(core, filing.personId, id);
      return person ? [{ ...person, as }] : [];
    }),
  );
  return rows;
}

/** Ahead for this race, soonest first: the petition's last day, debates, the next public meeting the player may go to, the votes. */
export function comingUp(
  core: CoreState,
  api: CoreAPI,
  filing: FilingRow,
  contest: ContestRow,
) {
  const petition = petitionOf(api, filing.id);
  const outlets = new Map(
    outletsHere(api).map((outlet) => [outlet.id, outlet.organizationId]),
  );
  const meeting = calendarItems(core, filing.personId).find(
    (item) => item.kind === "meeting" && item.attend,
  );
  const rows = [
    ...(petition && petition.due >= core.date
      ? [{ kind: "petition" as const, date: petition.due }]
      : []),
    ...debatesIn(api, contest.id)
      .filter((row) => row.status === "invited")
      .map((row) => {
        const organizationId = row.outletId
          ? outlets.get(row.outletId)
          : undefined;
        return {
          kind: "debate" as const,
          date: row.date,
          id: row.id,
          outlet: organizationId ? outletSaid(core, organizationId) : null,
          questions: row.questions,
          accepted: core.durableLog.has(`${DEBATE_ACCEPTED_EVENT}:${row.id}`),
        };
      }),
    ...(meeting?.attend
      ? [
          {
            kind: "meeting" as const,
            date: meeting.date,
            line: meeting.line,
            attend: meeting.attend,
          },
        ]
      : []),
    ...(contest.primaryDate && contest.primaryDate >= core.date
      ? [{ kind: "primary" as const, date: contest.primaryDate }]
      : []),
    { kind: "election" as const, date: contest.electionDate },
  ];
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** One thing the campaign did on one day, with the people it names and what each said or gave. */
export interface CampaignDone extends Omit<CampaignLogEntry, "people"> {
  /** The volunteer whose day it was. */
  readonly by?: string;
  /** How many said no, where a yes or a no was asked for. */
  readonly no?: number;
  /** The outlet that said no to an interview, and why. */
  readonly outlet?: string | null;
  readonly why?: string | null;
  readonly raisedMinor?: number;
  readonly people: readonly (CampaignPerson & {
    readonly yes?: boolean;
    readonly gaveMinor?: number;
  })[];
}

/** What the campaign has done, newest first. */
export function campaignDone(
  core: CoreState,
  api: CoreAPI,
  filing: FilingRow,
): CampaignDone[] {
  const viewer = filing.personId;
  const rows: CampaignDone[] = campaignLog(api, filing.id).map((entry) => {
    const { people, ...rest } = entry;
    // A volunteer's day is counted; only the player's own visits name who they met.
    const named = entry.actorId ? [] : people;
    const answered = people.filter((p) => p.yes !== undefined);
    return {
      ...rest,
      ...(answered.length
        ? {
            yes: answered.filter((p) => p.yes).length,
            no: answered.filter((p) => !p.yes).length,
          }
        : {}),
      ...(entry.actorId
        ? { by: personShown(core, viewer, entry.actorId)?.name }
        : {}),
      people: named.flatMap(({ id, yes }) => {
        const person = personShown(core, viewer, id);
        return person
          ? [{ ...person, ...(yes === undefined ? {} : { yes }) }]
          : [];
      }),
    };
  });
  // The gifts of each day, from the public record of each.
  const gifts = new Map<string, Map<string, number>>();
  for (const event of historyOf(
    core,
    { person: viewer },
    { kinds: ["campaign-gift"], about: filing.id, from: "played" },
  )) {
    if (!event.facts) throw new Error(`The gift ${event.id} names no one.`);
    const day = gifts.get(event.date) ?? new Map<string, number>();
    const donor = String(event.facts.donorId);
    day.set(donor, (day.get(donor) ?? 0) + Number(event.facts.amountMinor));
    gifts.set(event.date, day);
  }
  for (const [date, day] of gifts)
    rows.push({
      date,
      act: "gifts",
      reached: day.size,
      warmer: 0,
      cooler: 0,
      raisedMinor: [...day.values()].reduce((sum, n) => sum + n, 0),
      people: [...day]
        .sort((a, b) => b[1] - a[1])
        .flatMap(([id, gaveMinor]) => {
          const person = personShown(core, viewer, id);
          return person ? [{ ...person, gaveMinor }] : [];
        }),
    });
  // An outlet that turned the player down says why.
  const outlets = new Map(
    outletsHere(api).map((outlet) => [outlet.id, outlet.organizationId]),
  );
  for (const row of interviewsFor(api, viewer, filing.id)) {
    if (row.status !== "declined") continue;
    const organizationId = outlets.get(row.outletId);
    rows.push({
      date: row.date,
      act: "interview-no",
      reached: 0,
      warmer: 0,
      cooler: 0,
      outlet: organizationId ? outletSaid(core, organizationId) : null,
      why: row.reason,
      people: [],
    });
  }
  return rows.sort(
    (a, b) => b.date.localeCompare(a.date) || a.act.localeCompare(b.act),
  );
}

/**
 * Whether a speech can be given at this minute: from the start of the player's day until the town's
 * own evening meetings let out (the hour they start and how long they sit). Undefined when it can,
 * else which side of the day it is.
 */
export function speechHour(
  core: CoreState,
  minuteOfDay: number,
): "early" | "late" | undefined {
  if (minuteOfDay < parameter("playerDayStartMinute", core.data.parameters))
    return "early";
  if (
    minuteOfDay >=
    officeDayParameter("eveningMeetingMinute") +
      officeDayParameter("meetingMinutes")
  )
    return "late";
  return undefined;
}
