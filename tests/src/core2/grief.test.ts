import { describe, expect, it } from "vitest";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { enrichCivicInputs } from "../../../src/core2/civic-inputs";
import { currentCloseness } from "../../../src/core2/closeness";
import { GRIEF, griefHalfLifeDays, griefToday } from "../../../src/core2/grief";
import {
  advanceCore,
  availableActs,
  chooseAct,
  createLifeCore,
} from "../../../src/core2/life";
import { parameter } from "../../../src/core2/parameters";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { pairKey } from "../../../src/core2/kernel/ids";

// P15 part 4: each mourner's own traits and closeness set how fast grief fades.
describe("grief and the resilience line", () => {
  const core = createLifeCore(
    enrichCivicInputs(
      buildPopulation({
        seed: "p15-grief",
        startedAt: "2021-01-01",
        minimumPeople: 300,
      }),
    ),
  );
  const api = coreAPI(core);
  const p = (key: string) => parameter(key, core.data.parameters);
  const people = [...core.people.values()];

  it("lets the mourners' own traits and closeness land near the Bonanno shares at 6 and 18 months", () => {
    // Band check only: Bonanno, Wortman, Lehman et al. (2002), Journal of
    // Personality and Social Psychology 83(5):1150-1164: of 205 widowed
    // adults, 45.9% resilient (little grief by 6 months) and 15.6% chronic
    // grief (still more than little at 18 months). "Little" is taken as a
    // quarter of the grief at the death. Play reads none of these.
    const resilient = 0.459;
    const chronicShare = 0.156;
    const little = 0.25;
    const month = p("daysPerMeanYear") / p("monthsPerYear");
    const lines: number[] = [];
    for (const person of people)
      for (const id of person.familyIds) {
        const tie = core.relationships.get(pairKey(person.id, id));
        if (!tie) continue;
        lines.push(griefHalfLifeDays(api, person, currentCloseness(core, tie)));
      }
    expect(lines.length).toBeGreaterThan(1000);
    const left = (months: number) =>
      lines.map((days) => p("two") ** (-(months * month) / days));
    const early =
      left(6).filter((share) => share <= little).length / lines.length;
    const chronic =
      left(18).filter((share) => share > little).length / lines.length;
    // The fit was over three populations; one population's pairs sit within
    // a few points of it.
    expect(Math.abs(early - resilient)).toBeLessThan(0.06);
    expect(Math.abs(chronic - chronicShare)).toBeLessThan(0.06);
    // Read from the person: the same mourner and loss always give the same line,
    // a brooder grieves longer than a calm person, and a closer loss longer.
    const first = people[0]!;
    expect(griefHalfLifeDays(api, first, 0.5)).toBe(
      griefHalfLifeDays(api, first, 0.5),
    );
    expect(griefHalfLifeDays(api, first, 0.9)).toBeGreaterThan(
      griefHalfLifeDays(api, first, 0.1),
    );
    const brooder = {
      ...first,
      traits: {
        ...first.traits,
        "personality-v1:facet-brooding": p("traitScale"),
      },
    };
    const calm = {
      ...first,
      traits: { ...first.traits, "personality-v1:facet-calm": p("traitScale") },
    };
    expect(griefHalfLifeDays(api, brooder, 0.5)).toBeGreaterThan(
      griefHalfLifeDays(api, calm, 0.5),
    );
  });

  it("gives relatives who learn of a death grief that pulls toward rest and family and fades", () => {
    const deceased = people.find(
      (person) =>
        person.alive &&
        person.tier !== "husk" &&
        [...person.familyIds].some((id) => {
          const other = core.people.get(id);
          return (
            other?.alive &&
            other.tier !== "husk" &&
            core.relationships.has([id, person.id].sort().join(":"))
          );
        }),
    )!;
    const relatives = [...deceased.familyIds].filter(
      (id) =>
        core.people.get(id)?.alive &&
        core.relationships.has([id, deceased.id].sort().join(":")),
    );
    const mourner = core.people.get(
      relatives.find((id) => core.people.get(id)!.tier !== "husk")!,
    )!;
    const closeness = currentCloseness(
      core,
      core.relationships.get([mourner.id, deceased.id].sort().join(":"))!,
    );
    const restGrief = () =>
      chooseAct(core, mourner.id, availableActs(core, mourner.id))
        .scores?.find((row) => row.actionId === "rest")
        ?.reasonTerms?.find((term) => term.id === "grief-pull")?.value ?? 0;
    core.focusPersonIds.add(mourner.id);
    expect(restGrief()).toBe(0);
    api.updatePerson(deceased.id, { alive: false });
    api.emit({
      id: `life.death:${deceased.id}:${core.date}`,
      date: core.date,
      kind: GRIEF.deathEventKinds[0]!,
      personIds: [deceased.id],
      witnessIds: relatives,
      placeId: deceased.placeId,
      source: { tag: "ESTIMATED", asOf: core.date, citation: "test death" },
    });
    expect(griefToday(api, mourner).grief).toBeCloseTo(closeness, 9);
    expect(restGrief()).toBeCloseTo(closeness, 9);
    // A visit to family carries the pull; a visit outside the family does not.
    const scores = chooseAct(
      core,
      mourner.id,
      availableActs(core, mourner.id),
    ).scores!;
    for (const row of scores.filter(
      (score) => score.actionId === "contact-known-person",
    )) {
      const pull = row.reasonTerms?.find((term) => term.id === "grief-pull");
      expect(pull !== undefined).toBe(mourner.familyIds.has(row.targetId));
    }
    const start = core.date;
    const days = p("daysPerWeek") * p("two");
    advanceCore(core, addDays(makeIsoDate(core.date), days));
    expect(griefToday(api, mourner).grief).toBeCloseTo(
      closeness *
        p("two") ** (-days / griefHalfLifeDays(api, mourner, closeness)),
      9,
    );
    expect(core.date > start).toBe(true);
  });
});
