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
/** The seed of the towns drawn to find a kind of family. */
const drawnSeed =
  process.env.OPENING_KIN_SEED ?? randomBytes(8).toString("hex");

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

  it(`gives children who share a relative's home that parent's household surname (seed ${drawnSeed})`, () => {
    // Few relatives raised two or more children still at home with them, so
    // towns are drawn until enough such homes are found.
    const passed: string[] = [];
    let checked = 0;
    for (let draw = 0; draw < 20 && checked < 3; draw += 1) {
      const { state, place } = drawnPlace(`${drawnSeed}:surnames:${draw}`);
      const where = `${place.displayName} (${place.key}), ${state}, draw ${draw}, seed ${drawnSeed}`;
      const town = buildPopulation({
        seed: `${drawnSeed}:surnames:${draw}`,
        startedAt,
        placeKey: place.key,
        minimumPeople: p("populationTestIncrement"),
      });
      const byId = new Map(town.people.map((person) => [person.id, person]));
      const childrenOf = new Map<string, string[]>();
      for (const link of town.familyLinks ?? []) {
        if (link.kind !== "parent-child") continue;
        const [parent, child] = link.personIds;
        childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child]);
      }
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
          `${where}: ${parentId}`,
        ).toBe(1);
      }
      passed.push(`${where}: ${checked} so far`);
    }
    process.stdout.write(`SHARED HOMES\n  ${passed.join("\n  ")}\n`);
    expect(checked, passed.join("; ")).toBeGreaterThanOrEqual(3);
  }, 120_000);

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
    agesOn: startedAt as IsoDate,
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

  // Only a parent near 18 can have a co-parent still under 18
  // (tests/support/parents-near.ts), so few towns hold one: these families are
  // made for it. Any met in the drawn towns below is checked there too.
  it("gives a co-parent still under 18 a home with their own adult parent", () => {
    const families = 200;
    const kin = buildOpeningKin(
      Array.from({ length: families }, (_, n) => ({
        id: `young-${n}`,
        stableKey: `young-${n}`,
        couple: false,
        countyId: "county",
        members: [
          member(`father-${n}`, "adult", "2002-06-15", "male"),
          member(`baby-${n}`, "child", "2020-06-15", "female"),
        ],
      })),
      options,
    );
    const byId = new Map(kin.people.map((row) => [row.id, row]));
    const others = new Set(
      kin.relations
        .filter((row) => row.relation === OPENING_KIN.relations.otherParent)
        .map((row) => row.otherId),
    );
    let teens = 0;
    for (const id of others) {
      const teen = byId.get(id)!;
      if (age(teen.birthDate) >= p("votingAge")) continue;
      teens += 1;
      const home = (kin.parentsOf.get(id) ?? []).map((one) => byId.get(one)!);
      expect(
        home.some(
          (parent) =>
            parent.householdId === teen.householdId &&
            age(parent.birthDate) >= p("votingAge"),
        ),
        `${id}, born ${teen.birthDate}`,
      ).toBe(true);
    }
    expect(teens).toBeGreaterThan(0);
  });

  it("never places a minor relative in a household without an adult across drawn places, exercising both branches", () => {
    const baseSeed =
      process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    const adultAge = p("votingAge");
    const R = OPENING_KIN.relations;
    const checkedPlaces: string[] = [];
    const passedOver: string[] = [];
    let auntHit: string | undefined;
    let twoAdultHit: string | undefined;

    for (
      let draw = 0;
      draw < 40 && (checkedPlaces.length < 3 || !auntHit || !twoAdultHit);
      draw += 1
    ) {
      const drawSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
      const drawn = drawPlace(drawSeed, "opening-kin-minor-household");
      const label = `${drawn.name} (${drawn.key}, seed ${drawSeed})`;
      const pop = buildPopulation({
        seed: drawSeed,
        startedAt,
        placeKey: drawn.key,
        minimumPeople: p("targetPopulation"),
        openingEmployment: false,
        scheduledWork: false,
      });
      const byId = new Map(pop.people.map((person) => [person.id, person]));
      const hhById = new Map(pop.households.map((h) => [h.id, h]));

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
        label,
      ).toEqual([]);

      const otherParents = new Set<string>();
      for (const person of pop.people) {
        for (const fact of person.pastFacts ?? []) {
          if (
            fact.kind === `family:${R.otherParent}` &&
            typeof fact.facts?.otherPersonId === "string"
          )
            otherParents.add(fact.facts.otherPersonId);
        }
      }

      let hitNewBranch = false;

      // A teen co-parent keeps their drawn age and lives with their own adult parent.
      for (const person of pop.people) {
        if (
          person.tier !== OPENING_KIN.kinTier ||
          age(person.birthDate) >= adultAge ||
          !otherParents.has(person.id)
        )
          continue;
        const parents = (person.pastFacts ?? [])
          .filter((f) => f.kind === `family:${R.parent}`)
          .map((f) =>
            typeof f.facts?.otherPersonId === "string"
              ? byId.get(f.facts.otherPersonId)
              : undefined,
          )
          .filter((m): m is NonNullable<typeof m> => Boolean(m));
        const liveParent = parents.find(
          (parent) =>
            parent.householdId === person.householdId &&
            age(parent.birthDate) >= adultAge,
        );
        expect(
          liveParent,
          `${label}: teen co-parent ${person.id} lives with their own adult parent`,
        ).toBeDefined();
      }

      // Branch 1: orphaned minor sibling lives with a directly related adult aunt/uncle.
      for (const person of pop.people) {
        if (
          person.tier !== OPENING_KIN.kinTier ||
          age(person.birthDate) >= adultAge
        )
          continue;
        const facts = person.pastFacts ?? [];
        const hasParent = facts.some((f) => f.kind === `family:${R.parent}`);
        if (hasParent) continue;
        const hh = person.householdId
          ? hhById.get(person.householdId)
          : undefined;
        const guardian = hh?.memberIds
          .map((id) => byId.get(id))
          .find(
            (other) =>
              other &&
              age(other.birthDate) >= adultAge &&
              facts.some(
                (f) =>
                  f.kind === `family:${R.auntUncle}` &&
                  f.facts?.otherPersonId === other.id,
              ) &&
              (other.pastFacts ?? []).some(
                (f) =>
                  f.kind === `family:${R.nieceNephew}` &&
                  f.facts?.otherPersonId === person.id,
              ),
          );
        if (!auntHit && guardian) {
          auntHit = `${label} (minor ${person.id}, aunt/uncle ${guardian.id})`;
          hitNewBranch = true;
        }
      }

      // Branch 2: two-adult town household whose two adults have distinct outside-town kin homes.
      if (!twoAdultHit) {
        for (const hh of pop.households) {
          const members = hh.memberIds
            .map((id) => byId.get(id))
            .filter((m): m is NonNullable<typeof m> => Boolean(m));
          const adults = members.filter(
            (m) =>
              m.tier !== OPENING_KIN.kinTier && age(m.birthDate) >= adultAge,
          );
          if (adults.length < 2) continue;
          const kinHomesOf = (adult: (typeof adults)[number]) =>
            new Set(
              (adult.pastFacts ?? [])
                .filter(
                  (f) =>
                    f.kind === `family:${R.parent}` ||
                    f.kind === `family:${R.sibling}`,
                )
                .map((f) =>
                  typeof f.facts?.otherPersonId === "string"
                    ? byId.get(f.facts.otherPersonId)?.householdId
                    : undefined,
                )
                .filter((id): id is string => Boolean(id) && id !== hh.id),
            );
          const first = kinHomesOf(adults[0]!);
          const second = kinHomesOf(adults[1]!);
          if (
            first.size > 0 &&
            second.size > 0 &&
            ![...first].some((id) => second.has(id))
          ) {
            twoAdultHit = `${label} (household ${hh.id}, adults ${adults[0]!.id} & ${adults[1]!.id})`;
            hitNewBranch = true;
            break;
          }
        }
      }

      if (checkedPlaces.length < 3 || hitNewBranch) {
        checkedPlaces.push(label);
      } else {
        passedOver.push(label);
      }
    }

    expect(checkedPlaces.length).toBeGreaterThanOrEqual(3);
    expect(
      auntHit,
      "drawn place with orphaned minor living with related aunt/uncle",
    ).toBeDefined();
    expect(
      twoAdultHit,
      "drawn place with two-adult household having distinct kin homes",
    ).toBeDefined();
    process.stdout.write(
      `opening-kin minor-household check passed. Drawn: ${checkedPlaces.join("; ")}. Passed over: ${passedOver.length ? passedOver.join("; ") : "none"}. Branches: aunt/uncle=${auntHit}; two-adult kin homes=${twoAdultHit}\n`,
    );
  }, 300_000);
});
