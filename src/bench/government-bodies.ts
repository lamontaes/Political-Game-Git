/**
 * Politics → Government, one level at a time (owner, Oct 29: drawn as a
 * real game menu). For a level
 * (local, state, federal) and a state, each lawmaking body the screen draws
 * and each executive office, read from the records: the body's room, its
 * members with their party and seat, how the parties split it, its recent
 * roll calls (the record engine's votes, so last term's show from day one),
 * and what is coming up (its next meeting, its bills waiting for the floor,
 * the filing deadline and election day for its seats). Record data only: the
 * screen words every label, and nothing here writes a record.
 */
import { governmentProperName } from "../core2/government-proper-name";
import { addDays, ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import { governmentUnit } from "../core2/reference/government-units";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import {
  OFFICES_MODULE_ID,
  officesOfState,
  seatsOfOffices,
  townSeats,
  type TermRow,
  officeById,
  allOffices,
  allTerms,
  termById,
  termOnSeat,
} from "../core2/modules/offices";
import { chamberLabel } from "./chamber-label";
import { shownParty } from "./shown-party";
import {
  bodyRow,
  floorCountOf,
  floorDateOf,
  LEGISLATURE_MODULE_ID,
  votesOn,
  type BillRow,
  memberKey,
  members as seatedIn,
} from "../core2/modules/legislature";
import {
  familyFactsOf,
  keyPeopleOf,
  RECORD_MODULE_ID,
  VOTE_CAST,
  voteById,
  type VoteRecordRow,
} from "../core2/modules/people";
import type { ContestRow } from "../core2/modules/elections";
import { meetingRule, upcomingMeeting } from "../core2/modules/office-day";
import { billTitleOf, spokenDesignation } from "../english/bill-names";
import { fullName } from "../english/said-as";
import { capitalized } from "../english/plain-words.mjs";
import { questionAbout } from "../english/question-names";
import { backdropFile, faceOf } from "./scene";
import { capitolPlaceFor } from "./backdrop-places";
import { calendarItems } from "./calendar";
import { facePlace, holderFace, homeStateOf } from "./government";
import { personName } from "./legislature";
import { policyNames, relationWord } from "./words";
import {
  historyOf,
  PAST_BILL_VOTED,
  PAST_MODULE_ID,
} from "../core2/past-module";
import { publicKnowledgeOf } from "../core2/past-public";
import { chamberChanges } from "./states";
import {
  headsExecutive,
  headsLocalExecutive,
  nationalExecutive,
} from "../core2/offices-executives";
import { allBills, billById } from "../core2/modules/bodies-reads";
import { allContests, LOCAL_LEVELS } from "../core2/modules/elections";
import { worldRoster } from "../core2/electorate-places";
import { partyName } from "../core2/party-sides";
import { choosesPresident } from "../core2/modules/campaigns";
import {
  corePlaceByJurisdictionId,
  coreStateName,
} from "../core2/place-lookup";
import representation from "../core2/data/offices/federal-representation.json" with { type: "json" };
import controls from "./data/controls.json" with { type: "json" };

/** A town's own government before the county's. */
const LOCAL_ORDER = ["city", "township", "county"];
const ELECTIONS = "core2-elections-v1";
/** A state's seats in Congress, as the offices engine kinds them. */
const CONGRESS_KINDS = new Set(["us-senate", "us-house", "us-house-delegate"]);
/** Two chambers of one size list the lower house first, as their law names them. */
const CHAMBER_ORDER = [
  "legislature-lower",
  "us-house",
  "us-house-delegate",
  "legislature-upper",
  "us-senate",
];
/**
 * How many of a body's recorded roll calls the screen shows, newest first: a page of the term's
 * record. It was 3, and a council that had voted 37 measures in 14 months (San Luis, Arizona,
 * 0463470) showed three; the screen reads the record, so the cap is a page, not a handful.
 */
export const RECENT_VOTES = 50;
/** How many coming dates the screen shows, soonest first. */
const COMING_UP = 4;
/** Noon: rooms are shown in daylight on a reference screen. */
const NOON = 12 * 60;

type Level = "local" | "state" | "federal";
type Api = ReturnType<typeof coreAPI>;
type Office = {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly level: string;
  readonly governmentName: string;
  /** The government's id: a listed unit's ("gus2025:...") or a state's. */
  readonly jurisdiction: string;
  readonly bodyName?: string;
  readonly seats: number;
};
/**
 * A leader's party, from the seat they hold, which may be another state's and
 * so not among the members the page lists.
 */
function leaderParty(api: Api, row: { id: string; officeId: string }) {
  const term = seatedIn(api, row.officeId).find(
    (term) => memberKey(term) === row.id,
  );
  return term ? shownParty(api, term) : null;
}

type SeatRow = {
  readonly office: Office;
  readonly seat: { readonly id: string; readonly district: string | null };
  readonly holder: TermRow | null;
};

/** The room a body or an office works in, painted in daylight. */
function roomFor(office: Office, usps: string | null): string | null {
  try {
    return backdropFile(roomPlace(office, usps), NOON, []).url;
  } catch {
    return null;
  }
}

/** Where a body or an office works, as a painted place. */
function roomPlace(office: Office, usps: string | null): string {
  return office.kind.startsWith("legislature-")
    ? capitolPlaceFor(usps)
    : office.level === "federal"
      ? CONGRESS_KINDS.has(office.kind)
        ? "us-capitol-exterior"
        : "oval-office-standard"
      : office.kind === "governor"
        ? "governor-office"
        : headsLocalExecutive(office.kind)
          ? "mayor-office"
          : office.seats > 1 && office.level === "county"
            ? "county-commission"
            : office.seats > 1
              ? office.seats > 7
                ? "council-chamber-large"
                : "council-chamber-small"
              : office.level === "state"
                ? capitolPlaceFor(usps)
                : "city-hall-exterior";
}

/**
 * The painted room of an office on record (a council's chamber, a state
 * house's capitol), or null where no office has that id. A state office's
 * capitol is its own state's, from the office's jurisdiction.
 */
export function officeRoom(core: CoreState, officeId: string): string | null {
  const api = coreAPI(core);
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return null;
  const office = officeById(api, officeId) as unknown as
    (Office & { jurisdiction?: string }) | undefined;
  if (!office) return null;
  const state = /^US-([A-Z]{2})/.exec(office.jurisdiction ?? "")?.[1] ?? null;
  return roomPlace(office, state ?? homeStateOf(api).key.slice(3));
}

/**
 * The painted room of a government on record: the room of its largest body
 * (a county's board, a town's council), the Capitol for the nation, a state's
 * capitol; null where no office of that government is recorded.
 */
export function governmentRoom(
  core: CoreState,
  governmentId: string,
): { place: string; officeId?: string } | null {
  if (governmentId === "US") return { place: "us-capitol-exterior" };
  const state = /^US-([A-Z]{2})$/.exec(governmentId)?.[1];
  if (state) return { place: capitolPlaceFor(state) };
  const api = coreAPI(core);
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return null;
  const body = (
    allOffices(api) as unknown as (Office & { jurisdiction?: string })[]
  )
    .filter(
      (office) =>
        office.jurisdiction === governmentId ||
        // A county's budget names it by its county code, its offices by
        // their government unit.
        (office.level === "county" &&
          `county:${governmentUnit(office.jurisdiction ?? "")?.countyGeoid}` ===
            governmentId),
    )
    .sort((a, b) => b.seats - a.seats)[0];
  return body ? { place: roomPlace(body, null), officeId: body.id } : null;
}

/** Places whose House member does not vote on final passage (House Rule III), from data. */
const NON_VOTING = new Set(
  Object.keys(
    (representation as unknown as { places: Record<string, unknown> }).places,
  ),
);

/** The party a seat's coarse race elected, once seated (read-only). */
function worldSeatParty(
  api: Api,
  seatId: string,
): { party: string; since: string } | null {
  if (!api.state.modules.has("core2-voting-v1")) return null;
  const row = api
    .moduleState("core2-voting-v1")
    .table("seats")
    .get(seatId) as unknown as { party: string; since: string } | undefined;
  return row && row.since <= api.state.date ? row : null;
}

/**
 * Read-only national party count for the U.S. Senate or U.S. House across all 50 states,
 * using the world's own roster, seated terms, and any coarse races decided in play.
 */
function nationalCongressCounts(api: Api, kind: string) {
  const senate = kind === "us-senate";
  const prefix = senate ? "us-senate" : "us-house";
  const congress = worldRoster(api.state.seed).congress;
  const counts = new Map<string, number>();
  let total = 0;
  for (const [state, seats] of Object.entries(congress)) {
    for (const [seat, parties] of Object.entries(seats)) {
      const isSen = seat === "senate";
      if (isSen !== senate) continue;
      if (!senate && NON_VOTING.has(state)) continue;
      parties.forEach((rosterParty, index) => {
        const seatId = `seat:${state}:${prefix}:${senate ? index : seat.padStart(2, "0")}`;
        const atLargeId = seatId.replace(/:01$/, ":at-large");
        const real = termOnSeat(api, seatId) ?? termOnSeat(api, atLargeId);
        const won = worldSeatParty(api, seatId);
        const party = real
          ? shownParty(api, real)
          : partyName(won?.party ?? rosterParty);
        total += 1;
        if (party) counts.set(party, (counts.get(party) ?? 0) + 1);
      });
    }
  }
  return {
    seats: total,
    vacant: 0,
    parties: [...counts]
      .map(([party, seats]) => ({ party, seats }))
      .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party)),
  };
}

