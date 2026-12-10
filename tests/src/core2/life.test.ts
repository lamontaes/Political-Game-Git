import { addDays } from "../../../src/core2/kernel/dates";
import { describe, expect, it } from "vitest";
import eventInputs from "../../fixtures/event-inputs.json" with { type: "json" };
import { DEFAULT_DATA, extendData } from "../../../src/core2/data";
import { scoreOffers } from "../../../src/core2/choice";
import { planFreeTime } from "../../../src/core2/free-block";
import {
  advanceCore,
  availableActs,
  chooseAct,
  createLifeCore as createBareLifeCore,
} from "../../../src/core2/life";
import { parameter as p } from "../../../src/core2/parameters";
import { assertCoreIntegrity, coreAPI } from "../../../src/core2/state";
import { ACCOUNTS_MODULE } from "../../../src/core2/accounts";
import { LIFE_MODULE } from "../../../src/core2/modules/life";
import { openingTemperaments } from "../../../src/core2/opening-personality";
import { PEOPLE_MODULE_ID } from "../../../src/core2/modules/people";
import { SCHOOL_MODULE_ID } from "../../../src/core2/modules/school";
import { DISASTERS_MODULE_ID } from "../../../src/core2/modules/disasters";
import { WORK_MODULE } from "../../../src/core2/modules/work";
import type {
  ActionDefinition,
  CoreData,
  CoreEventInput,
  CoreInput,
  CoreModule,
  CoreState,
  LogRecord,
  PersonInput,
  PublicOrganization,
  Source,
} from "../../../src/core2/types";

/** A resting stress at the PSS-10 norm (Klein et al. 2016: 12.57 of 40), a test value only: play reads each person's own. */
const PSS_NORM = 12.57 / 40;

const startedAt = "2021-01-01";
const nextDay = "2021-01-02";
const home = "place:life-fixture-home";
const county = "county:life-fixture-home";
const employer = "organization:recorded-fixture-employer";
const institution = "organization:recorded-fixture-institution";
const actorId = "person:actor";
const npcId = "person:npc";
const staffId = "person:recorded-staff";
const uninformedId = "person:uninformed";
const voluntaryEffort = "personality-v1:voluntary-effort";
const source: Source = {
  tag: "ESTIMATED",
  asOf: startedAt,
  citation:
    "Controlled small life-contract input, not observed people, cash, or a historical institution.",
  estimatedFrom:
    "Authored identity, job, and public-directory records; model parameters use the tagged table, while adverse-event impulses come from the developer-only synthetic test fixture.",
};

/**
 * The chooser's money effect needs a paid act to choose. The game's one payroll
 * pays through recorded paydays, and its legacy discretionary work act was
 * retired (Money, Nov 8), so these developer-only tests carry their own paid
 * shift: an action row and a module that pays the day's wage from the employer
 * through the one journal. It is registered only here and never ships.
 */
const SHIFT_EFFECT = "fixture-paid-shift";
const SHIFT_MODULE: CoreModule = {
  id: "fixture-paid-shift",
  effectHandlers: {
    [SHIFT_EFFECT]: (api, actorId, chosen, date, days) => {
      const job = api.state.jobs.get(chosen.targetId)!;
      api.accounts().transfer({
        id: `fixture-shift:${date}:${actorId}:${api.state.people.get(actorId)!.actCount}`,
        from: api.accounts().main(job.organizationId),
        to: api.accounts().main(actorId),
        amountMinor: Math.round(job.wageDailyMinor * days),
        reasonKey: "fixture:paid-shift",
        source,
      });
    },
  },
};
const SHIFT_DATA = extendData(DEFAULT_DATA, {
  actions: [
    {
      id: "fixture-work-shift",
      actKinds: ["follow-rules", "self-interest", "commit"],
      goalKinds: ["earn"],
      need: "money",
      effortParameter: "workHours",
      effectParameter: "one",
      targetKind: "job",
      effect: SHIFT_EFFECT,
      emotion: {
        moodMultiplierParameter: "one",
        stressMultiplierParameter: "negativeOne",
      },
    },
  ],
});

function createLifeCore(
  coreInput: CoreInput,
  options: Parameters<typeof createBareLifeCore>[1] = {},
): CoreState {
  return createBareLifeCore(coreInput, {
    ...options,
    data: options.data ?? SHIFT_DATA,
    modules: [...(options.modules ?? []), SHIFT_MODULE],
  });
}

function person(id: string, overrides: Partial<PersonInput> = {}): PersonInput {
  return {
    id,
    givenName: id,
    familyName: "Fixture",
    birthDate: "1980-01-01",
    placeId: home,
    countyId: county,
    householdId: `household:${id}`,
    tier: "daily",
    traits: {},
    liquidMinor: p("zero"),
    livingCostDailyMinor: p("zero"),
    familyIds: [],
    knownIds: [],
    source,
    ...overrides,
  };
}

function input(
  people: readonly PersonInput[],
  extra: Partial<CoreInput> = {},
): CoreInput {
  return {
    seed: "p8-small-causal-life-contract",
    startedAt,
    people,
    households: people.map((actor) => ({
      id: actor.householdId,
      placeId: actor.placeId,
      memberIds: [actor.id],
      source,
    })),
    jobs: [],
    organizations: [],
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
    ...extra,
  };
}

/** A mild work ethic: enough to work when calm, little enough for stress or need to tip the choice. */
const mildEffort = { [voluntaryEffort]: p("traitScale") / 20 };

