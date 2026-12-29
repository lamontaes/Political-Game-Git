import { shownParty } from "./shown-party";
import { pageAt } from "../director/pages/spots";
import controls from "./data/controls.json" with { type: "json" };
import { lastTimeOf } from "./last-time";
import { raceTitle } from "./race-words";
import { saidOffice, spokenOffice } from "./filing-office-said";
import { properName } from "../director/words";
import { ageOnDate } from "../core2/kernel/dates";
import { parameter } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import { isFeeLevelSeries } from "../core2/fee-levels";
import { AMOUNT_SERIES, lawHere } from "../core2/modules/laws";
import { BUDGETS_MODULE_ID, governments } from "../core2/modules/budgets";
import { purchaseTaxes } from "../core2/modules/purchase-tax";
import { keyPeopleOf } from "../core2/modules/people";
import { faceOf, scenePlace, type PersonFace } from "./scene";
import {
  officeById,
  whoHolds,
  officesOfState,
  servingTermsOf,
  pastElections,
  seatsOfOffices,
  termById,
  townSeats,
} from "../core2/modules/offices";
import {
  officeJobsOf,
  OFFICE_DAY_MODULE_ID,
} from "../core2/modules/office-day";
import { choosesPresident, parsePlatform } from "../core2/modules/campaigns";
import { federalOffices } from "../core2/modules/offices";
import { corePlaceStateIdentities } from "../core2/place-lookup";
import { lawChain } from "../core2/modules/laws";
import { repealFor } from "./legislature";
import { LAW_SERIES } from "../core2/laws-in-force";
import {
  announceCandidacy,
  type AnnounceWay,
  atLargeGroup,
  campaigning,
  checkEligibility,
  fileCandidacy,
  filingOfficeFor,
  filingOf,
  filingRulesFor,
  filingsInContest,
  filingsOfPerson,
  filingPartyFor,
  filingForParty,
  filingWindowOpens,
  playerContests,
  notYourOfficeWhy,
  playerFilingBar,
  seatIsAnotherDistrict,
  type ContestRow,
  contestOf,
  allContests,
} from "../core2/modules/elections";
import {
  candidateIdentity,
  petitionNeededHere,
  resultOf,
} from "../core2/modules/voting";
import {
  LOCAL_LEVELS,
  PARTIES_MODULE_ID,
  partiesHere,
  partyTie,
  playerRaceReachable,
} from "../core2/modules/elections";
import {
  joinParty,
  nextPartyMeeting,
  partyAgreement,
  partyMemberIds,
  partyStands,
} from "../core2/modules/campaigns";
import { policyNames } from "./words";
import { questionAbout } from "../english/question-names";
import type { CoreAPI, CoreState } from "../core2/types";
import { ownRace } from "./results";

/** A state's seats in Congress, as the offices engine kinds them. */
const CONGRESS_KINDS = new Set(["us-senate", "us-house"]);

/** The key-people reasons Politics lists, in the order it lists them. */
const POLITICS_KEY_ORDER: readonly string[] = [
  "own-us-senator",
  "own-us-representative",
  "own-state-legislator",
  "own-council-member",
  "president",
  "vice-president",
  "chamber-leader",
];

const ELECTIONS = "core2-elections-v1";

/**
 * The parties here and the one the person belongs to, with the tie's record
 * id and how their views sit against the party's today (-1 to 1). Null where
 * the town has no parties module. A person with no tie files unaffiliated.
 */
function partyView(core: CoreState, personId: string) {
  if (!core.modules.has(PARTIES_MODULE_ID)) return null;
  const api = coreAPI(core);
  const parties = partiesHere(api);
  const tie = core.people.has(personId) ? partyTie(api, personId) : null;
  const member = parties.find((row) => row.id === tie?.partyId);
  return {
    parties: parties.map((row) => ({
      id: row.id,
      name: row.name,
      leaderId: row.leaderId,
      canAsk:
        !!row.leaderId &&
        !!core.people.get(row.leaderId)?.alive &&
        typeof pageAt(
          {
            core,
            playerId: personId,
            themId: row.leaderId,
            recordId: row.id,
            byPhone: false,
            at: { date: core.date, minuteOfDay: 0, outing: false },
          },
          "party",
        ) === "object",
    })),
    member:
      tie && member
        ? {
            tieId: tie.id,
            partyId: member.id,
            organizationId: member.organizationId,
            name: member.name,
            since: tie.since,
            agreement: partyAgreement(api, personId),
          }
        : null,
  };
}