/**
 * Real public executive details read from records (never fabricated): age, term end,
 * known partner/spouse, recorded prior office, and up to three true public positions.
 */
function executiveDetailsOf(
  core: CoreState,
  api: Api,
  viewerId: string,
  holder: TermRow,
  office: Office,
  cardId: string,
) {
  const person = holder.personId ? core.people.get(holder.personId) : undefined;
  const birthDate = person?.birthDate ?? holder.identity?.birthDate ?? null;
  const age = birthDate
    ? ageOnDate(makeIsoDate(birthDate), makeIsoDate(core.date))
    : null;
  // Known partner/spouse from the person's family records, when recorded.
  let spouse: {
    personId: string;
    name: string;
    relation: string | null;
  } | null = null;
  if (person) {
    for (const [id, fact] of familyFactsOf(person)) {
      if (fact.relation !== "partner") continue;
      const kin = core.people.get(id);
      if (kin) {
        spouse = {
          personId: id,
          name: fullName(kin),
          relation: relationWord(core, id, fact.relation),
        };
        break;
      }
    }
  }
  // Recorded prior office: first from career:prior-office history, else a prior completed term.
  let pastOffice: {
    office: string;
    place: string | null;
    year: string | null;
  } | null = null;
  const priorTarget = (holder.personId ?? cardId) as PersonId;
  const priorEvent = historyOf(
    core,
    { person: priorTarget },
    { kinds: ["career:prior-office"] },
  )[0]?.facts;
  if (typeof priorEvent?.office === "string") {
    const label =
      (controls.person.priorOffice as Readonly<Record<string, string>>)[
        priorEvent.office
      ] ?? null;
    if (label) {
      const stateName =
        typeof priorEvent.stateKey === "string"
          ? (coreStateName(priorEvent.stateKey.replace(/^US-/, "")) ?? null)
          : null;
      pastOffice = { office: label, place: stateName, year: null };
    }
  }
  if (!pastOffice) {
    const sameId = (row: TermRow) =>
      (holder.personId && row.personId === holder.personId) ||
      (!holder.personId &&
        row.identity?.givenName === holder.identity?.givenName &&
        row.identity?.familyName === holder.identity?.familyName &&
        row.identity?.birthDate === holder.identity?.birthDate);
    const priorTerm = (allTerms(api) as unknown as TermRow[])
      .filter(
        (row) =>
          row.officeId !== office.id &&
          row.endDate &&
          row.endDate <= holder.startDate &&
          sameId(row),
      )
      .sort((a, b) => (b.endDate ?? "").localeCompare(a.endDate ?? ""))[0];
    if (priorTerm) {
      const priorOfficeRow = officeById(api, priorTerm.officeId) as
        | { title?: string; governmentName?: string; jurisdiction?: string }
        | undefined;
      if (priorOfficeRow?.title) {
        pastOffice = {
          office: priorOfficeRow.title,
          place: priorOfficeRow.governmentName
            ? governmentProperName(
                priorOfficeRow.governmentName,
                priorOfficeRow.jurisdiction ?? "",
              )
            : null,
          year: priorTerm.endDate ? priorTerm.endDate.slice(0, 4) : null,
        };
      }
    }
  }
  // Up to 3 true public positions from past-public knowledge (never fabricated).
  let positions: {
    question: string;
    position: number;
    said: string;
    about: string;
  }[] = [];
  if (core.modules.has(PAST_MODULE_ID) && viewerId) {
    try {
      const known =
        publicKnowledgeOf(api, viewerId, cardId) ??
        (holder.personId
          ? publicKnowledgeOf(api, viewerId, holder.personId)
          : null);
      if (known?.positions?.length) {
        positions = known.positions
          .map((stand) => {
            const about = questionAbout(stand.question);
            return about
              ? {
                  question: stand.question,
                  position: stand.position,
                  said: capitalized(about),
                  // As said mid-sentence, after "For" or "Against".
                  about,
                }
              : null;
          })
          .filter((p): p is NonNullable<typeof p> => p !== null)
          .slice(0, 3);
      }
    } catch {
      positions = [];
    }
  }
  return {
    age,
    endDate: holder.endDate ?? null,
    spouse,
    pastOffice,
    positions,
  };
}

