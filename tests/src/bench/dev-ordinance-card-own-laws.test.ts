/**
 * Dev mode's bill card for a local ordinance lists only that ordinance's own
 * laws (pool item dev-mode-ordinance-card-lists-other-states-laws). Bill
 * numbers repeat across governments: a town's "2025-1" and another state's
 * act "2025-1" are different bills, and a law row that keeps only the number,
 * as another state's legislature's rows do, belongs to a bill only when it is
 * the law of the bill's own government. Before the fix the card of a town
 * ordinance listed every other state's law row that shared its number.
 *
 * The place is drawn from all 56 on a seed nobody chose (DEV_ORDINANCE_SEED
 * pins the first draw). A place whose bodies enact no ordinance, or where
 * no other government enacted a law under the ordinance's number within a
 * year, holds no case; the test draws again and names each place passed over.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { BenchPlayer } from "../../../src/bench/player";
import { DevMode } from "../../../src/bench/dev-mode";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { allLawRows } from "../../../src/core2/modules/laws-reads";
import { billJurisdiction } from "../../../src/core2/modules/legislature";
import { billById } from "../../../src/core2/modules/bodies-reads";
import type { LawRowInput } from "../../../src/core2/laws-in-force";
import type { BillRow } from "../../../src/core2/modules/legislature";
import { POLICY_QUESTIONS } from "../../../src/core2/modules/laws";

const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

// About half the places drawn hold no case (two of the first three in CI on
// Dec 11), so four draws ran out one time in sixteen with nothing wrong.
const DRAWS = 10;
const STEP_DAYS = 30;
const MAX_DAYS = 365;

interface Case {
  where: string;
  dev: DevMode;
  billId: string;
  number: string;
  jurisdiction: string;
  others: LawRowInput[];
}

/** One drawn world, a town or county ordinance passed on its first day, and the days run until another government enacts a law under the same number. */
function draw(seed: string): Case | string {
  const world = buildBenchWorld(seed, gameStartDate(), { twoLevel: true });
  const { core } = world;
  const api = coreAPI(core);
  const where = `${world.place.displayName} (${world.place.key}, seed ${seed})`;
  const dev = new DevMode(
    core,
    world.director,
    new BenchPlayer(core, world.director),
    world.placeId,
  );
  // The first law the body may make: a local body has no power over many
  // series (a state may hold the wage floor), so it takes the first in dev
  // mode's own list that its body takes. A budget line's change makes no law
  // row, so those are left to the budget card.
  const series = dev
    .laws()
    .series.map((row) => row.series)
    .filter((name) => !name.startsWith("budget-line:"));
  const local = dev
    .lawmakingBodies()
    .filter(
      (b) =>
        b.members.length > 2 && (b.level === "city" || b.level === "county"),
    );
  let bill: BillRow | null = null;
  for (const body of local) {
    for (const name of series) {
      let introduced: BillRow;
      try {
        introduced = dev.introduce({
          bodyOfficeId: body.id,
          sponsorId: body.members[0]!.key,
          series: name,
          value: POLICY_QUESTIONS[name] ? 1 : 5,
        }).bill;
      } catch {
        continue;
      }
      if (introduced.status === "blocked") continue;
      dev.decideAt(introduced.id, body.members.length, { sign: true });
      if (billById(api, introduced.id)?.status === "enacted") {
        bill = introduced;
        break;
      }
    }
    if (bill) break;
  }
  if (!bill) return `${where}: no town or county body enacted an ordinance`;
  const ordinance = bill;
  const jurisdiction = billJurisdiction(api, ordinance);
  const others = () =>
    (allLawRows(api) as unknown as LawRowInput[]).filter(
      (law) =>
        law.terms?.enactedByBill === undefined &&
        law.terms?.enactedBy === ordinance.number &&
        law.jurisdiction !== jurisdiction &&
        law.effectiveDate >= ordinance.introduced,
    );
  // An ordinance takes effect some days after it is enacted, so the days run at
  // least once before its own law row is looked for.
  let days = 0;
  do {
    dev.advance(addDays(makeIsoDate(core.date), STEP_DAYS));
    days += STEP_DAYS;
  } while (days < MAX_DAYS && !others().length);
  if (!others().length)
    return `${where}: no other government enacted a law numbered ${ordinance.number} in ${MAX_DAYS} days`;
  return {
    where,
    dev,
    billId: ordinance.id,
    number: ordinance.number,
    jurisdiction,
    others: others(),
  };
}

it("a town ordinance's bill card lists its own laws, not other governments' laws that share its number", () => {
  const first = process.env.DEV_ORDINANCE_SEED;
  const passed: string[] = [];
  let found: Case | null = null;
  for (let i = 0; i < DRAWS && !found; i += 1) {
    const seed = i === 0 && first ? first : randomBytes(8).toString("hex");
    const result = draw(seed);
    if (typeof result === "string") passed.push(result);
    else found = result;
  }
  process.stdout.write(`passed over: ${passed.join("; ") || "none"}\n`);
  expect(
    found,
    `no case in ${DRAWS} draws: ${passed.join("; ")}`,
  ).not.toBeNull();
  const { where, dev, billId, number, jurisdiction, others } = found!;
  const outcome = dev.billOutcome(billId);
  const listed = outcome.laws.map((law) => law.id);
  process.stdout.write(
    `${JSON.stringify({
      where,
      bill: billId,
      number,
      jurisdiction,
      listed,
      othersSharingTheNumber: others.map(
        (law) => `${law.jurisdiction}:${law.id}`,
      ),
    })}\n`,
  );
  // The ordinance made its own law, and the card lists it.
  expect(outcome.ending.how, where).toBe("law");
  expect(listed.length, `${where}: the ordinance's own law`).toBeGreaterThan(0);
  // Every row on the card is the law of the ordinance's own government.
  for (const law of outcome.laws)
    expect(law.jurisdiction, `${where}: ${law.id}`).toBe(jurisdiction);
  // None of the other governments' rows under the same number is listed.
  for (const other of others)
    expect(listed, `${where}: ${other.jurisdiction}`).not.toContain(other.id);
}, 1_800_000);
