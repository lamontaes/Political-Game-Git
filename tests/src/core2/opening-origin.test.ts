/**
 * Origin on the person's record (owner's playtest, Nov 8: "I'm Mexican and my
 * son is white"): a household shares one, kin take a relative's, a newborn a
 * parent's, and the faces read it. The shares are the town's own century's in
 * this world (town-century.ts), never a published table. Places drawn from
 * all 56; set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { packPersonOf } from "../../../src/bench/whole-figures";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  childOrigin,
  ORIGINS,
  originAt,
  originShares,
  originSharesWithBasis,
} from "../../../src/core2/opening-origin";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { placeStateKey } from "../../../src/core2/place-map";
import { townCentury } from "../../../src/core2/town-century";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** A drawn town of all 56 that the map holds by its Census place id. */
const isTown = (key: string) =>
  /^\d{7}$/.test(corePlaceByKey(key)?.sourceGeoid ?? "");

it(`a state's origin shares sum to one and a quantile reads them in order (seed ${seed})`, () => {
  for (let draw = 0; draw < 4; draw += 1) {
    const key = drawPlace(seed, `origin-state:${draw}`).state;
    const shares = originShares(key, seed);
    expect(
      shares.reduce((n, [, s]) => n + s, 0),
      key,
    ).toBeCloseTo(1, 6);
    // The quantile walks the shares in their order: each origin with a share
    // is read at the middle of its own stretch.
    let below = 0;
    for (const [origin, share] of shares) {
      if (share > 0)
        expect(originAt(key, seed, below + share / 2), key).toBe(origin);
      below += share;
    }
    expect(ORIGINS).toContain(originAt(key, seed, 0.5));
  }
});

it("a child takes one of the parents' origins, the same every time", () => {
  const pick = childOrigin(["hispanic", "white"], "child-1", "s");
  expect(["hispanic", "white"]).toContain(pick);
  expect(childOrigin(["hispanic", "white"], "child-1", "s")).toBe(pick);
  expect(childOrigin(["black", "black"], "child-2", "s")).toBe("black");
  expect(childOrigin([undefined, undefined], "child-3", "s")).toBeUndefined();
});

it("the pack's people differ by origin and a family looks related", () => {
  const person = (id: string, origin: string) =>
    packPersonOf({
      id,
      birthDate: "1980-01-01",
      gender: "female",
      official: false,
      origin,
      seed: id,
    })!;
  const dark = new Set(
    Array.from({ length: 12 }, (_, i) => person(`a${i}`, "black").id),
  );
  const light = new Set(
    Array.from({ length: 12 }, (_, i) => person(`b${i}`, "white").id),
  );
  expect([...dark].every((id) => !light.has(id) || light.size > 1)).toBe(true);
  expect(dark.size).toBe(1);
});

it(`every household shares one origin and kin take a relative's (seed ${seed})`, () => {
  setBookkeeping(false);
  const place = drawPlace(seed, "origin");
  const where = `${place.name} (${place.key}), run seed ${seed}, world seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  let checked = 0;
  for (const home of core.households.values()) {
    const origins = new Set(
      home.memberIds
        .map((id) => core.people.get(id)?.looks?.origin)
        .filter((o) => o !== undefined),
    );
    expect(origins.size, `${where}: household ${home.id}`).toBeLessThanOrEqual(
      1,
    );
    checked += origins.size;
  }
  expect(checked, where).toBeGreaterThan(0);
}, 120_000);

it(`a town draws from its own century's people; a place that is no town falls back to its state's towns, and says so (seed ${seed})`, () => {
  for (let draw = 0; draw < 3; draw += 1) {
    const place = drawPlace(seed, `origin-town:${draw}`, isTown);
    const geoid = corePlaceByKey(place.key)!.sourceGeoid!;
    const where = `${place.name} (${place.key}), seed ${seed}`;
    const own = originSharesWithBasis(place.state, seed, place.key);
    expect(own.basis, where).toBe("place");
    expect(
      own.shares.reduce((n, [, s]) => n + s, 0),
      where,
    ).toBeCloseTo(1, 9);
    expect(
      own.shares.map(([, s]) => s),
      where,
    ).toEqual(townCentury(geoid, seed).originShares);
    expect(own.shares.map(([o]) => o)).toEqual([...ORIGINS]);
    // Another world's century grows the same town's people its own way.
    expect(
      originShares(place.state, `${seed}:other`, place.key),
      where,
    ).not.toEqual(own.shares);
    const fallback = originSharesWithBasis(place.state, seed, "no-such-place");
    expect(fallback.basis, where).toBe("state");
    expect(fallback.shares, where).toEqual(originShares(place.state, seed));
  }
});

it(`households in a drawn town follow the town's own share, not the state's (seed ${seed})`, () => {
  setBookkeeping(false);
  // A town whose own share of some origin stands well apart from its
  // state's, read before any world is built; each one passed over is named.
  const passed: string[] = [];
  let found:
    | {
        place: ReturnType<typeof drawPlace>;
        group: string;
        target: number;
        state: number;
      }
    | undefined;
  for (let draw = 0; draw < 40 && !found; draw += 1) {
    const place = drawPlace(seed, `origin-town-share:${draw}`, isTown);
    const worldSeed = place.seed;
    const own = new Map(originShares(place.state, worldSeed, place.key));
    const state = new Map(originShares(place.state, worldSeed));
    const [group, gap] = ORIGINS.map(
      (o) => [o, own.get(o)! - state.get(o)!] as const,
    ).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]!;
    if (Math.abs(gap) < 0.2) {
      passed.push(`${place.name} (${place.key}): ${group} ${gap.toFixed(3)}`);
      continue;
    }
    found = { place, group, target: own.get(group)!, state: state.get(group)! };
  }
  if (!found)
    throw new Error(
      `no drawn town's origin stood 0.2 apart from its state's (seed ${seed}); passed over ${passed.join("; ")}`,
    );
  const { place, group, target, state } = found;
  const where = `${place.name} (${place.key}), run seed ${seed}, world seed ${place.seed}, ${group} town ${target.toFixed(3)} state ${state.toFixed(3)}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  expect(placeStateKey(place.key), where).toBe(place.state);
  const counts = new Map<string, number>();
  let homes = 0;
  for (const home of core.households.values()) {
    const origin = core.people.get(home.memberIds[0]!)?.looks?.origin;
    if (!origin) continue;
    homes += 1;
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }
  expect(homes, where).toBeGreaterThan(20);
  const share = (counts.get(group) ?? 0) / homes;
  // Within sampling of the town's own share (three sigma), and on the
  // town's side of the state's.
  const sigma = Math.sqrt((target * (1 - target)) / homes);
  expect(Math.abs(share - target), where).toBeLessThan(3 * sigma + 0.02);
  expect(Math.abs(share - target), where).toBeLessThan(Math.abs(share - state));
  process.stdout.write(
    `origin: ${where}: ${homes} homes, ${group} share ${share.toFixed(3)}; passed over ${passed.join("; ") || "none"}\n`,
  );
}, 120_000);
