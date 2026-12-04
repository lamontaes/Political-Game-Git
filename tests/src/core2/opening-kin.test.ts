import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { stableHash } from "../../../src/core2/kernel/ids";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import moverRates from "../../../data/research/migration/mover-rates-acs-2024.json" with { type: "json" };
import { buildOpeningKin, OPENING_KIN } from "../../../src/core2/opening-kin";
import { buildPopulation } from "../../../src/core2/population";
import { parameter as p } from "../../../src/core2/parameters";
import { realLocalities } from "../../../src/core2/places";
import type { CoreInput, IsoDate, PersonId } from "../../../src/core2/types";

const seed = "p15-opening-kin";
const startedAt = "2021-01-01";

/** One locality drawn from all 56 states and territories by the seed, never named in logic. */
function drawnPlace(drawSeed: string) {
  const states = [...corePlaceStateIdentities()].sort((a, b) =>
    stableHash(`${drawSeed}:${a.jurisdictionKey}`).localeCompare(
      stableHash(`${drawSeed}:${b.jurisdictionKey}`),
    ),
  );
  const localities = realLocalities();
  for (const state of states) {
    const place = localities
      .filter(
        (row) =>
          row.stateJurisdictionKey === state.jurisdictionKey &&
          row.scope === "locality",
      )
      .sort((a, b) =>
        stableHash(`${drawSeed}:${a.key}`).localeCompare(
          stableHash(`${drawSeed}:${b.key}`),
        ),
      )[0];
    if (place) return { state: state.jurisdictionKey, place };
  }
  throw new Error("No sourced locality in any state or territory.");
}

const age = (birthDate: string) =>
  ageOnDate(makeIsoDate(birthDate), makeIsoDate(startedAt));

let opening: CoreInput;
let drawn: ReturnType<typeof drawnPlace>;

beforeAll(() => {
  drawn = drawnPlace(seed);
  opening = buildPopulation({
    seed,
    startedAt,
    placeKey: drawn.place.key,
    minimumPeople: p("populationTestIncrement"),
  });
  // Building the town is the file's one slow step: the file's tests and hooks
  // take about 1.3 seconds alone, its slowest test 0.13 seconds beside other
  // tests; the limit is set well above both so a loaded machine does not
  // time it out.
}, 30_000);

