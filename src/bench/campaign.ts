import { drawing, townArt } from "./placement";
import { spokenDate } from "../core2/kernel/dates";
import { coreAPI, personOrFillIn } from "../core2/state";
import {
  answerDonationAsk,
  askForEndorsement,
  contributeOwnMoney,
  donationAsksFor,
  askToVolunteer,
  campaignFor,
  contestPositions,
  setPlatformStand,
  petitionAsksAtDoors,
  signaturesToGather,
  commissionPoll,
  endorsementsOf,
  giveSpeech,
  runAd,
  sendMail,
  freeMinor,
  hireCirculators,
  circulatorsCanWork,
  reachablePeople,
  parsePlatform,
  type CauseRow,
} from "../core2/modules/campaigns";
import {
  campaignDayChoices,
  campaignDayOpen,
  raceLive,
  campaignLog,
  contestStanding,
  takeCampaignDayChoice,
  whyNotToday,
  type CandidateStanding,
  type CampaignDayKind,
} from "../core2/campaign-day";
import {
  petitionCirculating,
  petitionOf,
  petitionSigners,
  filingsOfPerson,
  contestOf,
  filingOf,
} from "../core2/modules/elections";
import type { ContestRow, FilingRow } from "../core2/modules/elections";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import { dwellingKind } from "../core2/modules/housing";
import { promisesOf, votesCast } from "../core2/modules/people";
import {
  LEGISLATURE_MODULE_ID,
  sponsoredBills,
} from "../core2/modules/legislature";
import {
  acceptDebate,
  answerDebate,
  DEBATE_ACCEPTED_EVENT,
  debatesIn,
  type DebateRow,
} from "../core2/modules/meetings";
import {
  interviewsFor,
  outletsHere,
  type InterviewAnswer,
} from "../core2/modules/press";
import { readCall, donorAsk } from "./donor-call";
import { campaignParameter } from "../core2/campaign-data";
import { backdropFor, faceOf, homeOf, peopleHere } from "./scene";
import { facePlace } from "./government";
import { questionAbout } from "../english/question-names";
import { fullName } from "../english/said-as";
import { doorPlaceFor } from "./scene-picture-steps";
import { hasBackdrop } from "./backdrop-places";
import { dollarsOf, nameList, standingLine, raceTitle } from "./race-words";
import { personName } from "./legislature";
import { campaignAnswer } from "../director/campaign-answer";
import {
  isOutsideMarket,
  spokenDate as dateSaid,
  stateInSentence,
} from "../director/words";
import { seatSaid } from "../english/journal-words";
import { officeById, seatById } from "../core2/modules/offices";
import { officeInSentence, personWorkOf, workHeld } from "../core2/person-work";
import {
  corePlaceByJurisdictionId,
  corePlaceStateIdentities,
} from "../core2/place-lookup";
import { filingDeadlineFor, ticketStageOf } from "../core2/modules/elections";
import { candidateIdentity, votersWhoHeardOf } from "../core2/modules/voting";
import { billById } from "../core2/modules/bodies-reads";
import {
  askToServe,
  chooseRunningMateForMe,
  offeredRunningMates,
  serveAskHours,
  ticketAsks,
} from "../core2/modules/serve-asks";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import controls from "./data/controls.json" with { type: "json" };

/** The voters a poll asks when the player commissions one from the Campaigns screen. */
const POLL_SAMPLE = campaignParameter("pollSampleSize");

/**
 * A filing's petition as the screens show it, read from the petition record:
 * the signatures the law asks, the last day and the signatures held. The
 * clerk's check is told in the news and the Journal, not on a screen (owner,
 * Nov 14). Null for a filing with none.
 */
export function petitionView(api: CoreAPI, filingId: string) {
  const petition = petitionOf(api, filingId);
  if (!petition) return null;
  return {
    id: petition.id,
    needed: petition.needed,
    due: petition.due,
    signed: petition.signed,
    // Whether paid circulators can gather the race's signatures outside the
    // town: a county, district, state or federal race while it circulates.
    outside: circulatorsCanWork(api, filingId),
    /** Whether the doors still ask for signatures; past the target plus the cushion they ask for the vote. */
    asksAtDoors: petitionAsksAtDoors(api, filingId),
    /** The signatures the campaign gathers before it turns to the vote: the clerk's count plus the signers already off the roll. */
    gatherTarget: signaturesToGather(api, filingId),
  };
}
const CAMPAIGNS = "core2-campaigns-v1";

/** The campaign day's acts that open as a scene, by the name the screen's control carries. */
const OUTINGS: Partial<
  Record<
    CampaignDayKind,
    "doors" | "calls" | "event" | "forum" | "interview" | "party"
  >
> = {
  canvass: "doors",
  "raise-money": "calls",
  event: "event",
  forum: "forum",
  interview: "interview",
  "donor-meeting": "party",
};

/** The outlet to ask first: the town's own before a regional or national one. */
function townFirst(api: CoreAPI, outletIds: readonly string[]) {
  const tier = new Map(outletsHere(api).map((o) => [o.id, o.tier]));
  return outletIds.find((id) => tier.get(id) === "local") ?? outletIds[0];
}

/** Whether a filing's race is live: ahead and not yet counted (the screens' one reading of it). */
export { raceLive };

/** A policy question's family: its catalog's own domain ("us-policy-positions:fiscal.adopt-income-tax"), or `budget-line`. */
const familyOf = (question: string) =>
  question.startsWith("budget-line:")
    ? "budget-line"
    : question.slice(question.indexOf(":") + 1).split(".")[0]!;

/**
 * Where I stand: each question the seat takes up in the English engine's own
 * words with the family it belongs to, and each rival in the race with what
 * their filing says on it. Both sides are read from the filings.
 */