/** The player joins a party: the tie is made and read by filing and loyalty. */
export function joinPartyAs(
  core: CoreState,
  personId: string,
  partyId: string,
) {
  joinParty(coreAPI(core), personId, partyId);
  return partyView(core, personId);
}

/**
 * Every sitting member one state sends to a level's legislature, for the
 * Politics screen's filter: its own legislature's chambers at the state level,
 * its U.S. senators and representatives at the federal level. The offices
 * engine seats them the first time anything reads them; each seat comes with
 * its holder. None for a key that is not a state or territory.
 */
export function stateLegislators(
  core: CoreState,
  stateKey: string,
  level: "state" | "federal" = "state",
) {
  if (!corePlaceStateIdentities().some((s) => s.jurisdictionKey === stateKey))
    return [];
  const api = coreAPI(core);
  const chambers = officesOfState(api, stateKey).filter((office) =>
    level === "federal"
      ? CONGRESS_KINDS.has(office.kind)
      : office.kind.startsWith("legislature-"),
  );
  return seatsOfOffices(api, chambers).map(({ office, seat, holder }) => ({
    officeId: office.id,
    title: office.title,
    level: office.level,
    government: office.governmentName,
    seatId: seat.id,
    district: seat.district,
    holder: holder && {
      termId: holder.id,
      personId: holder.personId,
      ...holderFace(core, holder, facePlace(core, core.playerId ?? undefined)),
      givenName: holder.identity.givenName,
      familyName: holder.identity.familyName,
      party: shownParty(api, holder),
    },
  }));
}

/** The states and territories the Politics screen can show, by name. */
export function politicsStates() {
  return corePlaceStateIdentities().map((s) => ({
    key: s.jurisdictionKey,
    name: s.name,
  }));
}

/**
 * The government screen's records for one person: the law in force where
 * they live, who holds each seat over them, and the open contests with the
 * filing office's rules checked for them today. Record data only.
 */
/** The winner of a seat's decided race who takes office later, if any. */
function electOf(api: ReturnType<typeof coreAPI>, seatId: string) {
  for (const contest of api
    .moduleState(ELECTIONS)
    .table("contests")
    .query("bySeat", [seatId]) as unknown as ContestRow[]) {
    const result = resultOf(api, contest.id);
    if (!result?.winnerId || !result.takesOffice) continue;
    if (result.takesOffice <= api.state.date) continue;
    const who = candidateIdentity(api, result.winnerId);
    return {
      personId: result.winnerId,
      name: who ? `${who.givenName} ${who.familyName}` : result.winnerId,
      contestId: contest.id,
      takesOffice: result.takesOffice,
    };
  }
  return null;
}

/**
 * The room a viewer's faces are drawn for: the same figure the People map
 * draws (faceOf); no room when the viewer is not a full person.
 */
export function facePlace(
  core: CoreState,
  viewerId: string | undefined,
): string {
  return viewerId && core.people.has(viewerId)
    ? scenePlace(core, viewerId).place
    : "";
}

/**
 * An officeholder's headshot: by their person id when they live here, else
 * by their term (looksOf reads a named official's identity from it). The
 * card id is what a click opens: the person, or `official:<term>` for a
 * named official not filled in (memberKey's form).
 */
export function holderFace(
  core: CoreState,
  holder: { id: string; personId?: string | null },
  place: string,
): { cardId: string; face: PersonFace | null } {
  const cardId = holder.personId ?? `official:${holder.id}`;
  return {
    cardId,
    face: place ? faceOf(core, holder.personId ?? holder.id, place) : null,
  };
}

let namedQuestions: Record<string, string> | undefined;
// Engineering page size: how many of a party's positions its page lists.
const STANDS_FOR_LISTED = 3;

/**
 * What each party's page tells, from the records: its chair (the party's
 * leader record), how many members it has here (its ties joined to its
 * organization), the town's next party meeting (the calendar's pending work),
 * and the questions it takes the strongest side on (its position on each
 * platform question, as the campaign stances read it). A field the records
 * do not hold is null, and the page says so.
 */