/** A seat's holder as a member card reads them: face, name, party and seat (never how they feel about the viewer: owner, Oct 29). */
function memberOf(
  core: CoreState,
  api: Api,
  viewerId: string,
  row: SeatRow,
  place: string,
  ownSeats: ReadonlySet<string>,
  withExecutiveDetails = false,
) {
  const holder = row.holder;
  if (!holder) return null;
  const faceInfo = holderFace(core, holder, place);
  return {
    seatId: row.seat.id,
    district: row.seat.district,
    name: `${holder.identity.givenName} ${holder.identity.familyName}`,
    party: shownParty(api, holder),
    serviceStart: holder.serviceStart ?? holder.startDate,
    own: ownSeats.has(row.seat.id),
    ...faceInfo,
    ...(withExecutiveDetails
      ? executiveDetailsOf(
          core,
          api,
          viewerId,
          holder,
          row.office,
          faceInfo.cardId,
        )
      : {}),
  };
}

/** How the parties split a body's held seats, largest first. */
function partiesOf(members: readonly { party: string | null }[]) {
  const counts = new Map<string, number>();
  for (const m of members)
    if (m.party) counts.set(m.party, (counts.get(m.party) ?? 0) + 1);
  return [...counts]
    .map(([party, seats]) => ({ party, seats }))
    .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));
}