function standsView(
  core: CoreState,
  personId: string,
  filing: FilingRow,
  contest: ContestRow,
  candidates: readonly {
    filingId: string;
    candidateId: string;
    name: string;
    firstName: string;
    hasCard: boolean;
  }[],
) {
  const api = coreAPI(core);
  const place = facePlace(core, personId);
  return {
    stands: contestPositions(api, contest).map((question) => {
      const said = questionAbout(question);
      if (!said) throw new Error(`No spoken name for ${question}.`);
      return { question, said, family: familyOf(question) };
    }),
    you: {
      firstName: core.people.get(personId)!.givenName,
      name: personName(core, personId),
      face: place ? faceOf(core, personId, place) : null,
    },
    rivals: candidates
      .filter((who) => who.filingId !== filing.id)
      .map((who) => ({
        personId: who.candidateId,
        name: who.name,
        firstName: who.firstName,
        hasCard: who.hasCard,
        face: place ? faceOf(core, who.candidateId, place) : null,
        positions: Object.fromEntries(
          parsePlatform(
            (filingOf(api, who.filingId) as unknown as FilingRow).platform,
          ).map((stand) => [stand.question, stand.position]),
        ),
      })),
  };
}

/** The player's campaigns: one for each filing on the ballot. */
export function campaignView(core: CoreState, personId: string) {
  if (!core.modules.has(CAMPAIGNS)) return { campaigns: [], venues: [] };
  const api = coreAPI(core);
  const filings = (
    filingsOfPerson(api, personId) as unknown as FilingRow[]
  ).filter((row) => raceLive(api, row));
  return {
    venues: scenePlaces.speechPlaces,
    campaigns: filings.map((filing) => {
      const campaign = campaignFor(api, filing.id);
      const polls = api
        .moduleState(CAMPAIGNS)
        .table("polls")
        .query("byContest", [filing.contestId]) as unknown as {
        date: string;
        contacted: number;
        answers: Record<string, number>;
      }[];
      // Everyone on the contest, by the name their record gives: a party's nominee from elsewhere
      // is kept as an identity, not as a full person.
      const causes = contestStanding(api, filing.contestId, personId).map(
        (who) => {
          const known = candidateIdentity(api, who.candidateId);
          if (!known)
            throw new Error(`No one is on file as ${who.candidateId}.`);
          return {
            ...who,
            name: fullName(known),
            firstName: known.givenName,
            hasCard: known.kind !== "drawn",
          };
        },
      );
      // The race by its own record: the office and the day it is decided.
      const contest = contestOf(api, filing.contestId) as unknown as
        ContestRow | undefined;
      return {
        filing,
        // The other candidates on the contest's filings, by name: what the
        // standing's opponents sentence names.
        opponents: causes.filter((who) => !who.you).map((who) => who.name),
        contest: contest
          ? {
              title: raceTitle(contest.title, contest.district),
              electionDate: contest.electionDate,
            }
          : null,
        // The questions this seat takes up, and what each rival's filing says on them: Where I stand.
        ...(contest
          ? standsView(core, personId, filing, contest, causes)
          : { stands: [], rivals: [], you: null }),
        campaign: {
          ...campaign,
          volunteers: volunteersApart(campaign).length,
          doors: campaign.doorsKnockedCount ?? 0,
          // The people and groups who said yes, from the endorsement records.
          endorsements: endorsementsOf(api, filing.id).filter(
            (row) => row.answer === "yes",
          ).length,
        },
        // The people on the campaign's own record: who runs it and helps, by name, so the board reads the one source.
        team: {
          staff: campaign.staffIds.map((id) => ({
            id,
            name: personName(core, id),
          })),
          volunteers: volunteersApart(campaign).map((id) => ({
            id,
            name: personName(core, id),
          })),
        },
        polls: polls.slice(-3),
        calls: (campaign.callHistory ?? []).map((c, i) => ({
          ...c,
          name: personName(core, c.personId),
          dialogue: readCall(core, campaign, i),
        })),
        // Each day's acts and what they did, read from the campaign's cause rows.
        log: campaignLog(api, filing.id),
        petition: petitionView(api, filing.id),
        // What the contest turns on: each candidate's acts and how the people they reached came to feel.
        causes,
        // The sample a poll asks, so the screen's Poll act and its price agree.
        pollSample: POLL_SAMPLE,
        pollPrice: pollPrice(core, filing),
        // Where the race stands, in the English engine's words, from the contest's records.
        standing: raceStanding(
          core,
          filing,
          polls.at(-1),
          causes,
          contest ? raceSaid(api, contest) : undefined,
          votersWhoHeardOf(api, personId),
        ),
        // Where the player can go out and meet people today: a street of doors, the phone bank.
        outings: campaignDayChoices(api, filing.id).flatMap((choice) => {
          const outing = OUTINGS[choice.kind];
          if (!outing) return [];
          // An interview is asked of an outlet: the one that invited the candidate, else the first with room.
          const outletId =
            choice.kind === "interview"
              ? (interviewsFor(api, filing.personId).find(
                  (i) => i.id === choice.facts.invitedInterviewIds[0],
                )?.outletId ??
                townFirst(
                  api,
                  choice.facts.outlets.map((o) => o.outletId),
                ))
              : undefined;
          const why = choice.available ? undefined : whyNotToday(choice);
          return [
            {
              outing,
              hours: choice.hours,
              available: choice.available,
              ...(choice.kind === "raise-money"
                ? { minutes: Math.round(oneCallHours() * 60), ask: donorAsk() }
                : {}),
              ...(outletId ? { outletId } : {}),
              // The hall an event or a forum rents, priced before it is booked
              // (P49, P73a): the price the day's choice already holds.
              ...(choice.kind === "event" || choice.kind === "forum"
                ? { hallMinor: choice.facts.venuePriceMinor }
                : {}),
              ...(why ? { why } : {}),
            },
          ];
        }),
        // A governor's race that carries the office the law elects on its ticket: who runs with them.
        runningMate: ticketView(api, core, filing.id),
        // Debates the outlet has invited the candidates to, waiting for their
        // answer; one the player accepted waits for its sitting.
        debates: debatesIn(api, filing.contestId)
          .filter((row) => row.status === "invited")
          .map((row) => ({
            id: row.id,
            date: row.date,
            outletId: row.outletId,
            questions: row.questions,
            accepted: core.durableLog.has(`${DEBATE_ACCEPTED_EVENT}:${row.id}`),
          })),
      };
    }),
  };
}

/**
 * "Choose for me" on one of the player's own filings: no scene; the strongest
 * of the people offered who would say yes is named. The campaigns as they
 * stand after.
 */