function partyFacts(core: CoreState, place: string) {
  if (!core.modules.has(PARTIES_MODULE_ID)) return {};
  const api = coreAPI(core);
  const meeting = nextPartyMeeting(api);
  // Only a question the game words by name is listed; a bare key is never shown.
  const named = (namedQuestions ??= policyNames());
  return Object.fromEntries(
    partiesHere(api).map((row) => {
      const chair = row.leaderId ? core.people.get(row.leaderId) : undefined;
      const stands = partyStands(
        api,
        row,
        (question) => !!named[question],
        STANDS_FOR_LISTED,
      );
      return [
        row.name.trim().toLowerCase(),
        {
          chair: chair
            ? {
                name: `${chair.givenName} ${chair.familyName}`,
                ...holderFace(
                  core,
                  { id: chair.id, personId: chair.id },
                  place,
                ),
              }
            : null,
          members: partyMemberIds(api, row.id).length,
          nextMeeting: meeting,
          standsFor: stands.map((stand) => ({
            ...stand,
            said: questionAbout(stand.question),
          })),
        },
      ];
    }),
  );
}

export function governmentView(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const place = facePlace(core, personId);
  const filings = filingsOfPerson(api, personId);
  const seats = townSeats(api).map((row) =>
    row.holder
      ? {
          ...row,
          holder: { ...row.holder, party: shownParty(api, row.holder) },
        }
      : row,
  );
  // Who sets each level's law: the government its seats name ("Texas").
  const governmentOf = new Map<string, string>();
  for (const { office } of seats)
    if (!governmentOf.has(office.level))
      governmentOf.set(office.level, office.governmentName);
  // A level with no seat on the town's ballot still has its government in the
  // budgets: a rate names who sets it there too.
  if (core.modules.has(BUDGETS_MODULE_ID))
    for (const row of governments(api))
      if (!governmentOf.has(row.level))
        governmentOf.set(row.level, properName(row.name));
  // The tier a seat is listed under on the Politics screens: a state or
  // federal office is its own; every other level is local.
  const tierOf = (level: string) =>
    level === "state" || level === "federal" ? level : "local";
  // How many seats each party holds, by office and over all the town sees.
  const partySeatsByOffice: Record<string, { party: string; seats: number }[]> =
    {};
  const seatsByParty = new Map<string, { name: string; title: string }[]>();
  for (const { office, holder } of seats) {
    if (!holder?.party) continue;
    const counts = (partySeatsByOffice[office.id] ??= []);
    const row = counts.find((c) => c.party === holder.party);
    if (row) row.seats += 1;
    else counts.push({ party: holder.party, seats: 1 });
    seatsByParty.set(holder.party, [
      ...(seatsByParty.get(holder.party) ?? []),
      {
        name: `${holder.identity.givenName} ${holder.identity.familyName}`,
        title: office.title,
        // Their headshot and the id a click opens, as every person row has.
        ...holderFace(core, holder, place),
      },
    ]);
  }
  // The town's actual receipts, across all sales since play began. Only a
  // registered tax or exemption can connect an issue to this account.
  const town = core.modules.has(BUDGETS_MODULE_ID)
    ? governments(api).find((g) => g.level === "city")
    : undefined;
  const tax = town
    ? purchaseTaxes(core).get("sales-tax:" + town.id)
    : undefined;
  const receipts =
    tax && tax.from <= core.date && (!tax.endedAt || tax.endedAt > core.date)
      ? {
          collectedMinor: tax.collectedMinor,
          since: core.startedAt,
          series: [
            ...(tax.laws ?? []).map((l) => l.key),
            ...(tax.exemptions ?? []).flatMap((e) =>
              e.lawKey ? [e.lawKey] : [],
            ),
          ],
        }
      : null;
  const race = ownRace(core, personId);
  return {
    date: core.date,
    partySeatsByOffice,
    receipts,
    parties: [...seatsByParty].map(([party, held]) => ({ party, seats: held })),
    partyFacts: partyFacts(core, place),
    // Every law in force here: the amounts, then each policy question a level
    // has a law on, answered yes or no.
    law: lawHere(api).map((row) => ({
      said: questionAbout(row.series),
      series: row.series,
      yesNo:
        !AMOUNT_SERIES.includes(row.series) && !isFeeLevelSeries(row.series),
      // An additive tax is each level's own law; the screen lists them apart.
      additive: LAW_SERIES[row.series] === "additive",
      value: row.value,
      unit: row.unit,
      estimate: row.estimate,
      governing: row.governing,
      levels: row.levels.map((level) => ({
        ...level,
        government: governmentOf.get(level.level) ?? null,
        // The Repeal action the law page shows: the player's own office
        // that can repeal at this level, or the bodies that hold the power.
        repeal: level.row
          ? repealFor(core, personId, row.series, level.level)
          : null,
      })),
      pending: row.pending,
    })),
    // Whether the person serves in any office at all, the town's or not (a member of Congress
    // from another district): the Your office tab opens for them (legislation, item 7).
    holdsOffice: servingTermsOf(api, personId).length > 0,
    seats: seats.map(({ office, seat, holder }) => ({
      officeId: office.id,
      title: office.title,
      level: office.level,
      tier: tierOf(office.level),
      government: office.governmentName,
      // A local seat's body as its record names it, place included ("Eolia
      // Board of Trustees"); a state chamber's name ("Senate") leaves its
      // government's name in place.
      body: LOCAL_LEVELS.has(office.level) ? (office.bodyName ?? null) : null,
      seatId: seat.id,
      district: seat.district,
      // The seat's elections, oldest first, each named by the term it seated.
      // Only races the world ran: the history before the opening carries an
      // average share for the office, not a count, so it is not shown.
      elections: pastElections(api, seat.id).filter(
        (e) => termById(api, e.termId)?.reached !== "in office at the opening",
      ),
      // Who won the seat's last race and has not taken office yet.
      elect: electOf(api, seat.id),
      holder: holder && {
        termId: holder.id,
        personId: holder.personId,
        ...holderFace(core, holder, place),
        givenName: holder.identity.givenName,
        familyName: holder.identity.familyName,
        party: holder.party,
        startDate: holder.startDate,
        serviceStart: holder.serviceStart ?? holder.startDate,
        elected: holder.elected ?? null,
        endDate: holder.endDate,
        endEstimated: holder.endEstimated,
        reached: holder.reached,
      },
    })),
    keyPeople: core.people.has(personId)
      ? politicsKeyPeople(core, personId, place)
      : [],
    // The player files only for the offices player-offices.json lists (owner, Oct 29); the rest run in the world.
    contests: playerContests(api).map((contest) => ({
      contest,
      // The office as people say it, one name for the counter and Travel.
      filingOffice: {
        ...filingOfficeFor(api, contest.id),
        said:
          saidOffice(filingOfficeFor(api, contest.id).filedWith, [
            {
              title: contest.title,
              seat: {
                bodyName: officeById(api, contest.officeId)?.bodyName ?? null,
              },
            },
          ]) ?? spokenOffice(filingOfficeFor(api, contest.id).filedWith),
      },
      checks: core.people.has(personId)
        ? checkEligibility(api, personId, contest.id)
        : [],
      // The signatures the clerk would ask of a filing with no party; none
      // means the race goes straight onto the ballot (the one rule, read
      // from the elections and voting engines, not a second one).
      signaturesAsked: petitionNeededHere(
        api,
        contest,
        filingRulesFor(api, contest, "independent").petition,
        null,
      ),
    })),
    filings,
    nextFiling: nextFiling(core),
    // The newest race the person ran in that has a result, for its seat's row.
    ownRace: race && { ...race, tier: tierOf(race.level) },
    ofVotingAge: ofVotingAge(core, personId),
    party: partyView(core, personId),
    // The player's own state, by name, for the State and Federal filter.
    homeState: homeStateOf(api),
  };
}

