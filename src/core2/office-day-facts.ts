/**
 * What is on record about one of the player's duties: who or what it is about,
 * why it comes now, and what a yes changes. The calendar, the office and a
 * talk all read these, so none works the facts out again. A fact is the
 * record's own value with the records it came from, never words: the screen
 * words it. One that is not on record is left out.
 */
import type { CoreAPI, CoreState } from "./types";
import { budgetInForce, lineForPost, ribbonsToCut } from "./budgets-treasury";
import { governments } from "./modules/budgets";
import {
  appointmentsIn,
  headCandidates,
  postsToFill,
  townPosts,
} from "./modules/executive";
import {
  billLevelJurisdiction,
  billValueInForce,
  lawChain,
} from "./modules/laws";
import {
  learnedStakesOf,
  memberKey,
  members,
  type BillRow,
} from "./modules/legislature";
import { casesOpenFor } from "./modules/constituent-cases";
import { townHallAsks } from "./modules/meetings";
import { officeById } from "./modules/offices";
import { followersOf } from "./modules/press";
import {
  addressListeners,
  addressTopic,
  type OfficeActHost,
} from "./office-day-acts";
import {
  addressSeason,
  budgetSeason,
  interviewOutlet,
  pendingBillsOf,
  prioritiesSetBy,
  type Duty,
  type DutyKind,
} from "./office-day-duties";

/** What each fact is, by the part of the duty it answers. */
export type FactKey =
  // Who or what it is about.
  | "resident"
  | "place"
  | "outlet"
  | "colleague"
  | "work"
  | "post"
  | "government"
  | "bill"
  // What about.
  | "problem"
  | "question"
  | "stands"
  | "paid"
  | "budget-line"
  | "candidate"
  | "total"
  | "sponsor"
  | "sets"
  // Why now.
  | "last-done"
  | "answer-by"
  | "vote-on"
  | "finished"
  | "vacated"
  | "season-ends"
  | "sign-by"
  // What a yes changes.
  | "cases-decided"
  | "heard-by"
  | "deal"
  | "named"
  | "confirmed-by"
  | "line-change"
  | "argues"
  | "law-now";

export interface DutyFact {
  readonly key: FactKey;
  /** The records it was read from. */
  readonly recordIds: readonly string[];
  readonly personId?: string;
  readonly billId?: string;
  readonly date?: string;
  readonly minor?: number;
  readonly count?: number;
  /** What a bill sets a law or a question to, or what the law says now. */
  readonly value?: number;
  /** A key the words tables name: a policy question, a budget line, a case's problem, a deal, a post. */
  readonly name?: string;
  /** For above zero, against below. */
  readonly leaning?: number;
}

export interface DutyFacts {
  readonly kind: DutyKind | "desk";
  /** Who or what it is about: several where several residents or bills wait. */
  readonly subject: readonly DutyFact[];
  readonly about: readonly DutyFact[];
  readonly why: readonly DutyFact[];
  readonly changes: readonly DutyFact[];
  /** Everyone it is with, in the order to show them. */
  readonly people: readonly string[];
}

/** The office-day module's own records, and the day it has a body next meeting. */
export interface FactsHost extends OfficeActHost {
  meetsOn(api: CoreAPI, officeId: string): string | null;
}

const fact = (
  key: FactKey,
  recordIds: string | readonly string[],
  rest: Omit<DutyFact, "key" | "recordIds"> = {},
): DutyFact => ({
  key,
  recordIds: typeof recordIds === "string" ? [recordIds] : recordIds,
  ...rest,
});

