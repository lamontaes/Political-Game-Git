/**
 * A new game's drawn place where no player can be picked (every adult lives in
 * group quarters) is passed over before the player is chosen, and the draw is
 * taken again without it: the same state's next place by the same ranking, no
 * new draw. Dev mode's "How this world opened" names the place passed over and
 * why. A place asked for by key still throws (src/bench/world.ts `passOver`).
 * Which places hold nobody outside group quarters is this world's own (its
 * town century, owner, Dec 7), so the draw is searched for one, never pinned.
 */
import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { expect, it, vi } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { handleDev } from "../../../src/bench/dev-api";
import type { OpeningView } from "../../../src/bench/dev-views/opening";
import { selectBenchPlace } from "../../../src/bench/place-selection.mjs";
import { realLocalities } from "../../../src/core2/places";
import {
  placeGroupQuarters,
  placeReferencePopulation,
} from "../../../src/core2/gov-rules/place-population";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";

/** Whether this world holds every one of the place's people in group quarters. */
function whollyInQuarters(
  place: { readonly key: string; readonly sourceGeoid?: string | null },
  seed: string,
): boolean {
  if (!place.sourceGeoid) return false;
  const people = placeReferencePopulation(place.sourceGeoid, seed)?.value;
  const quarters = placeGroupQuarters(place.sourceGeoid, seed)?.total ?? 0;
  return people !== undefined && people > 0 && quarters >= people;
}

const newGameSeed =
  process.env.NEW_GAME_PASSOVER_SEED ?? randomBytes(8).toString("hex");
/** Draws tried before the test says no draw landed on such a place (about one draw in 1,500 does, at about 8 ms a draw). */
const NEW_GAME_DRAWS = 12_000;

it(`a new game whose draw lands on a place with no household adult passes it over, opens in the same state, and dev mode says why (seed ${newGameSeed})`, async () => {
  setBookkeeping(false);
  // The draw is searched for one that lands on a place this world holds
  // wholly in group quarters, before any world is built.
  const states = corePlaceStateIdentities();
  const localities = realLocalities();
  const byKey = new Map(localities.map((row) => [row.key, row]));
  let SEED: string | undefined;
  let landed: (typeof localities)[number] | undefined;
  for (let draw = 0; draw < NEW_GAME_DRAWS && !SEED; draw += 1) {
    const seed = `${newGameSeed}:${draw}`;
    const { key } = selectBenchPlace(seed, states, localities);
    const place = byKey.get(key)!;
    if (whollyInQuarters(place, seed)) {
      SEED = seed;
      landed = place;
    }
  }
  expect(
    SEED,
    `no draw of ${NEW_GAME_DRAWS} landed on a place wholly in group quarters (seed ${newGameSeed})`,
  ).toBeDefined();
  const PASSED = landed!.key;
  const where = `${landed!.displayName} (${PASSED}), draw ${SEED}`;
  const world = buildBenchWorld(SEED!, gameStartDate(), { twoLevel: true });
  expect(world.place.key, where).not.toBe(PASSED);
  expect(world.place.stateJurisdictionKey, where).toBe(
    landed!.stateJurisdictionKey,
  );
  expect(world.playerId, where).toBeTruthy();
  const passed = JSON.parse(
    world.core.placeMetadata.openingPassedOver ?? "[]",
  ) as { key: string; reason: string }[];
  expect(
    passed.map((p) => p.key),
    where,
  ).toEqual([PASSED]);
  expect(passed[0]!.reason, where).toMatch(/adults live in group quarters/);

  let answer: { status: number; value: unknown } | undefined;
  await handleDev(
    { method: "GET" } as unknown as IncomingMessage,
    new URL("http://bench/api/dev/opening?subject=town"),
    (status, value) => (answer = { status, value }),
    () => ({
      core: world.core,
      director: world.director,
      placeId: world.placeId,
    }),
  );
  expect(answer?.status, where).toBe(200);
  const row = (answer!.value as OpeningView).rows.find((r) =>
    r.label.startsWith("Passed over first: "),
  );
  expect(row?.label, where).toBe(`Passed over first: ${landed!.displayName}`);
  expect(String(row?.value), where).toMatch(
    /all \d+ adults live in group quarters/,
  );
  process.stdout.write(
    `new game: draw ${SEED} passed over ${where}; opened at ${world.place.displayName} (${world.place.key})\n`,
  );

  // Asked for by key, the place still refuses a player.
  expect(() =>
    buildBenchWorld(SEED!, gameStartDate(), {
      twoLevel: true,
      placeKey: PASSED,
    }),
  ).toThrow(NoPlayerHereError);
}, 300_000);

// The golden-path runner draws one place per spec from every locality and
// hands its key to the command (tests/golden-path/place.ts). That key is a
// draw, not an ask, so a build at it passes a place with no player over too.
// The red this fixes: M1-11 threw at Spink Colony, South Dakota (4660180),
// drawn for a pull request that did not touch it.
const drawSeed =
  process.env.NEW_GAME_PASSOVER_SEED ?? randomBytes(8).toString("hex");

it(`a build at the golden-path runner's drawn key passes over a place with no player and opens in the same state's next place (seed ${drawSeed})`, () => {
  setBookkeeping(false);
  // The case is rare: places this world holds wholly in group quarters.
  // Start at a drawn one and take the first where a build by key refuses a
  // player; name each one passed by.
  const candidates = realLocalities()
    .filter((row) => whollyInQuarters(row, drawSeed))
    .sort((a, b) => a.key.localeCompare(b.key));
  expect(candidates.length, "places wholly in group quarters").toBeGreaterThan(
    0,
  );
  const start =
    parseInt(
      createHash("sha256").update(drawSeed).digest("hex").slice(0, 8),
      16,
    ) % candidates.length;
  const hasPlayer: string[] = [];
  let place: (typeof candidates)[number] | undefined;
  let refusal = "";
  for (let step = 0; step < 6 && !place; step++) {
    const row = candidates[(start + step) % candidates.length]!;
    try {
      buildBenchWorld(drawSeed, gameStartDate(), {
        twoLevel: true,
        placeKey: row.key,
      });
      hasPlayer.push(`${row.displayName} (${row.key})`);
    } catch (error) {
      // Asked for by key outside the runner, the place still refuses.
      if (!(error instanceof NoPlayerHereError)) throw error;
      place = row;
      refusal = error.message;
    }
  }
  expect(
    place,
    `no place without a player in six draws, seed ${drawSeed}; a player lives at: ${hasPlayer.join("; ")}`,
  ).toBeDefined();
  const where = `${place!.displayName} (${place!.key}), seed ${drawSeed}`;
  vi.stubEnv("GOLDEN_PATH_PLACE_KEY", place!.key);
  try {
    const world = buildBenchWorld(drawSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place!.key,
    });
    expect(world.place.key, where).not.toBe(place!.key);
    expect(world.place.stateJurisdictionKey, where).toBe(
      place!.stateJurisdictionKey,
    );
    expect(world.playerId, where).toBeTruthy();
    const passed = JSON.parse(
      world.core.placeMetadata.openingPassedOver ?? "[]",
    ) as { key: string; reason: string }[];
    expect(passed[0], where).toEqual({ key: place!.key, reason: refusal });
    process.stdout.write(
      `runner's drawn key: passed over ${where} (${refusal}); opened at ${world.place.displayName} (${world.place.key}); also passed over: ${
        passed
          .slice(1)
          .map((row) => row.key)
          .join(", ") || "none"
      }; drawn first with a player: ${hasPlayer.join("; ") || "none"}\n`,
    );
  } finally {
    vi.unstubAllEnvs();
  }
}, 300_000);
