/**
 * A multi-member district is one race (CTO answer A, Dec 2): in a played world, a body's seats that
 * share one district and one election day are counted together, block voting with the top finishers
 * seated. Every seat's contest counts the same field with the same totals, each voter votes for up
 * to as many as there are seats, the top finishers are seated (each in one seat), and no one wins
 * two seats. The 56 places are tried in an order the seed picks, each by a drawn locality, until one
 * holds such a district; every one passed over is named. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { placeLocalities, placeStateKeys } from "../../../src/core2/places";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  VOTING_MODULE_ID,
  type ResultRow,
} from "../../../src/core2/modules/voting";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 56;

it(`a district's several seats up on one day are one race, the top finishers seated (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    // Every jurisdiction once, in the order the seed picks, each by a drawn locality.
    const keys = [...placeStateKeys()].sort((a, b) => a.localeCompare(b));
    const hash = createHash("sha256")
      .update(`${seed}:multi-member-district`)
      .digest("hex");
    const stateKey =
      keys[(parseInt(hash.slice(0, 8), 16) + draw) % keys.length]!;
    const localities = [...placeLocalities(stateKey)].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    const locality =
      localities[parseInt(hash.slice(8, 16), 16) % localities.length]!;
    const place = {
      seed: createHash("sha256").update(`${hash}:${stateKey}`).digest("hex"),
      key: locality.key,
      name: locality.displayName,
    };
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const contests = () =>
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[];
    // The first local at-large race of two seats or more on the calendar,
    // grouped here from the records (the same office and day, seats without a
    // district, no special or primary), apart from the engine's own grouping.
    const seatRows = api.moduleState(OFFICES_MODULE_ID).table("seats");
    const districtOf = (c: ContestRow) =>
      (seatRows.get(c.seatId) as { district?: string | null } | undefined)
        ?.district ?? null;
    // A district's own seats (one label shared by two seats or more) up on
    // one day, not an at-large body (the earlier test) and not a district of
    // one seat. A place with none is passed over by name.
    const atLarge = (c: ContestRow) =>
      !["city", "township", "county"].includes(c.level) &&
      !c.special &&
      !c.primaryDate &&
      districtOf(c) !== null;
    const race = contests()
      .filter(atLarge)
      .sort((a, b) => a.electionDate.localeCompare(b.electionDate))
      .map((c) =>
        contests()
          .filter(
            (o) =>
              atLarge(o) &&
              o.officeId === c.officeId &&
              o.electionDate === c.electionDate &&
              districtOf(o) === districtOf(c),
          )
          .sort((a, b) =>
            a.seatId.localeCompare(b.seatId, "en", { numeric: true }),
          ),
      )
      .find((group) => group.length > 1);
    if (race)
      expect(atLargeGroup(api, race[0]!).length, where).toBe(race.length);
    if (!race) {
      tried.push(`${where}: no multi-member district of two seats`);
      continue;
    }
    advanceCore(core, addDays(makeIsoDate(race[0]!.electionDate), 2));
    const results = api.moduleState(VOTING_MODULE_ID).table("results");
    const rows = race.map(
      (c) => results.get(`result:${c.id}`) as unknown as ResultRow | undefined,
    );
    if (rows.some((r) => !r)) {
      tried.push(`${where}: ${race[0]!.id} and its seats not all decided`);
      continue;
    }
    const counted = rows as ResultRow[];
    const totals = counted[0]!.totals;
    const field = Object.keys(totals);
    // One race: every seat counted the same field to the same totals.
    for (const row of counted) {
      expect(Object.keys(row.totals).sort(), where).toEqual([...field].sort());
      for (const id of field)
        expect(row.totals[id], `${where}: ${row.id} ${id}`).toBe(totals[id]);
    }
    // Each voter votes for up to as many as there are seats: with more
    // candidates than seats, the votes outnumber the voters.
    const votes = field.reduce((n, id) => n + totals[id]!, 0);
    if (field.length > race.length)
      expect(votes, where).toBeGreaterThan(counted[0]!.electorate);
    // The top finishers are seated, one seat each.
    const winners = counted.map((r) => r.winnerId).filter(Boolean) as string[];
    expect(new Set(winners).size, where).toBe(winners.length);
    const ranked = [...field].sort((a, b) => totals[b]! - totals[a]!);
    for (const id of winners)
      expect(
        ranked.indexOf(id),
        `${where}: ${id} seated from place ${ranked.indexOf(id) + 1}`,
      ).toBeLessThan(race.length);
    process.stdout.write(
      `MULTI-MEMBER DISTRICT ${where}: ${race.length} seats on ${race[0]!.electionDate} (${race.map((c) => c.id).join(", ")}); ${field.length} candidates, ${votes} votes from ${counted[0]!.electorate} voters; seated ${counted.map((r) => `${r.contestId.split(":").slice(-2, -1)[0]}: ${r.winnerId} (${totals[r.winnerId ?? ""] ?? 0})`).join("; ")}${tried.length ? `; passed over: ${tried.join("; ")}` : ""}\n`,
    );
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 3_600_000);
