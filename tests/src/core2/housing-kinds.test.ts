/**
 * A town's homes are houses, rowhouses, apartments and mobile homes in the
 * mix its own size makes (no published county table): bigger towns hold more
 * apartments and fewer mobile homes, and the opened town's homes follow its
 * own household count.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { homeKindShares } from "../../../src/core2/modules/housing";
import { dwellingKind, dwellingTenure } from "../../../src/core2/housing-reads";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import {
  residentCounts,
  residentsRuntime,
} from "../../../src/core2/residents-reads";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
const ENOUGH = 30;

describe("home kinds from the town's own size", () => {
  it("shares sum to one, and a bigger town has more apartments and fewer mobile homes", () => {
    for (const tenure of ["own", "rent"] as const) {
      const small = homeKindShares(80, tenure);
      const big = homeKindShares(200_000, tenure);
      for (const shares of [small, big])
        expect(shares.reduce((n, v) => n + v, 0)).toBeCloseTo(1, 9);
      expect(big[2]).toBeGreaterThan(small[2]);
      expect(big[3]).toBeLessThan(small[3]);
    }
    // Renters live in apartments far more than owners do, at any size.
    expect(homeKindShares(5_000, "rent")[2]).toBeGreaterThan(
      homeKindShares(5_000, "own")[2],
    );
  });

  // A town with too few owners or renters to count a mix by (a handful of
  // homes rounds to whole houses) is passed over by name, and the next draw
  // is taken.
  it(`the opened town's homes follow its own household count (seed ${seed})`, () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(
        draw ? `${seed}:${draw}` : seed,
        "core2-housing-kinds",
      );
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { size, homes } = openedHomes(place);
      process.stdout.write(
        `home kinds: ${where}: ${Math.round(size)} households; owners ${JSON.stringify(tally(homes.own))}, renters ${JSON.stringify(tally(homes.rent))}\n`,
      );
      const counted = (["own", "rent"] as const).filter(
        (tenure) => homes[tenure].length >= ENOUGH,
      );
      if (!counted.length) {
        passedOver.push(
          `${where}: ${homes.own.length} owners, ${homes.rent.length} renters`,
        );
        continue;
      }
      for (const tenure of counted) {
        const rows = homes[tenure];
        const [, row, apartment, mobile] = homeKindShares(size, tenure);
        const count = tally(rows);
        const near = (kind: string, share: number) =>
          expect(
            Math.abs((count[kind] ?? 0) - share * rows.length),
            `${tenure} ${kind} in ${where}`,
          ).toBeLessThanOrEqual(1 + rows.length * 0.02);
        near("rowhouse", row);
        near("apartment", apartment);
        near("mobile-home", mobile);
      }
      return;
    }
    throw new Error(
      `no town with ${ENOUGH} owners or renters in ${DRAWS} draws: ${passedOver.join("; ")}`,
    );
  }, 600_000);
});

function tally(kinds: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const kind of kinds) out[kind] = (out[kind] ?? 0) + 1;
  return out;
}

/** The opened town's size in homes and each owned or rented home's kind. */
function openedHomes(place: ReturnType<typeof drawPlace>) {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const town = corePlaceByKey(place.key)!.context.jurisdiction.id;
  const counted =
    residentCounts(core).find((row) => row.placeId === town)?.households ?? 0;
  const full = [...core.households.values()].filter(
    (row) => row.placeId === town && row.memberIds.length && !row.quarters,
  ).length;
  const ids = [
    ...[...core.households.values()]
      .filter((row) => row.placeId === town && !row.quarters)
      .map((row) => row.id),
    ...[...(residentsRuntime(core)?.store.liveHouseholds() ?? [])]
      .filter((row) => row.placeId === town)
      .map((row) => row.id),
  ];
  const homes = { own: [] as string[], rent: [] as string[] };
  for (const id of new Set(ids)) {
    const tenure = dwellingTenure(api, id)?.tenure;
    const kind = dwellingKind(api, id);
    if (tenure && kind) homes[tenure].push(kind);
  }
  return { size: full + counted, homes };
}