/** Who or what a duty is about. Cheap: the calendar reads it for every coming day. */
export function dutySubject(
  api: CoreAPI,
  host: OfficeActHost,
  { personId, kind, targetId, date }: Duty,
): readonly DutyFact[] {
  switch (kind) {
    case "office-hours":
      return casesOpenFor(api, personId).map((row) =>
        fact("resident", row.id, { personId: row.personId }),
      );
    case "town-hall":
      return [fact("place", targetId)];
    case "state-of-the-city": {
      const office = officeById(api, targetId);
      return [
        fact("place", targetId, {
          ...(office?.level === "county"
            ? { name: office.governmentName }
            : {}),
        }),
      ];
    }
    case "interview": {
      const outlet = interviewOutlet(api, personId);
      return outlet
        ? [fact("outlet", outlet.id, { name: outlet.organizationId })]
        : [];
    }
    case "talk-to-colleague":
      return [
        fact("colleague", targetId, { personId: targetId }),
        ...billsWith(api, personId, targetId).map((bill) =>
          fact("bill", bill.id, { billId: bill.id }),
        ),
      ];
    case "cut-ribbon":
      return ribbonsToCut(api)
        .filter((row) => row.id === targetId)
        .map((row) => fact("work", row.id, { name: row.line }));
    case "name-department-head":
      return postsToFill(api, personId)
        .filter((row) => row.key === targetId)
        .map((row) => fact("post", row.key, { name: row.title }));
    case "propose-budget": {
      const season = budgetSeason(api, host, personId, date);
      return season
        ? [
            fact("government", season.governmentId, {
              date: season.fiscalYearStarts,
            }),
          ]
        : [];
    }
  }
}

/** The holder's bills a colleague will vote on. */
const billsWith = (
  api: CoreAPI,
  personId: string,
  colleague: string,
): BillRow[] =>
  pendingBillsOf(api, personId).filter((bill) =>
    members(api, bill.bodyOfficeId).some(
      (term) => memberKey(term) === colleague,
    ),
  );

/** What each section of a bill sets: the question, law or budget line, and the value it sets it to. */
const billSets = (bill: BillRow): DutyFact[] =>
  bill.provisions.map((row) =>
    fact("sets", bill.id, {
      billId: bill.id,
      name: row.question ?? row.series ?? row.line,
      value: row.value,
    }),
  );

/** What the body's own law says now on each thing a bill sets; nothing where it says nothing. */
const lawNow = (api: CoreAPI, bill: BillRow): DutyFact[] => {
  const level = officeById(api, bill.bodyOfficeId)?.level;
  if (!level) throw new Error(`${bill.id} is before no office on record`);
  const jurisdiction = billLevelJurisdiction(api, level);
  return bill.provisions.flatMap((row) => {
    const now = billValueInForce(api, row, jurisdiction);
    return now.value === null || !now.recordId
      ? []
      : [
          fact("law-now", now.recordId, {
            billId: bill.id,
            name: row.question ?? row.series ?? row.line,
            value: now.value,
          }),
        ];
  });
};

