/**
 * An arrest before the start (gap sheet, Nov 12, 2026, row 4): every adult
 * opened in a played world drawn from all 56 was arrested or not by their
 * own offending (age, household hardship and reliability) against their own
 * seeded line; a conviction follows from the record. The published shares
 * (Brame et al. 2012, arrest by 23; Shannon et al. 2017, felony conviction
 * and prison) are checks here, never values the game reads. Each record is before the start, in order, on the person's
 * life and told by the card's law lines. The town's counts are printed
 * beside the shares for the same people.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { knownCard } from "../../../src/bench/card";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { openWholePast } from "../../../src/core2/modules/people";
import { lifeOf } from "../../../src/core2/person-life";
import {
  PAST_ARRESTED,
  PAST_CONVICTED,
  PAST_IMPRISONED,
  PAST_RELEASED,
  pastArrestOf,
} from "../../../src/core2/past-justice";
import {
  PAST_WORK_OUT,
  PAST_WORK_SPELL,
  prisonTermOf,
  serviceOf,
} from "../../../src/core2/past-work";
import { preStartHistory } from "../../../src/core2/pre-start";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.LIFE_SEED ?? randomBytes(8).toString("hex");
/** The published shares a town's adults are checked against (not read by the game). */
const PUBLISHED = {
  /** Brame et al. (2012), NLSY97: arrested by 23, lower bound. */
  arrestedBy23: 0.302,
  /** Shannon et al. (2017): adults with a felony conviction, and ever in prison. */
  convicted: 0.08,
  imprisoned: 0.03,
};
/** How far a town's arrests by 23 may sit from the published share: the study's own bounds run 30.2 to 41.4 percent, and the trait spread and household hardship move a town. */
const ARREST_BAND = 0.12;
/** Places drawn until one holds an arrest; a town too small for one is named and passed over (skill drawn-place-tests). */
const TRIES = 5;

it(`a past can hold an arrest, a conviction and a prison term (seed ${seed})`, () => {
  const passed: string[] = [];
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const drawn = attempt ? `${seed}-${attempt}` : seed;
    const place = drawPlace(drawn, "past-justice");
    const where = `${place.name} (${place.key}), seed ${drawn}`;
    const arrested = checkTown(place, where);
    if (arrested) {
      if (passed.length)
        process.stdout.write(
          `past arrests: passed over ${passed.join(", ")} (too few adults, or none arrested).\n`,
        );
      return;
    }
    passed.push(where);
  }
  throw new Error(`No drawn place held an arrest: ${passed.join(", ")}`);
}, 1_800_000);

/** Every check in one drawn town; the number arrested (0 for a town too small to say). */
function checkTown(place: ReturnType<typeof drawPlace>, where: string): number {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const town = core.people.get(core.playerId as PersonId)!.placeId;
  const adults = [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === town &&
        ageOnDate(makeIsoDate(p.birthDate), makeIsoDate(core.startedAt)) >= 24,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  if (adults.length < 10) return 0;
  for (const person of adults) openWholePast(core, person.id);
  const count = { arrested: 0, by23: 0, convicted: 0, imprisoned: 0 };
  let toldOnCard = 0;
  for (const person of adults) {
    const of = (kind: string) =>
      preStartHistory(core, { kind, personId: person.id })[0];
    const rows = [
      PAST_ARRESTED,
      PAST_CONVICTED,
      PAST_IMPRISONED,
      PAST_RELEASED,
    ].map(of);
    const found = pastArrestOf(core, person, core.startedAt);
    // The people engine wrote what the rule gives, and no other.
    expect(Boolean(rows[0]), `${person.id} arrested, ${where}`).toBe(
      Boolean(found),
    );
    if (!rows[0]) continue;
    count.arrested += 1;
    if (
      ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(found!.arrested)) <
      23
    )
      count.by23 += 1;
    if (rows[1]) count.convicted += 1;
    // A prison term is the work pass's, and no work or search runs inside it.
    expect(Boolean(rows[2]), `${person.id} in prison, ${where}`).toBe(
      Boolean(prisonTermOf(core, person)),
    );
    if (rows[2]) {
      count.imprisoned += 1;
      const term = prisonTermOf(core, person)!;
      // Never in prison while in the service.
      const served = serviceOf(core, person);
      expect(
        !served || term.to <= served.enlisted || term.from >= served.discharged,
        `${person.id} in prison ${term.from} to ${term.to} while serving, ${where}`,
      ).toBe(true);
      for (const kind of [PAST_WORK_SPELL, PAST_WORK_OUT])
        for (const row of preStartHistory(core, {
          kind,
          personId: person.id,
        })) {
          const from = String(row.facts.startedAt ?? row.date);
          const to = String(row.facts.endedAt ?? core.startedAt);
          // Before or after the term, to the year (a day before the world's
          // window is told on the birthday in its year).
          expect(
            to.slice(0, 4) <= term.from.slice(0, 4) ||
              from.slice(0, 4) >= term.to.slice(0, 4),
            `${row.id} (${from} to ${to}) against prison ${term.from} to ${term.to}, ${where}`,
          ).toBe(true);
        }
    }
    const dates = rows.flatMap((row) => (row ? [row.date] : []));
    expect(dates, `${person.id} in order`).toEqual([...dates].sort());
    expect(
      dates.every((date) => date < core.startedAt),
      person.id,
    ).toBe(true);
    const life = lifeOf(core, person.id);
    for (const row of rows)
      if (row)
        expect(
          life.some((event) => event.id === row.id && event.life === "law"),
          `${row.id} is told in their life`,
        ).toBe(true);
    // The card tells the arrest when its history holds a line that tells the arrest's own record
    // (its words are the bank's to change, never this check's). A stretch of life is one telling
    // that keeps every record it joins in `records`, so a record counts when any line's records hold it.
    if (
      knownCard(core, core.playerId!, person.id).history.some((line) =>
        line.records.includes(rows[0]!.id),
      )
    )
      toldOnCard += 1;
  }
  const n = adults.length;
  const expected = {
    by23: n * PUBLISHED.arrestedBy23,
    convicted: n * PUBLISHED.convicted,
    imprisoned: n * PUBLISHED.imprisoned,
  };
  process.stdout.write(
    `past arrests in ${where}: of ${n} adults 24 and over, ${count.arrested} ever arrested, ${count.by23} by 23 (the published share gives ${expected.by23.toFixed(1)}), ${count.convicted} convicted (${expected.convicted.toFixed(1)}), ${count.imprisoned} in prison before the start (${expected.imprisoned.toFixed(1)} by the share of adults ever in prison); ${toldOnCard} cards tell it.\n`,
  );
  const p = PUBLISHED.arrestedBy23;
  expect(
    Math.abs(count.by23 / n - p),
    `arrests by 23 against the published share, ${where}`,
  ).toBeLessThanOrEqual(ARREST_BAND + 3 * Math.sqrt((p * (1 - p)) / n));
  // The card tells every arrest with the law lines already in the bank.
  expect(toldOnCard, `cards that tell the arrest, ${where}`).toBe(
    count.arrested,
  );
  return count.arrested;
}