function workers(
  ids: readonly string[],
  overrides: Partial<PersonInput> = {},
): CoreInput {
  const people = ids.map((id) =>
    person(id, {
      traits: { [voluntaryEffort]: p("traitScale") },
      traitSources: { [voluntaryEffort]: source },
      livingCostDailyMinor: p("minorPerDollar"),
      ...overrides,
      jobId: `job:${id}`,
    }),
  );
  return input(people, {
    // These tests exercise the shared chooser's discretionary paid-work act. A
    // scheduled commitment is earned through attendance instead, and the data
    // excludes discretionary paid work for it, so the fixtures record none.
    workCommitments: [],
    jobs: people.map((actor) => ({
      id: actor.jobId!,
      personId: actor.id,
      organizationId: employer,
      title: "Recorded fixture worker",
      wageDailyMinor: p("minorPerDollar") * p("percent"),
      hoursDaily: p("workHours"),
      source,
    })),
    organizations: [
      {
        id: employer,
        name: "Recorded fixture employer",
        kind: "employer",
        placeId: home,
        liquidMinor: p("minorPerDollar") * p("targetPopulation"),
        source,
      },
    ],
  });
}

function definition(
  effect: string,
  data: CoreData = SHIFT_DATA,
): ActionDefinition {
  const row = data.actions.find((action) => action.effect === effect);
  if (!row) throw new Error(`Fixture requires an existing effect: ${effect}`);
  return row;
}

function lastAct(core: CoreState, id: string): LogRecord {
  const rows = [...(core.logByPerson.get(id) ?? [])]
    .map((recordId) => core.durableLog.get(recordId)!)
    .filter((row) => row.actorId === id && row.decision !== undefined);
  const row = rows.at(-p("one"));
  if (!row) throw new Error(`No committed traced act for ${id}`);
  return row;
}

function money(core: CoreState): number {
  return [...core.people.values(), ...core.organizations.values()].reduce(
    (total, row) => total + row.liquidMinor,
    p("zero"),
  );
}

function civicInput(
  options: { affordances?: readonly string[]; includeStaff?: boolean } = {},
): CoreInput {
  const publicRecord: PublicOrganization = {
    id: institution,
    placeId: home,
    name: "Recorded fixture public institution",
    kind: "fixture-public-institution",
    source,
    affordances: options.affordances ?? [
      "public-meeting-place",
      "known-office",
    ],
    facts: {
      address: "Recorded fixture public address",
      contactRoute: "Recorded fixture public service desk",
    },
    staff:
      options.includeStaff === false
        ? []
        : [
            {
              personId: staffId,
              jobId: "job:staff",
              title: "Recorded constituent-services worker",
              source,
            },
          ],
  };
  return input(
    [
      person(actorId, {
        traits: {
          "personality-v1:concern-for-distress": p("traitScale"),
          "personality-v1:action-despite-fear": p("traitScale"),
        },
      }),
      person(staffId, { tier: "husk", jobId: "job:staff" }),
      person(uninformedId, { tier: "husk" }),
    ],
    {
      playerId: actorId,
      publicOrganizations: [publicRecord],
      jobs: [
        {
          id: "job:staff",
          personId: staffId,
          organizationId: institution,
          title: "Recorded constituent-services worker",
          wageDailyMinor: p("minorPerDollar") * p("percent"),
          hoursDaily: p("workHours"),
          source,
        },
      ],
      organizations: [
        {
          id: institution,
          placeId: home,
          name: publicRecord.name,
          kind: publicRecord.kind,
          liquidMinor: p("minorPerDollar") * p("targetPopulation"),
          source,
        },
      ],
    },
  );
}

function adverse(core: CoreState, id = actorId): CoreEventInput {
  return {
    id: "event:recorded-adverse-service-change",
    date: core.date,
    kind: "fixture:service-loss",
    personIds: [id],
    placeId: home,
    topic: "fixture:local-service-access",
    desiredChange: "Restore the recorded local service route",
    moodImpulse: eventInputs.events.affectStimulus.moodImpulse,
    stressImpulse: eventInputs.events.affectStimulus.stressImpulse,
    facts: { "fixture:service-change": "Recorded service reduction" },
    source,
  };
}