/**
 * A federal chamber is the nation's one body: its floor writes each roll and
 * holds each bill under the nation's own id for it (`federal:us-house`), not
 * under the state seat's office row a page draws it from. The data link is the
 * body row's chamber id; a local or state body has none.
 */
function nationChamberOf(api: Api, officeId: string): string | undefined {
  return bodyRow(
    (officeById(api, officeId) as { kind?: string } | undefined)?.kind ?? "",
  )?.chamberId;
}

/** Resolve a recorded voter key (personId, official:<termId>, or official:seat:...) to a display name and clickable cardId. */
function voterInfo(
  core: CoreState,
  api: Api,
  voterKey: string,
): { cardId: string; name: string } | null {
  const person = core.people.get(voterKey);
  if (person) {
    return {
      cardId: voterKey,
      name: fullName(person),
    };
  }
  const term = termById(api, voterKey.replace(/^official:/, ""));
  if (term) {
    return {
      cardId: term.personId ?? `official:${term.id}`,
      name: fullName(term.identity),
    };
  }
  const fallback = personName(core, voterKey);
  return fallback && fallback !== voterKey
    ? { cardId: voterKey, name: fallback }
    : null;
}

/** Extract real recorded yes/no voters for one measure in a body (never inferred). */
function recordedVotersFor(
  core: CoreState,
  api: Api,
  bill: BillRow | undefined,
  votes: readonly VoteRecordRow[],
  pastPosition: number | null,
  bodies: ReadonlySet<string>,
  bodyMembers: ReadonlySet<string>,
): {
  yes: { cardId: string; name: string }[];
  no: { cardId: string; name: string }[];
} {
  const yes: { cardId: string; name: string }[] = [];
  const no: { cardId: string; name: string }[] = [];
  const seen = new Map<string, typeof yes>();
  const add = (target: typeof yes, key: string) => {
    const info = voterInfo(core, api, key);
    if (!info) return;
    const previous = seen.get(info.cardId);
    if (previous) {
      // Contradictory entries establish neither side. Suppress both even
      // if a later row repeats one of them.
      if (previous !== target) {
        const at = previous.findIndex((v) => v.cardId === info.cardId);
        if (at >= 0) previous.splice(at, 1);
      }
      return;
    }
    seen.set(info.cardId, target);
    target.push(info);
  };
  if (bill && api.state.modules.has(LEGISLATURE_MODULE_ID)) {
    for (const row of votesOn(api, bill.id)) {
      // Match floorCountOf: other chambers, desk actions and overrides are separate votes.
      if (
        !("chamber" in row) ||
        typeof row.chamber !== "string" ||
        !bodies.has(row.chamber)
      )
        continue;
      if ("override" in row && row.override) continue;
      if (bodyMembers.size && !bodyMembers.has(row.memberId)) continue;
      if (row.vote === "yes") add(yes, row.memberId);
      else if (row.vote === "no") add(no, row.memberId);
    }
    if (seen.size) return { yes, no };
  }
  // For past measures, only map each voter's side when the measure's recorded direction (+1/-1) is known.
  if (pastPosition === 1 || pastPosition === -1) {
    for (const row of votes) {
      const side = row.stance.position * pastPosition;
      if (side > 0) add(yes, row.personId);
      else if (side < 0) add(no, row.personId);
    }
  }
  return { yes, no };
}

/** Only a recorded voter ID establishes a representative's vote. Names and seats can be shared. */
export function representativeVotes(
  members: readonly { cardId: string; name: string }[],
  recorded: {
    yes: readonly { cardId: string }[];
    no: readonly { cardId: string }[];
  },
) {
  const yes = new Set(recorded.yes.map((v) => v.cardId));
  const no = new Set(recorded.no.map((v) => v.cardId));
  const result: { cardId: string; name: string; vote: "yes" | "no" }[] = [];
  for (const { cardId, name } of members) {
    if (!cardId || yes.has(cardId) === no.has(cardId)) continue;
    result.push({ cardId, name, vote: yes.has(cardId) ? "yes" : "no" });
  }
  return result;
}

/**
 * A body's latest recorded roll calls, newest first. This term's come from
 * the floor, with the count the legislature's own roll call made (the
 * members' record rows hold each member's side of each section, not the
 * count); last term's come from the town's history, counted yes and no from
 * its voters' stances, since the record keeps whether those passed.
 */