export function runningMatePicked(
  core: CoreState,
  personId: string,
  filingId: string,
) {
  const api = coreAPI(core);
  const filing = filingOf(api, filingId) as unknown as FilingRow | undefined;
  if (filing?.personId !== personId)
    throw new Error("That isn't one of your races.");
  chooseRunningMateForMe(api, filingId);
  return campaignView(core, personId);
}

/**
 * The player asks one of the people offered to run as their running mate: the
 * ask is kept and plays as a scene; only the scene's ending names anyone.
 */
export function runningMateAsked(
  core: CoreState,
  personId: string,
  filingId: string,
  askedId: string,
) {
  const api = coreAPI(core);
  const filing = filingOf(api, filingId) as unknown as FilingRow | undefined;
  if (filing?.personId !== personId)
    throw new Error("That isn't one of your races.");
  const row = askToServe(api, { seat: "ticket", filingId, personId: askedId });
  return { hours: serveAskHours(), eventId: row.eventId };
}

/**
 * An occupation group's plural name ("Editors", "Registered Nurses"), as the
 * occupation lists name a group of people, not what one person does.
 */
function groupName(title: string): boolean {
  return /[^su]s$/i.test(title.trim().split(/\s+/).at(-1) ?? "");
}

/**
 * A governor candidate's ticket as the campaign board shows it: the office on
 * it, the running mate by name once named, else the people of their party to
 * choose from (each with the seat they hold now), and when the ticket forms
 * where it is not yet the candidate's to name. Null for a race with no ticket.
 */
function ticketView(api: CoreAPI, core: CoreState, filingId: string) {
  const ticket = offeredRunningMates(api, filingId);
  if (!ticket) return null;
  const nameOf = (id: string) => {
    const person = core.people.get(id as PersonId);
    return person ? `${person.givenName} ${person.familyName}` : null;
  };
  const contest = contestOf(
    api,
    ticket.ticketContestId,
  ) as unknown as ContestRow;
  const mateName = ticket.mateId ? nameOf(ticket.mateId) : null;
  // Who turned the player down, and who may be asked now (owner, Nov 14: a
  // no stands for now; ask again later).
  const asks = new Map(ticketAsks(api, filingId).map((a) => [a.personId, a]));
  return {
    office: ticket.office,
    // The office as a sentence says it ("lieutenant governor").
    officeSaid: officeInSentence(ticket.office),
    mate: ticket.mateId ? { id: ticket.mateId, name: mateName } : null,
    // Where the state's law has the office win a primary of its own, its
    // party's nominee joins the ticket; otherwise the candidate names one.
    joinsAfterPrimary: ticketStageOf(api, contest) === "separate-primary",
    // Each person as their record has them: the seat they hold or their
    // work (`personWorkOf`, the one reader the card uses; else the work a
    // newcomer was filled in with), and their home town. The race's own
    // state or territory goes unsaid; a home outside it is named.
    choices: ticket.choices.map((c) => {
      const words = controls.runningMate;
      const realmKey = String(
        (
          officeById(api, contest.officeId) as unknown as
            { jurisdiction?: string } | undefined
        )?.jurisdiction ?? "",
      );
      const realm =
        corePlaceStateIdentities().find((s) => s.jurisdictionKey === realmKey)
          ?.name ?? null;
      const person = core.people.get(c.id as PersonId);
      const work = personWorkOf(core, c.id);
      const kept = workHeld(core, c.id);
      const filledWork = kept && kept.jobId === null ? kept.title : undefined;
      // A seat their record names that they no longer hold: held before.
      const seatOffice = c.seatId
        ? (officeById(
            api,
            (
              seatById(api, c.seatId) as unknown as
                { officeId: string } | undefined
            )?.officeId ?? "",
          ) as unknown as { title: string } | undefined)
        : undefined;
      // A job is said only as one person's work: a commuter's job names no
      // work of their own, and an occupation group's plural name ("Editors")
      // is not one person's; either leaves the row at name and town.
      const commuter = work.job
        ? isOutsideMarket(
            core.organizations.get(work.job.organizationId as never) ?? {},
          )
        : false;
      const ownWork = (title: string | undefined) =>
        title && !groupName(title) ? officeInSentence(title) : null;
      const said = work.offices[0]
        ? officeInSentence(work.offices[0].title)
        : work.job
          ? commuter
            ? null
            : ownWork(work.job.title)
          : filledWork
            ? ownWork(filledWork)
            : seatOffice
              ? words.former.replace(
                  "{office}",
                  officeInSentence(seatOffice.title),
                )
              : c.roles[0]
                ? ((words.roles as Record<string, string>)[c.roles[0]]?.replace(
                    "{place}",
                    realm ? stateInSentence(realm) : "",
                  ) ?? null)
                : null;
      const town = person?.placeId
        ? corePlaceByJurisdictionId(person.placeId as never)
        : null;
      const homeState = town
        ? town.stateJurisdictionKey
        : corePlaceStateIdentities().find(
            (s) => s.jurisdictionKey === person?.placeId,
          )?.jurisdictionKey;
      const homeStateName = homeState
        ? (corePlaceStateIdentities().find(
            (s) => s.jurisdictionKey === homeState,
          )?.name ?? null)
        : null;
      const townName = town
        ? (town.formalName ?? town.displayName.split(",")[0]!)
        : null;
      const away = homeState && homeState !== realmKey ? homeStateName : null;
      return {
        id: c.id,
        name: c.name,
        work: said,
        place: townName ? (away ? `${townName}, ${away}` : townName) : away,
        declined: !!asks.get(c.id)?.declined,
        mayAsk: asks.get(c.id)?.mayAsk ?? true,
      };
    }),
  };
}

/** What the standing says about the race itself, each from the contest's own records. */
export interface RaceSaid {
  /** The seat as people say it ("a seat on the Mutual Village Council", "mayor"). */
  readonly office: string;
  /**
   * The next day voters decide it, by which vote it is: the primary while it
   * is ahead (`primary`), else the general (`general`). One of the two is set.
   */
  readonly when: { readonly primary: string } | { readonly general: string };
  /** The day filing closes, while it is still ahead. */
  readonly closes?: string;
  /** The records these facts come from: the contest and its office. */
  readonly recordIds: readonly string[];
}

