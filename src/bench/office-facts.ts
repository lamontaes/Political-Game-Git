/**
 * Everything on record behind what waits on an officeholder: a bill to sign, the people who come to
 * office hours, a job to fill, a plea for clemency, a committee's day and tomorrow's vote. One call
 * reads it for whoever the player is, so no screen or talk works a fact out again. Each fact is the
 * record's own; one that should be there and isn't is an error naming it, never a blank.
 */
import { governments } from "../core2/modules/budgets";
import {
  appointmentHeld,
  headCandidates,
  postsToFill,
  stateCandidates,
  stateCandidateWork,
  statePostsToFill,
} from "../core2/modules/executive";
import {
  casesOpenFor,
  type CaseRow as ResidentCase,
} from "../core2/modules/constituent-cases";
import { crimeRecord } from "../core2/modules/corruption";
import {
  castChairHearing,
  chairHears,
  chamberNow,
  committeeAgendaOn,
  floorAgendaOn,
  memberKey,
  members,
  type BillRow,
} from "../core2/modules/legislature";
import {
  controlledPerson,
  deskWaiting,
  OFFICE_DAY_STATE_MODULE_ID,
  stateDaysAhead,
  type StateDayEntry,
} from "../core2/modules/office-day";
import { pressPostOf } from "../core2/modules/press";
import { promisesOf } from "../core2/modules/promises";
import { termsOfSentence } from "../core2/modules/justice";
import { addDays, ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import { postAsks } from "../core2/modules/serve-asks";
import { pronounSetOfGender, pronounWords } from "../english/pronoun-words";
import { committeeHeading } from "./office-duties";
import { personWorkOf, workHeld } from "../core2/person-work";
import { coreAPI, personOrFillIn } from "../core2/state";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import { billStage } from "./bill-stage";
import { employerName } from "./card";
import { billPaper, personName } from "./legislature";
import { faceOf, scenePlace } from "./scene";

/** The error for a fact the records should hold: what is missing, and on which record. */
const missing = (what: string, record: string) =>
  new Error(`Missing from the record: ${what}, on ${record}`);

/** A fact the records should hold: the value, or an error naming what is missing. */
function onRecord<T>(
  value: T | null | undefined,
  what: string,
  record: string,
): T {
  if (value === null || value === undefined || value === "")
    throw missing(what, record);
  return value;
}

/** Someone by their id and name. */
const who = (core: CoreState, id: string) => {
  const name = personName(core, id);
  if (name === id) throw missing("a name", id);
  return { personId: id, name };
};

/** A bill: its number, whose it is, and what it does in one sentence. */
function billFacts(core: CoreState, bill: BillRow) {
  const paper = billPaper(core, bill.id);
  const { spoken } = paper;
  // A bill is listed by its short name; one with no named policy has only its full title.
  const title = paper.shortTitle ?? paper.title;
  // A bill nothing is known of but its number has only that for a title.
  if (title === spoken) throw missing("what a bill does", bill.id);
  return {
    billId: bill.id,
    number: spoken,
    does: title,
    sponsor: who(core, bill.sponsorId),
  };
}

/** The player's open word on a bill: for or against, and who they gave it to. */
function promisedOn(core: CoreState, api: CoreAPI, me: string, bill: BillRow) {
  const questions = new Set(bill.provisions.map((row) => row.question));
  return promisesOf(api, me)
    .filter(
      (row) =>
        row.holderId === me &&
        row.outcome === "open" &&
        (row.billId === bill.id ||
          (row.question !== undefined && questions.has(row.question))),
    )
    .map((row) => ({
      to: who(core, row.otherId),
      side: onRecord(row.side, "the side promised", row.id),
      since: row.since,
    }));
}

/** A bill passed and on the desk. */
function toSign(core: CoreState, api: CoreAPI, me: string) {
  return deskWaiting(api).map((bill) => {
    const votes = billStage(core, bill.id, me).floor.flatMap(
      ({ chamberTitle, yes, no, other }) =>
        [...yes, ...no, ...other].map((row) => ({
          chamber: chamberTitle,
          ...who(core, row.memberId),
          vote: row.vote,
        })),
    );
    if (!votes.length) throw missing("the vote that passed a bill", bill.id);
    return {
      kind: "bill-to-sign" as const,
      ...billFacts(core, bill),
      votes,
      promised: promisedOn(core, api, me, bill),
      lastDay: onRecord(
        (bill as BillRow & { signBy?: string }).signBy,
        "the last day to sign",
        bill.id,
      ),
    };
  });
}

/** The number behind a problem someone brings. */
function numberBehind(core: CoreState, row: ResidentCase) {
  const kept = (key: string) => onRecord(row.facts[key], key, row.id);
  switch (row.problem) {
    case "looking-for-work":
      return { monthsOfSavings: Number(kept("cushionMonths")) };
    case "paid-under-minimum-wage":
      return {
        hourlyMinor: Number(kept("hourlyMinor")),
        lawMinor: Number(kept("floorMinor")),
      };
    case "rent-notice":
      return { owedMinor: Number(kept("owedMinor")), payBy: kept("cureBy") };
    case "family-in-custody": {
      const id = String(kept("relativeId"));
      const { custody } = termsOfSentence(
        coreAPI(core),
        String(kept("custodyId")),
      );
      return { relative: who(core, id), release: custody.until };
    }
  }
}

/** Everyone who has brought the officeholder a problem, soonest answer first. */
function officeHours(core: CoreState, api: CoreAPI, me: string) {
  const { place } = scenePlace(core, me);
  // Someone who has died or gone isn't coming.
  const people = casesOpenFor(api, me).flatMap((row) => {
    // Seeing them is meeting them: one still in the town's count is filled in, the same person every time.
    const person = personOrFillIn(core, row.personId as PersonId);
    if (!person?.alive) return [];
    return [
      {
        caseId: row.id,
        ...who(core, person.id),
        face: onRecord(faceOf(core, person.id, place), "a face", person.id),
        problem: row.problem,
        ...numberBehind(core, row),
        answerBy: row.respondBy,
      },
    ];
  });
  return people.length ? [{ kind: "office-hours" as const, people }] : [];
}

/** The job someone holds now and who it is with; "none" for someone who holds none. */
export function workOf(core: CoreState, personId: string) {
  const person = core.people.get(personId);
  if (!person) throw missing("the person", personId);
  const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
  if (job && job.endsAt === undefined)
    return {
      title: onRecord(job.title, "the title of a job", job.id),
      // Work paid from outside the town names no employer.
      employer:
        employerName(core, job.organizationId) ?? ("out of town" as const),
    };
  // Work that is no job on the town's books: a seat, an appointed post, a post at an outlet, or the
  // work they do where they live.
  const api = coreAPI(core);
  const [office] = personWorkOf(core, personId).offices;
  if (office)
    return {
      title: office.title,
      employer: onRecord(
        office.governmentName,
        "whose office it is",
        office.officeId,
      ),
    };
  const post = appointmentHeld(api, personId);
  if (post)
    return {
      title: post.title,
      employer: onRecord(
        governments(api).find((row) =>
          [row.id, row.jurisdictionId].includes(post.government),
        )?.name,
        "whose post it is",
        post.id,
      ),
    };
  const press = pressPostOf(api, personId);
  if (press) return { title: press.title, employer: press.outlet };
  const kept = workHeld(core, personId);
  return kept
    ? { title: kept.title, employer: "out of town" as const }
    : ("none" as const);
}

/** Each open job the officeholder fills, and what everyone it could go to does now; nobody, where nobody there could take it. */
function jobsToFill(core: CoreState, api: CoreAPI, me: string) {
  /** Whether someone who turned the officeholder down may be asked again. */
  const asks = (post: string) => {
    const kept = new Map(
      postAsks(api, me, post).map((a) => [a.personId, a.mayAsk]),
    );
    return (id: string) => kept.get(id) ?? true;
  };
  const town = postsToFill(api, me).map((post) => {
    const mayAsk = asks(post.key);
    return {
      kind: "job-to-fill" as const,
      post: post.key,
      title: post.title,
      candidates: headCandidates(api, post.key).map(({ candidateId }) => ({
        ...who(core, candidateId),
        work: workOf(core, candidateId),
        mayAsk: mayAsk(candidateId),
      })),
    };
  });
  const state = statePostsToFill(api, me).map((post) => {
    // Someone drawn from the state's people is read as they were drawn, not filled in to be shown.
    const drawn = stateCandidateWork(api, post.key);
    const mayAsk = asks(post.key);
    return {
      kind: "job-to-fill" as const,
      post: post.key,
      title: post.title,
      candidates: stateCandidates(api, me, post.key).map(({ candidateId }) => {
        const far = drawn.get(candidateId);
        return {
          ...(far
            ? { personId: candidateId, name: far.name, work: far.work }
            : { ...who(core, candidateId), work: workOf(core, candidateId) }),
          mayAsk: mayAsk(candidateId),
        };
      }),
    };
  });
  return [...town, ...state];
}

/** A prisoner's plea: what they did, what they said in court, and the term. */
function plea(core: CoreState, api: CoreAPI, entry: StateDayEntry) {
  const { custody, sentence, trial } = termsOfSentence(api, entry.subject);
  const prisoner = core.people.get(custody.personId)!;
  const said = pronounWords(
    prisoner.looks?.pronouns ?? pronounSetOfGender(prisoner.looks?.gender),
  );
  return {
    age: ageOnDate(prisoner.birthDate, core.date),
    object: said?.object ?? "them",
    kind: "clemency" as const,
    date: entry.date,
    entryId: entry.id,
    ...who(core, custody.personId),
    crimes: trial.crimeIds.map((id) => {
      const crime = onRecord(crimeRecord(api, id), "the crime", id);
      return {
        crime: crime.kind,
        date: crime.date,
        amountMinor: crime.amountMinor,
        with: who(
          core,
          crime.offererId === custody.personId
            ? crime.officialId
            : crime.offererId,
        ),
      };
    }),
    pleadedGuilty: trial.plea,
    namedInCourt: (trial.testifiedAgainst ?? []).map((id) => who(core, id)),
    sentenceMonths: sentence.custodyMonths,
    servedDays: days(custody.from, core.date),
    fineMinor: sentence.fineMinor,
    finePaidMinor: sentence.finePaidMinor,
    release: custody.until,
  };
}

const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** One of the player's committees on the day it meets: every bill before it, and in the player's own chair whether each is heard. */
function committee(
  core: CoreState,
  api: CoreAPI,
  me: string,
  entry: StateDayEntry,
) {
  const at = entry.subject.lastIndexOf(":");
  const chamber = entry.subject.slice(0, at);
  const name = entry.subject.slice(at + 1);
  return {
    kind: "committee" as const,
    date: entry.date,
    entryId: entry.id,
    chamber,
    committee: name,
    heading: committeeHeading(entry.subject),
    bills: committeeAgendaOn(api, entry.date)
      .filter((row) => row.chamber === chamber && row.committee === name)
      .map(({ bill }) => {
        const { chair, castHear, heard } = chairHears(api, bill, chamber);
        const yours = memberKey(chair) === me;
        return {
          ...billFacts(core, bill),
          chair: who(core, memberKey(chair)),
          /** In the player's own chair: whether it is heard, and whether they said so or it is their lean. */
          hearing: yours ? { heard, chosen: castHear !== undefined } : null,
        };
      }),
  };
}

/** Tomorrow's votes in a body the player sits in: who has told them how they will vote, and the aide's guess. */
function votes(core: CoreState, api: CoreAPI, me: string) {
  const date = addDays(makeIsoDate(core.date), 1);
  const mine = floorAgendaOn(api, date).filter((bill) =>
    members(api, chamberNow(api, bill)).some((term) => memberKey(term) === me),
  );
  return mine.map((bill) => {
    const { told, aide, yours } = billStage(core, bill.id, me);
    return {
      kind: "vote" as const,
      date,
      ...billFacts(core, bill),
      told: told.map(({ memberId, side, date }) => ({
        ...who(core, memberId),
        side,
        date,
      })),
      aide: onRecord(aide, "the aide's guess", bill.id),
      mayChoose: yours.mayChoose,
      chosen: yours.chosen ?? null,
      promised: promisedOn(core, api, me, bill),
    };
  });
}

/**
 * Everything waiting on the player's office today and in the week ahead, with every fact behind it:
 * a mayor's, a governor's and a legislator's alike, each from the records its own engine keeps.
 */
export function officeFacts(
  core: CoreState,
  // The player's person. A life just begun has no day played, so no control record yet.
  me: string | undefined = controlledPerson(coreAPI(core)),
) {
  const api = coreAPI(core);
  if (!me) return [];
  const ahead = api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)
    ? stateDaysAhead(api, me, core.date, addDays(makeIsoDate(core.date), 7))
    : [];
  const of = (kind: StateDayEntry["kind"]) =>
    ahead.filter((entry) => entry.kind === kind);
  return withFaces(core, me, [
    ...toSign(core, api, me),
    ...votes(core, api, me),
    ...of("clemency").map((entry) => plea(core, api, entry)),
    ...[...of("committee"), ...of("interim-committee")].map((entry) =>
      committee(core, api, me, entry),
    ),
    ...jobsToFill(core, api, me),
    ...officeHours(core, api, me),
  ]);
}

