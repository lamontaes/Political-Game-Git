/**
 * A school's rooms are a meeting place only under its district's joint use
 * agreement, which the district's electorate decides on the opening day: the
 * adults whose trust in others outweighs their skepticism against those it
 * does not, each counted for the real adults they stand for. No share or roll
 * decides it. Colleges are never offered as meeting places: no record says a
 * room of theirs is open. An association's hall, its building on record, is
 * one for its own members (SG-P8-civic-inputs, removed).
 *
 * The town with a high school is drawn from every place whose directory names
 * one, by a seed that changes each run. Edgar, Wisconsin (5522550), seed
 * edgar-petition-1, is the town whose association hall is staged on the
 * opening day.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import directoryJson from "../../../data/research/places/local-institutions.json" with { type: "json" };
import {
  DEFAULT_CIVIC_INPUTS_DATA,
  districtJointUse,
  enrichCivicInputs,
} from "../../../src/core2/civic-inputs";
import { buildBenchWorld } from "../../../src/bench/world";
import { ageOn } from "../../../src/core2/counted-groups";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { LIFE_MODULE } from "../../../src/core2/modules/life";
import { coreAPI } from "../../../src/core2/state";
import { parameter as p } from "../../../src/core2/parameters";
import { realLocalities } from "../../../src/core2/places";
import { buildPopulation } from "../../../src/core2/population";

const seed = process.env.JOINT_USE_SEED || randomBytes(8).toString("hex");
const directory = directoryJson as unknown as {
  places: Record<string, { highSchools: { sourceId: string }[] } | undefined>;
};
const { welcome, wary } = DEFAULT_CIVIC_INPUTS_DATA.districtJointUse.traits;
const voter = (lean: number, weight = 1) => ({
  traits: { [welcome]: Math.max(lean, 0), [wary]: Math.max(-lean, 0) },
  weight,
});

describe("a district's joint use agreement is its electorate's lean", () => {
  it("stands when the adults who welcome outside groups outnumber the wary, and not on a tie", () => {
    const traits = DEFAULT_CIVIC_INPUTS_DATA.districtJointUse.traits;
    expect(
      districtJointUse([voter(1), voter(2), voter(-1)], traits).agrees,
    ).toBe(true);
    expect(districtJointUse([voter(1), voter(-1)], traits).agrees).toBe(false);
    expect(
      districtJointUse([voter(1), voter(-2), voter(-1)], traits).agrees,
    ).toBe(false);
    // An adult whose trust and skepticism balance leans neither way.
    const even = { traits: { [welcome]: 1, [wary]: 1 }, weight: 5 };
    expect(districtJointUse([voter(1), even], traits)).toEqual({
      welcome: 1,
      wary: 0,
      agrees: true,
    });
    // A district with no adults on record has no agreement.
    expect(districtJointUse([], traits).agrees).toBe(false);
  });

  it("counts a counted adult for the real adults their household stands for", () => {
    const traits = DEFAULT_CIVIC_INPUTS_DATA.districtJointUse.traits;
    const full = [voter(1), voter(1), voter(1)];
    expect(districtJointUse([...full, voter(-1, 2)], traits).agrees).toBe(true);
    expect(districtJointUse([...full, voter(-1, 4)], traits).agrees).toBe(
      false,
    );
  });

  it("only moves toward an agreement as more of the electorate welcomes it", () => {
    const traits = DEFAULT_CIVIC_INPUTS_DATA.districtJointUse.traits;
    let agreed = false;
    for (let welcoming = 0; welcoming <= 10; welcoming += 1) {
      const now = districtJointUse(
        Array.from({ length: 10 }, (_, i) => voter(i < welcoming ? 1 : -1)),
        traits,
      ).agrees;
      if (agreed) expect(now).toBe(true);
      agreed = now;
    }
    expect(agreed).toBe(true);
  });
});

describe(`school meeting rooms follow the district's own decision, seed ${seed}`, () => {
  const withSchool = realLocalities().filter(
    (place) =>
      place.sourceGeoid &&
      (directory.places[place.sourceGeoid]?.highSchools.length ?? 0) > 0,
  );
  const place =
    withSchool[Number.parseInt(seed.slice(0, 8), 16) % withSchool.length]!;

  it(`${place.displayName}: the high school is a meeting place exactly when its district's electorate leans to it; no college is, and an association hall is for its members`, () => {
    const opening = buildPopulation({
      seed,
      startedAt: gameStartDate(),
      placeKey: place.sourceGeoid!,
      minimumPeople: p("populationTestMinimum"),
    });
    const rows = enrichCivicInputs(opening).publicOrganizations ?? [];
    const schools = rows.filter(
      (row) => row.facts?.sourceKind === "high-school",
    );
    expect(schools.length, "the town's high schools").toBeGreaterThan(0);
    const adult = p("votingAge");
    const byDistrict = new Map<string, boolean>();
    for (const school of schools) {
      const district = school.facts!.districtId!;
      // The rule, applied to the adults of the school's place by hand.
      const voters = opening.people
        .filter(
          (person) =>
            (person.placeId === school.placeId ||
              person.countyId === school.placeId) &&
            ageOn(person.birthDate, opening.startedAt) >= adult,
        )
        .map((person) => ({ traits: person.traits, weight: 1 }));
      const decided = districtJointUse(
        voters,
        DEFAULT_CIVIC_INPUTS_DATA.districtJointUse.traits,
      );
      const agrees = byDistrict.get(district) ?? decided.agrees;
      byDistrict.set(district, agrees);
      expect(school.facts!.meetingAccess, school.name).toBe(
        agrees
          ? "district-joint-use-agreement"
          : "no-district-joint-use-agreement",
      );
      expect(
        (school.affordances ?? []).includes("public-meeting-place"),
        school.name,
      ).toBe(agrees);
    }
    process.stdout.write(
      `JOINT USE ${place.displayName} seed ${seed}: ${[...byDistrict].map(([d, a]) => `${d} ${a ? "agreement" : "none"}`).join(", ")}\n`,
    );
    for (const row of rows)
      if (row.affordances?.includes("public-meeting-place"))
        expect(
          row.facts!.sourceKind === "high-school"
            ? "district-joint-use-agreement"
            : "members",
          row.name,
        ).toBe(row.facts!.meetingAccess);
  }, 240_000);

  it("Edgar, Wisconsin: a group's hall is offered to a member who knows it, never to someone outside it who knows it too", () => {
    // Staged through the game's own acts on the opening day, not waited for
    // in a played year: who joins and who looks the hall up in a year is
    // whatever the year's choices make it (the test once waited a year for an
    // outsider who had looked it up; the year stopped making one).
    const { core } = buildBenchWorld("edgar-petition-1", gameStartDate(), {
      twoLevel: true,
      placeKey: "5522550",
    });
    const api = coreAPI(core);
    const action = core.data.actions.find(
      (row) => row.targetKind === "public-meeting-place",
    )!;
    const provide = LIFE_MODULE.offerProviders!["public-meeting-place"]!;
    const hall = [...core.publicOrganizations.values()].find(
      (row) => row.facts?.meetingAccess === "members",
    )!;
    expect(hall, "a group's hall").toBeDefined();
    const offeredTo = (personId: string) =>
      provide(api, core.people.get(personId as never)!, action).some(
        (row) => row.targetId === hall.id,
      );
    // Two grown residents of the town, neither on the hall's staff: one
    // joins the group (the join act), and both look it up (the public-lookup act).
    const [member, outsider] = [...core.people.values()]
      .filter(
        (person) =>
          person.alive &&
          person.placeId === hall.placeId &&
          person.tier !== "husk" &&
          person.birthDate <= addDays(makeIsoDate(core.date), -365 * 25) &&
          !core.memberships.has(`${person.id}:${hall.id}`) &&
          !hall.staff?.some((row) => row.personId === person.id),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    expect(outsider, "two grown residents").toBeDefined();
    api.join(member!.id, hall.id);
    for (const person of [member!, outsider!])
      api.lookupPublicOrganization(person.id, hall.id);
    expect(
      api.knows(outsider!.id, `organization:${hall.id}:public`),
    ).toBeTruthy();
    expect(core.memberships.has(`${member!.id}:${hall.id}`)).toBe(true);
    expect(offeredTo(member!.id), `${member!.id} at ${hall.name}`).toBe(true);
    expect(offeredTo(outsider!.id), `${outsider!.id} at ${hall.name}`).toBe(
      false,
    );
    // Its staff are offered it too.
    const staff = hall.staff?.[0]?.personId;
    if (staff && core.people.get(staff as never)?.placeId === hall.placeId) {
      api.lookupPublicOrganization(staff as never, hall.id);
      expect(offeredTo(staff), `${staff}, staff of ${hall.name}`).toBe(true);
    }
  }, 60_000);
});