/** The state the player's town is in: its key, its name and what its laws are called. */
export function homeStateOf(api: ReturnType<typeof coreAPI>) {
  const key = lawChain(api).stateKey;
  const state = corePlaceStateIdentities().find(
    (row) => row.jurisdictionKey === key,
  );
  return {
    key,
    name: state?.name ?? key,
    levelWord: state?.levelWord ?? "State",
  };
}

/**
 * The race a player could next file for here: the open filing with the
 * soonest deadline, or else the filing that opens soonest, with the office
 * that takes it. The Politics guide reads it.
 */
function nextFiling(core: CoreState) {
  const api = coreAPI(core);
  const today = core.date;
  const opensOn = (c: ContestRow) =>
    c.filingOpens && c.filingOpens > today ? c.filingOpens : today;
  const party = filingPartyFor(api);
  const next = (allContests(api) as unknown as ContestRow[])
    .map((c) => ({
      ...c,
      filingDeadline: filingForParty(api, c, party).deadline,
    }))
    .filter((c) => c.filingDeadline >= today)
    .sort(
      (a, b) =>
        opensOn(a).localeCompare(opensOn(b)) ||
        a.filingDeadline.localeCompare(b.filingDeadline),
    )[0];
  if (!next) return null;
  return {
    contestId: next.id,
    title: next.title,
    filedWith: filingOfficeFor(
      api,
      next.id,
      filingForParty(api, next, party).side,
    ).filedWith,
    filingOpens: opensOn(next),
    filingDeadline: next.filingDeadline,
    primaryDate: next.primaryDate,
    electionDate: next.electionDate,
    // Dates read from no law or official calendar are shown as estimates.
    estimated: next.basis !== "read",
  };
}

