/**
 * The officeholder's screens on the play page (office play, OFFICE-LOCAL):
 * the meeting scene at the meeting's hour, the desk the morning a passed
 * bill reaches it, and what stops the player. Records and control names
 * only; the words of each act come from the engines that kept them.
 */
import { billTitleOf, spokenDesignation } from "../english/bill-names";
import { coreAPI, personOrFillIn } from "../core2/state";
import {
  leavePostOpen,
  nominate,
  nominationsOpen,
} from "../core2/modules/office-day";
import {
  controlledPerson,
  heldFederal,
  leaveVoteToCharacter,
  voteOnFloor,
} from "../core2/modules/office-day";
import {
  OFFICE_DAY_STATE_MODULE_ID,
  stateFloorHolds,
  voteOnStateFloor,
} from "../core2/modules/office-day";
import {
  BUDGET_REQUEST,
  deliverAddress,
  letAddressPass,
  JOINT_ADDRESS,
  requestBudget,
} from "../core2/modules/office-day";
import { actOn, doEntry, waitingEntries } from "../core2/modules/office-day";
import {
  orderQuestionOf,
  pendingGovernorOrders,
} from "../core2/modules/executive";
import {
  askToServe,
  postAsks,
  serveAskHours,
} from "../core2/modules/serve-asks";
import controls from "./data/controls.json" with { type: "json" };
import { policyNames } from "./words";
import {
  hireReasons,
  hireStaff,
  servingStaffOf,
  staffCandidates,
} from "../core2/modules/staff";
import {
  officeById,
  servingTermsOf,
  termsOfPerson,
} from "../core2/modules/offices";
import { governmentProperName } from "../core2/government-proper-name";
import { billOf as legislatureBillOf } from "../core2/modules/legislature";
import { deskVetoReasons } from "../core2/modules/office-day";
import type { CoreAPI, CoreState } from "../core2/types";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { workOf } from "./office-facts";
import { faceOf, faceOfIdentity, looksOf, scenePlace } from "./scene";
import { billPaper } from "./legislature";
import { cabinetPostTitle } from "../core2/office-day-federal-president";
import {
  billOf,
  bodyOf,
  bodyReach,
  learnedStakesOf,
  memberKey,
  members,
  votesOn,
  type BillRow,
} from "../core2/modules/legislature";
import { remarksOn } from "../core2/modules/meetings";
import {
  adjourn,
  attendMeeting,
  decideDesk,
  deskWaiting,
  leaveDeskToCharacter,
  leaveMeeting,
  meetingInProgress,
  meetingOf,
  officeActsOf,
  OPENING_ACT,
  officeHost,
  officeJobsOf,
  prepareAct,
  setStops,
  speakOnItem,
  stopKinds,
  stopsOf,
  takeUpItem,
  federalSeatOf,
  stateOfficeOf,
  votesOnPassage,
  nextMeetingDate,
} from "../core2/modules/office-day";
import { bodyMembers, bodyScene, personName } from "./legislature";
import {
  headCandidates,
  namesTownPosts,
  postsToFill,
  stateCandidateNames,
  stateCandidates,
  statePostsToFill,
} from "../core2/modules/executive";
import {
  budgetSeason,
  dutiesWaiting,
  officeYearFrom,
  holdDuties,
  ownPriorities,
  prioritiesSetBy,
} from "../core2/modules/office-day";
import { doDuty, leaveToStaff, letDutyPass } from "../core2/office-day-answers";
import {
  clearBudgetPriorities,
  governmentOfJurisdiction,
} from "../core2/modules/budgets";
import {
  committeeHeading,
  dutyLine,
  dutyPeople,
  federalDutyLine,
  stateDutyLine,
  stateDutyPeople,
} from "./office-duties";
import { actTold, letGoBy, oneForEachTalk } from "./office-told";
import { headsExecutive } from "../core2/offices-executives";
import { allBills } from "../core2/modules/bodies-reads";

/** A bill as the meeting and the desk show it: its real name, number, sponsor, remarks and votes; its sections are on the paper (Read the bill). */
export function billItem(core: CoreState, bill: BillRow) {
  const api = coreAPI(core);
  return {
    billId: bill.id,
    // The bill's real name from its title record, never its description.
    title: billTitleOf(bill)?.title ?? null,
    // The number as a clerk reads it ("Ordinance 2025-6"): a bare "2025-6"
    // under a title reads as a date (owner, Nov 11).
    number: spokenDesignation(bill.number, bill.form.kind),
    status: bill.status,
    sponsor: personName(core, bill.sponsorId),
    // Opening the bill is meeting the people who spoke on it: a speaker still in the wider
    // population is filled in now (two-level population), and the name is theirs.
    remarks: remarksOn(api, bill.id).map((r) => ({
      name: personName(
        core,
        personOrFillIn(core, r.personId)?.id ?? r.personId,
      ),
      position: r.position,
      kind: r.kind,
    })),
    votes: votesOn(api, bill.id).map((v) => ({
      memberKey: v.memberId,
      name: personName(core, v.memberId),
      vote: v.vote,
    })),
  };
}

