// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { countedNewborn } from "../../../src/core2/births-counted";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { historyOf } from "../../../src/core2/past-history";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import {
  ADULT,
  birthDateIn,
  familiesOf,
  judged,
  type Family,
} from "../../support/parents-near";

// Births as the game is played have parents who were both adults that day or near in age
// (tests/support/parents-near.ts), and nobody sets up home with a partner before 18. A counted
// mother's child is her partner's, never her brother's or another relative's she lives with.
const PARTNER = "family:partner";
const seed = process.env.PARENTS_NEAR_SEED ?? randomBytes(8).toString("hex");

it(`keeps to it through a year of play, seed ${seed}`, () => {
  setBookkeeping(false);
  // A small town can go a year without a birth to a couple: another is drawn.
  for (let draw = 1; draw <= 4; draw += 1)
    if (yearIn(drawPlace(`${seed}:year:${draw}`, "parents-near"))) return;
  throw new Error(`Seed ${seed}: no births to a couple in four towns.`);
}, 1_800_000);

it(`takes a counted mother's partner as her child's other parent, never a brother or sister at home, seed ${seed}`, () => {
  setBookkeeping(false);
  const lines: string[] = [];
  const wrong: string[] = [];
  let couples = 0;
  let sharing = 0;
  // Towns are drawn until there have been couples and women who live with a relative near their age.
  for (let draw = 1; draw <= 6 && !(couples > 0 && sharing > 0); draw += 1) {
    const place = drawPlace(`${seed}:other-parent:${draw}`, "parents-near");
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const kin = familyKinds(place);
    let here = 0;
    for (const record of residentsRuntime(core)!.households.values())
      for (const woman of record.people) {
        const age = ageOnDate(woman.birthDate, core.date);
        if (woman.looks?.gender !== "female" || age < 15 || age >= 50) continue;
        const near = record.people.filter(
          (row) => Math.abs(ageOnDate(row.birthDate, core.date) - age) < 15,
        );
        const isKin = (id: string, partner: boolean) => {
          const kind = kin.get(`${woman.id}|${id}`);
          return kind !== undefined && (kind === PARTNER) === partner;
        };
        const partner = record.people.find((row) => isKin(row.id, true));
        const relatives = near.filter((row) => isKin(row.id, false));
        if (!partner && !relatives.length) continue;
        if (partner) couples += 1;
        else here += 1;
        const others = countedNewborn(
          coreAPI(core),
          record,
          woman,
          core.date,
        ).familyIds.filter((id) => id !== woman.id);
        if (others.join() !== (partner?.id ?? ""))
          wrong.push(
            `${place.name}: ${woman.id}, ${age}, partner ${partner?.id ?? "none"}: child of ${others.map((id) => `${id} (${kin.get(`${woman.id}|${id}`)})`).join() || "no one else"}`,
          );
      }
    sharing += here;
    lines.push(
      `${place.name} (${place.key}), world seed ${place.seed}: ${here} women with no partner live with a relative near their age`,
    );
  }
  process.stdout.write(
    `WHOSE CHILD, seed ${seed}: ${wrong.length} wrong; ${couples} couples\n  ${lines.join("\n  ")}\n`,
  );
  expect(couples, `seed ${seed}: couples`).toBeGreaterThan(0);
  expect(sharing, `seed ${seed}: women with kin`).toBeGreaterThan(0);
  expect(wrong.slice(0, 10), `seed ${seed}: ${wrong.length}`).toEqual([]);
}, 600_000);

