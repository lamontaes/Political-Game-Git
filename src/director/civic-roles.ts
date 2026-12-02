/**
 * The civic roles a scene's situation type names, filled from the records
 * that carry them (owner, Oct 15, 2026): the poll workers who work an election
 * day's polling place, the reporter who asks at an interview, the chair who
 * presides over a body and the members who sit on it, and the executive who
 * signs or vetoes, the reporters who cover an officeholder's act on a bill
 * (the press corps), the officeholder's own aides and the residents who asked
 * at their town hall. The moment's cause
 * record says which: a bill's id names its
 * body; an interview's id names its reporter; a speech's id names its listeners; the voter's own precinct names
 * its workers.
 *
 * The clerk who takes a filing is the person the contest's filing office
 * records name (`filingClerkFor`: an elected clerk, the town's appointed
 * clerk or the county government's listed clerk). A contest filed with a state
 * or federal office has no counter in the town: the role stays unfilled, and
 * the scene says so by the reach report, never by an invented clerk. A bill
 * presented to the executive's desk is brought by its body's clerk, the
 * town's or the county's (`localClerkFor`), and an official's aide is one of
 * the staff they hired (`servingStaffOf`).
 */
import { remarkOf } from "./remark";
import { closenessBetween } from "../core2/modules/people";
import { coreAPI } from "../core2/state";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import {
  LEGISLATURE_MODULE_ID,
  billReach,
  bodyOf,
  executiveOf,
  memberKey,
  members,
  votesOn,
  type BillRow as LegislatureBill,
} from "../core2/modules/legislature";
import { MACRO_MODULE_ID } from "../core2/modules/macro";
import {
  OFFICES_MODULE_ID,
  type TermRow,
  officesInJurisdiction,
  servingTermsOnSeat,
} from "../core2/modules/offices";
import {
  LEADERSHIP_MODULE_ID,
  presidingOfficer,
} from "../core2/modules/legislature";
import {
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  SEAT_OFFERED_EVENT,
  filingOf,
} from "../core2/modules/elections";
import { filingClerkFor } from "../core2/modules/campaigns";
import { localClerkFor } from "../core2/modules/candidacy";
import { STAFF_MODULE_ID, servingStaffOf } from "../core2/modules/staff";
import {
  EMERGENCY_OFFERED,
  EXECUTIVE_MODULE_ID,
  appointmentsIn,
  emergencyBriefingPosts,
} from "../core2/modules/executive";
import { lawChain } from "../core2/modules/laws";
import { lineForPost } from "../core2/budgets-treasury";
import {
  INTEREST_GROUPS_MODULE_ID,
  meetingsOn,
} from "../core2/modules/elections";
import { retellingsOf } from "../core2/modules/health";
import {
  PRESS_MODULE_ID,
  outletsHere,
  interviewOf,
} from "../core2/modules/press";
import { MEETINGS_MODULE_ID } from "../core2/modules/meetings";
import {
  VOTING_MODULE_ID,
  beatenRunnerUp,
  pollingPlaceOf,
} from "../core2/modules/voting";
import { P } from "../core2/parameters";
import { ageOnDate } from "../core2/kernel/dates";
import { partiesHere, partyTie } from "../core2/elections-reads";
import { colleagues, outgoingHolder, swornOffice } from "./swearing-in";
import { markWordsStopgap } from "../core2/stopgaps";
import type { Moment } from "./types";
import { billById, townHallById } from "../core2/modules/bodies-reads";
import { boardSeatOf } from "../core2/macro-reads";

const zero = P.zero;

/**
 * Who gives the oath, from the records and never invented (the world keeps no
 * judges yet, SG-WORDS-swearing-in-no-court): the clerk who took the winner's
 * filing, else the clerk of the government the office belongs to, else the
 * holder who left the seat that day, else the body's presiding officer (the
 * legislature's leaders for a statewide office). Nobody on record, and the
 * role stays unfilled and the scene is not staged.
 */