describe("shared actor chooser and committed effects", () => {
  it("uses the same chooser, reasons, and money effect for player and NPC", () => {
    // The same worker in two identical worlds, once as the player and once
    // followed as a non-player: neither can reach the other, so what one
    // does with a free evening cannot change the other's day.
    const run = (asPlayer: boolean) => {
      const core = createLifeCore({
        ...workers([actorId]),
        ...(asPlayer ? { playerId: actorId } : { focusPersonIds: [actorId] }),
      });
      const openingMoney = money(core);
      const employerOpening = core.organizations.get(employer)!.liquidMinor;
      const result = advanceCore(core, nextDay);
      return { core, openingMoney, employerOpening, result };
    };
    const player = run(true),
      npc = run(false);
    const playerAct = lastAct(player.core, actorId);
    const npcAct = lastAct(npc.core, actorId);
    const work = definition(SHIFT_EFFECT);
    // P15 part 2b: each activation's free hours can hold more than one act.
    for (const world of [player, npc])
      expect(world.result).toEqual({
        simulatedDays: p("one"),
        decisions: p("one"),
        acts: world.core.people.get(actorId)!.actCount,
      });
    expect(playerAct.actionId).toBe(work.id);
    expect(npcAct.actionId).toBe(work.id);
    expect(playerAct.decision!.selectedReasons).toEqual(
      npcAct.decision!.selectedReasons,
    );
    expect(
      playerAct.decision!.scores?.map((row) => [
        row.actionId,
        row.score,
        row.reasons,
      ]),
    ).toEqual(
      npcAct.decision!.scores?.map((row) => [
        row.actionId,
        row.score,
        row.reasons,
      ]),
    );
    const pay = player.core.jobs.get(`job:${actorId}`)!.wageDailyMinor;
    for (const world of [player, npc]) {
      const actor = world.core.people.get(actorId)!;
      expect(actor.liquidMinor).toBe(pay);
      expect(actor.actsByKind.get(work.id)).toBe(p("one"));
      expect(actor.actsByKind).toEqual(
        npc.core.people.get(actorId)!.actsByKind,
      );
      expect(actor.lastActDate).toBe(nextDay);
      expect(actor.lastReason).toBe(playerAct.reasonKey);
      expect(actor.needs[work.need]).toBeGreaterThan(p("zero"));
      expect(actor.goals.get(`need:${work.need}`)).toMatchObject({
        kind: work.goalKinds[0],
        urgency: actor.needs[work.need],
      });
      expect(world.core.organizations.get(employer)!.liquidMinor).toBe(
        world.employerOpening - pay,
      );
      expect(money(world.core)).toBe(world.openingMoney);
      assertCoreIntegrity(world.core);
    }
  });

  it("re-evaluates resource pressure after wages and commits a different recovery consequence", () => {
    const core = createLifeCore({
      ...workers([actorId], { traits: mildEffort }),
      playerId: actorId,
    });
    const openingMoney = money(core);
    advanceCore(core, nextDay);
    const actor = core.people.get(actorId)!;
    const priorNeed = actor.needs[definition(SHIFT_EFFECT).need]!;
    const priorStress = actor.affect.stress;
    const earned = actor.liquidMinor;
    advanceCore(core, "2021-01-03");
    expect(actor.needs[definition(SHIFT_EFFECT).need]!).toBeLessThan(priorNeed);
    expect(lastAct(core, actorId).actionId).toBe(definition("recover").id);
    expect(actor.affect.stress).toBeLessThan(priorStress);
    // P15 part 2b: the day's free hours can still hold a shift after the
    // recovery pick; each shift pays the same daily wage.
    expect(actor.liquidMinor).toBe(
      earned * actor.actsByKind.get(definition(SHIFT_EFFECT).id)!,
    );
    expect(money(core)).toBe(openingMoney);
    assertCoreIntegrity(core);
  });

  it("changes an unforced act when only a recorded existing trait direction changes", () => {
    expect(DEFAULT_DATA.traitPulls[voluntaryEffort]?.high?.toward).toContain(
      "commit",
    );
    expect(DEFAULT_DATA.traitPulls[voluntaryEffort]?.low?.away).toContain(
      "commit",
    );
    const make = (strength: number) =>
      createLifeCore({
        ...workers([actorId], {
          liquidMinor: p("minorPerDollar") * p("moneyBufferDays"),
          traits: { [voluntaryEffort]: strength },
        }),
        playerId: actorId,
      });
    const high = make(p("traitScale"));
    const low = make(p("traitScale") * p("negativeOne"));
    const openingHigh = money(high);
    const openingLow = money(low);
    advanceCore(high, nextDay);
    advanceCore(low, nextDay);
    const highAct = lastAct(high, actorId);
    const lowAct = lastAct(low, actorId);
    expect(highAct.actionId).toBe(definition(SHIFT_EFFECT).id);
    expect(lowAct.actionId).toBe(definition("recover").id);
    const workReasons = (core: CoreState) =>
      lastAct(core, actorId).decision!.scores!.find(
        (row) => row.actionId === definition(SHIFT_EFFECT).id,
      )!.reasons;
    const highWork = workReasons(high);
    const lowWork = workReasons(low);
    expect(highWork.trait).toBeGreaterThan(p("zero"));
    expect(lowWork.trait).toBeLessThan(p("zero"));
    expect({ ...highWork, trait: p("zero") }).toEqual({
      ...lowWork,
      trait: p("zero"),
    });
    expect(high.people.get(actorId)!.liquidMinor).toBeGreaterThan(
      low.people.get(actorId)!.liquidMinor,
    );
    // Since personality weighs as much as needs (#4152), a full-scale work
    // ethic skips the evening rest after its shift: the low-effort worker ends
    // the day at least as rested.
    expect(low.people.get(actorId)!.affect.stress).toBeLessThanOrEqual(
      high.people.get(actorId)!.affect.stress,
    );
    expect(money(high)).toBe(openingHigh);
    expect(money(low)).toBe(openingLow);
  });

  it("lets stress turn generated personalities from work to rest at the played trait weight", () => {
    // Real people carry every trait (PEOPLE's temperament model), not the
    // single strongest effort trait the chooser tests above use, and play
    // runs at the tuned traitWeight (DEFAULT_DATA).
    const subjects = Array.from({ length: 40 }, (_, index) => ({
      id: `person:generated-${index}`,
      birthDate: "1980-01-01",
      parents: [],
    }));
    const temperaments = openingTemperaments(subjects, {
      seed: "life-test-played-weight",
      startedAt,
    });
    const stressed =
      PSS_NORM + eventInputs.events.affectStimulus.stressImpulse * p("two");
    let turned = p("zero");
    for (const subject of subjects) {
      const decide = (stress: number) => {
        const core = createLifeCore({
          ...workers([actorId], { traits: temperaments.get(subject.id)! }),
          playerId: actorId,
        });
        const actor = core.people.get(actorId)!;
        coreAPI(core).updatePerson(actorId, {
          affect: { ...actor.affect, stress },
        });
        return chooseAct(core, actorId, availableActs(core, actorId)).selected!
          .definition.effect;
      };
      const calm = decide(PSS_NORM);
      const strained = decide(stressed);
      // Stress never pushes anyone from rest into work.
      expect(calm === "recover" && strained === SHIFT_EFFECT).toBe(false);
      if (calm === SHIFT_EFFECT && strained === "recover") turned += p("one");
    }
    // Some generated workers who would work when calm rest when stressed.
    expect(turned).toBeGreaterThan(p("zero"));
  });

  it("lets mood and stress change the chosen act through action-specific recorded emotion contributions", () => {
    const decide = (mood: number, stress: number) => {
      // A mild work ethic: emotion tips a near-even choice (a full-scale trait
      // outweighs any mood or stress since personality weighs as much as needs).
      const core = createLifeCore({
        ...workers([actorId], { traits: mildEffort }),
        playerId: actorId,
      });
      const actor = core.people.get(actorId)!;
      coreAPI(core).updatePerson(actorId, {
        affect: { ...actor.affect, mood, stress },
      });
      const before = structuredClone(actor);
      // Scored as a prediction (keepWeighed false): reading the choice
      // creates no facts. A choice the player weighs for keeps is the
      // chooser's why-kept record, `weighed:<date>:<action>:<person>`
      // (keepChoice in choice.ts), checked below.
      const decision = chooseAct(
        core,
        actorId,
        availableActs(core, actorId),
        undefined,
        false,
        false,
      );
      expect(core.people.get(actorId)).toEqual(before);
      expect(actor.actCount).toBe(p("zero"));
      expect(core.durableLog.size).toBe(p("zero"));
      const kept = chooseAct(core, actorId, availableActs(core, actorId));
      expect([...core.durableLog.keys()]).toEqual([
        `weighed:${core.date}:${kept.selected!.definition.id}:${actorId}`,
      ]);
      expect(core.people.get(actorId)).toEqual(before);
      return decision;
    };
    const calm = decide(p("moodBaseline"), PSS_NORM);
    const stressed = decide(
      p("moodBaseline"),
      PSS_NORM + eventInputs.events.affectStimulus.stressImpulse * p("two"),
    );
    const goodMood = decide(
      -eventInputs.events.affectStimulus.moodImpulse * p("two"),
      PSS_NORM,
    );
    const lowMood = decide(
      eventInputs.events.affectStimulus.moodImpulse * p("two"),
      PSS_NORM,
    );
    expect(calm.selected!.definition.effect).toBe(SHIFT_EFFECT);
    expect(stressed.selected!.definition.effect).toBe("recover");
    expect(goodMood.selected!.definition.effect).toBe(SHIFT_EFFECT);
    expect(lowMood.selected!.definition.effect).toBe("recover");
    for (const effect of [SHIFT_EFFECT, "recover"]) {
      const reasons = (decision: typeof calm) =>
        decision.scores!.find((row) => row.actionId === definition(effect).id)!
          .reasons;
      expect({ ...reasons(calm), emotion: p("zero") }).toEqual({
        ...reasons(stressed),
        emotion: p("zero"),
      });
      expect({ ...reasons(goodMood), emotion: p("zero") }).toEqual({
        ...reasons(lowMood),
        emotion: p("zero"),
      });
    }
    const emotion = (decision: typeof calm, effect: string) =>
      decision.scores!.find((row) => row.actionId === definition(effect).id)!
        .reasons.emotion;
    expect(emotion(stressed, SHIFT_EFFECT)).toBeLessThan(
      emotion(calm, SHIFT_EFFECT),
    );
    expect(emotion(stressed, "recover")).toBeGreaterThan(
      emotion(calm, "recover"),
    );
    expect(emotion(goodMood, SHIFT_EFFECT)).toBeGreaterThan(
      emotion(lowMood, SHIFT_EFFECT),
    );
    expect(emotion(goodMood, "recover")).toBeLessThan(
      emotion(lowMood, "recover"),
    );
  });

  it("retains only an outsider's result, reasons, and compact counters for ordinary work", () => {
    const core = createLifeCore(workers([npcId]));
    const openingMoney = money(core);
    const decision = chooseAct(core, npcId, availableActs(core, npcId));
    expect(decision.scores).toBeUndefined();
    advanceCore(core, nextDay);
    const actor = core.people.get(npcId)!;
    expect(actor.lastChoice).toBe(definition(SHIFT_EFFECT).id);
    expect(actor.lastReason).toMatch(/^utility:/);
    expect(actor.actsByKind.get(actor.lastChoice!)).toBe(p("one"));
    expect(core.durableLog.size).toBe(p("zero"));
    expect(core.eventIds.size).toBe(p("zero"));
    // P15 part 2b: one compact counter per act kind in the filled free hours.
    const counters = [...core.actCounters.values()];
    expect(counters).toHaveLength(actor.actsByKind.size);
    expect(counters.reduce((sum, row) => sum + row.count, p("zero"))).toBe(
      actor.actCount,
    );
    const work = counters.find((row) => row.actionId === actor.lastChoice)!;
    expect(work).toMatchObject({
      actorId: npcId,
      actionId: actor.lastChoice,
      count: p("one"),
    });
    expect(work.needContribution).toBeGreaterThan(p("zero"));
    expect(work.goalContribution).toBeGreaterThan(p("zero"));
    expect(money(core)).toBe(openingMoney);
  });

  it("offers only recorded, known, living targets without inventing jobs or institutions", () => {
    const relative = "person:recorded-relative";
    const core = createLifeCore(
      input([
        person(actorId, { knownIds: [relative], familyIds: [relative] }),
        person(relative, { tier: "husk", familyIds: [actorId] }),
      ]),
    );
    const api = coreAPI(core);
    const initial = availableActs(core, actorId);
    expect(
      initial.some(
        (offer) =>
          // P15: the contact act reads people through "contact-candidate".
          ["known-person", "contact-candidate"].includes(
            offer.definition.targetKind,
          ) && offer.targetId === relative,
      ),
    ).toBe(true);
    // P15 part 2b: care answers children at home; this relative is an adult
    // in another home, so no care is offered for them.
    expect(
      initial.some(
        (offer) =>
          offer.definition.effect === "care" && offer.targetId === relative,
      ),
    ).toBe(false);
    expect(initial.some((offer) => offer.definition.targetKind === "job")).toBe(
      false,
    );
    api.updatePerson(relative, { alive: false });
    api.observe(actorId, {
      key: "organization:absent-institution:public",
      value: "A reported name without an institution row",
      learnedAt: core.date,
      sourceId: "fixture:reported-fact",
      access: "told",
    });
    const offers = availableActs(core, actorId);
    expect(offers.some((offer) => offer.targetId === relative)).toBe(false);
    expect(
      offers.some((offer) => offer.targetId === "absent-institution"),
    ).toBe(false);
    expect(offers.every((offer) => offer.targetId === actorId)).toBe(true);
    expect(availableActs(core, "person:absent")).toEqual([]);
    api.updatePerson(actorId, { alive: false });
    expect(availableActs(core, actorId)).toEqual([]);
  });
});

