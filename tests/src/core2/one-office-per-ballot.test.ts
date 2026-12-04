import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import oneOffice from "../../../src/core2/data/elections/one-office-per-ballot.json" with { type: "json" };
import { oneOfficeRule } from "../../../src/core2/elections-reads";
import {
  allContests,
  checkEligibility,
  fileCandidacy,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { placeStateKey } from "../../../src/core2/place-map";
import { coreAPI } from "../../../src/core2/state";
import { ageOnDate } from "../../../src/core2/kernel/dates";
import { table } from "../../../src/core2/elections-reads";
import { advanceToRaceFiling } from "../../support/gov-test-clock";

// One office on a ballot where the place's law says so (E6, Dec 3): a person
// standing in one race is refused a second on the same election day where the
// place's law bars it, with the law's section as the source, and takes both
// where the law allows it. The test draws places by what their law row says
// (never by name), files for one race as a resident of the town, and reads
// what the clerk's check says of the second. It names every place it passed
// over and fails by name when no drawn place gave the case.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 24;

const kindOf = (c: ContestRow) =>
  c.officeId.slice(c.officeId.lastIndexOf(":") + 1);

/**
 * Two races of one election day, of different offices, filing open for both on
 * one day: the pair whose later window opens first, so the world waits least
 * (a federal race is passed over for a state or local one where there is one).
 */
function pairOf(contests: readonly ContestRow[]) {
  const pairs: (readonly [ContestRow, ContestRow])[] = [];
  for (const a of contests)
    for (const b of contests)
      if (
        a.id < b.id &&
        a.electionDate === b.electionDate &&
        a.officeId !== b.officeId &&
        a.filingOpens &&
        b.filingOpens &&
        a.filingOpens <= b.filingDeadline &&
        b.filingOpens <= a.filingDeadline &&
        !a.special &&
        !b.special
      )
        pairs.push([a, b]);
  const opens = ([a, b]: readonly [ContestRow, ContestRow]) =>
    (a.filingOpens! > b.filingOpens! ? a.filingOpens! : b.filingOpens!) +
    (a.level === "federal" || b.level === "federal" ? "~" : "");
  return pairs.sort((x, y) => opens(x).localeCompare(opens(y)))[0] ?? null;
}

function drawCase(want: "barred" | "allowed") {
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(
      seed,
      `one-office-per-ballot:${want}:${attempt}`,
      (key) => {
        const stateKey = placeStateKey(key);
        if (!stateKey) return false;
        const row = oneOfficeRule(stateKey);
        // The plain bar: every pair of offices on a day, no level or pair excepted.
        return want === "allowed"
          ? row.rule === "allowed"
          : row.rule === "barred" &&
              !row.allowedTogether?.length &&
              !row.coversLevels;
      },
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const pair = pairOf(allContests(api));
    if (!pair) {
      passedOver.push(`${where} (no two races of one day filing together)`);
      continue;
    }
    const [first, second] = pair;
    // Someone who meets every other rule of both races.
    advanceToRaceFiling(core, first);
    advanceToRaceFiling(core, second);
    const home = table(api, "town").get("town") as unknown as {
      townPlaceId: string;
    };
    const person = [...api.state.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.placeId === home.townPlaceId &&
          ageOnDate(p.birthDate, core.date) >= 35,
      )
      .slice(0, 60)
      .find(
        (p) =>
          checkEligibility(api, p.id, first.id).every((c) => c.met) &&
          checkEligibility(api, p.id, second.id).every((c) => c.met),
      );
    if (!person) {
      passedOver.push(`${where} (no one meets both races' own rules)`);
      continue;
    }
    return { where, api, core, first, second, personId: person.id, passedOver };
  }
  throw new Error(
    `no drawn place with a law row "${want}" gave two races to file for (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}

it(`every place has a law row with its section, or the estimate with its reason (seed ${seed})`, () => {
  const data = oneOffice as unknown as {
    states: Record<string, { rule: string; citation: string; tag: string }>;
    fallback: { rule: string; tag: string; estimatedFrom?: string };
  };
  // 50 states and D.C. each carry their own section; the territories read the estimate.
  const own = Object.keys(data.states);
  expect(own.length).toBeGreaterThanOrEqual(51);
  for (const [usps, row] of Object.entries(data.states)) {
    expect(row.citation, usps).toMatch(/\S/);
    expect(["barred", "allowed", "barred-if-incompatible"], usps).toContain(
      row.rule,
    );
    expect(["SOURCED", "ESTIMATED"], usps).toContain(row.tag);
  }
  expect(data.fallback.tag).toBe("ESTIMATED");
  expect(data.fallback.estimatedFrom).toMatch(/\S/);
});

it(`where the law bars it, a second race on the same day is refused with the law's section (seed ${seed})`, () => {
  setBookkeeping(false);
  const { where, api, first, second, personId, passedOver } =
    drawCase("barred");
  const row = oneOfficeRule(
    placeStateKey(api.state.placeMetadata.placeKey ?? "")!,
  );
  const result = fileCandidacy(api, {
    personId,
    contestId: first.id,
    platform: [],
  });
  expect(["petitioning", "on-ballot"], where).toContain(result.status);
  const refused = checkEligibility(api, personId, second.id).find(
    (c) => c.rule === "one-office-per-ballot",
  );
  expect(
    refused?.met,
    `${where}: ${kindOf(second)} after ${kindOf(first)}`,
  ).toBe(false);
  expect(refused?.source, where).toBe(row.citation);
  // The clerk refuses the filing itself, and nothing is written.
  const again = fileCandidacy(api, {
    personId,
    contestId: second.id,
    platform: [],
  });
  expect(again.status, where).toBe("refused");
  process.stdout.write(
    `one-office-per-ballot (barred): ${where}; ${kindOf(first)} then ${kindOf(second)}; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
  );
}, 900_000);

it(`where the law allows it, both filings are taken (seed ${seed})`, () => {
  setBookkeeping(false);
  const { where, api, first, second, personId, passedOver } =
    drawCase("allowed");
  fileCandidacy(api, { personId, contestId: first.id, platform: [] });
  expect(
    checkEligibility(api, personId, second.id).some(
      (c) => c.rule === "one-office-per-ballot",
    ),
    where,
  ).toBe(false);
  const both = fileCandidacy(api, {
    personId,
    contestId: second.id,
    platform: [],
  });
  expect(["petitioning", "on-ballot"], where).toContain(both.status);
  process.stdout.write(
    `one-office-per-ballot (allowed): ${where}; ${kindOf(first)} and ${kindOf(second)}; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
  );
}, 900_000);
