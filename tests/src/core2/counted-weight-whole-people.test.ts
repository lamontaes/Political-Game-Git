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
import {
  bookCountedIllness,
  illInPlace,
} from "../../../src/core2/counted-illness";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { electorateSample } from "../../../src/core2/modules/voting";
import { lawChain } from "../../../src/core2/modules/laws";
import {
  countedPartDeath,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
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

/** Months played for the deaths owed and paid. */
const MONTHS = 3;

it("the town pays for everyone who dies with a record that goes whole, month after month", () => {
  // Each cohort owes the deaths its members' chances add up to and pays when
  // someone falls ill. A record stands here for two and a half households. Two
  // people of one home are ill, each in one of the homes it stands for: the
  // first death leaves one and a half, too few to spare the second's, so the
  // whole record dies and half a person more than was paid for goes with it.
  // What the town owes afterwards has to have fallen by that half.
  const passedOver: string[] = [];
  for (let n = 0; n < 400; n += 1) {
    const { place, where } = draw("owed", n);
    const people = placePopulation(place.key, place.seed) ?? 0;
    if (people < 2_000 || people > 4_000) {
      passedOver.push(`${place.name}: ${people} people`);
      continue;
    }
    const { core, store } = open(place, 2.5);
    const api = coreAPI(core);
    const placeId = lawChain(api).townPlaceId;
    const table = (name: string) =>
      api.moduleState("core2-renewal-v1").table(name);
    const months = () =>
      (
        table("counts").rows() as unknown as {
          readonly placeId: string;
          readonly date: string;
          readonly fellIll: readonly string[];
          readonly deathCauses: Readonly<Record<string, number>>;
          readonly expected: { readonly deaths: number };
        }[]
      )
        .filter((row) => row.placeId === placeId)
        .sort((a, b) => a.date.localeCompare(b.date));
    const sum = (values: Iterable<number>) =>
      [...values].reduce((m, k) => m + k, 0);
    const owes = () =>
      sum(
        Object.values(
          (
            table("countedCarry").get(placeId) as unknown as {
              readonly deaths: Readonly<Record<string, number>>;
            }
          ).deaths,
        ),
      );
    const homeOf = (id: string) => {
      const m = store.memberOf.get(id as never);
      return m === undefined
        ? undefined
        : store.households[store.household[m]!];
    };
    const playMonth = () => {
      const seen = months().length;
      for (let day = 0; day < 40 && months().length === seen; day += 1)
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      expect(months().length, `${where}: a month's deaths`).toBe(seen + 1);
      return months().at(-1)!;
    };
    playMonth();
    /** What was paid for each person now ill: the people their illness is in. */
    const paid = () =>
      new Map(
        illInPlace(api, placeId as never).map((row) => [
          row.id as string,
          { row, people: row.share ?? store.weightOf(homeOf(row.id)!) },
        ]),
      );
    let wentWhole = 0;
    for (let month = 0; month < MONTHS; month += 1) {
      const ill = paid();
      const pair = [...store.liveHouseholds()]
        .filter(
          (h) =>
            h.placeId === placeId &&
            !h.quarters &&
            Math.abs(store.weightOf(h) - 2.5) < 0.25 &&
            store.memberIdsOf(h).length > 2 &&
            store.memberIdsOf(h).every((id) => !ill.has(id)),
        )
        .map((h) => store.memberIdsOf(h).slice(0, 2))[0];
      if (!pair) throw new Error(`${where}: no home of three with nobody ill`);
      for (const id of pair)
        bookCountedIllness(api, {
          id,
          placeId,
          onsetDate: core.date,
          dueDate: addDays(makeIsoDate(core.date), 1),
          countsId: "test",
          share: 1,
        } as never);
      const before = { owes: owes(), paid: paid() };
      const row = playMonth();
      const now = paid();
      const fell = sum(row.fellIll.map((id) => now.get(id)?.people ?? NaN));
      const due = sum(
        [...before.paid]
          .filter(
            ([id, { row: was }]) =>
              now.get(id)?.row.onsetDate !== was.onsetDate &&
              !core.people.has(id as never),
          )
          .map(([, { people }]) => people),
      );
      const died = sum(Object.values(row.deathCauses));
      wentWhole += died - due;
      // To a twentieth of a person: a home that leaves town the same day hands
      // its people on, which moves the others' counts by thousandths.
      expect(
        owes(),
        `${where}, month ${month + 1}: owed after ${died} died, ${due} of them paid for when they fell ill`,
      ).toBeCloseTo(before.owes + row.expected.deaths - fell - (died - due), 1);
    }
    expect(
      wentWhole,
      `${where}: people who died with a record beyond those paid for`,
    ).toBeGreaterThan(0);
    process.stdout.write(
      `deaths owed and paid: ${where}; ${wentWhole.toFixed(2)} people beyond those paid for over ${MONTHS} months\n`,
    );
    return;
  }
  throw new Error(
    `no drawn town of a few thousand people: ${passedOver.join("; ")}`,
  );
}, 300_000);

it("meeting every resident of a town's group homes leaves the rest counted in the same building", () => {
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
    const living = (quarters: string) =>
      [...store.liveHouseholds()]
        .filter((h) => h.placeId === placeId && h.quarters === quarters)
        .reduce((n, h) => n + store.weightedCount(h), 0);
    // Who stands for the rest of the district, and for how many, is as it was
    // before anyone was met: a drawn resident is nobody more. Asking at
    // another cost of voting first makes the reading a fresh one.
    const api = coreAPI(core);
    const standing = () => {
      electorateSample(api, core.date, 1);
      return new Map(
        electorateSample(api, core.date, 0).map((v) => [v.id, v.weight]),
      );
    };
    const sample = standing();
    const opened = store.householdOf.size;
    let deaths = 0;
    const bereaved = new Set<string>();
    // Down to the last of each kind, whose neighbors of its kind are all met.
    for (const h of residents) {
      // One of two roommates dies in part of a building's last record: the
      // other stays there too.
      const alone = !residents.some(
        (x) => x !== h && !x.gone && x.quarters === h.quarters,
      );
      if (alone && store.countedCount(h) === 2) {
        const all = store.weightedPeople(placeId);
        const there = living(h.quarters!);
        const drawnBefore = store.households.length;
        for (const id of store.memberIdsOf(h)) bereaved.add(id);
        countedPartDeath(core, store.memberIdsOf(h)[0]!, 1);
        // The roommate left behind has a record of their own from now on.
        const left = store.households.slice(drawnBefore);
        expect(
          left.map((x) => x.members.length),
          `${where}: left behind`,
        ).toEqual([1]);
        for (const id of store.memberIdsOf(left[0]!)) bereaved.add(id);
        expect(
          all - store.weightedPeople(placeId),
          `${where}: dead`,
        ).toBeCloseTo(1, 6);
        expect(
          there - living(h.quarters!),
          `${where}: dead inside`,
        ).toBeCloseTo(1, 6);
        deaths += 1;
      }
      const before = store.weightedPeople(placeId);
      const inside = living(h.quarters!);
      const members = store.memberIdsOf(h);
      const group = h.group;
      const last = store.householdOf.size;
      fillInPerson(core, members[0]!);
      expect(
        before - store.weightedPeople(placeId),
        `${where}: people off the counts when ${h.id} (${h.quarters}) was met`,
      ).toBeCloseTo(members.length, 6);
      expect(
        inside - living(h.quarters!),
        `${where}: people gone from the building when ${h.id} (${h.quarters}) was met`,
      ).toBeCloseTo(members.length, 6);
      // Whoever was drawn for the rest shares the money they already had.
      for (const drawn of store.households.slice(last))
        expect(drawn.group, `${where}: ${drawn.id}'s money`).toBe(group);
    }
    const drawn = store.householdOf.size - opened;
    const now = standing();
    for (const id of bereaved) {
      now.delete(id);
      sample.delete(id);
    }
    expect(new Set(now.keys()), `${where}: who stands in`).toEqual(
      new Set(sample.keys()),
    );
    for (const [id, weight] of now)
      expect(weight, `${where}: ${id} stands for`).toBeCloseTo(
        sample.get(id)!,
        6,
      );
    expect(drawn, `${where}: buildings left with no record`).toBe(
      new Set(residents.map((h) => h.quarters)).size,
    );
    process.stdout.write(
      `buildings: ${where}; met all ${residents.length} rooms of ${drawn} buildings, with a death in the last room of ${deaths}\n`,
    );
    return;
  }
  throw new Error(`no drawn town had group homes: ${passedOver.join("; ")}`);
}, 300_000);