export function recentVotesOf(
  api: Api,
  officeId: string,
  ownMembers: readonly { cardId: string; seatId: string; name: string }[] = [],
  bodyMemberIds: ReadonlySet<string> = new Set(),
) {
  if (!api.state.modules.has(RECORD_MODULE_ID)) return [];
  const core = api.state as CoreState;
  const nationId = nationChamberOf(api, officeId);
  const bodies = new Set(nationId ? [officeId, nationId] : [officeId]);
  // The body's votes, as the one history reader tells them: those before day
  // one, then those in play, each in the order the record keeps them (a read
  // of one source keeps its order, so two bills voted the same day stay in
  // the order they were taken up).
  const measures = new Map<string, VoteRecordRow[]>();
  for (const body of bodies)
    for (const from of ["past", "played"] as const)
      for (const event of historyOf(
        core,
        { nation: true },
        { kinds: [VOTE_CAST], about: body, from },
      )) {
        const row = voteById(api, event.id);
        if (row?.body === body)
          measures.set(row.billId, [...(measures.get(row.billId) ?? []), row]);
      }
  // Last term's bills, with the whole roll call the world kept: a body whose
  // members all took their seats since has them here and no member rows.
  const kept = new Map(
    historyOf(
      core,
      { nation: true },
      { kinds: [PAST_BILL_VOTED], about: officeId, from: "past" },
    )
      .filter((event) => event.facts?.officeId === officeId)
      .map((event) => [
        event.facts!.billId!,
        {
          question: event.facts!.question!,
          position: event.facts!.position
            ? Number(event.facts!.position)
            : null,
          date: event.date as string,
          passed: event.facts!.passed === "true",
          yes: Number(event.facts!.yes),
          no: Number(event.facts!.no),
        },
      ]),
  );
  for (const id of kept.keys()) if (!measures.has(id)) measures.set(id, []);
  const hasBills = api.state.modules.has(LEGISLATURE_MODULE_ID);
  const names = policyNames();
  return [...measures]
    .map(([billId, all]) => {
      const past = kept.get(billId);
      // A bill with several sections leaves a record per question; the date
      // and the past count read the first question's, one row per voter.
      const question = past?.question ?? all[0]!.stance.question;
      const votes = all.filter((v) => v.stance.question === question);
      const date =
        past?.date ?? votes.reduce((d, v) => (v.date > d ? v.date : d), "");
      const bill = (hasBills ? billById(api, billId) : undefined) as unknown as
        BillRow | undefined;
      // This term's bill: the floor's own count, and whether the body
      // carried it, as the floor decided (a tie broken against it or a
      // cloture shortfall fails a bill more voted for).
      const counted = bill
        ? (floorCountOf(api, billId, officeId) ??
          (nationId ? floorCountOf(api, billId, nationId) : null))
        : null;
      // A past measure: the roll call the world kept, the seats' earlier
      // holders counted with the members.
      const passed = counted
        ? counted.carried
        : past
          ? past.passed
          : votes.some((v) => v.passed === true);
      // A measure with no kept roll call (a past measure from a world saved
      // before it was kept): voters split by the sign of their stance on the
      // measure's question; the side that carried a passed measure is its yes.
      const plus = votes.filter((v) => v.stance.position > 0).length;
      const minus = votes.length - plus;
      const larger = Math.max(plus, minus);
      const smaller = Math.min(plus, minus);
      const yes = counted
        ? counted.yes
        : past
          ? past.yes
          : passed
            ? larger
            : smaller;
      const no = counted
        ? counted.no
        : past
          ? past.no
          : passed
            ? smaller
            : larger;
      const recorded = recordedVotersFor(
        core,
        api,
        bill,
        votes,
        past?.position ?? null,
        bodies,
        bodyMemberIds,
      );
      const minoritySide = passed ? recorded.no : recorded.yes;
      const minority =
        yes > 0 && no > 0 && minoritySide.length > 0
          ? minoritySide.map((v) => v.name)
          : [];
      const ownVotes = representativeVotes(ownMembers, recorded);
      return {
        billId,
        officeId,
        date,
        number: bill?.number ?? null,
        // A bill the legislature still holds has a paper to open; a past measure has none.
        openable: Boolean(bill),
        hasRollCall: recorded.yes.length + recorded.no.length > 0,
        title: bill
          ? (billTitleOf(bill)?.title ?? null)
          : (names[question] ?? null),
        passed,
        yes,
        no,
        minority,
        ownVotes,
      };
    })
    .filter((m) => m.title)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT_VOTES);
}