it(`gives a counted couple one partner link when they are met, seed ${seed}`, () => {
  setBookkeeping(false);
  const place = drawPlace(`${seed}:met`, "parents-near");
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const where = `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`;
  const linksOf = (id: string) =>
    [...core.familyLinks.values()].filter(
      (row) => row.kind === "partner" && row.personIds.includes(id),
    );
  const homes = [...residentsRuntime(core)!.households.values()].map(
    ({ people, partners }) => ({ people: [...people], partners }),
  );
  const couple = homes.find((home) => home.partners.length);
  const kin = homes.find(
    (home) => home.people.length > 1 && !home.partners.length,
  );
  expect(couple && kin, where).toBeDefined();
  const [a, b] = couple!.partners[0]!;
  fillInPerson(core, a);
  expect(
    linksOf(a).map((row) => [...row.personIds].sort()),
    where,
  ).toEqual([[a, b].sort()]);
  fillInPerson(core, kin!.people[0]!.id);
  for (const { id } of kin!.people) expect(linksOf(id), where).toEqual([]);
}, 600_000);

/** How everyone in this town as it opens is related, by the two ids: the counts keep who is family, not how. */
function familyKinds(place: ReturnType<typeof drawPlace>) {
  const { people } = buildPopulation({
    seed: place.seed,
    placeKey: place.key,
    startedAt: gameStartDate(),
    playerAge: ADULT,
  });
  return new Map(
    people.flatMap((person) =>
      (person.pastFacts ?? []).flatMap((fact) =>
        fact.kind.startsWith("family:")
          ? [[`${person.id}|${fact.facts?.otherPersonId}`, fact.kind] as const]
          : [],
      ),
    ),
  );
}

/** A year in this town, judged; whether a couple had a child in it. */
function yearIn(place: ReturnType<typeof drawPlace>): boolean {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const where = `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`;
  const kin = familyKinds(place);
  const recorded = birthDateIn(core);
  // A counted parent can move away or die after the birth: everyone's birthday
  // is read before the year and again each week.
  const known = new Map<string, string>();
  const readEveryone = () => {
    const { store } = residentsRuntime(core)!;
    store.ids.forEach((id, member) => known.set(id, store.born[member]!));
  };
  readEveryone();
  const birthDateOf = (id: string) => recorded(id) ?? known.get(id);
  const births = new Map<string, Family>();
  const end = addDays(makeIsoDate(core.date), 365);
  while (core.date < end) {
    const week = addDays(makeIsoDate(core.date), 7);
    advanceCore(core, week < end ? week : end);
    readEveryone();
    for (const row of coreAPI(core)
      .moduleState("core2-renewal-v1")
      .table("births")
      .rows()) {
      const child = String(row.childId);
      if (!row.otherParentId || births.has(child)) continue;
      births.set(child, {
        child,
        born: String(row.date),
        parents: [row.motherId, row.otherParentId].map((parent) => {
          const id = String(parent);
          const birthDate = birthDateOf(id);
          if (!birthDate) throw new Error(`${where}: ${id} has no record`);
          return { id, birthDate };
        }),
      });
    }
  }
  const inPlay = judged([...births.values()]);
  const byKin = [...births.values()].filter(
    ({ parents: [mother, other] }) =>
      ![PARTNER, undefined].includes(kin.get(`${mother!.id}|${other!.id}`)),
  );
  const all = judged(familiesOf(core.people.values(), birthDateOf));
  const unions = new Map(
    [...core.people.keys()]
      .flatMap((person) =>
        historyOf(
          core,
          { person },
          { kinds: ["family.partnered", "family.married"], from: "played" },
        ),
      )
      .map((row) => [row.id, row]),
  );
  process.stdout.write(
    `PARENTS NEAR IN AGE, after a year in ${where}: ${inPlay.wrongCouples.size} of ${inPlay.couples} couples with a birth in the year (${inPlay.teens} with one under ${ADULT}), ${all.wrongCouples.size} of ${all.couples} on record; ${unions.size} couples set up home in the year; ${byKin.length} of ${births.size} births to relatives by blood\n`,
  );
  expect(byKin, where).toEqual([]);
  expect(inPlay.wrong, where).toEqual([]);
  expect(all.wrong, where).toEqual([]);
  expect(
    [...unions.values()].filter((row) =>
      row.personIds.some((id) => ageOnDate(birthDateOf(id)!, row.date) < ADULT),
    ),
    where,
  ).toEqual([]);
  return births.size > 0;
}