describe("generated opening kin", () => {
  it("gives every resident a family and keeps relatives outside the town, their adults holding the opening cash", () => {
    const where = `${drawn.state} ${drawn.place.key}, seed ${seed}`;
    const residents = opening.people.filter(
      (person) => person.tier !== OPENING_KIN.kinTier,
    );
    const kin = opening.people.filter(
      (person) => person.tier === OPENING_KIN.kinTier,
    );
    expect(kin.length, where).toBeGreaterThan(residents.length);
    const town = residents[0]!.placeId;
    for (const person of kin) {
      expect(person.placeId, where).not.toBe(town);
      // Until Nov 15 every relative held $0: on Oct 10 relatives were named records that never played (husks). Since Nov 8 they are counted households that earn and pay a living cost, so a relative's household opens with cash, held by its adults (world-kin-households-open-with-no-cash; opening-kin-cash.test.ts checks the amount).
      if (age(person.birthDate) >= p("votingAge"))
        expect(person.liquidMinor, `${where}: ${person.id}`).toBeGreaterThan(0);
      else expect(person.liquidMinor, `${where}: ${person.id}`).toBe(0);
      expect(person.source.estimatedFrom).toMatch(/^Generated opening kin/);
    }
    const withFamily = residents.filter((person) => person.familyIds.length);
    // Everyone who is not an adult living alone with no relative alive has kin.
    expect(withFamily.length / residents.length, where).toBeGreaterThan(0.95);
    const kinIds = new Set(kin.map((person) => person.id));
    for (const household of opening.households) {
      const flags = household.memberIds.map((id) => kinIds.has(id));
      expect(new Set(flags).size, household.id).toBe(1);
    }
  });

  it("keeps family links reciprocal and every family fact dated inside both lives", () => {
    const byId = new Map(opening.people.map((person) => [person.id, person]));
    for (const person of opening.people) {
      for (const id of person.familyIds) {
        const other = byId.get(id);
        expect(other, `${person.id} -> ${id}`).toBeDefined();
        expect(other!.familyIds).toContain(person.id);
      }
      for (const fact of person.pastFacts ?? []) {
        if (!fact.id.includes(":family:")) continue;
        const otherId = fact.id.split(":family:")[1]!;
        const other = byId.get(otherId)!;
        expect(fact.date >= person.birthDate).toBe(true);
        expect(fact.date >= other.birthDate).toBe(true);
        expect(fact.date <= startedAt).toBe(true);
        expect(person.knownIdSources?.[otherId]?.sourceFactId).toBe(fact.id);
      }
    }
  });

  it("makes every parent at least fifteen years older than the child", () => {
    const byId = new Map(opening.people.map((person) => [person.id, person]));
    const links = (opening.familyLinks ?? []).filter(
      (link) => link.kind === "parent-child",
    );
    expect(links.length).toBeGreaterThan(opening.people.length / 4);
    for (const link of links) {
      const parent = byId.get(link.personIds[0]!)!;
      const child = byId.get(link.personIds[1]!)!;
      expect(
        age(parent.birthDate) - age(child.birthDate),
        link.id,
      ).toBeGreaterThanOrEqual(15);
    }
  });

  it("gives children who share a relative's home that parent's household surname", () => {
    const byId = new Map(opening.people.map((person) => [person.id, person]));
    const childrenOf = new Map<string, string[]>();
    for (const link of opening.familyLinks ?? []) {
      if (link.kind !== "parent-child") continue;
      const [parent, child] = link.personIds;
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child]);
    }
    let checked = 0;
    for (const [parentId, childIds] of childrenOf) {
      const parent = byId.get(parentId)!;
      if (parent.tier !== OPENING_KIN.kinTier) continue;
      const home = childIds
        .map((id) => byId.get(id)!)
        .filter((child) => child.householdId === parent.householdId);
      if (home.length < 2) continue;
      checked += 1;
      expect(
        new Set(home.map((child) => child.familyName)).size,
        parentId,
      ).toBe(1);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("is the same world for the same seed and a different one for another", () => {
    const again = buildPopulation({
      seed,
      startedAt,
      placeKey: drawn.place.key,
      minimumPeople: p("populationTestIncrement"),
    });
    const shape = (input: CoreInput) =>
      input.people.map((person) => [
        person.id,
        person.birthDate,
        person.familyIds.join(","),
      ]);
    expect(shape(again)).toEqual(shape(opening));
    const other = buildPopulation({
      seed: `${seed}:other`,
      startedAt,
      placeKey: drawn.place.key,
      minimumPeople: p("populationTestIncrement"),
    });
    expect(shape(other)).not.toEqual(shape(opening));
  });
});

describe("kin structure from one household", () => {
  const options = {
    seed,
    worldId: "kin-structure",
    startedAt: startedAt as IsoDate,
    townId: "town",
    countyId: "county",
    stateId: "state",
    departurePerYearByAge: moverRates.national.departurePerYearByAge,
    name: ({ familyName }: { familyName: string | null }) => ({
      givenName: "Given",
      familyName: familyName ?? "Drawn",
    }),
  };
  const member = (
    id: string,
    role: "adult" | "child",
    birthDate: string,
    gender: string,
  ) => ({
    id: id as PersonId,
    role,
    birthDate: birthDate as IsoDate,
    gender,
    familyName: "Home",
  });

  it("gives a single parent's minor child an other parent, and an old adult no living parents", () => {
    const kin = buildOpeningKin(
      [
        {
          id: "h1",
          stableKey: "h1",
          couple: false,
          countyId: "county",
          members: [
            member("mom", "adult", "1988-04-02", "female"),
            member("kid", "child", "2014-09-12", "male"),
          ],
        },
        {
          id: "h2",
          stableKey: "h2",
          couple: false,
          countyId: "county",
          members: [member("elder", "adult", "1931-02-20", "male")],
        },
      ],
      options,
    );
    const of = (personId: string, relation: string) =>
      kin.relations.filter(
        (row) => row.personId === personId && row.relation === relation,
      );
    // The household parent is recorded by the population; kin adds at most the other parent.
    expect(
      of("kid", OPENING_KIN.relations.otherParent).length,
    ).toBeLessThanOrEqual(1);
    expect(of("kid", OPENING_KIN.relations.parent)).toHaveLength(0);
    // Parents born near 1900 are not alive in 2021 by the life table.
    expect(of("elder", OPENING_KIN.relations.parent)).toHaveLength(0);
    expect(of("mom", OPENING_KIN.relations.parent).length).toBeGreaterThan(0);
    for (const row of kin.relations) {
      const back = kin.relations.find(
        (other) =>
          other.personId === row.otherId && other.otherId === row.personId,
      );
      expect(
        back,
        `${row.personId} ${row.relation} ${row.otherId}`,
      ).toBeDefined();
      expect(back!.date).toBe(row.date);
    }
    for (const person of kin.people)
      expect([options.countyId, options.stateId]).toContain(
        person.countyId ?? person.placeId,
      );
  });

  it("never places a minor relative in a household without an adult across three drawn places", () => {
    const baseSeed =
      process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    const adultAge = p("votingAge");
    const places: string[] = [];
    for (let draw = 0; draw < 3; draw += 1) {
      const drawSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
      const drawn = drawPlace(drawSeed, "opening-kin-minor-household");
      places.push(`${drawn.name} (${drawn.key}, seed ${drawSeed})`);
      const pop = buildPopulation({
        seed: drawSeed,
        startedAt,
        placeKey: drawn.key,
        minimumPeople: p("populationTestIncrement"),
      });
      const byId = new Map(pop.people.map((person) => [person.id, person]));
      const minorOnly = pop.households.filter((household) => {
        const members = household.memberIds
          .map((id) => byId.get(id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m));
        return (
          members.length > 0 &&
          members.every((m) => m.tier === OPENING_KIN.kinTier) &&
          members.every((m) => age(m.birthDate) < adultAge)
        );
      });
      expect(
        minorOnly.map((h) => h.id),
        `${drawn.name} (${drawn.key}), seed ${drawSeed}`,
      ).toEqual([]);
    }
    // Also exercise many young-adult origin households directly so a separated
    // father whose co-parent died always houses their minor children.
    const youngAdults = Array.from({ length: 500 }, (_, idx) => ({
      id: `young-${idx}`,
      stableKey: `young-${idx}`,
      couple: false,
      countyId: "county",
      members: [
        member(
          `adult-${idx}`,
          "adult",
          `${1993 + (idx % 10)}-0${(idx % 9) + 1}-15`,
          idx % 2 === 0 ? "female" : "male",
        ),
      ],
    }));
    const youngFathers = Array.from({ length: 10 }, (_, idx) => ({
      id: `young-dad-${idx}`,
      stableKey: `young-dad-${idx}`,
      couple: false,
      countyId: "county",
      members: [
        member(`dad-${idx}`, "adult", "2002-06-15", "male"),
        member(`baby-${idx}`, "child", "2020-08-15", "female"),
      ],
    }));
    const kin = buildOpeningKin([...youngAdults, ...youngFathers], options);
    const kinById = new Map(kin.people.map((person) => [person.id, person]));
    const minorOnlyDirect = kin.households.filter((household) => {
      const members = household.memberIds
        .map((id) => kinById.get(id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
      return (
        members.length > 0 && members.every((m) => age(m.birthDate) < adultAge)
      );
    });
    expect(minorOnlyDirect.map((h) => h.id)).toEqual([]);

    // Verify the teen co-parent branch ran: a minor (< adultAge) with a child
    // keeps their drawn age and lives in the same household as their own adult parent.
    const teenCoParents = kin.people.filter(
      (person) =>
        age(person.birthDate) < adultAge &&
        kin.relations.some(
          (row) =>
            row.otherId === person.id &&
            row.relation === OPENING_KIN.relations.otherParent,
        ),
    );
    expect(teenCoParents.length).toBeGreaterThan(0);
    for (const teen of teenCoParents) {
      const teenParents = kin.relations
        .filter(
          (row) =>
            row.personId === teen.id &&
            row.relation === OPENING_KIN.relations.parent,
        )
        .map((row) => kinById.get(row.otherId))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
      expect(
        teenParents.some(
          (parent) =>
            parent.householdId === teen.householdId &&
            age(parent.birthDate) >= adultAge,
        ),
        `teen co-parent ${teen.id} lives with their own adult parent`,
      ).toBe(true);
    }

    // Verify the aunt/uncle guardian branch ran: an orphaned minor sibling
    // (no living parent) lives in the same household as an adult aunt/uncle
    // who is directly related to that minor.
    const orphanedMinorsWithGuardian = kin.people.filter((person) => {
      if (age(person.birthDate) >= adultAge) return false;
      const hasParent = kin.relations.some(
        (row) =>
          row.personId === person.id &&
          row.relation === OPENING_KIN.relations.parent,
      );
      if (hasParent) return false;
      const household = kin.households.find((h) => h.id === person.householdId);
      if (!household) return false;
      return household.memberIds.some((otherId) => {
        const other = kinById.get(otherId);
        return (
          other &&
          age(other.birthDate) >= adultAge &&
          kin.relations.some(
            (row) =>
              row.personId === person.id &&
              row.otherId === other.id &&
              row.relation === OPENING_KIN.relations.auntUncle,
          ) &&
          kin.relations.some(
            (row) =>
              row.personId === other.id &&
              row.otherId === person.id &&
              row.relation === OPENING_KIN.relations.nieceNephew,
          )
        );
      });
    });
    expect(orphanedMinorsWithGuardian.length).toBeGreaterThan(0);
    process.stdout.write(
      `opening-kin minor-household check passed in 3 drawn places: ${places.join("; ")}; teen co-parents with parent: ${teenCoParents.length} (e.g. ${teenCoParents[0]!.id}); orphaned minors with aunt/uncle: ${orphanedMinorsWithGuardian.length} (e.g. ${orphanedMinorsWithGuardian[0]!.id})\n`,
    );
  }, 90_000);
});
