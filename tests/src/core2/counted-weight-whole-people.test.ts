/**
 * A counted record stands for whole people, and none of them goes missing.
 *
 * A record's deaths come one or two households at a time. Taking one from a
 * record that stood for little more than one left it standing for a fraction
 * of a person, who then became a whole one when the player met them. And the
 * people a met resident had stood for joined the other residents of the same
 * kind of building, so the resident of a town's only group home took them off
 * the counts for good.
 */
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { lawChain } from "../../../src/core2/modules/laws";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { coreAPI, fillInPerson } from "../../../src/core2/state";

/** The month's deaths are kept only with bookkeeping on (births-counted.ts). */
let was: boolean;
beforeAll(() => {
  was = setBookkeeping(true);
});
afterAll(() => {
  setBookkeeping(was);
});

const run = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

function draw(name: string, n: number) {
  const place = drawPlace(
    createHash("sha256").update(`${run}:${name}:${n}`).digest("hex"),
    "counted-weight-whole-people",
  );
  return {
    place,
    where: `${place.name} (${place.key}), run seed ${run}, draw ${n}`,
  };
}

function open(place: ReturnType<typeof drawPlace>, countScale?: number) {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
    ...(countScale ? { countScale } : {}),
  });
  return { core, store: residentsRuntime(core)!.store };
}

/** Two months' deaths: illnesses already running at the opening, and new ones. */
const DAYS = 65;

it("no death leaves a counted record standing for less than one household", () => {
  // Each record stands for a household and a half, so a single death in one
  // of them is the case. A town of a few thousand has some every month.
  const passedOver: string[] = [];
  for (let n = 0; n < 400; n += 1) {
    const { place, where } = draw("deaths", n);
    const people = placePopulation(place.key, place.seed) ?? 0;
    if (people < 2_000 || people > 4_000) {
      passedOver.push(`${place.name}: ${people} people`);
      continue;
    }
    const { core, store } = open(place, 1.5);
    advanceCore(core, addDays(makeIsoDate(core.date), DAYS));
    const died = (
      coreAPI(core)
        .moduleState("core2-renewal-v1")
        .table("counts")
        .rows() as unknown as {
        readonly deathCauses?: Readonly<Record<string, number>>;
      }[]
    ).reduce(
      (sum, row) =>
        sum + Object.values(row.deathCauses ?? {}).reduce((m, k) => m + k, 0),
      0,
    );
    expect(died, `${where}: people who died`).toBeGreaterThan(0);
    const under = [...store.liveHouseholds()].filter(
      (h) => store.countedCount(h) > 0 && store.weightOf(h) < 1,
    );
    expect(
      under.map((h) => `${h.id} stands for ${store.weightOf(h)}`),
      where,
    ).toEqual([]);
    return;
  }
  throw new Error(
    `no drawn town of a few thousand people: ${passedOver.join("; ")}`,
  );
}, 300_000);

it("meeting every resident of a town's group homes takes nobody else off its counts", () => {
  const passedOver: string[] = [];
  for (let n = 0; n < 6; n += 1) {
    const { place, where } = draw("homes", n);
    const { core, store } = open(place, 3);
    const placeId = lawChain(coreAPI(core)).townPlaceId;
    const residents = [...store.liveHouseholds()].filter(
      (h) => h.placeId === placeId && h.quarters && store.countedCount(h) > 0,
    );
    if (!residents.length) {
      passedOver.push(`${where}: no group homes`);
      continue;
    }
    // Down to the last of each kind, whose neighbors of its kind are all met.
    for (const h of residents) {
      const before = store.weightedPeople(placeId);
      const members = store.memberIdsOf(h);
      fillInPerson(core, members[0]!);
      expect(
        before - store.weightedPeople(placeId),
        `${where}: people off the counts when ${h.id} (${h.quarters}) was met`,
      ).toBeCloseTo(members.length, 6);
    }
    return;
  }
  throw new Error(`no drawn town had group homes: ${passedOver.join("; ")}`);
}, 300_000);