/** Everything on record about one duty of a local office. */
export function dutyFacts(
  api: CoreAPI,
  host: FactsHost,
  duty: Duty,
): DutyFacts {
  const { personId, kind, targetId, date } = duty;
  const subject = dutySubject(api, host, duty);
  const about: DutyFact[] = [];
  const why: DutyFact[] = [];
  const changes: DutyFact[] = [];
  let people: string[] = subject.flatMap((row) => row.personId ?? []);
  const last = host.lastGiven(api, personId, kind);
  if (last) why.push(fact("last-done", personId, { date: last }));
  switch (kind) {
    case "office-hours": {
      const cases = casesOpenFor(api, personId);
      for (const row of cases) {
        about.push(
          fact("problem", row.id, {
            personId: row.personId,
            name: row.problem,
          }),
        );
        why.push(
          fact("answer-by", row.id, {
            personId: row.personId,
            date: row.respondBy,
          }),
        );
      }
      if (cases.length)
        changes.push(
          fact(
            "cases-decided",
            cases.map((row) => row.id),
            { count: cases.length },
          ),
        );
      break;
    }
    case "town-hall": {
      const { taken, counts, attendees } = townHallAsks(api, personId);
      for (const row of taken)
        about.push(
          fact("question", row.askedBy, {
            name: row.question,
            count: counts.get(row.question)!,
          }),
        );
      changes.push(
        fact(
          "heard-by",
          attendees.map((row) => row.id),
          { count: attendees.length },
        ),
      );
      break;
    }
    case "interview":
      for (const row of subject)
        changes.push(
          fact("heard-by", row.recordIds, {
            count: followersOf(api, row.recordIds[0]!).length,
          }),
        );
      break;
    case "talk-to-colleague": {
      const deal = host.prepared(api, personId, kind)?.deals?.[targetId];
      if (deal) changes.push(fact("deal", targetId, { name: deal }));
      for (const bill of billsWith(api, personId, targetId)) {
        about.push(...billSets(bill));
        const stake = learnedStakesOf(api, personId, bill.id).find(
          (row) => row.memberId === targetId,
        );
        if (stake)
          about.push(
            fact("stands", stake.id, {
              billId: bill.id,
              date: stake.date,
              leaning: stake.total,
            }),
          );
        const meets = host.meetsOn(api, bill.bodyOfficeId);
        if (meets)
          why.push(
            fact("vote-on", bill.bodyOfficeId, {
              billId: bill.id,
              date: meets,
            }),
          );
      }
      break;
    }
    case "cut-ribbon":
      for (const row of ribbonsToCut(api).filter((r) => r.id === targetId)) {
        about.push(fact("paid", row.id, { minor: row.paidMinor }));
        why.push(fact("finished", row.id, { date: row.finishedOn }));
      }
      break;
    case "name-department-head": {
      const town = lawChain(api).townPlaceId;
      const gov =
        governments(api).find((row) => row.level === "city") ??
        governments(api).find((row) => row.level === "county");
      const line = lineForPost(gov?.level ?? "city", `town:${targetId}`);
      const budget = gov && budgetInForce(api, gov.id);
      if (budget)
        about.push(
          fact("budget-line", budget.id, {
            name: line,
            minor: budget.spendingMinor[line] ?? 0,
          }),
        );
      const candidates = headCandidates(api, targetId);
      for (const row of candidates)
        about.push(
          fact(
            "candidate",
            [
              ...(row.qualificationRecords ?? []),
              ...(row.acquaintanceRecordId ? [row.acquaintanceRecordId] : []),
            ],
            { personId: row.candidateId },
          ),
        );
      people = candidates.map((row) => row.candidateId);
      const before = appointmentsIn(api, town).find(
        (row) => row.post === targetId,
      );
      if (before) {
        const holder = (api.state as CoreState).people.get(before.holderId);
        why.push(
          fact("vacated", before.id, {
            personId: before.holderId,
            ...(holder?.diedOn ? { date: holder.diedOn } : {}),
          }),
        );
      }
      const picked = host.prepared(api, personId, kind)?.nominee;
      const named =
        picked?.post === targetId
          ? picked.personId
          : candidates[0]?.candidateId;
      if (named) changes.push(fact("named", targetId, { personId: named }));
      const spec = townPosts(api).find((row) => row.key === targetId);
      if (spec && /council/.test(spec.confirmedBy))
        changes.push(fact("confirmed-by", spec.key, { name: "council" }));
      break;
    }
    case "state-of-the-city": {
      const season = addressSeason(api, host, personId, date);
      if (season) why.push(fact("season-ends", targetId, { date: season.by }));
      const speaker = (api.state as CoreState).people.get(personId);
      const prepared = host.prepared(api, personId, kind)?.topic;
      const topic = prepared ?? (speaker && addressTopic(api, speaker));
      if (topic)
        changes.push(
          fact("argues", personId, {
            name: topic.question,
            leaning: topic.desiredChange === "enact" ? 1 : -1,
          }),
        );
      const listeners = addressListeners(api, personId);
      changes.push(fact("heard-by", listeners, { count: listeners.length }));
      break;
    }
    case "propose-budget": {
      const season = budgetSeason(api, host, personId, date);
      if (!season) break;
      why.push(
        fact("season-ends", season.governmentId, { date: season.closes }),
      );
      const budget = budgetInForce(api, season.governmentId);
      if (budget)
        about.push(
          fact("total", budget.id, {
            minor: Object.values(budget.spendingMinor).reduce(
              (sum, minor) => sum + minor,
              0,
            ),
          }),
        );
      for (const [line, minor] of Object.entries(
        prioritiesSetBy(api, season.governmentId, personId) ?? {},
      ))
        if (minor)
          changes.push(
            fact("line-change", season.governmentId, { name: line, minor }),
          );
      break;
    }
  }
  return { kind, subject, about, why, changes, people };
}

/** A bill on the executive's desk: whose it is, what it sets, the last day to act on it, and the law it would replace. */
export function deskFacts(
  api: CoreAPI,
  bill: BillRow & { readonly signBy?: string },
): DutyFacts {
  return {
    kind: "desk",
    subject: [fact("bill", bill.id, { billId: bill.id })],
    about: [
      ...billSets(bill),
      fact("sponsor", bill.id, { personId: bill.sponsorId }),
    ],
    why: bill.signBy ? [fact("sign-by", bill.id, { date: bill.signBy })] : [],
    changes: lawNow(api, bill),
    people: [bill.sponsorId],
  };
}
