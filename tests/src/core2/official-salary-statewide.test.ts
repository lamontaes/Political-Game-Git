/**
 * Every statewide post is paid (gov-unpaid-posts-officials-no-income): each
 * opens at its hours of the world's own average pay, and a post with no salary
 * row of its own (a board of education) is paid like the treasurer. Checked in
 * all 56 places, then in a played world in a place and seed nobody chose,
 * where every seated official has a pay row.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import {
  OFFICIALS_MODULE_ID,
  type OfficialRow,
} from "../../../src/core2/modules/officials";
import {
  OFFICIAL_PAY_MODULE_ID,
  officialSalary,
  openingOfficialSalary,
} from "../../../src/core2/modules/official-pay";
import { placeStateKey } from "../../../src/core2/place-map";
import { keepsWhy } from "../../../src/core2/why-kept";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";

const statewide = (stateKey: string, officeKind: string): OfficialRow =>
  ({
    id: `probe:${stateKey}:${officeKind}`,
    seatId: `seat:${stateKey}:${officeKind}`,
    body: `${stateKey}:${officeKind}`,
    bodyKind: "executive",
    officeKind,
    stateKey,
  }) as unknown as OfficialRow;

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`prices every statewide post in all 56 places, seed ${seed}`, () => {
  const world = { seed, startedAt: gameStartDate() };
  const missing: string[] = [];
  for (const state of corePlaceStateIdentities())
    for (const officeKind of [
      "attorney-general",
      "secretary-of-state",
      "treasurer",
      "board-of-education",
    ]) {
      const salary = openingOfficialSalary(
        statewide(state.jurisdictionKey, officeKind),
        world,
      );
      if (!salary || salary.annualMinor <= 0)
        missing.push(`${state.jurisdictionKey} ${officeKind}`);
      else {
        expect(salary.citation.length).toBeGreaterThan(0);
        expect(
          salary.spreadPct,
          `${state.jurisdictionKey} ${officeKind}`,
        ).toBeGreaterThan(0);
      }
    }
  expect(missing, "posts with no salary").toEqual([]);
  // A post with no row of its own is paid like the treasurer of its place.
  const state = corePlaceStateIdentities()[0]!.jurisdictionKey;
  const treasurer = openingOfficialSalary(
    statewide(state, "treasurer"),
    world,
  )!;
  const board = openingOfficialSalary(
    statewide(state, "board-of-education"),
    world,
  )!;
  expect(board.annualMinor).toBe(treasurer.annualMinor);
  expect(board.citation).toContain("paid like the treasurer");
});

it(`pays an office from its own world's pay, seed ${seed}`, () => {
  // Two worlds that ran different centuries pay the same office in the ratio
  // of their own opening pay: no published salary is read.
  const startedAt = gameStartDate();
  const other = `${seed}-other`;
  const president = {
    id: "probe:president",
    officeKind: "president",
    bodyKind: "executive",
    stateKey: "US",
  } as unknown as OfficialRow;
  const here = openingOfficialSalary(president, { seed, startedAt })!;
  const there = openingOfficialSalary(president, { seed: other, startedAt })!;
  const payRatio =
    worldOpeningScale(seed, startedAt).hourlyEarnings /
    worldOpeningScale(other, startedAt).hourlyEarnings;
  expect(here.annualMinor / there.annualMinor).toBeCloseTo(payRatio, 3);
  expect(here.citation).toContain("hours of this world's average pay");
});

const place = drawPlace(seed, "statewide-pay");

it(`every seated official is priced and has a pay row in ${place.name} (${place.key}), seed ${seed}`, () => {
  const where = `${place.name} (${place.key}), seed ${seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
  const pay = api.moduleState(OFFICIAL_PAY_MODULE_ID).table("pay");
  const seated = (
    api
      .moduleState(OFFICIALS_MODULE_ID)
      .table("officials")
      .rows() as unknown as OfficialRow[]
  ).filter((row) => row.ended === null && core.people.get(row.id)?.alive);
  expect(seated.length, where).toBeGreaterThan(0);
  // Federal officials and the player's own state are paid from the start;
  // another state's officials stay counted (no pay row) until the player
  // knows them or they are in focus (SG-GOV-outside-officials-counted).
  const own = placeStateKey(core.placeMetadata?.placeKey ?? "");
  const federal = (row: OfficialRow) =>
    row.stateKey === "US" ||
    [
      "president",
      "vice-president",
      "us-senate",
      "us-house",
      "cabinet-secretary",
    ].some((k) => row.officeKind === k || row.bodyKind === k);
  const paidFromStart = seated.filter(
    (row) => federal(row) || row.stateKey === own || keepsWhy(core, row.id),
  );
  expect(paidFromStart.length, where).toBeGreaterThan(0);
  const unpaid = paidFromStart
    .filter((row) => officialSalary(row, api) === null || !pay.get(row.id))
    .map((row) => `${row.id} (${row.officeKind})`);
  expect(
    unpaid,
    `${where}: seated officials who should be paid with no salary or no pay row`,
  ).toEqual([]);
  // Another state's officials nobody has opened keep no official row: their
  // serving terms name no person (other places keep only their results;
  // CTO, Nov 18), so they are counted, and no pay row is kept for them.
  const offices = api.moduleState(OFFICES_MODULE_ID).table("offices");
  const stateOf = (officeId: string) => {
    const jurisdiction = (
      offices.get(officeId) as unknown as { jurisdiction?: string } | undefined
    )?.jurisdiction;
    // A state's own offices sit on its key (US-AL); a town's or county's on its place.
    if (!jurisdiction) return null;
    if (/^US(-[A-Z]{2})?$/.test(jurisdiction)) return jurisdiction;
    return placeStateKey(jurisdiction);
  };
  const counted = (
    api.moduleState(OFFICES_MODULE_ID).table("terms").rows() as unknown as {
      id: string;
      officeId: string;
      status: string;
      personId?: string;
    }[]
  ).filter((term) => {
    if (term.status !== "serving" || term.personId) return false;
    const state = stateOf(term.officeId);
    return state !== null && state !== own && state !== "US";
  });
  expect(counted.length, `${where}: other states' officials`).toBeGreaterThan(
    0,
  );
  expect(
    counted
      .filter((term) => pay.get(`official:${term.id}`))
      .map((term) => term.id),
    `${where}: counted officials with a pay row`,
  ).toEqual([]);
  // One built before anyone knows them is counted all the same: no pay row.
  expect(
    seated
      .filter((row) => !paidFromStart.includes(row) && pay.get(row.id))
      .map((row) => row.id),
    `${where}: counted officials with a pay row`,
  ).toEqual([]);
}, 300_000);