/** These fixtures start from an explicit drive; P10 owns the decision that forms it. */
function recordFixtureCause(
  core: CoreState,
  event: CoreEventInput,
  strength = p("one"),
): void {
  const api = coreAPI(core),
    id = event.personIds[0]!;
  const drive = {
    id: `fixture:cause:${event.id}`,
    kind: "fixture:chosen-cause",
    sourceEventId: event.id,
    topic: event.topic!,
    desiredChange: event.desiredChange!,
    strength,
  };
  api.updateDrive(id, drive);
  api.updateGoal(id, {
    id: `fixture:goal:${drive.id}`,
    kind: definition("organize").goalKinds[0]!,
    sourceDriveId: drive.id,
    urgency: drive.strength,
  });
}

describe("learned civic cause and honest requests", () => {
  it("does not automatically assign a cause or goal when adverse news is learned", () => {
    const core = createLifeCore(civicInput()),
      event = adverse(core);
    coreAPI(core).emit(event);
    expect(core.people.get(actorId)!.drives.size).toBe(p("zero"));
    expect(core.people.get(actorId)!.goals.size).toBe(p("zero"));
    expect(DEFAULT_DATA.situations).toEqual([]);
    expect(
      coreAPI(core).knows(actorId, `event:${event.id}:experienced`),
    ).toMatchObject({ sourceId: event.id });
  });

  it("freely follows an explicitly recorded drive through lookup and an organizing plan to a recorded staff callback", () => {
    const core = createLifeCore(civicInput());
    const api = coreAPI(core);
    const actor = core.people.get(actorId)!;
    const openingMoney = money(core);
    expect(actor.drives.size).toBe(p("zero"));
    expect(actor.goals.size).toBe(p("zero"));
    expect(core.organizedTopicsByPerson.has(actorId)).toBe(false);
    expect(core.pendingCallbacks.size).toBe(p("zero"));
    expect(
      api.knows(actorId, `organization:${institution}:public`),
    ).toBeUndefined();
    expect(api.knows(actorId, `person:${staffId}:name`)).toBeUndefined();
    const event = adverse(core);
    api.emit(event);
    expect(actor.drives.size).toBe(p("zero"));
    recordFixtureCause(core, event);
    const drives = [...actor.drives.values()];
    expect(drives).toHaveLength(p("one"));
    const drive = drives[0]!;
    expect(drive).toMatchObject({
      sourceEventId: event.id,
      topic: event.topic,
      desiredChange: event.desiredChange,
    });
    expect(drive.strength).toBeGreaterThan(p("zero"));
    const goalKind = definition("organize").goalKinds[0]!;
    expect(goalKind).toBeDefined();
    expect([...actor.goals.values()]).toContainEqual(
      expect.objectContaining({
        kind: goalKind,
        sourceDriveId: drive.id,
        urgency: drive.strength,
      }),
    );
    expect(api.knows(actorId, `event:${event.id}:experienced`)).toMatchObject({
      sourceId: event.id,
      learnedAt: startedAt,
    });
    expect(core.people.get(uninformedId)!.drives.size).toBe(p("zero"));
    expect(core.people.get(uninformedId)!.goals.size).toBe(p("zero"));
    expect(
      api.knows(uninformedId, `event:${event.id}:experienced`),
    ).toBeUndefined();
    expect(
      availableActs(core, actorId).some(
        (offer) =>
          offer.definition.effect === "organize" ||
          offer.definition.effect === "approach",
      ),
    ).toBe(false);

    advanceCore(core, nextDay);
    const lookup = lastAct(core, actorId);
    expect(lookup.actionId).toBe(definition("public-lookup").id);
    expect(lookup.targetId).toBe(institution);
    expect(lookup.driveId).toBe(drive.id);
    expect(lookup.decision!.selectedReasons!.drive).toBeGreaterThan(p("zero"));
    expect(
      api.knows(actorId, `organization:${institution}:public`),
    ).toMatchObject({
      sourceId: institution,
      access: "public",
      learnedAt: nextDay,
    });
    expect(api.knows(actorId, `person:${staffId}:public-role`)).toMatchObject({
      value: core.publicOrganizations.get(institution)!.staff![0]!.title,
      sourceId: "job:staff",
      access: "public",
    });
    expect(api.knows(actorId, `job:job:staff:pay`)).toBeUndefined();
    expect(
      api.knows(uninformedId, `organization:${institution}:public`),
    ).toBeUndefined();
    expect(core.organizedTopicsByPerson.has(actorId)).toBe(false);
    expect(core.pendingCallbacks.size).toBe(p("zero"));

    advanceCore(core, "2021-01-03");
    const plan = lastAct(core, actorId);
    expect(plan.actionId).toBe(definition("organize").id);
    expect(plan.driveId).toBe(drive.id);
    expect(core.organizedTopicsByPerson.get(actorId)).toContain(drive.topic);
    expect(core.logByKind.get("initiative.organizing-started")?.size).toBe(
      p("one"),
    );
    expect(core.pendingCallbacks.size).toBe(p("zero"));
    expect(core.memberships.size).toBe(p("zero"));

    advanceCore(core, "2021-01-04");
    const approach = lastAct(core, actorId);
    expect(approach.actionId).toBe(definition("approach").id);
    expect(approach.targetId).toBe(institution);
    expect(approach.driveId).toBe(drive.id);
    expect(approach.reasonKey).toMatch(/^utility:/);
    expect(core.pendingCallbacks.size).toBe(p("one"));
    const callback = [...core.pendingCallbacks.values()][0]!;
    expect(callback).toMatchObject({
      date: addDays("2021-01-04", p("officeReplyDays")),
      kind: "office.approached",
      personIds: [actorId],
      witnessIds: [staffId],
      topic: drive.topic,
      desiredChange: drive.desiredChange,
      facts: { organizationId: institution, sourceEventId: event.id },
    });
    const callbackId = [...core.pendingCallbacks.keys()][0]!;
    expect(core.jobs.get("job:staff")!.personId).toBe(staffId);
    const approachEvents = [
      ...(core.logByKind.get("office.approached") ?? []),
    ].map((id) => core.durableLog.get(id)!);
    expect(approachEvents).toHaveLength(p("one"));
    expect(
      api.knows(staffId, `event:${approachEvents[0]!.id}:experienced`),
    ).toMatchObject({ sourceId: approachEvents[0]!.id, learnedAt: core.date });
    expect(core.memberships.size).toBe(p("zero"));
    expect(core.logByKind.has("meeting.held")).toBe(false);
    expect(core.logByKind.has("membership.confirmed")).toBe(false);
    expect(
      availableActs(core, actorId).some(
        (offer) => offer.definition.effect === "approach",
      ),
    ).toBe(false);
    expect(money(core)).toBe(openingMoney);
    assertCoreIntegrity(core);

    // Defect 1: the office answers on its reply day and the gate reopens.
    advanceCore(core, addDays("2021-01-04", p("officeReplyDays") - p("one")));
    expect(core.pendingCallbacks.size).toBe(p("one"));
    advanceCore(core, addDays("2021-01-04", p("officeReplyDays")));
    const replies = [...(core.logByKind.get("office.replied") ?? [])].map(
      (id) => core.durableLog.get(id)!,
    );
    expect(replies).toHaveLength(p("one"));
    expect(replies[0]).toMatchObject({
      date: addDays("2021-01-04", p("officeReplyDays")),
      personIds: [actorId],
      witnessIds: [staffId],
      topic: drive.topic,
      facts: {
        organizationId: institution,
        responderId: staffId,
        callbackId,
        approachEventId: approachEvents[0]!.id,
      },
    });
    expect(
      api.knows(actorId, `event:${replies[0]!.id}:experienced`),
    ).toBeDefined();
    // Answered, with nothing new on the cause since: no second visit yet.
    expect(core.pendingCallbacks.size).toBe(p("zero"));
    expect(
      availableActs(core, actorId).some(
        (offer) => offer.definition.effect === "approach",
      ),
    ).toBe(false);
    assertCoreIntegrity(core);
  });

  it("drops a planned approach on its day when the office's staff have left since the plan", () => {
    const actsOn = (core: CoreState, date: string) =>
      [...(core.logByPerson.get(actorId) ?? [])]
        .map((id) => core.durableLog.get(id)!)
        .filter((row) => row.actorId === actorId && row.date === date);
    // The resident organizes on January 3, and their free-time planner books
    // the visit to the office for the next day, as a resident planning a
    // block of days does.
    const planned = () => {
      const core = createLifeCore(civicInput());
      const api = coreAPI(core);
      const event = adverse(core);
      api.emit(event);
      recordFixtureCause(core, event);
      advanceCore(core, "2021-01-03");
      expect(lastAct(core, actorId).actionId).toBe(definition("organize").id);
      const offers = availableActs(core, actorId).filter(
        (offer) => offer.definition.effect === "approach",
      );
      expect(offers).toHaveLength(p("one"));
      planFreeTime(
        api,
        core.people.get(actorId)!,
        scoreOffers(core, actorId, offers),
        undefined,
        p("two"),
      );
      return core;
    };
    // With the office staffed, the planned visit happens on its day.
    const kept = planned();
    advanceCore(kept, "2021-01-04");
    const visits = actsOn(kept, "2021-01-04").filter(
      (row) => row.actionId === definition("approach").id,
    );
    expect(visits).toHaveLength(p("one"));
    expect(visits[0]!.reasonKey).toMatch(/^planned:/);
    expect(kept.logByKind.get("office.approached")?.size).toBe(p("one"));
    // The office's only staff member leaves before that day, as an office's
    // staff follow its jobs: the visit has no one to receive it and does not
    // happen, and the day goes on.
    const left = planned();
    const office = left.publicOrganizations.get(institution)!;
    left.publicOrganizations.set(institution, { ...office, staff: [] });
    advanceCore(left, "2021-01-04");
    expect(left.logByKind.has("office.approached")).toBe(false);
    expect(left.pendingCallbacks.size).toBe(p("zero"));
    expect(
      actsOn(left, "2021-01-04").some(
        (row) => row.actionId === definition("approach").id,
      ),
    ).toBe(false);
    assertCoreIntegrity(left);
  });

  it("keeps association membership requested after an unforced lookup and joining attempt", () => {
    const core = createLifeCore(civicInput({ affordances: ["known-group"] }));
    const event = adverse(core);
    coreAPI(core).emit(event);
    recordFixtureCause(core, event);
    advanceCore(core, nextDay);
    expect(lastAct(core, actorId).actionId).toBe(
      definition("public-lookup").id,
    );
    advanceCore(core, "2021-01-03");
    expect(lastAct(core, actorId).actionId).toBe(definition("join").id);
    const memberships = [...core.memberships.values()];
    expect(memberships).toHaveLength(p("one"));
    expect(memberships[0]).toMatchObject({
      personId: actorId,
      organizationId: institution,
      status: "requested",
      sourceDriveId: [...core.people.get(actorId)!.drives.keys()][0],
    });
    expect(core.logByKind.get("association.requested")?.size).toBe(p("one"));
    expect(core.logByKind.has("membership.confirmed")).toBe(false);
    expect(
      availableActs(core, actorId).some(
        (offer) => offer.definition.effect === "join",
      ),
    ).toBe(false);
    assertCoreIntegrity(core);
  });

  it("keeps an office approach unavailable when the directory has no recorded staff", () => {
    const core = createLifeCore(civicInput({ includeStaff: false }));
    const event = adverse(core);
    coreAPI(core).emit(event);
    recordFixtureCause(core, event);
    advanceCore(core, "2021-01-03");
    expect(lastAct(core, actorId).actionId).toBe(definition("organize").id);
    expect(core.organizedTopicsByPerson.get(actorId)?.size).toBe(p("one"));
    expect(
      coreAPI(core).knows(actorId, `organization:${institution}:public`),
    ).toBeDefined();
    expect(
      availableActs(core, actorId).some(
        (offer) => offer.definition.effect === "approach",
      ),
    ).toBe(false);
    expect(core.pendingCallbacks.size).toBe(p("zero"));
  });

  it("does not turn an unlearned adverse event into another actor's cause", () => {
    const core = createLifeCore(civicInput());
    const event = adverse(core, uninformedId);
    const before = structuredClone(core.people.get(actorId)!);
    coreAPI(core).emit(event);
    recordFixtureCause(core, event);
    expect(core.people.get(uninformedId)!.drives.size).toBe(p("one"));
    expect(core.people.get(actorId)).toEqual(before);
    expect(
      coreAPI(core).knows(actorId, `event:${event.id}:experienced`),
    ).toBeUndefined();
    expect(
      availableActs(core, actorId).every(
        (offer) => offer.driveId === undefined,
      ),
    ).toBe(true);
  });

  it("passes the strongest matching drive regardless of goal insertion order", () => {
    const core = createLifeCore(civicInput());
    const weak = adverse(core),
      strong = { ...weak, id: `${weak.id}:strong` };
    coreAPI(core).emit(weak);
    recordFixtureCause(core, weak, p("one"));
    coreAPI(core).emit(strong);
    recordFixtureCause(core, strong, p("two"));
    const first = availableActs(core, actorId).filter(
      (row) => row.definition.effect === "public-lookup",
    );
    expect(first.length).toBeGreaterThan(p("zero"));
    expect(
      first.every((row) => row.driveId === `fixture:cause:${strong.id}`),
    ).toBe(true);
    const actor = core.people.get(actorId)!;
    actor.goals = new Map([...actor.goals].reverse());
    expect(
      availableActs(core, actorId)
        .filter((row) => row.definition.effect === "public-lookup")
        .map((row) => row.driveId),
    ).toEqual(first.map((row) => row.driveId));
  });
});

