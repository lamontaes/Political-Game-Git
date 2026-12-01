/**
 * News has an archive (owner, Oct 14, 2026): the year before day one, as the
 * news engine's own stories, so the news screen and bring-it-up are not
 * empty on day one and a person can have heard of something.
 *
 * Stories come from the past's records: each prior election decided in the
 * year, each law passed or taking effect in it, each recorded vote of a body
 * covering the town, each budget that began in it, each business of the town
 * that closed in it, and each parent of a resident who died in it. The press
 * engine writes every one of them (its outlet, its framing and the record's
 * facts), as the town's own paper.
 *
 * Who heard: the news engine's own delivery rule. A full resident hears a
 * story after a delay set by how closely they follow politics and how much
 * they trust the media, and never once the delay passes the story's life.
 * A story they would hear after day one is put on the engine's delivery
 * calendar for that day. Nobody too young to follow the news hears it.
 */
import { ageOnDate, makeIsoDate } from "./kernel/dates";
import { lawInForce, lawRows } from "./modules/laws-reads";
import { printStory, readingDelay, type Story } from "./modules/news";
import { writeArchiveStories } from "./modules/press";
import type { PastTown } from "./past-bodies";
import type { PastClosureRow } from "./past-business";
import type {
  LawHistoryRow,
  PastBillRow,
  PastElectionRow,
} from "./past-module";
import { pastParameter, shiftDays } from "./past-reads";
import type { CoreAPI, CoreEventInput, PersonState } from "./types";
import { allBudgetRows } from "./budgets-reads";

/** The day a reader hears a story, by the news engine's delivery rule; null if never. */
export function heardOn(
  api: CoreAPI,
  person: Readonly<PersonState>,
  date: string,
): string | null {
  if (
    ageOnDate(person.birthDate, date) <
    pastParameter(api, "pastPublicAwarenessAge")
  )
    return null;
  const delay = readingDelay(api, person.id);
  return delay === null ? null : shiftDays(date, delay);
}