/**
 * Where a candidate stands, as filed: each stand on the filing record
 * ("question=1" for, "question=-1" against), with what it is about in the
 * question's own plain words (data/english/question-names.json `about`: "a
 * lawyer for tenants facing eviction"), never by a catalog's name; null where
 * the bank has none (the screen then names the question).
 */
export function filedStands(platform: readonly string[]) {
  return parsePlatform(platform).map((stand) => ({
    ...stand,
    said: questionAbout(stand.question),
  }));
}

/**
 * The town's next local ballot: each city, township or county seat on it,
 * with every candidate who filed, by the filing records. A race whose filing
 * is still open says when it closes; the screen marks one with a single name
 * as unopposed and one with none as unfilled.
 */
export function localRaces(core: CoreState) {
  const api = coreAPI(core);
  if (!core.modules.has(ELECTIONS)) return { date: null, races: [] };
  // The town's own races, and above it the ones the player could run in (the engine's
  // one rule, `playerRaceReachable`): a state legislature's and Congress's seats at home.
  const ahead = (allContests(api) as unknown as ContestRow[]).filter(
    (contest) => contest.electionDate >= core.date,
  );
  // Above the town, only each such office's next election: the page lists a coming ballot,
  // never the same seat again for every year the engine has scheduled.
  const nextAbove = nextOwnContests(
    api,
    ahead.filter((contest) => !LOCAL_LEVELS.has(contest.level)),
  );
  const contests = ahead.filter(
    (contest) => LOCAL_LEVELS.has(contest.level) || nextAbove.has(contest.id),
  );
  // The town's next ballot day is its own local elections' (the day the page names); a state or
  // federal race the player could run in joins it by its office's own next election below.
  const date = contests
    .filter((contest) => LOCAL_LEVELS.has(contest.level))
    .reduce<string | null>(
      (first, contest) =>
        !first || contest.electionDate < first ? contest.electionDate : first,
      null,
    );
  // The viewer's room, for the candidates' headshots (the same faces the
  // People map draws).
  const place = facePlace(core, core.playerId ?? undefined);
  // A body's at-large seats up together are one race (the voting engine
  // counts them together and seats the top finishers, `atLargeGroup`): the
  // screen shows it once, as its first contest, the one the player files for,
  // with everyone filed for any of its seats.
  // The nearest election's races, and each office the player runs for at its
  // own next election, so the player sees when they can file for theirs
  // wherever it falls.
  const ownNextContests = nextOwnContests(api, contests);
  const races = contests
    .filter(
      (contest) =>
        contest.electionDate === date || ownNextContests.has(contest.id),
    )
    // A body elected by district shows the viewer their own district's seat,
    // never the others (owner, Nov 16).
    .filter((contest) => !seatIsAnotherDistrict(api, contest.id))
    .map((contest) => ({ contest, group: atLargeGroup(api, contest) }))
    .filter(({ contest, group }) => group[0]!.id === contest.id)
    .map(({ contest, group }) => {
      const filers = group
        .flatMap((seat) => filingsInContest(api, seat.id))
        // Everyone running: filed, and announced while the window is ahead
        // (owner, Nov 17: "other people should be able to announce").
        .filter(campaigning)
        .map((row) => {
          const who = candidateIdentity(api, row.personId);
          return {
            filingId: row.id,
            personId: row.personId,
            // The office they hold in this town's governments today, if any.
            holds:
              townSeats(api).find(
                (held) => held.holder?.personId === row.personId,
              )?.office.title ?? null,
            // Said they are running; files when the window opens.
            announced: row.status === "announced",
            // The id a click opens and their face: a resident by their
            // person, a named official by their term (holderFace's rule).
            ...holderFace(
              core,
              { id: row.personId, personId: row.personId },
              place,
            ),
            name: who ? `${who.givenName} ${who.familyName}` : null,
            party: row.party ?? null,
            // Their views as filed: each stance on the filing record
            // ("question=1" for, "question=-1" against).
            stances: filedStands(row.platform),
          };
        })
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
      const { side, deadline } = filingForParty(
        api,
        contest,
        filingPartyFor(api),
      );
      const office = filingOfficeFor(api, contest.id, side);
      const bar = playerFilingBar(api, contest.id);
      // The player's announcement for this race, while it waits for its
      // window (owner, Nov 17: "Run now, file on the date").
      const announced = core.playerId
        ? group.some(
            (seat) =>
              filingOf(api, `filing:${seat.id}:${core.playerId}`)?.status ===
              "announced",
          )
        : false;
      const party = filingPartyFor(api);
      const checks = core.playerId
        ? checkEligibility(api, core.playerId, contest.id, party)
        : [];
      const cannotFile = cannotFileFor(checks);
      const holderId = whoHolds(api, contest.seatId)?.personId;
      const pay =
        holderId && core.modules.has(OFFICE_DAY_MODULE_ID)
          ? officeJobsOf(api, holderId).find(
              (job) => job.seatId === contest.seatId && !job.endedOn,
            )
          : undefined;
      return {
        contestId: contest.id,
        title: raceTitle(contest.title, contest.district),
        // Whose office it is, so the page names it with its place.
        place: officeById(api, contest.officeId)?.governmentName ?? null,
        district: contest.district ?? null,
        // How many seats the race fills, and every contest it counts.
        seats: group.length,
        contestIds: group.map((seat) => seat.id),
        electionDate: contest.electionDate,
        filingDeadline: deadline,
        // The day filing opens, from the contest's record: null where the
        // place's records give no opening day.
        filingOpens: contest.filingOpens ?? null,
        filingClosed: deadline < core.date,
        // Filing is open today: the office takes a filing for it, by the
        // elections engine's one window (`filingWindowOpen`).
        filingOpen:
          core.date >= filingWindowOpens(contest) && core.date <= deadline,
        // Where a filing for it is made, for the hot link to the office.
        filedWith: office?.filedWith ?? null,
        // Whether the player may run for it (the offices the player runs
        // for, player-offices.json): the screen offers to file only then.
        playerMayFile: bar === null,
        // Whether the player may announce for it now and file when its
        // window opens: the window is still ahead and nothing else bars them.
        mayAnnounce:
          !announced &&
          bar === "window-not-open" &&
          !cannotFile &&
          playerFilingBar(api, contest.id, undefined, true) === null,
        announced,
        // Why it is not offered, from the clerk's own check (null when it is);
        // a race of an office the player does not run for says so.
        bar,
        // Which of the office rule's two causes closes it, and the home's own offices the player runs
        // for instead, by title, so the page says why and where to run (crew list #9747, item 3a).
        barWhy: whyNotYours(api, contest.id),
        // What kind of office it is, so the page names a county's offices as
        // the county's, and groups the player's own offices first.
        officeLevel: officeLevelOf(api, contest.officeId),
        // The first rule that stops the player filing, other than the dates
        // (the window shows those): the page says it plainly and offers no
        // filing, from the same eligibility check the clerk reads.
        cannotFile,
        eligibility: checks
          .filter((c) => c.rule === "minimum-age" || c.rule === "residency")
          .map(({ rule, required, actual }) => ({ rule, required, actual })),
        signaturesAsked: petitionNeededHere(
          api,
          contest,
          filingRulesFor(api, contest, side).petition,
          party,
        ),
        annualPayMinor: pay?.annualMinor ?? null,
        // The last election for the seat, from its holder's term record.
        lastTime: lastTimeOf(api, contest.id),
        filers,
      };
    })
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title) ||
        a.contestId.localeCompare(b.contestId),
    );
  return { date, races };
}