/** A key of a held floor vote in the federal day's holds (office-day-federal.ts). */
const FLOOR_HOLD = "federal-floor:";

/** The bills on tomorrow's floor that hold the player's clock for their own vote. */
export function floorView(core: CoreState) {
  const api = coreAPI(core);
  const held = [
    ...heldFederal(api)
      .filter((key) => key.startsWith(FLOOR_HOLD))
      .map((key) => key.slice(FLOOR_HOLD.length)),
    ...(api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)
      ? stateFloorHolds(api)
      : []),
  ];
  return held.map((billId) => ({
    ...billItem(core, legislatureBillOf(api, billId)),
    // What each member will do is not shown before the vote: the paper has what they told you.
    votes: [],
  }));
}

/** The player's own vote on a held floor bill, or the bill left to the character. */
export function floorDecide(core: CoreState, billId: string, how: string) {
  const api = coreAPI(core);
  const person = controlledPerson(api);
  if (how !== "own" && how !== "yes" && how !== "no" && how !== "abstain")
    throw new Error("Vote yes, no or abstain.");
  // A state legislator's floor hold, else a member of Congress's.
  if (
    api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID) &&
    stateFloorHolds(api).includes(billId)
  ) {
    if (!person) throw new Error("Choose a resident first.");
    return voteOnStateFloor(api, person, billId, how);
  }
  if (how === "own") return leaveVoteToCharacter(api, billId);
  if (!person) throw new Error("Choose a resident first.");
  voteOnFloor(api, person, billId, how);
}

/** The meeting holding the player's clock: the room, the agenda, and what was taken up. */
export function meetingSceneView(
  core: CoreState,
  personId: string,
  minute: number,
) {
  const api = coreAPI(core);
  const meeting = meetingInProgress(api);
  if (!meeting) return null;
  return {
    id: meeting.id,
    date: meeting.date,
    startMinute: meeting.startMinute,
    citation: meeting.citation,
    items: meeting.agenda.map((billId) => ({
      ...billItem(core, billOf(api, billId)),
      takenUp: meeting.takenUp.includes(billId),
    })),
    ...(() => {
      // A resident who came to speak is in the room and not at the table.
      const watching = meeting.audience !== undefined;
      const named = bodyOf(api, meeting.officeId);
      const bodyName = named?.bodyName ?? named?.kind ?? "";
      const scene = bodyScene(
        core,
        personId,
        meeting.officeId,
        minute,
        watching,
      );
      // The members, with their faces, for the panel's tally (the chamber's own
      // figures are drawn where the room has a mannequin plate for them).
      return {
        ...scene,
        members: bodyMembers(
          core,
          personId,
          meeting.officeId,
          scene.place,
          watching,
        ),
        // A resident has no vote and cannot adjourn.
        seated: !watching,
        // A resident reads the body by its own name, as the Calendar says it
        // (the seat's title names one member, not the body).
        ...(watching ? { title: bodyName } : {}),
      };
    })(),
  };
}

export function meetingItem(
  core: CoreState,
  meetingId: string,
  billId: string,
  vote: string,
) {
  if (!["yes", "no", "abstain", "own"].includes(vote))
    throw new Error("Unknown vote.");
  takeUpItem(
    coreAPI(core),
    meetingId,
    billId,
    vote as "yes" | "no" | "abstain" | "own",
  );
}

export function meetingSpeak(
  core: CoreState,
  meetingId: string,
  billId: string,
  position: string,
) {
  speakOnItem(coreAPI(core), meetingId, billId, position === "for" ? 1 : -1);
}

/** The chair's adjournment for a member; for a resident in the room, their leaving. */
export function meetingAdjourn(core: CoreState, meetingId: string) {
  const api = coreAPI(core);
  if (meetingOf(api, meetingId)?.audience !== undefined)
    leaveMeeting(api, meetingId);
  else adjourn(api, meetingId);
}

/** The player marks a body's posted meeting to attend as a resident, or takes the mark back. */
export function meetingAttend(
  core: CoreState,
  officeId: string,
  date: string,
  attend: boolean,
) {
  attendMeeting(coreAPI(core), officeId, date, attend);
}

/** Bills waiting on the player's desk this morning. */
export function deskView(core: CoreState) {
  const api = coreAPI(core);
  return deskWaiting(api).map((bill) => ({
    ...billItem(core, bill),
    signBy: (bill as BillRow & { signBy?: string }).signBy ?? null,
    // The reasons the record supports for a veto, the player's to give.
    vetoReasons: deskVetoReasons(api, bill.id).map((row) => row.key),
  }));
}

export function deskDecide(
  core: CoreState,
  billId: string,
  how: string,
  reason?: string,
) {
  const api = coreAPI(core);
  if (how === "sign") return decideDesk(api, billId, true);
  if (how === "veto")
    return decideDesk(
      api,
      billId,
      false,
      deskVetoReasons(api, billId).find((row) => row.key === reason)?.key,
    );
  if (how === "own") return leaveDeskToCharacter(api, billId);
  throw new Error("Unknown desk decision.");
}