function oathGiver(
  core: Readonly<CoreState>,
  moment: { readonly personId: string; readonly causeId: string },
): PersonId[] {
  const sworn = swornOffice(core, moment.causeId);
  if (!sworn) return [];
  const api = coreAPI(core as CoreState);
  // The living full person a record names, never the one sworn in.
  const pick = (id: string | null | undefined): PersonId[] =>
    id === moment.personId ? [] : living(core, [id ?? null]);
  // The clerk is the oath's usual giver in a town or a county; at the state
  // and federal level a court's officer would be, and the world keeps none.
  const clerical = sworn.level !== "state" && sworn.level !== "federal";
  const filed =
    sworn.resultId && api.state.modules.has(ELECTIONS_MODULE_ID)
      ? filingClerkFor(api, sworn.resultId)
      : null;
  const government =
    sworn.level === "county"
      ? localClerkFor(api, "countyOffice")
      : sworn.level === "city" || sworn.level === "township"
        ? localClerkFor(api, "municipalOffice")
        : null;
  const clerk = pick((filed ?? government)?.personId);
  if (clerk.length) {
    if (!clerical) markWordsStopgap("SG-WORDS-swearing-in-no-court");
    return clerk;
  }
  markWordsStopgap("SG-WORDS-swearing-in-no-court");
  const outgoing = outgoingHolder(core, sworn, moment.personId);
  if (outgoing) return [outgoing];
  if (!api.state.modules.has(LEADERSHIP_MODULE_ID)) return [];
  return pick(
    presidingOfficer(api, sworn.officeId) ??
      chamberPresiding(api, sworn.jurisdiction),
  );
}

/**
 * The presiding officer of the government's legislature, for an office sworn
 * in outside any body (a governor): its first chamber, by id, that has one.
 */
function chamberPresiding(api: CoreAPI, jurisdiction: string): string | null {
  const offices = officesInJurisdiction(api, jurisdiction) as unknown as {
    id: string;
  }[];
  for (const office of [...offices].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!bodyOf(api, office.id)?.kind.startsWith("legislature-")) continue;
    const id = presidingOfficer(api, office.id);
    if (id) return id;
  }
  return null;
}

const one = P.one;

/** The fills this module answers; `scheduling.ts` asks it for each. */
export const CIVIC_FILLS: ReadonlySet<string> = new Set([
  "clerk",
  "staff-or-ally",
  "poll-workers",
  "chair",
  "members",
  "subject-on-body",
  "bill-sponsor",
  "executive",
  "appointer",
  "press",
  "press-corps",
  "staff",
  "department-head",
  "sponsor",
  "lobbyist",
  "town-hall-askers",
  "supporters",
  "volunteers",
  "opponent",
  "audience",
  "staff",
  "oath-giver",
  "sworn-colleagues",
  "emergency-lead",
]);

interface BillRow {
  readonly id: string;
  readonly bodyOfficeId: string;
  readonly sponsorId: string;
}
interface OutletRow {
  readonly id: string;
  readonly tier?: string;
  readonly reporterIds?: readonly string[];
}
interface InterviewRow {
  readonly id: string;
  readonly reporterId?: string | null;
}

const FILED_PREFIX = "candidate-filed:";

/** A filing moment's cause is the filing (or its announcement) or the contest itself. */
function contestOfFiling(api: CoreAPI, causeId: string): string {
  const filing = filingOf(
    api,
    causeId.startsWith(FILED_PREFIX)
      ? causeId.slice(FILED_PREFIX.length)
      : causeId,
  ) as unknown as { contestId: string } | undefined;
  return filing?.contestId ?? causeId;
}

/** The living people holding the state cabinet posts a disaster offer's incident type calls to the room, lead department first. */
function emergencyHeadsOf(
  core: Readonly<CoreState>,
  causeId: string,
): PersonId[] {
  const offer = core.durableLog.get(causeId);
  if (offer?.kind !== EMERGENCY_OFFERED) return [];
  const api = coreAPI(core as CoreState);
  if (!api.state.modules.has(EXECUTIVE_MODULE_ID)) return [];
  const rows = appointmentsIn(api, lawChain(api).stateKey);
  return living(
    core,
    emergencyBriefingPosts(String(offer.facts?.incidentType ?? "")).flatMap(
      (post) =>
        rows.filter((row) => row.post === post).map((row) => row.holderId),
    ),
  );
}