/**
 * Who Politics names as key, in the order the player reads them: their own
 * members first (U.S. senators, U.S. representative, state legislators,
 * council member), then the President and Vice President, then the person who
 * leads each chamber, named by that post and chamber. The opening's other key
 * people, the rest of the state's legislators, stay reachable behind the
 * State filter (`stateLegislators`), so this list is not a roll of the
 * legislature.
 */
function politicsKeyPeople(core: CoreState, personId: string, place: string) {
  const api = coreAPI(core);
  const stateName = new Map(
    corePlaceStateIdentities().map((s) => [s.jurisdictionKey, s.name]),
  );
  const order = (reasons: readonly string[]) =>
    Math.min(
      ...reasons.map((reason) => {
        const i = POLITICS_KEY_ORDER.indexOf(reason);
        return i < 0 ? POLITICS_KEY_ORDER.length : i;
      }),
    );
  return keyPeopleOf(core, personId)
    .filter((row) => order(row.reasons) < POLITICS_KEY_ORDER.length)
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        order(a.row.reasons) - order(b.row.reasons) || a.index - b.index,
    )
    .map(({ row }) => {
      const own = row.reasons.some((reason) => reason.startsWith("own-"));
      // A member of Congress sits in their own state's seat, which this
      // world may not have loaded (a territory's world has no Senate seat at
      // all): the office is read from that state's federal offices, without
      // seating them, so a read-only screen makes no record.
      const office = (officeById(api, row.officeId) ??
        (row.stateKey
          ? federalOffices(row.stateKey, "", core.date)
              .map((entry) => entry.office)
              .find((o) => o.kind === row.officeKind)
          : undefined)) as unknown as
        { governmentName?: string; title?: string } | undefined;
      return {
        personId: row.id,
        resident: core.people.has(row.id),
        // Their headshot, by person or by the term a named official's id names.
        face: place
          ? faceOf(
              core,
              row.id.startsWith("official:") ? row.id.slice(9) : row.id,
              place,
            )
          : null,
        name: row.name,
        officeTitle: row.officeTitle || (office?.title ?? ""),
        stateKey: row.stateKey,
        own,
        post: row.leads?.post ?? null,
        // The chamber a leader leads, by its record's name, and the state a
        // member of Congress serves, so a leader from elsewhere never reads
        // as the player's own member.
        chamber: row.leads ? (office?.governmentName ?? null) : null,
        stateName:
          row.leads && !own && row.stateKey
            ? (stateName.get(row.stateKey) ?? null)
            : null,
        // The President and Vice President are known to everyone, but a
        // territory's voters do not choose them (owner ruling, Oct 19).
        chosenByHere: row.reasons.some(
          (reason) => reason === "president" || reason === "vice-president",
        )
          ? choosesPresident(lawChain(api).stateKey)
          : null,
        reasons: row.reasons,
      };
    });
}