/**
 * Whatever holds the player's clock now, left to the character: a meeting's
 * agenda voted by the character's own choice and adjourned, the bills on the
 * desk signed or vetoed by the character's own lean, a local office's duties
 * done (its budget left to the staff), and a state legislator's waiting
 * hearing or session day done on their own choice. A held stop stays
 * until its owner releases it, so a check that presses on through a week
 * answers it here, the way a player who keeps up with the office would.
 */
export function leaveHoldsToCharacter(core: CoreState, holderId?: string) {
  const api = coreAPI(core);
  const meeting = meetingInProgress(api);
  if (meeting?.audience !== undefined) leaveMeeting(api, meeting.id);
  else if (meeting) {
    for (const billId of meeting.agenda)
      takeUpItem(api, meeting.id, billId, "own");
    adjourn(api, meeting.id);
  }
  for (const bill of deskWaiting(api, true)) leaveDeskToCharacter(api, bill.id);
  if (holderId) {
    for (const duty of dutiesWaiting(api, holderId))
      (duty.kind === "propose-budget" ? leaveToStaff : doDuty)(
        core,
        holderId,
        duty.id,
      );
    for (const entry of waitingEntries(api, holderId)) actOn(api, entry);
  }
}

/**
 * The switches Your office offers (owner's card, Nov 14, 2026: "Stop me at every vote"): each is
 * one name the player knows over the registered stop kinds it sets together, and shows only when
 * the seat has that kind of moment. On by default; off leaves the player away from that kind of
 * vote (the engine records them absent, a desk bill waits, nothing is cast or signed for them).
 * The rest are duties of the office, one switch for each kind: off, the character sees to it by
 * their own judgment and the player is told in a line (office-told.ts).
 */
export const STOP_SWITCHES = [
  // The own-bill and deciding-vote stops are moments of the same meetings and floor votes: left on
  // under an Off switch they would still hold the player at some of them.
  {
    key: "meetings",
    kinds: ["every-meeting", "own-bill-vote", "deciding-vote"],
  },
  { key: "floor", kinds: ["floor-vote", "state-floor-vote", "own-bill-vote"] },
  { key: "desk", kinds: ["desk"] },
  {
    key: "budget",
    kinds: ["propose-budget", "budget-proposal", "budget-request"],
  },
  {
    key: "address",
    kinds: ["state-of-the-city", "state-of-the-state", "joint-address"],
  },
  // A seat fills its town's jobs or its cabinet's, two questions with two defaults: `seatSwitches`
  // keeps the ones this seat is asked, so the switch reads as that question stands.
  {
    key: "posts",
    kinds: ["name-department-head", "appointment", "nomination"],
  },
  { key: "orders", kinds: ["executive-order"] },
  { key: "clemency", kinds: ["clemency"] },
  { key: "town-hall", kinds: ["town-hall"] },
  { key: "cases", kinds: ["office-hours", "district-office"] },
  { key: "hearing", kinds: ["own-hearing"] },
  { key: "committee", kinds: ["committee"] },
  { key: "caucus", kinds: ["caucus"] },
  { key: "leaders", kinds: ["legislative-leaders"] },
  { key: "colleagues", kinds: ["talk-to-colleague"] },
  { key: "interview", kinds: ["interview"] },
  { key: "ribbon", kinds: ["cut-ribbon"] },
] as const;

/** Which switches this seat has: a local body's meetings, a legislator's floor, an executive's desk. */
function seatSwitches(api: ReturnType<typeof coreAPI>, personId: string) {
  const executive = termsOfPerson(api, personId).some((term) => {
    const office = officeById(api, term.officeId);
    return term.status === "serving" && headsExecutive(office?.kind ?? "");
  });
  const federal = federalSeatOf(api, personId);
  const state = stateOfficeOf(api, personId)?.role;
  const heads = executive || federal?.kind === "president";
  const local = officeHost.localOfficesOf(api, personId).length > 0;
  // Whoever the town's jobs are to fill: a mayor, or a board member where the board does it.
  const townJobs = namesTownPosts(api, personId);
  const cabinet = state === "governor" || federal?.kind === "president";
  const has: Record<(typeof STOP_SWITCHES)[number]["key"], boolean> = {
    // A seat in a body that meets, whether or not a meeting is on the calendar this week: a mayor's
    // office has a body record (kind "mayor") but no meetings, so no switch for nothing. A state
    // legislature or Congress sits on its session calendar, not at meetings (the local meetings
    // engine skips them), so a legislator's chamber has no meetings to stop for either.
    meetings: officeJobsOf(api, personId).some((j) => {
      const body = bodyOf(api, j.officeId);
      if (body === undefined || headsExecutive(body.kind)) return false;
      const reach = bodyReach(api, j.officeId);
      return reach !== "state" && reach !== "federal";
    }),
    floor:
      state === "legislator" ||
      (federal !== null && votesOnPassage(federal.kind)),
    desk: executive,
    budget: heads,
    address: heads,
    posts: townJobs || cabinet,
    orders: state === "governor",
    clemency: state === "governor",
    leaders: state === "governor",
    hearing: state === "legislator",
    committee: state === "legislator",
    caucus: state === "legislator",
    cases: local || state === "legislator",
    "town-hall": local,
    // Anyone who can sponsor a bill has colleagues to see about it.
    colleagues:
      local ||
      state === "legislator" ||
      (federal !== null && votesOnPassage(federal.kind)),
    interview: local,
    ribbon: local,
  };
  const asked = (kind: string) =>
    kind === "name-department-head" ? townJobs : cabinet;
  return STOP_SWITCHES.filter((row) => has[row.key]).map((row) => ({
    key: row.key,
    kinds: row.key === "posts" ? row.kinds.filter(asked) : [...row.kinds],
  }));
}

