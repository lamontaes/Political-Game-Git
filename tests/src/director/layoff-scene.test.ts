/**
 * A layoff happens in the background (owner, Nov 24: "they just need to
 * happen in the background so your character can get money"): the jobs
 * engine's own record (`work.job-lost`) stops the worker for no talk at work,
 * and a household member's layoff is no news scene at home either (CTO
 * 7151024200 on #10377: the family's money changes, and the Journal and the
 * person card record it).
 * The fixture world stands in for the jobs engine; a drawn place proves the
 * engine's own record in jobs-layoff-decider.
 */
import { describe, expect, it } from "vitest";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { P } from "../../../src/core2/parameters";
import type {
  CoreInput,
  CoreModule,
  PersonInput,
  Source,
} from "../../../src/core2/types";
import { createDirector } from "../../../src/director/ledger";

const startedAt = "2021-01-01";
const placeId = "place:layoff-fixture";
const employer = "organization:layoff-fixture-store";
const source: Source = {
  tag: "ESTIMATED",
  asOf: startedAt,
  citation: "Controlled small layoff input, not observed people.",
  estimatedFrom: "Authored fixture identities and jobs.",
};

const person = (
  id: string,
  overrides: Partial<PersonInput> = {},
): PersonInput => ({
  id,
  givenName: id,
  familyName: "Fixture",
  birthDate: "1970-01-01",
  placeId,
  countyId: `${placeId}:county`,
  householdId: `household:${id}`,
  tier: "daily",
  traits: {},
  liquidMinor: P.zero,
  livingCostDailyMinor: P.zero,
  familyIds: [],
  knownIds: [],
  source,
  ...overrides,
});

function town(withSpouse: boolean): CoreInput {
  const worker = person("person:worker", {
    householdId: "household:worker",
    jobId: "job:worker",
    familyIds: withSpouse ? ["person:spouse"] : [],
    knownIds: withSpouse ? ["person:spouse", "person:boss"] : ["person:boss"],
  });
  const spouse = person("person:spouse", {
    householdId: "household:worker",
    familyIds: [worker.id],
    knownIds: [worker.id],
  });
  const boss = person("person:boss", { knownIds: [worker.id] });
  const coworker = person("person:coworker", {
    jobId: "job:coworker",
    knownIds: [worker.id],
  });
  const members = withSpouse ? [worker.id, spouse.id] : [worker.id];
  return {
    seed: "layoff-scene",
    startedAt,
    people: withSpouse
      ? [worker, spouse, boss, coworker]
      : [worker, boss, coworker],
    households: [
      { id: "household:worker", placeId, memberIds: members, source },
      { id: boss.householdId, placeId, memberIds: [boss.id], source },
      { id: coworker.householdId, placeId, memberIds: [coworker.id], source },
    ],
    jobs: ["worker", "coworker"].map((who) => ({
      id: `job:${who}`,
      personId: `person:${who}`,
      organizationId: employer,
      title: "Cashier",
      wageDailyMinor: P.minorPerDollar * P.percent,
      hoursDaily: P.zero,
      source,
    })),
    organizations: [
      {
        id: employer,
        name: "Fixture store",
        kind: "employer",
        placeId,
        liquidMinor: P.zero,
        source,
      },
    ],
    familyLinks: withSpouse
      ? [
          {
            id: "link:partner",
            kind: "partner",
            personIds: [worker.id, spouse.id],
          },
        ]
      : [],
    // The director watches the player's circle, whose events the log keeps.
    focusPersonIds: ["person:worker"],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
  };
}

/** The jobs engine's layoff, as it records it: the job ends and the event names who decided. */
const layoffWorld: CoreModule = {
  id: "layoff-world",
  onAfterDay(api) {
    if (api.state.date !== "2021-01-10") return;
    const job = api.state.jobs.get("job:worker")!;
    (job as { endsAt?: string }).endsAt = api.state.date;
    delete (api.state.people.get("person:worker") as { jobId?: string }).jobId;
    api.emit({
      id: `event:work.job-lost:${api.state.date}:job:worker`,
      date: api.state.date,
      kind: "work.job-lost",
      personIds: ["person:worker"],
      placeId,
      publicRecord: false,
      topic: employer,
      facts: { decidedBy: "person:boss", organizationId: employer },
      source,
    });
  },
};

function run(withSpouse: boolean) {
  const director = createDirector({ watch: ["person:worker"] });
  const core = createLifeCore(town(withSpouse), {
    scheduledWork: false,
    modules: [layoffWorld, director.module],
  });
  director.start(core);
  advanceCore(core, "2021-01-15");
  const entry = director.ledger.people
    .get("person:worker")!
    .schedule.find((row) => row.momentId.includes("work.job-lost"));
  return { entry };
}

describe("a layoff scene", () => {
  it("stages no talk at work for a worker with no household", () => {
    const { entry } = run(false);
    expect(entry?.bindings ?? [], JSON.stringify(entry)).toEqual([]);
  });

  it("stages no news scene at home for a worker with a household", () => {
    const { entry } = run(true);
    expect(entry?.bindings ?? [], JSON.stringify(entry)).toEqual([]);
  });
});