/**
 * The race as the standing says it: the seat through the one seat reader
 * (`seatSaid`), the next vote and the filing deadline as dates people say,
 * all read from the contest and office records.
 */
export function raceSaid(api: CoreAPI, contest: ContestRow): RaceSaid {
  const office = officeById(api, contest.officeId) as unknown as
    { seats?: number; bodyName?: string | null } | undefined;
  const today = api.state.date;
  const primaryAhead = !!contest.primaryDate && contest.primaryDate >= today;
  const deadline = filingDeadlineFor(api, contest);
  return {
    office: seatSaid({
      title: contest.title,
      seats: office?.seats ?? 1,
      bodyName: (office?.seats ?? 1) > 1 ? (office?.bodyName ?? null) : null,
      district: contest.district,
      level: contest.level,
    }),
    when: primaryAhead
      ? { primary: dateSaid(contest.primaryDate!, today) }
      : { general: dateSaid(contest.electionDate, today) },
    ...(deadline >= today ? { closes: dateSaid(deadline, today) } : {}),
    recordIds: [contest.id, contest.officeId],
  };
}

/**
 * A candidate already named in full on this screen, said again: by first
 * name, unless another candidate shares it.
 */
function saidAgain(
  name: string,
  all: readonly { readonly name: string }[],
): string {
  const first = name.split(" ")[0] ?? name;
  return all.filter((who) => who.name.split(" ")[0] === first).length > 1
    ? name
    : first;
}

/**
 * The volunteers who are not on the staff: the one read behind the board's
 * count, the team list beside it and the shift's count, so the three agree.
 */
function volunteersApart(campaign: {
  volunteerIds: readonly string[];
  staffIds: readonly string[];
}): string[] {
  return campaign.volunteerIds.filter((id) => !campaign.staffIds.includes(id));
}

/**
 * Where the race stands, as sentences from the English engine's
 * campaign-standing bank: the voters the player reached and how many moved,
 * the opponents on the contest's filings and how many voters each reached,
 * the last poll's answers, and what a poll would cost (the Poll action's
 * sample at the campaign engine's price per interview).
 */
export function raceStanding(
  core: CoreState,
  filing: FilingRow,
  lastPoll:
    | { date: string; contacted: number; answers: Record<string, number> }
    | undefined,
  causes: readonly CandidateStanding[],
  race?: RaceSaid,
  // How many voters other than the candidate have heard of them (votersWhoHeardOf).
  heardOf = 0,
): string[] {
  const mine = causes.find((who) => who.you);
  const others = causes.filter((who) => !who.you);
  const id = filing.id;
  const line = (
    move: string,
    recordId: string,
    slots: Readonly<Record<string, string | number>>,
  ) => standingLine(core.seed, filing.personId, move, recordId, slots);
  return [
    ...(mine && mine.reached > 0
      ? [
          line(
            mine.reached > 1
              ? "reached"
              : mine.warmer + mine.cooler > 0
                ? "reached-one"
                : "reached-one-unmoved",
            id,
            {
              reached: mine.reached,
              ...race?.when,
            },
          ),
        ]
      : // "No one has heard from you" only while the voting record says so:
        // a player people in town know is not said to be unknown.
        heardOf > 0
        ? []
        : [line("reached-none", id, { ...race?.when })]),
    // One voter reached who did not move is said in the reached line itself.
    ...(mine && (mine.reached > 1 || mine.warmer + mine.cooler > 0)
      ? [
          line(
            mine.warmer > 0 && mine.cooler > 0
              ? "moved-both"
              : mine.warmer > 0
                ? // Everyone reached moved the same way: said once, without the figure twice.
                  mine.warmer >= mine.reached
                  ? "moved-all-warmer"
                  : "moved-warmer"
                : mine.cooler > 0
                  ? mine.cooler >= mine.reached
                    ? "moved-all-cooler"
                    : "moved-cooler"
                  : "moved-none",
            id,
            {
              // A side no one moved to is not a fact: the lines that need it say so.
              ...(mine.warmer > 0 ? { warmer: mine.warmer } : {}),
              ...(mine.cooler > 0 ? { cooler: mine.cooler } : {}),
              reached: mine.reached,
            },
          ),
        ]
      : []),
    others.length
      ? line(others.length === 1 ? "opponent-one" : "opponents", id, {
          opponents: nameList(others.map((who) => who.name)),
        })
      : line(
          race?.closes ? "opponents-none" : "opponents-none-closed",
          id,
          race
            ? {
                office: race.office,
                ...(race.closes ? { closes: race.closes } : {}),
              }
            : {},
        ),
    ...others
      .filter((who) => who.reached > 0)
      .map((who) =>
        line(
          who.reached === 1 ? "opponent-reached-one" : "opponent-reached",
          `${id}|${who.candidateId}`,
          // Named in full in the line before, then by first name (said-as).
          { name: saidAgain(who.name, others), reached: who.reached },
        ),
      ),
    ...(lastPoll
      ? [
          line(
            lastPoll.contacted === 1 ? "poll-result-one" : "poll-result",
            id,
            {
              date: spokenDate(lastPoll.date),
              contacted: lastPoll.contacted,
              // The candidates' answers, by name; the bank has no words for
              // the undecided yet, so they are left out of the tally.
              tally: Object.entries(lastPoll.answers)
                .flatMap(([who, n]) => {
                  const name = causes.find((c) => c.candidateId === who)?.name;
                  return name ? [[name, n] as const] : [];
                })
                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                .map(([name, n]) => `${name} ${n}`)
                .join(", "),
            },
          ),
        ]
      : []),
  ];
}

/**
 * What a poll costs, said on the Poll act where it is bought (playtest
 * sitting C13: the price read as the race's summary when it closed the
 * standing lines). The sample is the one the Poll act asks.
 */
export function pollPrice(core: CoreState, filing: FilingRow): string {
  return standingLine(core.seed, filing.personId, "poll-cost", filing.id, {
    sample: POLL_SAMPLE,
    cost: dollarsOf(
      POLL_SAMPLE * campaignParameter("pollCostPerInterviewMinor"),
    ),
  });
}

