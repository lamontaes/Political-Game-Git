import { pronounSetOfGender, pronounWords } from "../english/pronoun-words";
import { eveningOver, fundraiserTalk } from "./fundraiser";
import { drawing, townArt } from "./placement";
import { playerNowV1 } from "../core2/player-stops-v1";
import { coreAPI, personOrFillIn } from "../core2/state";
import {
  VOLUNTEER_JOINED_EVENT,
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
  hireCirculators,
  circulatorsCanWork,
  reachablePeople,
  parsePlatform,
  type CauseRow,
  donorMeetingToday,
} from "../core2/modules/campaigns";
import {
  campaignDayChoices,
  campaignDayOpen,
  raceLive,
  campaignLog,
  contestStanding,
  takeCampaignDayChoice,
  whyNotToday,
  type CampaignDayKind,
} from "../core2/campaign-day";
import {
  RIVAL_FILED_EVENT,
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
import {
  campaignPrices,
  comingUp,
  donorsOf,
  lastPollOf,
  withMe,
} from "./campaign-page";
import { backdropFile, backdropFor, faceOf, homeOf, peopleHere } from "./scene";
import { facePlace } from "./government";
import { questionAbout } from "../english/question-names";
import { fullName } from "../english/said-as";
import { doorPlaceFor } from "./scene-picture-steps";
import { hasBackdrop } from "./backdrop-places";
import { raceTitle } from "./race-words";
import { personName } from "./legislature";
import { isOutsideMarket, stateInSentence } from "../director/words";
import { officeById, seatById } from "../core2/modules/offices";
import { officeInSentence, personWorkOf, workHeld } from "../core2/person-work";
import {
  corePlaceByJurisdictionId,
  corePlaceStateIdentities,
} from "../core2/place-lookup";
import { filingDeadlineFor, ticketStageOf } from "../core2/modules/elections";
import { candidateIdentity } from "../core2/modules/voting";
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

/** A Week press gets just what its candidate learned during that advance.
 * No pending notice is stored in the life or reconstructed by a screen read. */
export function campaignWeek(core: CoreState, candidate: PersonId) {
  const before = new Set(core.logByPerson.get(candidate));
  return () => {
    const volunteers = new Map<string, Set<string>>();
    const rivals = new Map<string, Set<string>>();
    const known = core.knowledgeByPerson.get(candidate);
    for (const id of core.logByPerson.get(candidate) ?? []) {
      if (before.has(id)) continue;
      const row = core.durableLog.get(id),
        f = row?.facts;
      if (
        !row ||
        !f ||
        !row.personIds.includes(candidate) ||
        known?.get("event:" + id + ":experienced")?.sourceId !== id
      )
        continue;
      if (
        row.kind === VOLUNTEER_JOINED_EVENT &&
        f.candidateId === candidate &&
        f.filingId &&
        f.volunteerId
      ) {
        if (!volunteers.has(f.filingId)) volunteers.set(f.filingId, new Set());
        volunteers.get(f.filingId)!.add(f.volunteerId);
      }
      if (
        row.kind === RIVAL_FILED_EVENT &&
        f.invitedId === candidate &&
        f.contestId &&
        f.rivalId
      ) {
        if (!rivals.has(f.contestId)) rivals.set(f.contestId, new Set());
        rivals.get(f.contestId)!.add(f.rivalId);
      }
    }
    if (!volunteers.size && !rivals.size) return;
    const api = coreAPI(core);
    let fallback;
    const live = filingsOfPerson(api, candidate).filter((f) =>
      raceLive(api, f),
    );
    const invitation = live
      .flatMap((f) =>
        debatesIn(api, f.contestId)
          .filter(
            (row) =>
              row.status === "invited" &&
              debateInvitationFor(api, row.id, candidate) &&
              !core.durableLog.has(`${DEBATE_ACCEPTED_EVENT}:${row.id}`),
          )
          .map((row) => ({
            id: row.id,
            date: row.date,
            filingId: f.id,
            office: contestOf(api, f.contestId)?.title,
          })),
      )
      .sort((a, b) => a.date.localeCompare(b.date))[0];

    for (const filing of live) {
      const joined = volunteers.get(filing.id);
      const active = joined
        ? volunteersApart(campaignFor(api, filing.id)).filter((id) =>
            joined.has(id),
          )
        : [];
      const filed = [...(rivals.get(filing.contestId) ?? [])].flatMap((id) => {
        const identity = candidateIdentity(api, id);
        return identity ? [fullName(identity)] : [];
      });
      const update = {
        invitation,
        filingId: filing.id,
        joined: active.length,
        names: active
          .slice(0, 2)
          .flatMap((id) => (core.people.has(id) ? [personName(core, id)] : [])),
        rivals: filed,
        office: filed.length
          ? contestOf(api, filing.contestId)?.title
          : undefined,
      };
      if (active.length) return update;
      if (filed.length) fallback ??= update;
    }
    return fallback;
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
      const place = facePlace(core, personId);
      const faceFor = (id: string) => (place ? faceOf(core, id, place) : null);
      return {
        filing,
        // The other candidates on the contest's filings, by name.
        opponents: causes.filter((who) => !who.you).map((who) => who.name),
        contest: contest
          ? {
              title: raceTitle(contest.title, contest.district),
              // Whose office it is, so a page's head names it with its place.
              place: officeById(api, contest.officeId)?.governmentName ?? null,
              district: contest.district ?? null,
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
            face: faceFor(id),
          })),
          volunteers: volunteersApart(campaign).map((id) => ({
            id,
            name: personName(core, id),
            face: faceFor(id),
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
        causes: causes.map((who) => ({
          ...who,
          face: faceFor(who.candidateId),
        })),
        // The sample a poll asks, so the screen's Poll act and its price agree.
        pollSample: POLL_SAMPLE,
        pollMinor: POLL_SAMPLE * campaignParameter("pollCostPerInterviewMinor"),
        // What each thing costs, the money there is, the player's last poll,
        // who is with them and what is ahead, for the page's rows.
        prices: campaignPrices(core, api, filing as FilingRow),
        poll: lastPollOf(
          api,
          filing as FilingRow,
          causes.map((who) => who.candidateId),
        ),
        withMe: withMe(core, api, filing as FilingRow),
        donors: donorsOf(core, api, filing as FilingRow),
        comingUp: contest
          ? comingUp(core, api, filing as FilingRow, contest)
          : [],
        // The day filing closes, while it is still ahead.
        filingCloses:
          contest && filingDeadlineFor(api, contest) >= core.date
            ? filingDeadlineFor(api, contest)
            : null,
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
      return {
        ...rows,
        spentMinor,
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
      return {
        setAsideMinor,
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

/** Both Midwest speech venues use the same square in the light at the start. */
export function speechBackdrop(
  core: CoreState,
  place: string,
  minuteOfDay: number,
) {
  if (
    ["courthouse-square", "rally-courthouse-square"].includes(place) &&
    townArt(core).midwest
  ) {
    const square = backdropFile("rally-courthouse-square", minuteOfDay, [
      "region-midwest",
    ]);
    return square.variant === "midday" ? drawing("Square-Lawn") : square;
  }
  return backdropFor(core, place, minuteOfDay);
}

/** The speech where it was given: the candidate up front, the people it reached around them. */
function speechScene(
  core: CoreState,
  personId: string,
  place: string,
  causes: readonly CauseRow[],
  minuteOfDay: number,
) {
  const ids = [personId, ...new Set(causes.map((row) => row.voterId))].filter(
    (id) => core.people.get(id)?.alive,
  );
  const backdrop = speechBackdrop(core, place, minuteOfDay);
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
  readonly startMinute?: number;
  readonly kind: CampaignDayKind;
  readonly met: readonly string[];
  readonly date: string;
}

/** Whether the player may be told who someone is: family, or someone they have met. */
function knows(core: CoreState, personId: string, otherId: string): boolean {
  const viewer = core.people.get(personId)!;
  return (
    viewer.knownIds.has(otherId as PersonId) ||
    viewer.familyIds.has(otherId as PersonId)
  );
}

/** "she", "he" or "they" for someone the player has only seen. */
function pronounOf(core: CoreState, otherId: string) {
  const looks = core.people.get(otherId)?.looks;
  return (
    pronounWords(looks?.pronouns ?? pronounSetOfGender(looks?.gender))?.lower ??
    "they"
  );
}

/**
 * The way back to a donor meeting the player left today and has not asked
 * yet, for whatever room they are standing in now.
 */
export function partyLeft(core: CoreState, personId: string) {
  const meeting = donorMeetingToday(coreAPI(core), personId);
  if (!meeting || eveningOver(meeting)) return undefined;
  return {
    back: meeting.id,
    hostName: core.people.get(meeting.hostId)!.givenName,
  };
}

/** The meeting a return to the party goes back to, as the outing it was. */
export function partyOuting(core: CoreState, personId: string) {
  const meeting = donorMeetingToday(coreAPI(core), personId);
  return meeting
    ? { kind: "donor-meeting" as const, met: meeting.presentIds }
    : undefined;
}

/**
 * Doors and calls where they happen: the street the first household that answered
 * lives on (by its kind of dwelling) or the phone bank, the candidate up front;
 * a donor meeting in the host's (the first person met's) living room, in the evening.
 */
export function outingScene(
  core: CoreState,
  personId: string,
  { kind, met, startMinute }: Omit<CampaignOuting, "date">,
  /** Those of them with something to say to the player, who come first. */
  speaking: ReadonlySet<string>,
) {
  const first = core.people.get(met[0] ?? "")?.householdId ?? "";
  const dwelling = (first && dwellingKind(coreAPI(core), first)) || "house";
  const party = kind === "donor-meeting" && !!met[0];
  const minute = startMinute ?? playerNowV1(core, personId).minuteOfDay;
  const meeting = party ? donorMeetingToday(coreAPI(core), personId) : null;
  const kitchen = meeting?.step === "kitchen";
  // The host's kitchen first, then their living room, whenever the guests
  // arrive (homeRoomByHour names the hour each room is shown at).
  const place = party
    ? homeOf(core, met[0]!, (kitchen ? 17 : 20) * 60)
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
  const room = peopleHere(
    core,
    backdrop.file,
    ids.map((id) => {
      const row = core.people.get(id)!;
      const unmet = meeting && !knows(core, personId, id);
      return {
        id,
        name: unmet
          ? controls.moneyRoom.someone
          : `${row.givenName} ${row.familyName}`,
        // A stranger's strip line says nothing about them.
        ...(unmet ? { role: "" } : {}),
        reason:
          id === personId
            ? ("you" as const)
            : speaking.has(id)
              ? ("moment" as const)
              : ("reached" as const),
      };
    }),
  );
  if (!meeting) return { place, backdrop, ...room };
  const hostId = meeting.hostId;
  return {
    place,
    backdrop,
    ...room,
    // In the kitchen the host is with the player; the rest are through the door.
    people: kitchen
      ? room.people.filter((person) => person.personId !== hostId)
      : room.people,
    moneyRoom: {
      meetingId: meeting.id,
      step: meeting.step,
      talk: fundraiserTalk(core, meeting),
      hostName: core.people.get(hostId)!.givenName,
      host: kitchen
        ? room.people.find((person) => person.personId === hostId)
        : undefined,
      strangers: Object.fromEntries(
        room.people
          .filter((person) => !knows(core, personId, person.personId))
          .map((person) => [person.personId, pronounOf(core, person.personId)]),
      ),
      gifts: meeting.gifts?.map((gift) => ({
        name: knows(core, personId, gift.personId)
          ? fullName(core.people.get(gift.personId)!)
          : controls.moneyRoom.someone,
        givenMinor: gift.givenMinor,
      })),
    },
  };
}

import { debateInvitationFor } from "../core2/modules/meetings";

export function pendingDebateIds(
  api: ReturnType<typeof coreAPI>,
  contestId: Parameters<typeof debatesIn>[1],
  personId: string,
) {
  return debatesIn(api, contestId)
    .filter(
      (row) =>
        row.status === "invited" &&
        debateInvitationFor(api, row.id, personId) &&
        !api.state.durableLog.has(`${DEBATE_ACCEPTED_EVENT}:${row.id}`),
    )
    .map((row) => row.id);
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
    askPersonId?: string;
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
      ? {
          hours: oneCallHours(),
          callMinute: input.minute,
          ...(input.askPersonId ? { askPersonId: input.askPersonId } : {}),
        }
      : {}),
    ...(input.outletId ? { outletId: input.outletId } : {}),
  });
  const opened =
    kind === "canvass"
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
  // Each person asked for money: their name, and what they gave or why not.
  const calls = result.answers.map((answer) => {
    const person = core.people.get(answer.personId);
    const name = person ? `${person.givenName} ${person.familyName}` : "";
    return {
      personId: answer.personId,
      name,
      givenMinor: answer.givenMinor,
      why: answer.why,
    };
  });
  return {
    calls,
    /** The people the outing met, whom its scene shows (`goOutWith`). */
    met,
    households: [
      ...new Set(met.map((id) => core.people.get(id)?.householdId ?? "")),
    ].filter(Boolean),
    kind: result.kind,
    hours: result.hours,
    doorsKnocked: result.doorsKnocked,
    reached: kind === "canvass" ? opened : result.causeIds.length,
    /** Signatures the doors brought in, while the petition circulates; null otherwise. */
    signed,
    /** Doors that opened on a petition outing (everyone asked to sign); null otherwise. */
    answered,
    votesAsked,
    raisedMinor: result.raisedMinor,
    gifts: result.giftIds.length,
    // A forum's town hall: the meetings engine's row, who came and what they asked.
    townHallId: result.townHall?.id ?? null,
    // The donor meeting this day opened; its room is still to be asked.
    donorMeetingId: result.donorMeeting?.id ?? null,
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
  minuteOfDay = playerNowV1(core, personId).minuteOfDay,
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
    scene: speechScene(core, personId, input.venue, causes, minuteOfDay),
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
      number: numberOf(vote.billId) ?? numberOf(vote.measureId) ?? null,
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