/**
 * The meetings switch's label in the body's own short word, read from the first body the player sits
 * on by the rules in controls.json (a body whose name has no word there reads plain "Meetings").
 */
function bodyWord(api: ReturnType<typeof coreAPI>, officeIds: string[]) {
  for (const officeId of officeIds) {
    const name = bodyOf(api, officeId)?.bodyName?.toLowerCase();
    if (!name) continue;
    const rule = controls.officeStops.bodySwitches.find((r) =>
      r.has.every((word) => name.includes(word)),
    );
    if (rule) return rule.label;
  }
  return null;
}

/** The player switches one kind of stop off or on; the view comes back with it. */
export function officeStops(
  core: CoreState,
  personId: string,
  key: string,
  on: boolean,
) {
  const api = coreAPI(core);
  const row = seatSwitches(api, personId).find((r) => r.key === key);
  if (!row) throw new Error("Your seat has no such stop.");
  const known = stopKinds(core);
  setStops(
    api,
    personId,
    Object.fromEntries(
      row.kinds.filter((k) => known.includes(k)).map((k) => [k, on]),
    ),
  );
  // What the change means for the day still ahead, not only from tomorrow.
  holdDuties(api);
  return officeView(core, personId);
}

/** The office panel: the seat as a job, the next meetings, what stops the player, and the acts kept. */
export function officeView(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const jobs = officeJobsOf(api, personId);
  // The staff list is read first: weighing the aides fills in the residents
  // it weighs (two-level population), and a filled-in adult is one of the
  // town's people a post can go to. Read after, the posts' lists below are
  // the one ranked list the engine names from (headCandidates).
  const aides = jobs.length
    ? aidesView(core, personId)
    : { serving: [], candidates: [] };
  // A local office held with no pay on record (a county's row officers: no pay
  // table covers them yet) is still the official's seat, shown without a sum.
  // stopgapId: SG-SCREENS-row-officer-unpaid
  const paid = new Set(jobs.map((j) => j.officeId));
  const unpaid = servingTermsOf(api, personId).flatMap((term) => {
    const office = officeById(api, term.officeId);
    if (!office?.title || paid.has(office.id)) return [];
    if (office.level === "state" || office.level === "federal") return [];
    return [
      {
        title: office.title,
        government: office.governmentName
          ? governmentProperName(
              office.governmentName,
              office.jurisdiction ?? "",
            )
          : "",
        termEnds: term.endDate ?? null,
      },
    ];
  });
  return {
    unpaid,
    jobs: jobs.map((j) => ({
      title: j.title,
      annualMinor: j.annualMinor,
      weeklyHours: j.weeklyHours,
      fullTime: j.fullTime,
      payer: core.organizations.get(j.payerId)?.name ?? j.payerId,
      lastPaid: j.lastPaid ?? null,
      citation: j.citation,
      nextMeeting: nextMeetingDate(api, j.officeId),
    })),
    // The body's short said word for the meetings switch ("Council meetings"), from the body's own name; none when no word fits.
    stopsBody: bodyWord(
      api,
      jobs.map((j) => j.officeId),
    ),
    stops: seatSwitches(api, personId).map((row) => ({
      key: row.key,
      on: row.kinds.every((k) => stopsOf(api, personId)[k] !== false),
    })),
    // The town posts the official appoints that stand open, each with the people it could go to, best first by the official's own reasons.
    heads: [
      ...postsToFill(api, personId).map((post) => ({
        post,
        candidates: headCandidates(api, post.key),
        names: undefined as ReadonlyMap<string, string> | undefined,
      })),
      // A governor's open cabinet posts: the state chamber confirms the one they name.
      // Someone drawn from the state's people is named by their drawn record, never filled in to be shown.
      ...statePostsToFill(api, personId).map((post) => ({
        post,
        candidates: stateCandidates(api, personId, post.key),
        names: stateCandidateNames(api, post.key),
      })),
    ].map(({ post, candidates, names }) => {
      // Who turned the player down, and who may be asked now (owner, Nov 14:
      // a no stands for now; ask again later).
      const asks = new Map(
        postAsks(api, personId, post.key).map((a) => [a.personId, a]),
      );
      return {
        post: post.key,
        title: post.title,
        candidates: candidates.map((reasons) => {
          const person = core.people.get(reasons.candidateId);
          const job = person?.jobId ? core.jobs.get(person.jobId) : undefined;
          const asked = asks.get(reasons.candidateId);
          return {
            id: reasons.candidateId,
            name:
              names?.get(reasons.candidateId) ??
              personName(core, reasons.candidateId),
            job: job && job.endsAt === undefined ? job.title : null,
            total: reasons.total,
            mayAsk: asked?.mayAsk ?? true,
            declined: !!asked?.declined,
          };
        }),
      };
    }),
    // The aides who serve now and the people the staff engine would weigh for the post, best first by its own score, each with its reasons.
    aides,
    // Each of the player's bills waiting for a vote, with the colleagues who will vote and the deal set to offer each when they talk.
    deals: pendingBills(api, personId).map((bill) => ({
      billId: bill.id,
      // Said with its form's word ("Ordinance 2025-8"), never bare.
      number: spokenDesignation(bill.number, bill.form.kind),
      colleagues: colleaguesOn(api, bill, personId).map((key) => {
        // Where the player learned this colleague stands, and how (a talk or
        // an aide's brief), from the legislature's record of it.
        const stake = learnedStakesOf(api, personId, bill.id).find(
          (row) => row.memberId === key,
        );
        return {
          key,
          name: personName(core, key),
          deal: dealsSet(api, personId)[key] ?? null,
          stake: stake
            ? {
                recordId: stake.id,
                leaning:
                  stake.total > 0
                    ? "for"
                    : stake.total < 0
                      ? "against"
                      : "undecided",
                route: stake.route,
                date: stake.date,
              }
            : null,
        };
      }),
    })),
    acts: doneLately(core, personId),
  };
}