const summary = (causes: readonly CauseRow[]) => ({
  reached: causes.length,
  causes: causes.slice(0, 20),
});

/** The player sets or takes off one stand on their platform (Where I stand): 1 for, -1 against, 0 none. */
export function setPlatform(
  core: CoreState,
  personId: string,
  input: { filingId: string; question: string; position: number },
) {
  const api = coreAPI(core);
  if (campaignFor(api, input.filingId).candidateId !== personId)
    throw new Error("That is not your campaign.");
  if (![-1, 0, 1].includes(input.position))
    throw new Error("A stand is for, against or none.");
  return setPlatformStand(
    api,
    input.filingId,
    input.question,
    input.position as -1 | 0 | 1,
  );
}

/** One campaign act, done by the player, answered by each person reached. */
export function campaignAct(
  core: CoreState,
  personId: string,
  input: {
    filingId: string;
    kind: string;
    amountMinor?: number;
    sampleSize?: number;
  },
) {
  const api = coreAPI(core);
  const campaign = campaignFor(api, input.filingId);
  if (campaign.candidateId !== personId)
    throw new Error("That is not your campaign.");
  // Asking someone is dealing with them: a person the candidate knows who is
  // in the counts is filled in now (two-level rule), and an id no record
  // holds any longer is not asked.
  // The people the campaign can ask are the ones it can reach (`reachablePeople`):
  // never a reporter or a rival in the race, and nobody once the race is decided.
  const asked = () => {
    const reachable = new Set(reachablePeople(api, campaign));
    return [...(core.people.get(personId)?.knownIds ?? [])]
      .sort()
      .filter(
        (id) => reachable.has(id) && personOrFillIn(core, id) !== undefined,
      );
  };
  switch (input.kind) {
    case "volunteer": {
      const answers = asked().map((id) => {
        const yes = askToVolunteer(api, input.filingId, id);
        const row = core.people.get(id);
        const name = row ? `${row.givenName} ${row.familyName}` : "";
        return {
          personId: id,
          yes,
          name,
          // What each said, in their own words: worded by their traits and
          // their tie to the player (Lane 3, agreements/3-4.md); the name is
          // the speaker's, shown beside the line.
          line:
            campaignAnswer(core, {
              speakerId: id as PersonId,
              playerId: personId as PersonId,
              ask: "volunteer",
              yes,
              momentKey: `${input.filingId}|${id}`,
            })?.text ?? "",
          // Who said yes, in the Campaign bank's own words (empty until a piece is written).
          said: yes
            ? standingLine(
                core.seed,
                personId,
                "volunteer-yes",
                `${input.filingId}|${id}`,
                { name },
              )
            : "",
        };
      });
      // The count shown is the campaign record's, the one the header reads.
      return {
        answers,
        volunteers: volunteersApart(campaignFor(api, input.filingId)).length,
        // The shift is at the campaign office, the player at it.
        scene: askScene(core, personId, OUTING_PLACES.volunteer!),
      };
    }
    case "contribute":
      // The player's own money, the amount they chose.
      return {
        answers: [
          {
            personId,
            givenMinor: contributeOwnMoney(
              api,
              input.filingId,
              input.amountMinor ?? 0,
            ),
          },
        ],
      };
    case "endorsement":
      return {
        answers: asked().map((id) => {
          const yes = askForEndorsement(api, input.filingId, id);
          const row = core.people.get(id);
          const name = row ? `${row.givenName} ${row.familyName}` : "";
          return {
            personId: id,
            yes,
            name,
            // What each said, in their own words (as the volunteer ask).
            line:
              campaignAnswer(core, {
                speakerId: id as PersonId,
                playerId: personId as PersonId,
                ask: "endorse",
                yes,
                momentKey: `${input.filingId}|${id}`,
              })?.text ?? "",
            // Who endorsed, in the Campaign bank's own words (empty until a piece is written).
            said: yes
              ? standingLine(
                  core.seed,
                  personId,
                  "endorse-yes",
                  `${input.filingId}|${id}`,
                  { name },
                )
              : "",
          };
        }),
        // The count shown is the campaign record's, as the volunteers' is.
        endorsements: endorsementsOf(api, input.filingId).filter(
          (row) => row.answer === "yes",
        ).length,
        scene: askScene(core, personId, OUTING_PLACES.endorsement!),
      };
    case "ad": {
      // The ad is bought at the outlet; the player stands at the buy.
      const before = campaign.spentMinor;
      const rows = summary(
        runAd(api, {
          filingId: input.filingId,
          amountMinor: input.amountMinor ?? 0,
        }),
      );
      const after = campaignFor(api, input.filingId);
      const spentMinor = after.spentMinor - before;
      const cashMinor = freeMinor(after);
      // When nothing was bought, the line says why from the campaign's own
      // books: nothing raised since filing, all of it spent, or money left.
      const filedOn = (
        filingOf(api, input.filingId) as { filedOn?: string } | undefined
      )?.filedOn;
      return {
        ...rows,
        spentMinor,
        line: standingLine(
          core.seed,
          personId,
          spentMinor > 0
            ? "ad-bought"
            : after.raisedMinor <= 0
              ? "ad-none-unraised"
              : cashMinor <= 0
                ? "ad-none-spent"
                : "ad-none-unsold",
          `${input.filingId}|ad|${before}`,
          {
            cost: dollarsOf(spentMinor),
            reached: rows.reached,
            raised: dollarsOf(after.raisedMinor),
            cash: dollarsOf(Math.max(cashMinor, 0)),
            ...(filedOn ? { filed: dateSaid(filedOn, core.date) } : {}),
          },
        ),
        scene: askScene(core, personId, OUTING_PLACES.ad!),
      };
    }
    case "mail": {
      // Mailers to the town's next households, as many as the amount the
      // player chose buys (never past what the campaign holds).
      const before = campaign.spentMinor;
      const read = sendMail(api, input.filingId, input.amountMinor ?? 0);
      return {
        ...summary(read),
        spentMinor: campaignFor(api, input.filingId).spentMinor - before,
      };
    }
    case "circulators": {
      // Paid circulators for the race's voters outside the town: the amount
      // the player chose is set aside from what the campaign holds and paid
      // as the signatures come in, until the petition is due.
      const setAsideMinor = hireCirculators(
        api,
        input.filingId,
        input.amountMinor ?? 0,
      );
      const after = campaignFor(api, input.filingId);
      const petition = petitionView(api, input.filingId);
      // What the money bought, from the campaign and petition records: the
      // amount set aside and the signatures held, or why nothing was.
      return {
        setAsideMinor,
        line:
          setAsideMinor > 0 && petition
            ? controls.campaignGatherers.hired
                .replace("{cost}", dollarsOf(setAsideMinor))
                .replace("{due}", dateSaid(petition.due, core.date))
            : after.raisedMinor > 0
              ? controls.campaignGatherers.noMoney.replace(
                  "{raised}",
                  dollarsOf(after.raisedMinor),
                )
              : controls.campaignGatherers.noMoneyYet,
      };
    }
    case "poll":
      return commissionPoll(api, {
        filingId: input.filingId,
        sampleSize: input.sampleSize ?? POLL_SAMPLE,
      });
    default:
      throw new Error("Unknown campaign act.");
  }
}