/** Read-only recorded roll call for one past or played measure in a body (for "How they voted"). */
export function voteRollCall(
  core: CoreState,
  officeId: string,
  billId: string,
) {
  const api = coreAPI(core);
  if (!api.state.modules.has(RECORD_MODULE_ID) || !officeId || !billId)
    return null;
  const office = officeById(api, officeId) as unknown as Office | undefined;
  const nationId = nationChamberOf(api, officeId);
  const bodies = new Set(nationId ? [officeId, nationId] : [officeId]);
  const all: VoteRecordRow[] = [];
  for (const body of bodies)
    for (const from of ["past", "played"] as const)
      for (const event of historyOf(
        core,
        { nation: true },
        { kinds: [VOTE_CAST], about: body, from },
      )) {
        const row = voteById(api, event.id);
        if (row?.body === body && row.billId === billId) all.push(row);
      }
  const pastEvent = historyOf(
    core,
    { nation: true },
    { kinds: [PAST_BILL_VOTED], about: officeId, from: "past" },
  ).find(
    (event) =>
      event.facts?.officeId === officeId && event.facts?.billId === billId,
  );
  const hasBills = api.state.modules.has(LEGISLATURE_MODULE_ID);
  const bill = (hasBills ? billById(api, billId) : undefined) as unknown as
    BillRow | undefined;
  const question = pastEvent?.facts?.question ?? all[0]?.stance.question ?? "";
  const votes = all.filter((v) => v.stance.question === question);
  const pastPosition = pastEvent?.facts?.position
    ? Number(pastEvent.facts.position)
    : null;
  const recorded = recordedVotersFor(
    core,
    api,
    bill,
    votes,
    pastPosition,
    bodies,
    new Set(),
  );
  const counted = bill
    ? (floorCountOf(api, billId, officeId) ??
      (nationId ? floorCountOf(api, billId, nationId) : null))
    : null;
  const names = policyNames();
  const title = bill
    ? (billTitleOf(bill)?.title ?? null)
    : (names[question] ?? null);
  if (!title) return null;
  const date =
    (pastEvent?.date as string | undefined) ??
    votes.reduce((d, v) => (v.date > d ? v.date : d), "");
  const passed = counted
    ? counted.carried
    : pastEvent
      ? pastEvent.facts?.passed === "true"
      : votes.some((v) => v.passed === true);
  const yesCount = counted
    ? counted.yes
    : pastEvent
      ? Number(pastEvent.facts?.yes ?? recorded.yes.length)
      : recorded.yes.length;
  const noCount = counted
    ? counted.no
    : pastEvent
      ? Number(pastEvent.facts?.no ?? recorded.no.length)
      : recorded.no.length;
  return {
    billId,
    officeId,
    chamber: office?.bodyName ?? office?.title ?? "",
    title,
    date,
    passed,
    yesCount,
    noCount,
    yes: recorded.yes,
    no: recorded.no,
  };
}

/**
 * What is coming up for a body: its next regular meeting, its bills waiting
 * for the floor, and the filing deadline and election day for its seats,
 * soonest first.
 */