/** Whether the person is old enough to vote today. */
function ofVotingAge(core: CoreState, personId: string): boolean {
  const person = core.people.get(personId);
  return Boolean(
    person && ageOnDate(person.birthDate, core.date) >= parameter("votingAge"),
  );
}

/** The rules that stop a filing for reasons about the person, not the calendar. */

/**
 * Why the player cannot file for a race, as record data (the rule, what it
 * asks and what the records show), or null where nothing but the dates stands
 * in the way.
 */
function cannotFileFor(
  checks: ReturnType<typeof checkEligibility>,
): { rule: string; required: string; actual: string; metOn?: string } | null {
  const unmet = checks.find(
    (row) =>
      !row.met &&
      row.rule !== "already-filed" &&
      row.rule !== "filing-deadline",
  );
  return unmet
    ? {
        rule: unmet.rule,
        required: unmet.required,
        actual: unmet.actual,
        // The day a missing age is met, so the page says when they can file.
        ...(unmet.metOn ? { metOn: unmet.metOn } : {}),
      }
    : null;
}

/**
 * For each office the player runs for, its contests on the first election day
 * after today (the clerk's own check says which offices: not "not-your-office").
 */
function nextOwnContests(
  api: CoreAPI,
  contests: readonly ContestRow[],
): Set<string> {
  const first = new Map<string, string>();
  for (const contest of contests)
    if (
      playerRaceReachable(api, contest.id) &&
      (!first.has(contest.officeId) ||
        contest.electionDate < first.get(contest.officeId)!)
    )
      first.set(contest.officeId, contest.electionDate);
  return new Set(
    contests
      .filter((c) => first.get(c.officeId) === c.electionDate)
      .map((c) => c.id),
  );
}