/**
 * Where each campaign act happens before anyone is met: the
 * street of doors, the hall, the outlet's newsroom, the campaign office. One
 * list, read by the act's scene (owner, Oct 20: "campaign acts are scenes you
 * go to"), and each act shows a place of its own. The acts' places are
 * `outingPlaces` in scene-places.json: the first painted name of each act's
 * list, a wanted picture first and its stand-in after. An act with no place
 * of its own is not listed: a house party is the host's living room, and the
 * player's own money is given from home.
 */
const OUTING_LISTS = Object.fromEntries(
  Object.entries(scenePlaces.outingPlaces).filter(([act]) => act !== "about"),
) as Record<string, readonly string[]>;
const OUTING_PLACES: Readonly<Record<string, string>> = {
  doors: scenePlaces.doorKnockingPlaces.house,
  forum: scenePlaces.sceneSettings.venue[0]!,
  ...Object.fromEntries(
    Object.entries(OUTING_LISTS).map(([act, names]) => [
      act,
      names.find((name) => hasBackdrop(name)) ?? names[names.length - 1]!,
    ]),
  ),
};

/** A place where the player asks people for something (the campaign office, the phone bank), the player at it; each person asked is heard by name. */
function askScene(core: CoreState, personId: string, place: string) {
  const backdrop = backdropFor(core, place, 18 * 60);
  const row = core.people.get(personId);
  return {
    place,
    backdrop,
    ...peopleHere(core, backdrop.file, [
      {
        id: personId,
        name: row ? `${row.givenName} ${row.familyName}` : "",
        reason: "you" as const,
      },
    ]),
  };
}

/** The speech where it was given: the candidate up front, the people it reached around them. */
function speechScene(
  core: CoreState,
  personId: string,
  place: string,
  causes: readonly CauseRow[],
) {
  const ids = [personId, ...new Set(causes.map((row) => row.voterId))].filter(
    (id) => core.people.get(id)?.alive,
  );
  const backdrop =
    ["courthouse-square", "rally-courthouse-square"].includes(place) &&
    townArt(core).midwest
      ? drawing("Square-Lawn")
      : backdropFor(core, place, 18 * 60);
  return {
    place,
    backdrop,
    ...peopleHere(
      core,
      backdrop.file,
      ids.map((id) => {
        const row = core.people.get(id)!;
        return {
          id,
          name: `${row.givenName} ${row.familyName}`,
          reason: id === personId ? ("you" as const) : ("reached" as const),
        };
      }),
    ),
  };
}

/** The people an outing reached: who answered the doors, who was asked for money, who was in the room (the host first). */
function outingPeople(
  core: CoreState,
  kind: CampaignDayKind,
  result: {
    causeIds: readonly string[];
    giftIds: readonly string[];
    donorMeeting: { hostId: string; guestIds: readonly string[] } | null;
  },
): string[] {
  // A donor meeting's room: the host, then the guests who came.
  if (kind === "donor-meeting" && result.donorMeeting)
    return [result.donorMeeting.hostId, ...result.donorMeeting.guestIds].filter(
      (id) => core.people.get(id)?.alive,
    );
  const api = coreAPI(core);
  const ids =
    kind === "canvass"
      ? result.causeIds.map(
          (id) =>
            (
              api.moduleState(CAMPAIGNS).table("causes").get(id) as unknown as
                CauseRow | undefined
            )?.voterId ?? "",
        )
      : kind === "raise-money"
        ? result.giftIds.map((id) => id.split("|")[1] ?? "")
        : kind === "event" || kind === "forum"
          ? result.causeIds.map(
              (id) =>
                (
                  api
                    .moduleState(CAMPAIGNS)
                    .table("causes")
                    .get(id) as unknown as CauseRow | undefined
                )?.voterId ?? "",
            )
          : [];
  return [...new Set(ids)].filter((id) => core.people.get(id)?.alive);
}

/** A campaign day out: what it was, whom it met and the day. */
export interface CampaignOuting {
  readonly kind: CampaignDayKind;
  readonly met: readonly string[];
  readonly date: string;
}

/**
 * Doors and calls where they happen: the street the first household that answered
 * lives on (by its kind of dwelling) or the phone bank, the candidate up front;
 * a donor meeting in the host's (the first person met's) living room, in the evening.
 */