function comingUpFor(
  core: CoreState,
  api: Api,
  office: Office,
  calendar: ReturnType<typeof calendarItems>,
) {
  const items: {
    date: string;
    kind: string;
    title: string | null;
    billId?: string;
    number?: string;
    law?: string;
  }[] = [];
  const meeting = office.seats > 1 ? upcomingMeeting(api, office.id) : null;
  if (meeting) items.push({ date: meeting.date, kind: "meeting", title: null });
  // A federal bill waits for the floor under the nation's chamber id.
  const nationId = nationChamberOf(api, office.id);
  const bodyIds = new Set(nationId ? [office.id, nationId] : [office.id]);
  if (api.state.modules.has(LEGISLATURE_MODULE_ID))
    for (const bill of allBills(api) as unknown as BillRow[]) {
      if (!bodyIds.has(bill.bodyOfficeId) || bill.status !== "drafted")
        continue;
      const date = floorDateOf(api, bill.id) ?? meeting?.date ?? null;
      if (!date) continue;
      const section = bill.provisions[0] as
        | {
            policyId?: string;
            question?: string;
            line?: string;
            series?: string;
          }
        | undefined;
      items.push({
        date,
        kind: "bill",
        billId: bill.id,
        title: billTitleOf(bill)?.title ?? null,
        // Said with its form's word ("Ordinance 2025-11"), never bare.
        number: spokenDesignation(bill.number, bill.form.kind),
        // The law the bill changes, for a bill no title was composed for.
        law:
          section?.series ??
          section?.question ??
          (section?.line ? `budget-line:${section.line}` : undefined),
      });
    }
  // The filing deadline and election day for the body's seats: the
  // calendar's own lines (the English engine's words), for its contests.
  const contests = new Set(
    api.state.modules.has(ELECTIONS)
      ? (allContests(api) as unknown as ContestRow[])
          .filter((c) => c.officeId === office.id)
          .map((c) => c.id)
      : [],
  );
  for (const item of calendar)
    if (
      (item.kind === "election" || item.kind === "filing-deadline") &&
      item.recordIds.some((id) => contests.has(id))
    )
      items.push({ date: item.date, kind: item.kind, title: item.line });
  const seen = new Set<string>();
  return items
    .filter((i) => i.date >= core.date)
    .filter((i) => {
      const key = `${i.date}:${i.kind}:${i.number ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, COMING_UP);
}

/**
 * The bodies and executive offices of one level that Politics → Government
 * draws for a viewer: local (the bodies and officers over their town), state
 * or federal (their own state's, or another state's when one is named).
 */
export function governmentBodies(
  core: CoreState,
  viewerId: string,
  level: Level,
  stateKey = "",
) {
  const api = coreAPI(core);
  const home = homeStateOf(api);
  const state = stateKey || home.key;
  const usps = state.startsWith("US-") ? state.slice(3) : null;
  const place = facePlace(core, viewerId);
  const town = townSeats(api) as unknown as SeatRow[];
  const ownSeats = new Set(town.map((row) => row.seat.id));
  // The viewer's own members, as the key people name them ("your state
  // representative"), where a seat's record does not say it covers the town.
  const key = core.people.has(viewerId)
    ? keyPeopleOf(core, viewerId as never)
    : [];
  const ownIds = new Set(
    key
      .filter((row) => row.reasons.some((r) => r.startsWith("own-")))
      .map((row) => row.id),
  );
  // Real home place names for the bottom area tabs (town, county, state).
  const viewer = viewerId ? core.people.get(viewerId) : undefined;
  const localTownOffice = town.find(
    (r) => r.office.level === "city" || r.office.level === "township",
  )?.office;
  const localCountyOffice = town.find(
    (r) => r.office.level === "county",
  )?.office;
  const townPlace = viewer
    ? (corePlaceByJurisdictionId(viewer.placeId as never)?.displayName ?? null)
    : null;
  const placeNames = {
    town: localTownOffice
      ? governmentProperName(
          localTownOffice.governmentName,
          localTownOffice.jurisdiction,
        )
      : townPlace,
    county: localCountyOffice
      ? governmentProperName(
          localCountyOffice.governmentName,
          localCountyOffice.jurisdiction,
        )
      : null,
    state: home.name,
  };
  // The seats this level draws: a local level's are the town's own; a state
  // or federal level's are every seat of that state's offices at the level.
  // The nation's own offices (the President, the Vice President) are no
  // state's: a federal level reads them from the offices table beside the
  // state's members of Congress.
  const national =
    level === "federal"
      ? (allOffices(api) as unknown as Office[]).filter((o) =>
          nationalExecutive(o.kind),
        )
      : [];
  const rows: SeatRow[] =
    level === "local"
      ? town.filter((row) => LOCAL_LEVELS.has(row.office.level))
      : (seatsOfOffices(api, [
          ...officesOfState(api, state).filter((o) =>
            level === "federal" ? o.level === "federal" : o.level === "state",
          ),
          ...(national as unknown as ReturnType<typeof officesOfState>),
        ]) as unknown as SeatRow[]);
  const byOffice = new Map<string, SeatRow[]>();
  for (const row of rows)
    byOffice.set(row.office.id, [...(byOffice.get(row.office.id) ?? []), row]);
  const calendar = calendarItems(core, viewerId);
  // Each chamber's leaders (a Speaker, a majority leader), by the chamber's
  // kind: the key people the opening found for this viewer.
  const leaders = key.filter((row) => row.leads);
  const view = (seats: SeatRow[]) => {
    const office = seats[0]!.office;
    const isExecutive = !(office.seats > 1 || CONGRESS_KINDS.has(office.kind));
    const members = seats
      .map((row) =>
        memberOf(
          core,
          api,
          viewerId,
          row,
          place,
          ownSeats,
          isExecutive && headsExecutive(office.kind),
        ),
      )
      .filter((m): m is NonNullable<typeof m> => m !== null)
      .map((m) => (ownIds.has(m.cardId) ? { ...m, own: true } : m))
      .sort(
        (a, b) =>
          Number(b.own) - Number(a.own) ||
          (a.district ?? "").localeCompare(b.district ?? "", undefined, {
            numeric: true,
          }) ||
          a.name.localeCompare(b.name),
      );
    const rule = office.seats > 1 ? meetingRule(api, office.id) : null;
    const leading = leaders
      .filter(
        (row) =>
          row.officeKind === office.kind &&
          (office.level !== "state" || !row.stateKey || row.stateKey === state),
      )
      .map((row) => ({
        cardId: row.id,
        name: row.name,
        party: leaderParty(api, row),
        post: row.leads!.post,
        face: place
          ? (faceOf(core, row.id, place) ??
            (row.id.startsWith("official:")
              ? faceOf(core, row.id.slice(9), place)
              : null))
          : null,
      }));
    const nationalCounts = CONGRESS_KINDS.has(office.kind)
      ? nationalCongressCounts(api, office.kind)
      : null;
    const ownMembers = members.filter((m) => m.own);
    const bodyMemberIds = new Set(members.map((m) => m.cardId));
    return {
      officeId: office.id,
      kind: office.kind,
      // The head of the level's executive branch (a mayor, a governor).
      chief: headsExecutive(office.kind),
      title: office.title,
      // A local body by its own name ("Latimer Board of Aldermen"); a state
      // chamber or an office by its title, its government named apart.
      name: chamberLabel(office, office.bodyName ?? office.title),
      government: governmentProperName(
        office.governmentName,
        office.jurisdiction,
      ),
      level: office.level,
      seats: seats.length,
      vacant: seats.filter((row) => !row.holder).length,
      ...(nationalCounts
        ? {
            chamberSeats: nationalCounts.seats,
            chamberVacant: nationalCounts.vacant,
            chamberParties: nationalCounts.parties,
          }
        : {}),
      picture: roomFor(office, usps),
      members,
      leaders: leading,
      parties: partiesOf(members),
      meeting: rule && {
        intervalDays: rule.intervalDays,
        weekday: rule.weekday,
        weeksOfMonth: rule.weeksOfMonth,
      },
      // Another state's chamber passes its changes as law rows with their
      // counts, not as bills: those are its recent votes, each with a roll call.
      recentVotes: [
        ...recentVotesOf(
          api,
          office.id,
          ownMembers,
          CONGRESS_KINDS.has(office.kind) ? new Set() : bodyMemberIds,
        ),
        ...chamberChanges(core, office.id).map((change) => ({
          billId: null,
          officeId: office.id,
          lawId: change.lawId,
          date: change.date,
          number: null,
          openable: false,
          hasRollCall: true,
          rollCall: true,
          title: policyNames()[change.series] ?? null,
          repealed: !change.enacted,
          passed: true,
          yes: change.yes,
          no: change.no,
          minority: [] as string[],
          ownVotes: [] as {
            cardId: string;
            name: string;
            vote: "yes" | "no";
          }[],
        })),
      ]
        .filter((v) => v.title)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, RECENT_VOTES),
      comingUp: comingUpFor(core, api, office, calendar),
    };
  };
  const offices = [...byOffice.values()];
  // A body of several seats makes laws; a one-seat office is an executive
  // or an officer. A member of Congress's chamber is several seats even when
  // the state sends one (a delegate), so it is kinded by its office.
  const lawmaking = (seats: SeatRow[]) =>
    seats[0]!.office.seats > 1 || CONGRESS_KINDS.has(seats[0]!.office.kind);
  // The viewer's own bodies first, the town's before the county's.
  const order = (seats: SeatRow[]) =>
    (seats.some((row) => ownSeats.has(row.seat.id)) ? 0 : 10) +
    (LOCAL_ORDER.indexOf(seats[0]!.office.level) + 1);
  const legislative = offices
    .filter(lawmaking)
    .sort(
      (a, b) =>
        order(a) - order(b) ||
        b.length - a.length ||
        CHAMBER_ORDER.indexOf(a[0]!.office.kind) -
          CHAMBER_ORDER.indexOf(b[0]!.office.kind),
    )
    .map(view);
  // On Federal, a place with no U.S. Senators (D.C., territories) still sees the U.S. Senate's
  // national composition and leader, with zero own senators (preserving institutional differences).
  if (level === "federal" && !legislative.some((b) => b.kind === "us-senate")) {
    const senCounts = nationalCongressCounts(api, "us-senate");
    const senLeaders = leaders
      .filter((row) => row.officeKind === "us-senate")
      .map((row) => ({
        cardId: row.id,
        name: row.name,
        party: leaderParty(api, row),
        post: row.leads!.post,
        face: place
          ? (faceOf(core, row.id, place) ??
            (row.id.startsWith("official:")
              ? faceOf(core, row.id.slice(9), place)
              : null))
          : null,
      }));
    legislative.push({
      officeId: "federal:us-senate",
      kind: "us-senate",
      chief: false,
      title: controls.person.priorOffice["us-senate"],
      name: controls.politics.usSenate.replace(/\b\w/g, (c) => c.toUpperCase()),
      government: controls.metrics.nation,
      level: "federal",
      seats: 0,
      vacant: 0,
      chamberSeats: senCounts.seats,
      chamberVacant: senCounts.vacant,
      chamberParties: senCounts.parties,
      picture: null,
      members: [],
      leaders: senLeaders,
      parties: [],
      meeting: null,
      recentVotes: recentVotesOf(api, "federal:us-senate"),
      comingUp: [],
    });
  }
  return {
    level,
    date: core.date,
    // A coming date's window, so the screen can say "this week" from records.
    through: addDays(makeIsoDate(core.date), 7),
    state: { key: state, own: state === home.key },
    placeNames,
    choosesPresident: choosesPresident(home.key),
    legislative,
    // The chief executive first, the town's before the county's.
    executive: offices
      .filter((seats) => !lawmaking(seats))
      .sort(
        (a, b) =>
          Number(headsExecutive(b[0]!.office.kind)) -
            Number(headsExecutive(a[0]!.office.kind)) || order(a) - order(b),
      )
      .map(view),
  };
}