/**
 * The same facts with each person's face, read where the player stands. Someone
 * known only from the state's count has no looks on record and gets none.
 */
function withFaces<T>(core: CoreState, me: string, facts: T): T {
  const { place } = scenePlace(core, me);
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== "object") return value;
    const row = value as Record<string, unknown>;
    const out = Object.fromEntries(
      Object.entries(row).map(([key, held]) => [
        key,
        key === "face" ? held : walk(held),
      ]),
    );
    if (typeof row.personId === "string" && !("face" in row))
      out.face = faceOf(core, row.personId, place);
    return out;
  };
  return walk(facts) as T;
}

/** The chair's word on one bill before the player's own committee: hear it, or hold it back. */
export function decideHearing(core: CoreState, billId: string, hear: boolean) {
  const api = coreAPI(core);
  const me = controlledPerson(api);
  const before = Array.from({ length: 8 }, (_, ahead) =>
    committeeAgendaOn(api, addDays(makeIsoDate(core.date), ahead)),
  )
    .flat()
    .find((row) => row.bill.id === billId);
  if (
    !before ||
    memberKey(chairHears(api, before.bill, before.chamber).chair) !== me
  )
    throw new Error("That bill is not before a committee you chair.");
  castChairHearing(api, billId, before.chamber, hear);
}