export function outingScene(
  core: CoreState,
  personId: string,
  { kind, met }: Omit<CampaignOuting, "date">,
  /** Those of them with something to say to the player, who come first. */
  speaking: ReadonlySet<string>,
) {
  const first = core.people.get(met[0] ?? "")?.householdId ?? "";
  const dwelling = (first && dwellingKind(coreAPI(core), first)) || "house";
  const party = kind === "donor-meeting" && !!met[0];
  // A house party is an evening in the living room (homeRoomByHour).
  const minute = party ? 20 * 60 : 16 * 60;
  const place = party
    ? homeOf(core, met[0]!, minute)
    : kind === "canvass"
      ? doorPlaceFor(dwelling)
      : OUTING_PLACES[OUTINGS[kind] ?? "calls"]!;
  const ids = [personId, ...met].filter((id) => core.people.get(id)?.alive);
  const town = townArt(core);
  const knocking =
    kind === "canvass" &&
    first &&
    met[0] !== personId &&
    core.people.get(met[0]!)?.alive;
  const backdrop =
    kind === "raise-money" && place === "phone-bank-room"
      ? drawing("Volunteer-Calls")
      : kind === "forum" && place === "community-room"
        ? drawing("Rented-Forum")
        : knocking && dwelling === "farmhouse" && town.small
          ? drawing("Farm-Approach")
          : knocking &&
              dwelling === "rowhouse" &&
              ["MD", "PA", "DE", "NJ", "DC"].includes(town.state)
            ? drawing("Row-Stoop")
            : kind === "canvass" &&
                first &&
                dwelling === "apartment" &&
                met[0] !== personId &&
                core.people.get(met[0]!)?.alive
              ? drawing("Walkup-Landing")
              : backdropFor(core, place, minute, party ? met[0] : undefined);
  return {
    place,
    backdrop,
    ...peopleHere(
      core,
      backdrop.file,
      ids.map((id) => {
        const row = core.people.get(id)!;
        return {
          id,
          name: `${row.givenName} ${row.familyName}`,
          reason:
            id === personId
              ? ("you" as const)
              : speaking.has(id)
                ? ("moment" as const)
                : ("reached" as const),
        };
      }),
    ),
  };
}

/** The player answers a debate they were invited to, one position (or none) for each question it asks. */
export function debateAnswer(
  core: CoreState,
  personId: string,
  debateId: string,
  answers: readonly InterviewAnswer[],
): DebateRow {
  const api = coreAPI(core);
  const waiting = campaignView(core, personId).campaigns.some((c) =>
    c.debates.some((d) => d.id === debateId),
  );
  if (!waiting) throw new Error("No debate is waiting for your answers.");
  return answerDebate(api, debateId, answers);
}

/**
 * The player accepts a debate's invitation from the Campaign tab (the
 * invitation scene was cut, Nov 17): the sitting goes on the record with the
 * moderator who asked (`acceptDebate`), and the director stages it from that
 * record. Saying no is the answer with nothing said (`debateAnswer`).
 */
export function debateAccept(
  core: CoreState,
  personId: string,
  debateId: string,
): { readonly accepted: boolean } {
  // The campaign the invitation waits on; its filing is the choice's record.
  const waiting = campaignView(core, personId).campaigns.find((c) =>
    c.debates.some((d) => d.id === debateId && !d.accepted),
  );
  if (!waiting) throw new Error("No debate is waiting for your answer.");
  acceptDebate(coreAPI(core), debateId, personId, waiting.filing.id);
  return {
    accepted: core.durableLog.has(`${DEBATE_ACCEPTED_EVENT}:${debateId}`),
  };
}

/** The hours one of the campaign day's choices takes where the player can take it today, or undefined. */
export function campaignDayHours(
  core: CoreState,
  personId: string,
  filingId: string,
  kind: string,
): number | undefined {
  const api = coreAPI(core);
  if (campaignFor(api, filingId).candidateId !== personId) return undefined;
  const choice = campaignDayOpen(api, filingId).find((c) => c.kind === kind);
  return choice?.available ? choice.hours : undefined;
}

/** The player takes one of the campaign day's choices; the engine runs it and every dollar goes through its journal. */
export const oneCallHours = () =>
  1 / campaignParameter("playerAsksPerCallHour");
export function campaignDay(
  core: CoreState,
  personId: string,
  input: {
    filingId: string;
    kind: string;
    outletId?: string;
    oneCall?: boolean;
    minute?: number;
  },
) {
  const api = coreAPI(core);
  if (campaignFor(api, input.filingId).candidateId !== personId)
    throw new Error("That is not your campaign.");
  const kinds: readonly CampaignDayKind[] = [
    "canvass",
    "event",
    "forum",
    "interview",
    "raise-money",
    "donor-meeting",
    "rest",
  ];
  const kind = kinds.find((k) => k === input.kind);
  if (!kind) throw new Error("Unknown campaign day choice.");
  // While the petition circulates, a doors outing is how signatures come in
  // (owner, Nov 14): the names the doors added today, from the petition's own
  // signer rows, some days none and some days many.
  const doorSigners = () =>
    petitionSigners(api, input.filingId).filter((s) => s.via === "door").length;
  const canvassing =
    kind === "canvass" && petitionCirculating(api, input.filingId);
  const signedBefore = canvassing ? doorSigners() : 0;
  // Doors that opened stay a count for counted residents (two-level
  // population), so the doors answered are the people met plus that count's
  // growth. A door asks for a signature while the petition needs more and
  // for the vote after (`petitionAsksAtDoors`), the crossing outing both.
  const countedBefore = campaignFor(api, input.filingId).countedReached ?? 0;
  const askedBefore = campaignFor(api, input.filingId).doorSignAsks ?? 0;
  const result = takeCampaignDayChoice(api, input.filingId, kind, {
    ...(kind === "raise-money" && input.oneCall
      ? { hours: oneCallHours(), callMinute: input.minute }
      : {}),
    ...(input.outletId ? { outletId: input.outletId } : {}),
  });
  const opened = canvassing
    ? result.causeIds.length +
      (campaignFor(api, input.filingId).countedReached ?? 0) -
      countedBefore
    : 0;
  const signAsks = canvassing
    ? (campaignFor(api, input.filingId).doorSignAsks ?? 0) - askedBefore
    : 0;
  /** Signatures the doors brought in; null when no door of this outing asked for one. */
  const signed = signAsks > 0 ? doorSigners() - signedBefore : null;
  /** Doors that opened (everyone asked, for a signature or the vote); null off a petition. */
  const answered = canvassing ? opened : null;
  /** Doors that opened and were asked for the vote instead of a signature. */
  const votesAsked = canvassing ? opened - signAsks : null;
  const met = outingPeople(core, kind, result);
  // Each person asked for money: their name, what they gave or why not, in words.
  const calls = result.answers.map((answer) => {
    const person = core.people.get(answer.personId);
    const name = person ? `${person.givenName} ${person.familyName}` : "";
    const recordId = `${input.filingId}|${answer.personId}`;
    return {
      personId: answer.personId,
      name,
      givenMinor: answer.givenMinor,
      why: answer.why,
      line: standingLine(
        core.seed,
        personId,
        answer.why === "gave" ? "gave" : answer.why,
        recordId,
        { name, amount: dollarsOf(answer.givenMinor) },
      ),
    };
  });
  const gave = calls.filter((c) => c.givenMinor > 0).length;
  const callsLine =
    (kind !== "raise-money" && kind !== "donor-meeting") || calls.length === 0
      ? ""
      : gave > 0
        ? standingLine(core.seed, personId, "total", input.filingId, {
            amount: dollarsOf(result.raisedMinor),
            gave,
            asked: calls.length,
          })
        : standingLine(core.seed, personId, "none-gave", input.filingId, {
            asked: calls.length,
          });
  return {
    calls,
    callsLine,
    /** The people the outing met, whom its scene shows (`goOutWith`). */
    met,
    households: [
      ...new Set(met.map((id) => core.people.get(id)?.householdId ?? "")),
    ].filter(Boolean),
    kind: result.kind,
    hours: result.hours,
    doorsKnocked: result.doorsKnocked,
    reached: result.causeIds.length,
    /** Signatures the doors brought in, while the petition circulates; null otherwise. */
    signed,
    /** Doors that opened on a petition outing (everyone asked to sign); null otherwise. */
    answered,
    votesAsked,
    raisedMinor: result.raisedMinor,
    gifts: result.giftIds.length,
    // A forum's town hall: the meetings engine's row, who came and what they asked.
    townHallId: result.townHall?.id ?? null,
    interview: result.interview
      ? {
          id: result.interview.id,
          outletId: result.interview.outletId,
          status: result.interview.status,
          reason: result.interview.reason ?? null,
        }
      : null,
  };
}