/** The office rule's cause for a closed office, with the titles of the home's offices the player runs for instead. */
function whyNotYours(
  api: CoreAPI,
  contestId: string,
): { why: string; instead: string[] } | null {
  const why = notYourOfficeWhy(api, contestId);
  if (!why) return null;
  const titles = why.insteadIds.flatMap((id) => {
    const title = officeById(api, id)?.title;
    return title ? [title] : [];
  });
  return { why: why.why, instead: [...new Set(titles)] };
}

/** The level of the office a contest is for (city, county, township, state, federal). */
function officeLevelOf(api: CoreAPI, officeId: string): string {
  return officeById(api, officeId)?.level ?? "";
}

/**
 * Announce for a race whose filing has not opened (owner, Nov 17: "Run now,
 * file on the date"): the same bar and the same platform and party as a
 * filing at the counter, through the elections engine's announcement.
 */
export function announceForOffice(
  core: CoreState,
  personId: string,
  contestId: string,
  /** The way the announcement was made and who was told, where a scene staged one (`ANNOUNCE_WAYS`). */
  how: { way?: AnnounceWay; toldIds?: readonly string[] } = {},
) {
  const api = coreAPI(core);
  const bar = playerFilingBar(api, contestId, undefined, true);
  if (bar)
    throw new Error(
      (controls.localRaces.refusal as Record<string, string>)[bar] ??
        controls.localRaces.refusal["not-your-office"],
    );
  const contest = contestOf(api, contestId) as unknown as
    ContestRow | undefined;
  if (!contest) throw new Error(controls.localRaces.refusal["not-your-office"]);
  // The party the player is tied to, as the counter's filing reads it.
  const parties = core.modules.has(PARTIES_MODULE_ID) ? partiesHere(api) : [];
  const tie = parties.length ? partyTie(api, personId) : null;
  const party = parties.find((row) => row.id === tie?.partyId)?.name ?? null;
  return announceCandidacy(api, {
    personId,
    contestId,
    // Announcing sets no stands: the player's platform is their own to set
    // (Where I stand, `setPlatformStand`).
    platform: [],
    party,
    ...(how.way ? { way: how.way } : {}),
    ...(how.toldIds ? { toldIds: how.toldIds } : {}),
  });
}

export function fileForOffice(
  core: CoreState,
  personId: string,
  contestId: string,
  choices: { platform?: readonly string[]; party?: string | null } = {},
) {
  const api = coreAPI(core);
  // One reason per real cause, from the clerk's own check.
  const party =
    choices.party === undefined ? filingPartyFor(api, personId) : choices.party;
  const bar = playerFilingBar(api, contestId, undefined, false, true, party);
  // Only the three bars a player's page shows have words; the others (another district's seat, another town's office, a second seat of a body already filed for) are never listed as a race to file, so a caller gets the generic words.
  if (bar)
    throw new Error(
      (controls.localRaces.refusal as Record<string, string>)[bar] ??
        controls.localRaces.refusal["not-your-office"],
    );
  // Stands handed in are the filing's; none handed in, the announced filing's
  // own stay and a first filing starts with none. The player's platform is
  // their own to set (Where I stand), never read off their views here.
  return fileCandidacy(api, {
    personId,
    contestId,
    ...(choices.platform?.length ? { platform: choices.platform } : {}),
    party,
  });
}