/**
 * What the office did and what it let go by over the last year, newest first:
 * the acts, one row for a talk whatever number of bills it was about, and each
 * duty let go by in the words the note told it in.
 */
function doneLately(core: CoreState, personId: string) {
  const since = officeYearFrom(core.date);
  return [
    ...letGoBy(core, personId, since),
    ...oneForEachTalk(officeActsOf(coreAPI(core), personId), true)
      .filter((act) => act.date >= since && act.detail !== OPENING_ACT)
      .flatMap((act) => {
        if (act.kind === "nominate") return nominationRow(core, personId, act);
        const about = billAbout(core, act.recordId);
        return [
          act.kind === "committee" || act.kind === "interim-committee"
            ? { ...act, heading: committeeHeading(act.recordId) }
            : act.kind === "clemency"
              ? { ...act, line: actTold(core, act) } // whose it was
              : about
                ? { ...act, about }
                : act,
        ];
      }),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

/** The bill an act was about, by its short title, where the act's record is a bill's. */
function billAbout(core: CoreState, recordId: string) {
  const bill = legislatureBillOf(coreAPI(core), recordId);
  if (!bill) return null;
  const paper = billPaper(core, recordId);
  return { name: paper.shortTitle ?? paper.title };
}

/**
 * A nomination with the person it named, their face and the post; a post left open with its name.
 * A record that no longer names anyone is left off the list.
 */
function nominationRow<Act extends { recordId: string; detail: string }>(
  core: CoreState,
  personId: string,
  act: Act,
) {
  const postId = act.recordId.split(":")[2];
  const post = cabinetPostTitle(postId ?? "");
  if (!post) return [];
  if (act.detail.endsWith(" left open"))
    return [{ ...act, kind: "left-open", about: { job: post } }];
  const nomineeId = act.detail.split(" (vote ")[0]!;
  if (!core.people.has(nomineeId) && !looksOf(core, nomineeId)) return [];
  const name = personName(core, nomineeId);
  if (!name || name === nomineeId) return [];
  const face = faceOf(core, nomineeId, scenePlace(core, personId).place, true);
  return [{ ...act, about: { name, face, job: post } }];
}

/** The most candidates the office screen lists for the player's staff. Engineering value (a screen's page). */
const AIDE_CANDIDATES_SHOWN = 8;

/**
 * What the staff list says about one person: their face, the job they hold now and the town they
 * live in, each only where the records have it.
 */
function staffPerson(core: CoreState, id: string, place: string) {
  const person = core.people.get(id);
  const work = person ? workOf(core, id) : "none";
  return {
    id,
    name: personName(core, id),
    face: faceOf(core, id, place),
    job: work === "none" ? null : work,
    town: person ? townName(person.placeId) : null,
    hasCard: Boolean(person),
  };
}

/** A town by its name, or null where the place isn't one the records name. */
const townName = (placeId: string) =>
  corePlaceByJurisdictionId(placeId as never)?.displayName ?? null;

/** The player's aides serving now, and the people the staff engine would weigh for the post. */
function aidesView(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const { place } = scenePlace(core, personId);
  // The engine can return one person twice (a counted resident and the person
  // filled in from them); the screen offers each person once.
  const seen = new Set<string>();
  // The engine's own order: its scores rank who is offered and are never shown.
  const ranked = staffCandidates(api, personId)
    .filter(
      (candidate) =>
        !seen.has(candidate.personId) && seen.add(candidate.personId),
    )
    .map((candidate) => ({ candidate, ...hireReasons(candidate) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.candidate.personId.localeCompare(b.candidate.personId),
    )
    .slice(0, AIDE_CANDIDATES_SHOWN);
  return {
    serving: servingStaffOf(api, personId).map((row) => ({
      ...staffPerson(core, row.personId, place),
      role: row.role,
    })),
    candidates: ranked.map(({ candidate, score, reasons }) => {
      // The screen says who applied and who the player knows; it never shows the weights.
      const weighed = { from: candidate.from, score, reasons };
      // An applicant where an out-of-town office sits is recorded as a person only when hired;
      // the application itself has their name and where they live, and there is no card yet.
      const seat = candidate.seat;
      if (seat)
        return {
          id: candidate.personId,
          name: `${seat.givenName} ${seat.familyName}`,
          face: faceOfIdentity(core, seat, place),
          job: null,
          town: townName(seat.placeId),
          hasCard: false,
          ...weighed,
        };
      // A counted resident is filled in as the person they are the moment the player's office
      // weighs them.
      const id =
        personOrFillIn(core, candidate.personId)?.id ?? candidate.personId;
      // Hire is asked by the engine's own id for them.
      return {
        ...staffPerson(core, id, place),
        id: candidate.personId,
        ...weighed,
      };
    }),
  };
}

/** The player hires one of the staff engine's candidates as an aide, paid from the same post the engine's own hires are. */
export function hireAide(core: CoreState, personId: string, hireId: string) {
  const api = coreAPI(core);
  if (!staffCandidates(api, personId).some((row) => row.personId === hireId))
    throw new Error("Not someone this office could hire.");
  const row = hireStaff(api, {
    officialId: personId,
    personId: hireId,
    role: "aide",
  });
  return { staffId: row.id, view: officeView(core, personId) };
}

/**
 * The player asks someone offered for one of their open posts to take it
 * (brief J): the ask plays as a scene, and only a yes names them, through the
 * "name a department head" act for a town post or at once for a state post,
 * confirmed as before. Left alone, the official's own first choice stands.
 */
export function askHead(
  core: CoreState,
  personId: string,
  post: string,
  nomineeId: string,
) {
  const row = askToServe(coreAPI(core), {
    seat: "post",
    appointerId: personId,
    post,
    personId: nomineeId,
  });
  return { hours: serveAskHours(), eventId: row.eventId };
}

const DEALS = ["favor", "back-their-item"] as const;

/** The player's own bills drafted and waiting for a vote. */
function pendingBills(api: ReturnType<typeof coreAPI>, personId: string) {
  return (allBills(api) as unknown as BillRow[])
    .filter((b) => b.sponsorId === personId && b.status === "drafted")
    .sort((a, b) => a.id.localeCompare(b.id));
}

const colleaguesOn = (
  api: ReturnType<typeof coreAPI>,
  bill: BillRow,
  personId: string,
) =>
  members(api, bill.bodyOfficeId)
    .map(memberKey)
    .filter((key) => key !== personId)
    .sort();

const dealsSet = (api: ReturnType<typeof coreAPI>, personId: string) =>
  officeHost.prepared(api, personId, "talk-to-colleague")?.deals ?? {};

/**
 * The player sets the deal to offer a colleague the next time they talk
 * about the bill (a favor, or backing the colleague's own item); "none"
 * offers nothing. The colleague decides it when the talk happens.
 */
export function colleagueDeal(
  core: CoreState,
  personId: string,
  memberId: string,
  deal: string,
) {
  const api = coreAPI(core);
  const bills = pendingBills(api, personId);
  if (!bills.some((b) => colleaguesOn(api, b, personId).includes(memberId)))
    throw new Error("That is not a colleague who votes on your bill.");
  const kept = { ...dealsSet(api, personId) };
  if (deal === "none") delete kept[memberId];
  else if ((DEALS as readonly string[]).includes(deal))
    kept[memberId] = deal as (typeof DEALS)[number];
  else throw new Error("Unknown deal.");
  prepareAct(api, personId, "talk-to-colleague", { deals: kept });
  return officeView(core, personId);
}

/** What an answer to a waiting duty may be: take it on, turn it down, or let it pass to the character's own judgment. */
type Answer = "issue" | "decline" | "pass";
const ANSWERS: Readonly<
  Record<string, Readonly<Partial<Record<Answer, string>>>>
> = controls.orders.answers;
/** The words on each button, held once however many duties share it. */
const ANSWER_WORDS: Readonly<Record<string, string>> =
  controls.orders.answerWords;

/** The buttons a waiting duty has, each with its words; a duty without them is a fault, never a blank button. */
function answersFor(key: string): { how: Answer; label: string }[] {
  const words = Object.entries(ANSWERS[key] ?? {}) as [Answer, string][];
  if (!words.length) throw new Error(`No answers are worded for ${key}`);
  return words.map(([how, word]) => {
    const label = ANSWER_WORDS[word];
    if (!label) throw new Error(`No button is worded ${word}`);
    return { how, label };
  });
}

/** Everyone an open state post could go to, best first; only someone who may be asked now is offered. */
function postCandidates(core: CoreState, person: string, post: string) {
  const api = coreAPI(core);
  const asks = new Map(
    postAsks(api, person, post).map((a) => [a.personId, a.mayAsk]),
  );
  const names = stateCandidateNames(api, post);
  return stateCandidates(api, person, post)
    .filter((reasons) => asks.get(reasons.candidateId) ?? true)
    .map((reasons) => {
      const who = core.people.get(reasons.candidateId);
      const job = who?.jobId ? core.jobs.get(who.jobId) : undefined;
      return {
        id: reasons.candidateId,
        name:
          names.get(reasons.candidateId) ??
          personName(core, reasons.candidateId),
        job: job && job.endsAt === undefined ? job.title : null,
      };
    });
}

/** The government whose budget a state entry is about, by its id. */
export function governmentFor(api: CoreAPI, jurisdiction: string): string {
  const government = governmentOfJurisdiction(api, jurisdiction);
  if (!government)
    throw new Error(`No government keeps the budget of ${jurisdiction}.`);
  return government.id;
}

/** The office stops with a screen of their own; every other one opens the desk. */
const OWN_SCREEN: ReadonlySet<string> = new Set([
  "office-day.meeting",
  "office-day.desk",
]);

/**
 * The people the duties on the desk are with, in the order it lists them: whoever is in the room
 * while it asks. `reasons` are the open stop's own; with no duty stopped, nobody is.
 */
export function waitingPeople(
  core: CoreState,
  personId: string,
  reasons: readonly string[],
): string[] {
  if (
    !reasons.some(
      (reason) => reason.startsWith("office-day.") && !OWN_SCREEN.has(reason),
    )
  )
    return [];
  const api = coreAPI(core);
  const state = api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)
    ? waitingEntries(api, personId).filter((entry) => entry.stop)
    : [];
  return [
    ...new Set([
      ...dutiesWaiting(api, personId).flatMap((duty) => dutyPeople(core, duty)),
      ...state.flatMap((entry) => stateDutyPeople(core, personId, entry)),
    ]),
  ];
}

/** What waits on the player's answer now, each with its line from the calendar and its buttons. */
export function ordersView(core: CoreState) {
  const api = coreAPI(core);
  const person = controlledPerson(api);
  if (!person) return [];
  const plain = {
    name: null as string | null,
    governmentId: null as string | null,
    candidates: null as ReturnType<typeof postCandidates> | null,
  };
  // The president's day: the budget request and the address to Congress.
  const federal = heldFederal(api).flatMap((key) =>
    key === BUDGET_REQUEST || key === JOINT_ADDRESS
      ? [
          {
            ...plain,
            entryId: key,
            kind: key === BUDGET_REQUEST ? "request" : "joint",
            order: key,
            title: federalDutyLine(
              key === BUDGET_REQUEST ? "budget-request" : "joint-address",
            ),
            governmentId: key === BUDGET_REQUEST ? "US" : null,
            answers: answersFor(
              key === BUDGET_REQUEST ? "budget-request" : "joint-address",
            ),
          },
        ]
      : [],
  );
  const local = dutiesWaiting(api, person).map((duty) => ({
    ...plain,
    entryId: duty.id,
    kind: "duty",
    order: duty.kind,
    title: dutyLine(core, duty),
    governmentId:
      duty.kind === "propose-budget"
        ? (budgetSeason(api, officeHost, person, duty.date)?.governmentId ??
          null)
        : null,
    answers: answersFor(duty.kind),
  }));
  if (!api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID))
    return [...federal, ...local];
  const names = policyNames();
  const brought = pendingGovernorOrders(api, person);
  const state = waitingEntries(api, person)
    .filter((entry) => entry.stop !== null && entry.stop !== undefined)
    .map((entry) => {
      const stop = entry.stop!;
      const order = stop === "executive-order";
      return {
        ...plain,
        entryId: entry.id,
        kind: STATE_PANEL_KINDS[stop] ?? stop,
        order: entry.subject,
        title: stateDutyLine(core, person, entry),
        // The order's own question, worded by the bill catalog's name for it.
        name: order
          ? (names[orderQuestionOf(entry.subject) ?? ""] ?? null)
          : null,
        governmentId:
          stop === "budget-proposal" ? governmentFor(api, entry.subject) : null,
        candidates:
          stop === "appointment"
            ? postCandidates(core, person, entry.subject)
            : null,
        answers: answersFor(
          order &&
            brought.find((row) => row.order === entry.subject)?.revoke === true
            ? "executive-order-revoke"
            : stop,
        ),
      };
    });
  return [...federal, ...local, ...state];
}

/** The short kind the desk panel draws a state stop by, where it isn't the stop's own name. */
const STATE_PANEL_KINDS: Readonly<Record<string, string>> = {
  "budget-proposal": "budget",
  appointment: "post",
  "own-hearing": "hearing",
  "state-of-the-state": "address",
  "executive-order": "order",
};

/** The state duties with no smaller answer: let pass, the governor neither rules nor speaks. */
const ANSWERED_WHOLE: ReadonlySet<string> = new Set([
  "clemency",
  "state-of-the-state",
]);

/** The player's answer to one duty waiting on them. */
export function ordersDecide(
  core: CoreState,
  entryId: string,
  how: string,
  nomineeId?: string,
) {
  const api = coreAPI(core);
  const person = controlledPerson(api);
  if (!person) throw new Error("Choose a resident first.");
  const item = ordersView(core).find((row) => row.entryId === entryId);
  if (!item) throw new Error("Nothing is waiting on you.");
  if (!item.answers.some((row) => row.how === how))
    throw new Error("That is not one of the answers.");
  // Left to the staff: the lines the player set go back with it.
  const setLines = item.governmentId
    ? prioritiesSetBy(api, item.governmentId, person)
    : undefined;
  if (item.governmentId && how === "pass" && setLines)
    clearBudgetPriorities(api, item.governmentId);
  if (item.kind === "duty") {
    if (how === "issue") doDuty(core, person, entryId);
    else if (item.order === "propose-budget")
      leaveToStaff(core, person, entryId);
    else letDutyPass(core, person, entryId);
    return;
  }
  if (item.kind === "request" || item.kind === "joint") {
    if (item.kind === "request")
      if (how === "pass") requestBudget(api, person, undefined, "staff");
      else requestBudget(api, person, setLines ?? {});
    else if (how === "pass") letAddressPass(api, person);
    else deliverAddress(api, person, undefined, "did");
    return;
  }
  const entry = waitingEntries(api, person).find((row) => row.id === entryId)!;
  const take = how === "issue";
  if (how === "pass" && ANSWERED_WHOLE.has(entry.kind)) {
    doEntry(api, entryId, { kind: "passed" });
    return;
  }
  switch (entry.kind) {
    case "budget-proposal":
      doEntry(
        api,
        entryId,
        take
          ? { kind: "budget", changes: setLines ?? {} }
          : { kind: "budget", changes: {}, byRule: true },
      );
      return;
    case "appointment":
      // Naming someone is asking them (brief J): the post stays open on the
      // desk while the sit-down plays, and only their yes seats them.
      if (take && nomineeId) {
        const asked = askHead(core, person, entry.subject, nomineeId);
        doEntry(api, entryId, {
          kind: "appointment",
          personId: nomineeId,
          leave: true,
        });
        return asked;
      }
      // Nobody picked: the governor's own first choice, which is the character's.
      if (take) actOn(api, entry);
      else doEntry(api, entryId, { kind: "appointment", leave: true });
      return;
    case "state-of-the-state":
      // Given by the governor's own priorities.
      doEntry(api, entryId, {
        kind: "address",
        stances: ownPriorities(api, core.people.get(person)!),
      });
      return;
    case "clemency":
      doEntry(api, entryId, { kind: "clemency", grant: take });
      return;
    case "district-office":
      doEntry(api, entryId, { kind: "office-hours", hold: take });
      return;
    case "executive-order":
      doEntry(api, entryId, {
        kind: "order",
        revoke:
          pendingGovernorOrders(api, person).find(
            (row) => row.order === entry.subject,
          )?.revoke ?? false,
        issue: take,
      });
      return;
    default:
      // A sitting or a meeting: there, or away for the day.
      doEntry(api, entryId, { kind: "attend", attend: take });
  }
}

/** The president's open cabinet posts, each with the people it could go to, best first. */
export function nominationsView(core: CoreState) {
  const api = coreAPI(core);
  const person = controlledPerson(api);
  if (!person) return [];
  return nominationsOpen(api, person).map((post) => ({
    post: post.postId,
    title: post.title,
    candidates: post.candidates.map((c) => {
      const who = core.people.get(c.id);
      const job = who?.jobId ? core.jobs.get(who.jobId) : undefined;
      return {
        id: c.id,
        name: personName(core, c.id),
        job: job && job.endsAt === undefined ? job.title : null,
      };
    }),
  }));
}

/** The president names someone to an open post (left unnamed, the president's own first choice), for the Senate to vote on. */
export function nominationDecide(
  core: CoreState,
  post: string,
  nomineeId?: string,
  leave = false,
) {
  const api = coreAPI(core);
  const person = controlledPerson(api);
  if (!person) throw new Error("Choose a resident first.");
  if (leave) leavePostOpen(api, person, post);
  else nominate(api, person, post, nomineeId || undefined);
}