/**
 * The player gives a speech on one stand they have set ("Where I stand"),
 * through the campaign engine like any speech: the people who come hear it,
 * and the speech engine moves their views and lets them retell it.
 */
export function speechGive(
  core: CoreState,
  personId: string,
  input: { filingId: string; question: string; venue: string },
) {
  const api = coreAPI(core);
  const campaign = campaignFor(api, input.filingId);
  if (campaign.candidateId !== personId)
    throw new Error("That is not your campaign.");
  const stand = campaign.platform.find(
    (row) => row.question === input.question,
  );
  if (!stand) throw new Error("You have taken no stand on that.");
  if (!scenePlaces.speechPlaces.includes(input.venue))
    throw new Error(`No speech is given at ${input.venue}.`);
  const causes = giveSpeech(api, {
    filingId: input.filingId,
    venue: input.venue,
    statements: [stand],
  });
  return {
    ...summary(causes),
    scene: speechScene(core, personId, input.venue, causes),
  };
}

/**
 * The player's own record in office, as voters read it (`recordAppeal`): the
 * roll-call votes they cast, the bills they sponsored with how each stands,
 * and each promise they made with whether their votes since kept it. A view of
 * the record and legislature tables; it keeps nothing of its own.
 */
export function playerRecord(core: CoreState, personId: string) {
  const api = coreAPI(core);
  // A vote's bill by its id, where the legislature still holds it.
  const hasBills = core.modules.has(LEGISLATURE_MODULE_ID);
  const numberOf = (id: string) =>
    (hasBills
      ? (billById(api, id) as unknown as { number?: string } | undefined)
      : undefined
    )?.number;
  // A vote with no outcome on record is left out, never shown half-filled.
  const votes = votesCast(core, personId)
    .filter((vote) => vote.passed !== null)
    .map((vote) => ({
      id: vote.id,
      date: vote.date,
      // A vote on a bill the legislature still holds shows its number; an old
      // measure with no bill number shows its title and date only.
      number: numberOf(vote.measureId) ?? null,
      question: vote.stance.question,
      position: Math.sign(vote.stance.position),
      passed: vote.passed,
    }));
  // The bills they sponsored, as their history tells them.
  const sponsored = sponsoredBills(core, personId).map((bill) => ({
    id: bill.id,
    number: bill.number,
    status: bill.status,
    introduced: bill.introduced,
  }));
  const promises = promisesOf(api, personId).map((row) => ({
    id: row.promise.id,
    date: row.promise.date,
    question: row.promise.stance.question,
    position: Math.sign(row.promise.stance.position),
    status: row.status,
    voteId: row.voteId,
  }));
  return { votes, bills: sponsored, promises };
}

/**
 * Candidates' asks for money that reached the player and wait on their answer
 * (play-campaign-ask-reaches-player): who asks, for which race, what they
 * would give by their own reasons, and the cash they hold to give from.
 */
export function donationAsksView(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const asks = core.modules.has("core2-campaigns-v1")
    ? donationAsksFor(api, personId)
    : [];
  const person = core.people.get(personId);
  return {
    cashMinor: person?.liquidMinor ?? 0,
    asks: asks.map((ask) => {
      const candidate = core.people.get(ask.candidateId);
      const filing = filingOf(api, ask.campaignId) as unknown as
        FilingRow | undefined;
      const contest = filing
        ? (contestOf(api, filing.contestId) as unknown as
            ContestRow | undefined)
        : undefined;
      return {
        id: ask.id,
        candidateId: ask.candidateId,
        candidate: candidate
          ? `${candidate.givenName} ${candidate.familyName}`
          : "",
        race: contest ? raceTitle(contest.title, contest.district) : "",
        party: filing?.party ?? null,
        suggestedMinor: ask.suggestedMinor,
        askedOn: ask.askedOn,
      };
    }),
  };
}

/** The player's answer to one of their own open asks: give a sum, or decline. */
export function answerAsk(
  core: CoreState,
  personId: string,
  input: { askId: string; answer: string; amountMinor?: number },
) {
  if (input.answer !== "give" && input.answer !== "decline")
    throw new Error("Invalid answer.");
  if (!donationAsksView(core, personId).asks.some((a) => a.id === input.askId))
    throw new Error("This ask is not open for this person.");
  return {
    answered: answerDonationAsk(
      coreAPI(core),
      input.askId,
      input.answer,
      input.amountMinor,
    ),
  };
}