describe("controller boundary and data extension", () => {
  it("rejects a controller request that is absent from the actual offers before committing an effect", () => {
    const core = createLifeCore({ ...workers([actorId]), playerId: actorId });
    const openingMoney = money(core);
    const balances = [
      core.people.get(actorId)!.liquidMinor,
      core.organizations.get(employer)!.liquidMinor,
    ];
    expect(() =>
      advanceCore(core, nextDay, {
        controller: () => "fixture:nonexistent-act:fixture:nonexistent-target",
      }),
    ).toThrow(/unavailable/i);
    expect([
      core.people.get(actorId)!.liquidMinor,
      core.organizations.get(employer)!.liquidMinor,
    ]).toEqual(balances);
    expect(core.people.get(actorId)!.actCount).toBe(p("zero"));
    expect(core.actCounters.size).toBe(p("zero"));
    expect(core.durableLog.size).toBe(p("zero"));
    expect(core.pendingCallbacks.size).toBe(p("zero"));
    expect(money(core)).toBe(openingMoney);
  });

  it("uses identical effects when a controller accepts the naturally selected offer", () => {
    const packet = { ...workers([actorId]), playerId: actorId };
    const automatic = createLifeCore(packet);
    const controlled = createLifeCore(packet);
    const automaticResult = advanceCore(automatic, nextDay);
    const controlledResult = advanceCore(controlled, nextDay, {
      controller(decision, offers) {
        expect(decision.selected).toBeDefined();
        expect(offers).toContain(decision.selected);
        return `${decision.selected!.definition.id}:${decision.selected!.targetId}`;
      },
    });
    expect(controlledResult).toEqual(automaticResult);
    const visibleState = (core: CoreState) => {
      const actor = core.people.get(actorId)!;
      return {
        date: core.date,
        money: actor.liquidMinor,
        employerMoney: core.organizations.get(employer)!.liquidMinor,
        needs: actor.needs,
        goals: actor.goals,
        drives: actor.drives,
        affect: actor.affect,
        actCount: actor.actCount,
        lastActDate: actor.lastActDate,
        lastChoice: actor.lastChoice,
        callbacks: core.pendingCallbacks,
        memberships: core.memberships,
      };
    };
    expect(visibleState(controlled)).toEqual(visibleState(automatic));
    expect(lastAct(controlled, actorId).decision!.selectedReasons).toEqual(
      lastAct(automatic, actorId).decision!.selectedReasons,
    );
    expect(lastAct(controlled, actorId).reasonKey).toMatch(
      /^controller:utility:/,
    );
    expect(lastAct(automatic, actorId).reasonKey).toMatch(/^utility:/);
  });

  it("isolates affect coefficients and writers across interleaved mod worlds", () => {
    const mod = extendData(DEFAULT_DATA, {
      parameters: {
        stressHalfLifeDays: {
          ...DEFAULT_DATA.parameters.stressHalfLifeDays!,
          value: p("stressHalfLifeDays") * p("two"),
        },
      },
    });
    const admitted = (data: CoreData) => {
      const core = createLifeCore(input([person(actorId)]), { data });
      coreAPI(core).emit({
        ...adverse(core),
        topic: undefined,
        desiredChange: undefined,
      });
      return core;
    };
    const first = admitted(DEFAULT_DATA);
    const changed = admitted(mod);
    const second = admitted(DEFAULT_DATA);
    advanceCore(first, nextDay);
    advanceCore(changed, nextDay);
    advanceCore(second, nextDay);
    const a = first.people.get(actorId)!;
    const b = changed.people.get(actorId)!;
    const c = second.people.get(actorId)!;
    expect(b.affect.stress).toBeGreaterThan(a.affect.stress);
    expect(c.affect).toEqual(a.affect);
    expect(a.actCount).toBe(p("one"));
    expect(b.actCount).toBe(p("one"));
    expect(c.actCount).toBe(p("one"));
    expect(DEFAULT_DATA.parameters.stressHalfLifeDays!.value).toBe(
      p("stressHalfLifeDays"),
    );
  });

  it("admits a new need, goal kind, trait pull, and action through data using existing module operations", () => {
    const newNeed = "fixture:resource-buffer-review";
    const newGoal = "fixture:restore-resource-buffer";
    const newTrait = "fixture:buffer-diligence";
    const newKind = "fixture:maintain-recorded-buffer";
    const newAction = "fixture:buffer-work";
    const data = extendData(DEFAULT_DATA, {
      needs: [
        {
          id: newNeed,
          evaluator: "resource-deficit",
          goalKind: newGoal,
          parameters: { horizon: "moneyBufferDays" },
        },
      ],
      actions: [
        {
          ...definition(SHIFT_EFFECT),
          id: newAction,
          need: newNeed,
          goalKinds: [newGoal],
          actKinds: [newKind],
        },
      ],
      actKinds: [newKind],
      traitPulls: {
        [newTrait]: { high: { toward: [newKind] }, low: { away: [newKind] } },
      },
    });
    const core = createLifeCore(
      {
        ...workers([actorId], {
          traits: { [newTrait]: p("traitScale") },
          traitSources: { [newTrait]: source },
        }),
        playerId: actorId,
      },
      { data },
    );
    const openingMoney = money(core);
    // createLifeCore always registers life, people, school days, disasters,
    // recorded work and the accounts module; the new action adds no module of
    // its own.
    expect(core.modules.size).toBe(p("two") + p("two") + p("two") + p("one"));
    expect([...core.modules.keys()].sort()).toEqual(
      [
        LIFE_MODULE.id,
        PEOPLE_MODULE_ID,
        SCHOOL_MODULE_ID,
        DISASTERS_MODULE_ID,
        WORK_MODULE.id,
        ACCOUNTS_MODULE.id,
        SHIFT_MODULE.id,
      ].sort(),
    );
    advanceCore(core, nextDay);
    const actor = core.people.get(actorId)!;
    const chosen = lastAct(core, actorId);
    expect(chosen.actionId).toBe(newAction);
    expect(actor.needs[newNeed]).toBeGreaterThan(p("zero"));
    expect(actor.goals.get(`need:${newNeed}`)).toMatchObject({
      kind: newGoal,
      urgency: actor.needs[newNeed],
    });
    expect(chosen.decision!.selectedReasons!.need).toBeGreaterThan(p("zero"));
    expect(chosen.decision!.selectedReasons!.goal).toBeGreaterThan(p("zero"));
    expect(chosen.decision!.selectedReasons!.trait).toBeGreaterThan(p("zero"));
    expect(actor.liquidMinor).toBe(core.jobs.get(actor.jobId!)!.wageDailyMinor);
    expect(money(core)).toBe(openingMoney);
    // The legacy work act used to add the cash modules on first use; the
    // retired path no longer does, so the set stays the registered seven.
    expect(core.modules.size).toBe(p("two") + p("two") + p("two") + p("one"));
    expect([...core.modules.keys()].sort()).toEqual(
      [
        SCHOOL_MODULE_ID,
        DISASTERS_MODULE_ID,
        LIFE_MODULE.id,
        PEOPLE_MODULE_ID,
        WORK_MODULE.id,
        ACCOUNTS_MODULE.id,
        SHIFT_MODULE.id,
      ].sort(),
    );
    assertCoreIntegrity(core);
  });
});
