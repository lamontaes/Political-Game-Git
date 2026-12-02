/**
 * A district that elects several members and holds a party primary is one race at both stages (CTO,
 * Dec 2, the New Jersey pairs): the district's seats share one primary field, each party nominates as
 * many as the district has seats (never fewer names than seats are put out), the primary is held and
 * recorded once for the district, and the general election counts the nominees as one race with the
 * top finishers seated. The 56 places are tried in an order the seed picks, each by a drawn locality,
 * until one holds such a district; every one passed over is named. Set GOLDEN_PATH_SEED to reproduce.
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
import { ballot } from "../../../src/core2/elections-reads";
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
      .update(`${seed}:primary-pairs`)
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
      !!c.primaryDate &&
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
              o.primaryDate === c.primaryDate &&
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
      tried.push(`${where}: no primaried multi-member district of two seats`);
      continue;
    }
    // The primary: one field for the district, each party nominating as many as there are seats.
    const partyNames = () => {
      const byParty = new Map<string, number>();
      for (const c of race)
        for (const f of ballot(api, c.id))
          if (f.party) byParty.set(f.party, (byParty.get(f.party) ?? 0) + 1);
      return byParty;
    };
    const primaryDay = makeIsoDate(race[0]!.primaryDate!);
    advanceCore(core, addDays(primaryDay, -1));
    const before = partyNames();
    advanceCore(core, addDays(primaryDay, 1));
    const after = partyNames();
    const contested = [...before].filter(([, n]) => n > race.length);
    for (const [party, n] of after)
      expect(
        n,
        `${where}: ${party} has ${n} names after the primary, ${race.length} seats`,
      ).toBeLessThanOrEqual(race.length);
    for (const [party] of contested)
      expect(after.get(party), `${where}: ${party}`).toBe(race.length);
    // Held and recorded once for the district, as its first seat's contest.
    const recorded = race.filter((c) =>
      core.eventIds.has(`primary-result:${c.id}`),
    );
    expect(
      recorded.map((c) => c.id),
      where,
    ).toEqual([race[0]!.id]);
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
      `PRIMARY PAIRS ${where}: ${race.length} seats on ${race[0]!.electionDate} (${race.map((c) => c.id).join(", ")}); ${field.length} candidates, ${votes} votes from ${counted[0]!.electorate} voters; primary: ${[...before].map(([p, n]) => `${p} ${n} to ${after.get(p) ?? 0}`).join(", ") || "no party names"}${contested.length ? "" : " (no party had more names than seats)"}; seated ${counted.map((r) => `${r.contestId.split(":").slice(-2, -1)[0]}: ${r.winnerId} (${totals[r.winnerId ?? ""] ?? 0})`).join("; ")}${tried.length ? `; passed over: ${tried.join("; ")}` : ""}\n`,
    );
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 3_600_000);
