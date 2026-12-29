// What the Campaign page shows beside the race itself (the approved Dec 28 drawing): what each act
// costs and what the campaign holds, who is with the player, what is coming up and what they have
// done. Everything here is read from the campaign's, the elections', the press's and the calendar's
// own records; nothing is worked out twice.
import type { CoreAPI, CoreState } from "../core2/types";
import { campaignParameter } from "../core2/campaign-data";
import {
  campaignFor,
  endorsementsOf,
  freeMinor,
  giftsToCampaign,
  lastOwnPoll,
  townShareOfRace,
  unitPrice,
} from "../core2/modules/campaigns";
import type { ContestRow, FilingRow } from "../core2/modules/elections";
import { petitionCirculating, petitionOf } from "../core2/modules/elections";
import { debatesIn, DEBATE_ACCEPTED_EVENT } from "../core2/modules/meetings";
import { outletsHere } from "../core2/modules/press";
import { capitalized } from "../english/plain-words.mjs";
import { fullName } from "../english/said-as";
import { jobTitleSaid, personWorkOf } from "../core2/person-work";
import { calendarItems } from "./calendar";
import { outletSaid } from "./office-duties";
import { faceOf } from "./scene";
import { facePlace } from "./government";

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
    /** The least the campaign must put to an ad for it to reach one person. */
    adMinor: Math.ceil(
      Math.ceil(1000 / campaignParameter("adContactsPerThousandMinor")) / share,
    ),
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

/** How many donors the Money page shows by face. */
const DONORS_SHOWN = 5;

/** Who has given: the largest givers by face, and everyone else counted together. The candidate's own money is not a donor's. */
export function donorsOf(core: CoreState, api: CoreAPI, filing: FilingRow) {
  const all = giftsToCampaign(api, filing.id);
  const ownMinor =
    all.find((gift) => gift.donorId === filing.personId)?.totalMinor ?? 0;
  const gifts = all
    .filter((gift) => gift.donorId !== filing.personId)
    .sort(
      (a, b) =>
        b.totalMinor - a.totalMinor || a.donorId.localeCompare(b.donorId),
    );
  const shown: (CampaignPerson & { minor: number })[] = [];
  let others = 0;
  let othersMinor = 0;
  for (const gift of gifts) {
    const person =
      shown.length < DONORS_SHOWN
        ? personShown(core, filing.personId, gift.donorId)
        : undefined;
    if (person) shown.push({ ...person, minor: gift.totalMinor });
    else {
      // A gift row for a place outside the town stands for many givers.
      others += gift.donors ?? 1;
      othersMinor += gift.totalMinor;
    }
  }
  return { shown, others, othersMinor, ownMinor };
}

/** The player's own last poll: how many named each candidate and how many named none of them. */
export function lastPollOf(
  api: CoreAPI,
  filing: FilingRow,
  candidateIds: readonly string[],
) {
  const poll = lastOwnPoll(api, filing.id);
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
    ...(petition && petitionCirculating(api, filing.id)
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