export function buildNewsArchive(
  api: CoreAPI,
  town: PastTown,
  past: {
    elections: readonly PastElectionRow[];
    histories: readonly LawHistoryRow[];
    bills: readonly PastBillRow[];
    closures: readonly PastClosureRow[];
  },
): readonly Story[] {
  const from = shiftDays(town.opening, -pastParameter(api, "pastArchiveDays"));
  const within = (date: string) => date >= from && date < town.opening;
  // The press engine writes each story; with no press installed there is
  // no paper to carry the past, and the archive is empty.
  // A resident's parent who died is archived for full residents only.
  api.stopgap("SG-CORE-past-counted-parents-deaths");
  const records: CoreEventInput[] = [];
  const add = (
    kind: string,
    recordId: string,
    date: string,
    facts: Record<string, string>,
    more: Partial<CoreEventInput> = {},
  ) => {
    if (!within(date)) return;
    records.push({
      id: `${kind}:${recordId}`,
      kind,
      date: makeIsoDate(date),
      personIds: [],
      placeId: town.townPlaceId,
      source: {
        tag: "ESTIMATED",
        citation: "the generated past (src/core2/past-module.ts)",
        asOf: makeIsoDate(town.opening),
      },
      facts: { ...facts, recordId },
      ...more,
    });
  };
  for (const election of past.elections)
    add(
      "election-result",
      election.id,
      election.date,
      {
        contestId: election.id,
        seatId: election.seatId,
        officeId: election.officeId,
        winnerId: election.winnerId,
        winnerVotes: String(election.candidates[0]!.votes),
        totalVotes: String(election.totalVotes),
        // The count this world's total was drawn around; never printed as it. A race the
        // century counted names its century record instead: its count is its own.
        ...(election.centuryRecordId
          ? { centuryRecordId: election.centuryRecordId }
          : { sourceVotes: String(election.sourceVotes) }),
      },
      { personIds: [election.winnerId] },
    );
  for (const history of past.histories) {
    // A starting row that records the place has no such tax or program (its
    // terms say system "none") enacted nothing, so no story tells it.
    const row = lawRows(api, history.series, history.jurisdiction).find(
      (r) => r.id === history.lawId,
    );
    if ((row?.terms as { system?: unknown } | undefined)?.system === "none")
      continue;
    const facts = {
      lawId: history.lawId,
      series: history.series,
      jurisdiction: history.jurisdiction,
      body: history.body,
    };
    // What stood the day before the law took effect and what stands that day,
    // on the record: the desk's one rule (`wireItem`) drops a law that moved
    // nothing, as it does a live one. Only an amount law of the town's own
    // chain carries them; a policy law, and another state's, are told as they are.
    const amount = row && row.unit && row.unit !== "program";
    const before = amount
      ? lawInForce(api, history.series, shiftDays(history.effectiveDate, -1))
          .value
      : null;
    const after = amount
      ? lawInForce(api, history.series, history.effectiveDate).value
      : null;
    if (typeof before === "number" && typeof after === "number") {
      (facts as Record<string, string>).priorValue = String(before);
      (facts as Record<string, string>).inForceValue = String(after);
    }
    add("law-enacted", history.id, history.enactedOn, facts, {
      topic: history.series,
      desiredChange: "enact",
    });
    add("law-took-effect", history.id, history.effectiveDate, facts);
  }
  for (const bill of past.bills)
    add("legislative-vote", bill.id, bill.date, {
      body: bill.body,
      question: bill.question,
      passed: String(bill.passed),
      yes: String(bill.rollCall.yes),
      no: String(bill.rollCall.no),
    });
  if (api.state.modules.has("core2-budgets-v1"))
    for (const budget of allBudgetRows(api) as unknown as {
      id: string;
      governmentId: string;
      fiscalYear: number;
      startsOn: string;
      revenueMinor: Record<string, number>;
      spendingMinor: Record<string, number>;
    }[]) {
      const sum = (rows: Record<string, number>) =>
        String(Object.values(rows).reduce((a, b) => a + b, 0));
      // The largest spending line, so the story can say what the money is for.
      const largest = Object.entries(budget.spendingMinor).sort(
        (x, y) => y[1] - x[1] || x[0].localeCompare(y[0]),
      )[0];
      add("budget-adopted", budget.id, budget.startsOn, {
        governmentId: budget.governmentId,
        fiscalYear: String(budget.fiscalYear),
        revenueMinor: sum(budget.revenueMinor),
        spendingMinor: sum(budget.spendingMinor),
        ...(largest
          ? { largestLine: largest[0], largestLineMinor: String(largest[1]) }
          : {}),
      });
    }
  // A business that closed in the year before day one: reported once, and
  // heard by its former owner the day it happened.
  for (const closure of past.closures)
    add(
      "business.closed",
      closure.id,
      closure.date,
      {
        kindId: closure.kindId,
        name: closure.name,
        ownerId: closure.ownerId,
        workers: String(closure.workers),
        [`organization:${closure.id}:closing-reason`]: closure.cause,
      },
      { personIds: [closure.ownerId], topic: closure.id },
    );
  // A parent who died in the year before day one: a dated fact on the resident
  // who survives them, reported once and heard by that resident the day it
  // happened.
  const readers = [...(api.state.peopleByPlace.get(town.townPlaceId) ?? [])]
    .map((id) => api.state.people.get(id))
    .filter((p): p is PersonState => !!p && p.alive);
  for (const person of readers)
    for (const fact of person.pastFacts ?? [])
      if (fact.kind === "family:parent-died")
        add(
          "parent-died",
          fact.id,
          fact.date,
          {
            survivorId: person.id,
            relation: fact.facts?.relation ?? "",
            givenName: fact.facts?.givenName ?? "",
            familyName: fact.facts?.familyName ?? "",
          },
          { personIds: [person.id] },
        );
  // Each record at every outlet that carries it, by the press desk's own rules.
  const stories = [...writeArchiveStories(api, records)];
  stories.sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  // Printed through the news engine: its one delivery rule says who read
  // each story and when; a reading day before the start is heard then, a
  // later one is delivered in play. Nobody too young to follow the news reads
  // it; the story's own subject hears it the day it happened.
  for (const story of stories) {
    const subject = [story.facts.survivorId, story.facts.ownerId].filter(
      (id): id is string => !!id,
    );
    printStory(
      api,
      story,
      readers
        .filter(
          (person) =>
            subject.includes(person.id) ||
            ageOnDate(person.birthDate, story.date) >=
              pastParameter(api, "pastPublicAwarenessAge"),
        )
        .map((person) => person.id),
      subject,
    );
  }
  return stories;
}
