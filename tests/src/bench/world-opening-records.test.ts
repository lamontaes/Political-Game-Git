import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import schools from "../../../src/core2/data/opening-public-schools.json";
import tuitionData from "../../../src/core2/data/opening-private-tuition.json";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { CoreInput } from "../../../src/core2/types";
import { PLAYER_MIN_AGE, buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const place = drawPlace(seed, "bench-opening-records");

describe(`played opening in ${place.name}, seed ${seed}`, () => {
  it("keeps the youngest player the game allows and installs the core sample, school and tuition records", () => {
    setBookkeeping(false);
    let input: CoreInput | undefined;
    const world = buildBenchWorld(place.seed, "2026-01-01", {
      placeKey: place.key,
      twoLevel: true,
      settings: { population: 1500 },
      onOpening: (opening) => {
        input = opening;
      },
    });
    const opening = input!;
    const player = world.core.people.get(world.playerId!)!;
    // The player starts as an adult, 18 (owner, Nov 16; minors come after
    // early access), not the 17 this case was written for.
    expect(
      ageOnDate(makeIsoDate(player.birthDate), makeIsoDate(world.core.date)),
    ).toBe(PLAYER_MIN_AGE);
    const weights = JSON.parse(
      opening.placeMetadata!.representativeWeights!,
    ) as Record<string, number>;
    expect(Object.keys(weights).length).toBeGreaterThan(0);
    for (const [id, weight] of Object.entries(weights)) {
      expect(opening.people.some((person) => person.id === id)).toBe(true);
      expect(weight).toBeGreaterThan(0);
    }
    expect(opening.residents!.households.length).toBeGreaterThan(0);
    const jobs = [
      ...opening.jobs,
      ...opening.residents!.households.flatMap((home) => home.jobs),
    ];
    const raw = opening.placeMetadata!.openingPublicSchools;
    if (raw) {
      const receipt = JSON.parse(raw) as {
        organizationId: string;
        teachers: number;
      };
      expect(
        opening.organizations.find((org) => org.id === receipt.organizationId)
          ?.classification,
      ).toBe(schools.classification);
      expect(
        jobs.filter((job) => job.organizationId === receipt.organizationId),
      ).toHaveLength(receipt.teachers);
    }
    const contracts = [
      ...(opening.finance?.contracts ?? []),
      ...opening.residents!.households.flatMap((home) => home.contracts),
    ];
    const tuition = contracts.filter(
      (row) => row.kind === tuitionData.contractKind,
    );
    const privateSchools = opening.organizations.filter(
      (org) => org.classification === tuitionData.supplierClassification,
    );
    if (privateSchools.length) expect(tuition.length).toBeGreaterThan(0);
    else expect(tuition).toHaveLength(0);
    expect(new Set(tuition.map((row) => row.id)).size).toBe(tuition.length);
    for (const row of tuition) {
      expect(privateSchools.some((school) => school.id === row.payeeId)).toBe(
        true,
      );
      expect(row.amountMinor).toBeGreaterThan(0);
    }
  }, 600_000);
});