/** People the core holds as full people and who are alive. */
const living = (core: Readonly<CoreState>, ids: readonly (string | null)[]) =>
  ids.filter(
    (id): id is string => !!id && core.people.get(id)?.alive === true,
  ) as PersonId[];

/**
 * The chair of the party a candidate ran with in a contest: the leader of the party their record ties them to,
 * where that party's name is the label on their filing. None for a candidate who ran under no party label.
 */
function partyChairOf(
  api: CoreAPI,
  contestId: string,
  personId: string,
): string | null {
  const filing = filingOf(api, `filing:${contestId}:${personId}`);
  const label = filing?.party?.replace(/\s+party$/i, "").toLowerCase();
  const partyId = partyTie(api, personId)?.partyId;
  const party = partyId
    ? partiesHere(api).find((row) => row.id === partyId)
    : undefined;
  return label && party?.name.replace(/\s+party$/i, "").toLowerCase() === label
    ? party.leaderId
    : null;
}

/** The bill a moment's cause is about: its record names it, else the cause is the bill. */
function billOf(
  api: ReturnType<typeof coreAPI>,
  moment: Moment,
): BillRow | undefined {
  const named = api.state.durableLog.get(moment.causeId)?.facts?.billId;
  return billById(api, named || moment.causeId) as unknown as
    BillRow | undefined;
}

/**
 * The people who fill a civic role for a moment, or none where the records
 * hold none. `taken` are the people already in the scene.
 */
