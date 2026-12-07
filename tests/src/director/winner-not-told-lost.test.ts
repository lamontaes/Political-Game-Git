import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  allContests,
  atLargeGroup,
  checkEligibility,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { gatherSignatures } from "../../support/campaign-petition-kit";
import { advanceToRaceFiling } from "../../support/gov-test-clock";

// A race for several seats tells each person the night they had (E10, Dec 4).
// Election night writes one result per seat, each naming its own winner, and
// the count's public record reaches every adult in the winner's home and in
// town. The loss scenes (`race-lost`, `family-loss`) used to read "the winner
// is someone else" as "you lost", so a person who won one seat was told, on
// the other seat's result, that someone else won. They now read the result's
// own list of those the count left out. The test draws places by waiting for
// a council that fills more than one seat, files residents who share a home
// with another adult (one more than the seats, so someone misses the cut),
// plays the election, and reads every scene the director staged on the
// results. It names every place it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 8;
const LOSS_SCENES = new Set(["race-lost", "family-loss"]);

type Result = {
  readonly id: string;
  readonly personIds: readonly string[];
  readonly facts?: Readonly<Record<string, string>>;
};

function drawRace() {
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `winner-not-told-lost:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const race = allContests(api)
      .filter(
        (c: ContestRow) =>
          !c.special && c.filingOpens && atLargeGroup(api, c).length > 1,
      )
      .sort((a, b) => a.filingOpens!.localeCompare(b.filingOpens!))[0];
    if (!race) {
      passedOver.push(`${where} (no race for several seats)`);
      continue;
    }
    const seats = [...atLargeGroup(api, race)];
    advanceToRaceFiling(core, race);
    const town = core.people.get(core.playerId!)?.placeId;
    const hasAdultHousemate = (id: PersonId) => {
      const home = core.people.get(id)?.householdId;
      return (core.households.get(home ?? "")?.memberIds ?? []).some(
        (other) =>
          other !== id &&
          core.people.get(other)?.alive &&
          ageOnDate(core.people.get(other)!.birthDate, core.date) >= 18,
      );
    };
    const residents = [...core.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.placeId === town &&
          hasAdultHousemate(p.id) &&
          !checkEligibility(api, p.id, seats[0]!.id, null).some((c) => !c.met),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    if (residents.length <= seats.length) {
      passedOver.push(`${where} (too few residents with a housemate to file)`);
      continue;
    }
    const filers: PersonId[] = [];
    const filingIds: string[] = [];
    for (const person of residents) {
      if (filers.length > seats.length) break;
      const result = fileCandidacy(api, {
        personId: person.id,
        contestId: seats[filers.length % seats.length]!.id,
        platform: [],
      });
      if (["petitioning", "on-ballot"].includes(result.status ?? "")) {
        filers.push(person.id);
        filingIds.push(result.filing.id);
      }
    }
    if (filers.length <= seats.length) {
      passedOver.push(`${where} (the clerk took ${filers.length} filings)`);
      continue;
    }
    // The director watches everyone who stands in the race, whoever filed them,
    // and everyone at home with them.
    const standing = new Set<string>(filers);
    for (const seat of seats)
      for (const row of api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("filings")
        .query("byContest", [seat.id]) as unknown as { personId: string }[])
        standing.add(row.personId);
    for (const id of standing)
      for (const member of core.households.get(
        core.people.get(id as PersonId)!.householdId,
      )?.memberIds ?? [])
        director.watch(core, member);
    gatherSignatures(core, ...filingIds);
    advanceCore(core, addDays(makeIsoDate(seats[0]!.electionDate), 2));
    return { where, core, director, seats, filers, passedOver };
  }
  throw new Error(
    `no drawn place gave a race for several seats to file for (seed ${seed}); passed over ${passedOver.join("; ")}`,
  );
}

it(`only those the count left out are told they lost, in a race for several seats (seed ${seed})`, () => {
  setBookkeeping(false);
  const { where, core, director, seats, filers, passedOver } = drawRace();
  const results = seats.map(
    (c) =>
      core.durableLog.get(`election-result:${c.id}` as never) as unknown as
        Result | undefined,
  );
  expect(
    results.every((r) => !!r),
    `${where}: every seat decided`,
  ).toBe(true);
  const out = new Set(
    JSON.parse(String(results[0]!.facts!.outIds)) as string[],
  );
  const winners = new Set(results.map((r) => String(r!.facts?.winnerId)));
  expect(out.size, `${where}: someone missed the cut`).toBeGreaterThan(0);
  expect(winners.size, `${where}: every seat has its own winner`).toBe(
    seats.length,
  );
  let lossScenes = 0;
  let winnersAtHome = 0;
  for (const [personId, book] of director.ledger.people) {
    for (const entry of book.schedule) {
      const typeKey = entry.bindings[0]?.typeKey ?? "";
      const moment = book.momentsById.get(entry.momentId);
      if (!LOSS_SCENES.has(typeKey) || !moment) continue;
      if (!/^election-result:/.test(moment.causeId)) continue;
      lossScenes += 1;
      // A loss scene is for someone the count left out, never for a winner of
      // any seat or the winner's family.
      expect(
        out.has(personId),
        `${where}: ${personId} was told "${typeKey}" on ${moment.causeId}, but the count did not leave them out (winners: ${[...winners].join(", ")})`,
      ).toBe(true);
    }
    if (winners.has(personId)) winnersAtHome += 1;
  }
  // The case has teeth: a winner was watched, and the loser still plays the loss.
  expect(winnersAtHome, `${where}: a winner is watched`).toBeGreaterThan(0);
  expect(
    lossScenes,
    `${where}: the ones the count left out play their loss`,
  ).toBeGreaterThan(0);
  process.stdout.write(
    `winner-not-told-lost: ${where}; ${seats.length} seats, ${filers.length} filed, ${out.size} out, ${lossScenes} loss scenes; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
  );
}, 900_000);
