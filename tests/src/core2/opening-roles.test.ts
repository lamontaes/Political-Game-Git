/**
 * The roles county people hold (Coordinator, Nov 8): party activity, the
 * employer they own and civic roles, on counted members as on named people,
 * counted per role in a place drawn from all 56 and at Cedar Mills, Minnesota
 * (seed a1). Party activity is read from each person's own traits, so how
 * many are active is how many the world made with the party traits. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { countedResidents } from "../../../src/core2/electorate";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageInYears } from "../../../src/core2/kernel/dates";
import { countyPlaceOfWorld } from "../../../src/core2/electorate-places";
import { partyActivityOf } from "../../../src/core2/opening-roles";
import { parameter as p } from "../../../src/core2/parameters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it("party activity comes from the person's own traits, slides from nothing to one, and is the same every time", () => {
  const zeal = "personality-v1:facet-zealous";
  const effort = "personality-v1:voluntary-effort";
  const social = "people-mind-v1:sociability";
  const top = p("partyActivityTraitTop");
  const of = (z: number, e: number, s: number) =>
    partyActivityOf({ [zeal]: z, [effort]: e, [social]: s });
  // All three at the strongest: fully active; one at or below the middle: none.
  expect(of(top, top, top)).toBe(1);
  expect(of(top, top, 0)).toBe(0);
  expect(of(-top, top, top)).toBe(0);
  expect(partyActivityOf(undefined)).toBe(0);
  // Each trait that rises raises activity, and never past one.
  expect(of(1, 1, 1)).toBeGreaterThan(0);
  expect(of(2, 1, 1)).toBeGreaterThan(of(1, 1, 1));
  expect(of(1, 2, 1)).toBeGreaterThan(of(1, 1, 1));
  expect(of(1, 1, 2)).toBeGreaterThan(of(1, 1, 1));
  expect(of(9, 9, 9)).toBe(1);
  // The same traits always give the same activity; no seed or id enters it.
  expect(of(1, 2, 1)).toBe(of(1, 2, 1));
});

for (const [name, drawSeed] of [
  ["Cedar Mills, Minnesota (a1)", "a1"],
  ["a drawn place", seed],
] as const)
  it(`county people hold roles at ${name}`, () => {
    setBookkeeping(false);
    const place = drawPlace(drawSeed, "elections");
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const countyId = countyPlaceOfWorld(core);
    if (!countyId) return;
    const voters = countedResidents(core).filter((v) => v.placeId === countyId);
    const adults = voters.filter(
      (v) => ageInYears(v.birthDate, core.date) >= p("votingAge"),
    );
    const active = adults.filter((v) => (v.partyActivity ?? 0) > 0);
    const owners = adults.filter((v) => v.ownedEmployerId !== undefined);
    const employers = new Set(
      adults.filter((v) => v.employerId).map((v) => v.employerId),
    );
    // Every active adult holds all three party traits above the middle.
    for (const v of active)
      expect(partyActivityOf(v.traits), `${where} ${v.id}`).toBeCloseTo(
        v.partyActivity!,
        4,
      );
    console.log(
      `${where}: ${adults.length} county adult records, ${active.length} active in a party (${((100 * active.length) / Math.max(1, adults.length)).toFixed(1)}%), ${owners.length} owners of ${employers.size} employers`,
    );
    expect(active.length, where).toBeGreaterThan(0);
    // Every sampled employer has one owner, and an owner owns one.
    expect(new Set(owners.map((v) => v.ownedEmployerId)).size, where).toBe(
      owners.length,
    );
    expect(owners.length, where).toBe(employers.size);
  }, 300_000);