export function civicFill(
  fill: string,
  core: Readonly<CoreState>,
  moment: Moment,
  taken: ReadonlySet<PersonId>,
  closest: (ids: PersonId[]) => PersonId[] = (ids) => ids.sort(),
): PersonId[] {
  const api = coreAPI(core as CoreState);
  const free = (ids: PersonId[]) =>
    ids.filter((id) => id !== moment.personId && !taken.has(id));
  switch (fill) {
    case "oath-giver":
      // Whoever the records name to give the oath of the office the cause
      // seated the subject in (swearing-in.ts).
      return free(oathGiver(core, moment));
    case "sworn-colleagues":
      // The others in the government who stand in the room.
      return colleagues(core, moment, taken, closest);
    case "poll-workers": {
      if (!api.state.modules.has(VOTING_MODULE_ID)) return [];
      const place = pollingPlaceOf(api, moment.personId, moment.date);
      return free(living(core, place?.pollWorkers?.ids ?? []));
    }
    case "supporters": {
      // The people who worked the candidate's campaign for the contest the
      // moment's cause settled: its volunteers and its staff.
      if (!api.state.modules.has(CAMPAIGNS_MODULE_ID)) return [];
      const contestId = core.durableLog.get(moment.causeId)?.facts?.contestId;
      if (!contestId) return [];
      const campaign = (
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("campaigns")
          .query("byContest", [contestId]) as unknown as CampaignRow[]
      ).find((row) => row.candidateId === moment.personId);
      // A staffer who also volunteers is cast once.
      const worked = free(
        living(core, [
          ...new Set([
            ...(campaign?.volunteerIds ?? []),
            ...(campaign?.staffIds ?? []),
          ]),
        ]),
      );
      if (worked.length) return worked;
      // No one worked it (CTO, Nov 28, on #10377): the call after the loss comes
      // from people on record, never an invented one. A household adult, then the
      // chair of the party the candidate ran with.
      const home = free(
        living(
          core,
          [
            ...(core.households.get(
              core.people.get(moment.personId)?.householdId ?? "",
            )?.memberIds ?? []),
          ].filter(
            (id) =>
              ageOnDate(core.people.get(id)?.birthDate ?? "", moment.date) >=
              P.votingAge,
          ),
        ),
      );
      if (home.length) return closest(home);
      return free(
        living(core, [partyChairOf(api, contestId, moment.personId)]),
      );
    }
    case "opponent": {
      // The candidate who finished first behind the moment's subject among
      // those who missed the cut in the count the cause settled (in an
      // at-large race the other winners were seated too, so none of them
      // calls): living and not the subject. Where the subject did not win,
      // or nobody missed the cut, the role stays unfilled and the scene does
      // not fire.
      const facts = core.durableLog.get(moment.causeId)?.facts;
      if (!facts?.totals || facts.winnerId !== moment.personId) return [];
      const beaten = beatenRunnerUp(facts, moment.personId);
      return free(living(core, beaten ? [beaten.id] : [])).slice(zero, one);
    }
    case "volunteers": {
      // The volunteers of a campaign the candidate is running now, from the
      // contests under way (a stop's speech names no contest).
      if (!api.state.modules.has(CAMPAIGNS_MODULE_ID)) return [];
      const state = api.moduleState(CAMPAIGNS_MODULE_ID);
      for (const race of state.table("races").rows() as unknown as {
        id: string;
        electionDate: string;
      }[]) {
        if (race.electionDate < moment.date) continue;
        const campaign = (
          state
            .table("campaigns")
            .query("byContest", [race.id]) as unknown as CampaignRow[]
        ).find((row) => row.candidateId === moment.personId);
        if (campaign) return free(living(core, [...campaign.volunteerIds]));
      }
      return [];
    }
    case "audience": {
      // The people a speech was given to: its recorded listeners.
      return free(
        living(
          core,
          retellingsOf(api, moment.causeId).map((row) => row.listenerId),
        ),
      );
    }
    case "press": {
      if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
      // The interview the cause is, or the one its record names.
      const facts = core.durableLog.get(moment.causeId)?.facts;
      const row = interviewOf(
        api,
        facts?.interviewId || moment.causeId,
      ) as unknown as InterviewRow | undefined;
      if (row) return free(living(core, [row.reporterId ?? null]));
      // A story's own outlet: the outlet its record names covers it.
      const named = facts?.outletId
        ? (api
            .moduleState(PRESS_MODULE_ID)
            .table("outlets")
            .get(facts.outletId) as unknown as OutletRow | undefined)
        : undefined;
      if (named?.reporterIds?.length)
        return free(living(core, named.reporterIds)).sort().slice(zero, one);
      // A public act (a signing, a veto) is covered by the town's own
      // outlet: its first reporter living.
      const outlets = outletsHere(api)
        .filter((outlet) => outlet.tier !== "national")
        .sort((a, b) => a.id.localeCompare(b.id));
      return free(
        living(
          core,
          outlets.flatMap((o) => o.reporterIds ?? []),
        ),
      )
        .sort()
        .slice(zero, one);
    }
    case "executive": {
      // The executive who signed or vetoed, named by the act's own record.
      const named = core.durableLog.get(moment.causeId)?.facts?.executiveId;
      return free(living(core, named ? [named] : []));
    }
    case "press-corps": {
      // The reporters who cover an officeholder's act on the bill it names:
      // the national outlets' for a federal bill, the town's own for any
      // other. Reporters who are full people, outlet by outlet.
      if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
      if (!api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      // The cause's record names the bill; an introduction's id carries it.
      const billId =
        core.durableLog.get(moment.causeId)?.facts?.billId ??
        /(?:^|:)(?<bill>bill:.+)$/.exec(moment.causeId)?.groups?.bill;
      if (typeof billId !== "string" || !billId) return [];
      const bill = billById(api, billId) as unknown as
        LegislatureBill | undefined;
      if (!bill) return [];
      const tier = billReach(api, bill).federal ? "national" : "local";
      return free(
        living(
          core,
          outletsHere(api)
            .filter((outlet) => (outlet.tier ?? "local") === tier)
            .flatMap((outlet) => outlet.reporterIds),
        ),
      );
    }
    case "staff-or-ally": {
      // Who brings a lost vote to its sponsor: their aide where they keep
      // one; a council member keeps none, so a fellow member who voted for
      // the bill finds them, the closest first (the owner's council member
      // heard nothing after his ordinance failed, Oct 29).
      const aides = civicFill("staff", core, moment, taken);
      if (aides.length) return aides;
      const billId = String(
        core.durableLog.get(moment.causeId)?.facts?.billId ?? "",
      );
      if (!billId || !api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      return free(
        living(
          core,
          votesOn(api, billId)
            .filter((row) => row.vote === "yes")
            .map((row) => row.memberId as PersonId),
        ),
      ).sort(
        (a, b) =>
          closenessBetween(core, moment.personId, b) -
            closenessBetween(core, moment.personId, a) || a.localeCompare(b),
      );
    }
    case "staff": {
      // The officeholder's own aides who serve now.
      if (!api.state.modules.has(STAFF_MODULE_ID)) return [];
      return free(
        living(
          core,
          servingStaffOf(api, moment.personId).map((row) => row.personId),
        ),
      );
    }
    case "emergency-lead": {
      // The state cabinet head whose department leads for the disaster (data/executive/emergency.json,
      // by the incident type on the offer's record, in the map's order) opens the briefing. Only the
      // people who speak are cast: the other heads join when the room can seat more than one speaker
      // (pool item director-emergency-briefing-other-heads). A state with no post for the type has no
      // one in that seat, so there is no briefing.
      return free(emergencyHeadsOf(core, moment.causeId).slice(zero, one));
    }
    case "department-head": {
      // A cut line's department head: the person the town's appointment
      // records seat in a post whose pay draws on the line the record cut. A
      // line no post draws on (administration is every post's fallback), a
      // raise, or a government that appoints no heads has none, and the
      // scene does not fire.
      if (!api.state.modules.has(EXECUTIVE_MODULE_ID)) return [];
      const cut = core.durableLog.get(moment.causeId);
      const line = cut?.facts?.line;
      if (
        cut?.kind !== "budget-line-changed" ||
        !line ||
        line === "administration" ||
        cut.facts?.level !== "city" ||
        !(Number(cut.facts?.deltaMinor) < zero)
      )
        return [];
      return free(
        living(
          core,
          appointmentsIn(api, lawChain(api).townPlaceId)
            .filter((row) => lineForPost("city", `town:${row.post}`) === line)
            .map((row) => row.holderId),
        ),
      );
    }
    case "sponsor": {
      // The bill's sponsor on its record, when it is someone other than the
      // executive whose desk it is on.
      if (!api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      const bill = billOf(api, moment);
      return bill ? free(living(core, [bill.sponsorId])) : [];
    }
    case "lobbyist": {
      // The lobbyist of a group whose recorded meetings on the bill are
      // against it: the group that costs its members most comes first.
      if (!api.state.modules.has(INTEREST_GROUPS_MODULE_ID)) return [];
      const bill = billOf(api, moment);
      if (!bill) return [];
      const against = meetingsOn(api, bill.id)
        .filter((row) => row.lobbyistId && (row.side ?? -one) < zero)
        .sort(
          (a, b) =>
            b.annualCostMinor - a.annualCostMinor ||
            a.groupId.localeCompare(b.groupId),
        );
      return free(
        living(
          core,
          against.map((row) => row.lobbyistId),
        ),
      );
    }
    case "town-hall-askers": {
      // The residents who stood up with a question at the host's town hall,
      // in the order the record took their questions.
      if (!api.state.modules.has(MEETINGS_MODULE_ID)) return [];
      const id = core.durableLog.get(moment.causeId)?.facts?.townHallId;
      if (typeof id !== "string" || !id) return [];
      const row = townHallById(api, id) as unknown as
        { questions: readonly { askedBy: string }[] } | undefined;
      return free(
        living(core, [
          ...new Set((row?.questions ?? []).map((q) => q.askedBy)),
        ]),
      );
    }
    case "appointer": {
      // A town post's record names who appointed to it.
      const cause = core.durableLog.get(moment.causeId);
      const named = cause?.facts?.appointedBy;
      if (typeof named === "string" && core.people.has(named))
        return free(living(core, [named]));
      // A vacant seat the body offers the player (elections' seat offer):
      // the body's presiding officer calls, else the clerk who keeps its papers.
      if (cause?.kind === SEAT_OFFERED_EVENT) {
        const officeId = cause.facts?.officeId;
        const presiding =
          typeof officeId === "string" &&
          api.state.modules.has(LEADERSHIP_MODULE_ID)
            ? presidingOfficer(api, officeId)
            : null;
        const clerk = localClerkFor(api, "municipalOffice")?.personId ?? null;
        return free(
          living(
            core,
            [presiding, clerk].filter((id) => id !== moment.personId),
          ),
        ).slice(0, 1);
      }
      // A central bank governor is named by the president and confirmed by
      // the Senate (`board-appointer.ts`), so the president serving that day
      // announces it. A reserve bank president is reappointed by the bank
      // itself, with no one to announce it.
      if (!api.state.modules.has(MACRO_MODULE_ID)) return [];
      const seat = boardSeatOf(api, moment.personId);
      if (seat?.seatKind !== "governor") return [];
      if (!api.state.modules.has(OFFICES_MODULE_ID)) return [];
      const [term] = servingTermsOnSeat(
        api,
        "seat:US:president",
      ) as unknown as TermRow[];
      const president = term?.personId;
      return free(living(core, [president ?? null]));
    }
    case "bill-sponsor": {
      // The member who carried the bill the cause's record names (a committee
      // that held it), when they are a living full person.
      if (!api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      const sponsor = billOf(api, moment)?.sponsorId;
      return free(living(core, sponsor ? [sponsor] : []));
    }
    case "subject-on-body": {
      // The subject, when they sit on the body a heard public comment was
      // made to (the comment's bill, from the meetings engine's remark).
      if (!api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      const remark = remarkOf(core, moment.causeId);
      const bill = remark
        ? (billById(api, remark.billId) as unknown as BillRow | undefined)
        : undefined;
      if (!bill) return [];
      return members(api, bill.bodyOfficeId)
        .map((term) => memberKey(term))
        .includes(moment.personId)
        ? [moment.personId]
        : [];
    }
    case "chair":
    case "members": {
      if (!api.state.modules.has(LEGISLATURE_MODULE_ID)) return [];
      const bill = billOf(api, moment);
      if (!bill) return [];
      if (fill === "members")
        return free(
          living(
            core,
            members(api, bill.bodyOfficeId).map((term) => memberKey(term)),
          ),
        );
      // The chair presides; a body with no presiding post is chaired by its
      // executive (a mayor, a governor), the one who signs.
      const presiding = api.state.modules.has(LEADERSHIP_MODULE_ID)
        ? presidingOfficer(api, bill.bodyOfficeId)
        : null;
      const executive = executiveOf(api, bill.bodyOfficeId).term;
      return free(
        living(core, [presiding ?? (executive ? memberKey(executive) : null)]),
      );
    }
    case "clerk": {
      // A bill presented to the desk is brought by its body's clerk: the
      // town's for a council's bill, the county's for a board's.
      const cause = core.durableLog.get(moment.causeId);
      if (cause?.kind === "bill-presented") {
        const level = cause.facts?.level;
        const clerk =
          level === "city" || level === "township"
            ? localClerkFor(api, "municipalOffice")
            : level === "county"
              ? localClerkFor(api, "countyOffice")
              : null;
        return free(living(core, [clerk?.personId ?? null]));
      }
      if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return [];
      const clerk = filingClerkFor(api, contestOfFiling(api, moment.causeId));
      return free(living(core, [clerk?.personId ?? null]));
    }
    default:
      return [];
  }
}
