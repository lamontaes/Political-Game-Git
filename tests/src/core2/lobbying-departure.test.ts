/** Term fixtures test the reader; they are not natural-election proof. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { lobbyingBarredUntil } from "../../../src/core2/law-reach/group-a-voting";
import { LOBBYING_BAN } from "../../../src/core2/law-reach/voting-keys";
import { enactLaw, lawChain, yesLevels } from "../../../src/core2/modules/laws";
import {
  OFFICES_MODULE_ID,
  townSeats,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

/**
 * What one full bench world costs to build (43 seconds at the hosted run's
 * first eligible draw, Johnson City): the term reader reads the offices, laws
 * and people tables a bench world fills, and a draw that has no resident
 * officeholder is passed over before the next is built, so the case is
 * allowed a few worlds, not the default 30 seconds. The ban is the world's
 * own: its state passes one with a period in years (a controlled enactment
 * through the laws engine), and any other ban in force is repealed, so the
 * period the reader uses is the one this law names.
 */
const FULL_BENCH_WORLD_MS = 60_000;

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(
  `continuous service is not a departure; a real gap uses the law's period (${replay})`,
  () => {
    setBookkeeping(false);
    const passed: string[] = [];
    for (let draw = 0; draw < 30; draw++) {
      const place = drawPlace(`${replay}:${draw}`, "lobbying-departure");
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core;
      const api = coreAPI(core);
      const resident = townSeats(api).find(
        ({ holder }) =>
          holder?.personId &&
          core.people.get(holder.personId)?.placeId === world.placeId,
      );
      if (!resident?.holder?.personId) {
        passed.push(`${place.name}: no resident officeholder`);
        continue;
      }
      const original = resident.holder;
      const personId = original.personId!;
      expect(core.people.get(personId)?.placeId).toBe(world.placeId);
      // The state passes a ban with a period of its own; any other level's
      // ban in force is repealed, so this law alone decides the period.
      const period = {
        questionKey: LOBBYING_BAN,
        key: "period",
        value: 2,
        unit: "years",
      };
      for (const level of lawChain(api).levels) {
        const state = level.level === "state";
        const standing = yesLevels(api, LOBBYING_BAN).some(
          (l) => l.jurisdiction === level.jurisdiction,
        );
        if (!state && !standing) continue;
        enactLaw(api, {
          jurisdiction: level.jurisdiction,
          level: level.level,
          series: LOBBYING_BAN,
          value: state ? 1 : 0,
          effectiveDate: core.date,
          measureId: "test:lobbying-departure",
          citation: "Controlled law case in a generated opening.",
          ...(state ? { terms: { lawTerms: [period] } } : {}),
        });
      }
      const law = yesLevels(api, LOBBYING_BAN).find(
        (l) => l.jurisdiction === place.state,
      );
      expect(
        yesLevels(api, LOBBYING_BAN),
        `${place.name}: one ban`,
      ).toHaveLength(1);
      expect(law, `${place.name}: standing law`).toBeDefined();
      expect(law!.row.terms?.lawTerms).toBeDefined();
      expect(law!.row.terms!.lawTerms).toContainEqual(period);
      const table = api.moduleState(OFFICES_MODULE_ID).table("terms");
      const oldEnd = addDays(makeIsoDate(core.date), -2);
      const old: TermRow = {
        ...original,
        id: "fixture:old",
        startDate: addDays(oldEnd, -365),
        endDate: oldEnd,
        status: "ended",
        endedBy: "term ended",
      };
      const next: TermRow = {
        ...original,
        id: "fixture:next",
        startDate: oldEnd,
        endDate: null,
        status: "serving",
      };
      const put = (...rows: TermRow[]) => {
        for (const row of table.query("byPerson", [personId]))
          table.remove(row.id);
        for (const row of rows) table.put({ ...row });
      };
      put(old, next);
      expect(
        lobbyingBarredUntil(api, personId),
        "re-election is continuous",
      ).toBeNull();
      put(old, { ...next, seatId: `${next.seatId}:other-seat` });
      expect(
        lobbyingBarredUntil(api, personId),
        "another seat in the same office",
      ).toBeNull();

      // This date is in January, so adding even the six-month law has no
      // month-end ambiguity. Expected duration comes from the enacted row.
      const expected = new Date(`${oldEnd}T00:00:00Z`);
      expected.setUTCMonth(expected.getUTCMonth() + period.value * 12);
      const until = expected.toISOString().slice(0, 10);
      put(old, { ...next, startDate: addDays(oldEnd, 1) });
      expect(
        lobbyingBarredUntil(api, personId),
        "a later return does not erase the gap",
      ).toBe(until);
      const reach = appliedOn(api, LOBBYING_BAN).find(
        (r) => r.targetId === personId,
      );
      expect(reach?.lawId).toBe(law!.lawId);
      expect(reach?.target).toBe("person");
      put(old, { ...next, officeId: `${next.officeId}:other-office` });
      expect(
        lobbyingBarredUntil(api, personId),
        "a different office is not continuation",
      ).toBe(until);
      put({ ...old, endedBy: "re-elected" }, next);
      expect(
        lobbyingBarredUntil(api, personId),
        "opening's explicit re-election",
      ).toBeNull();
      expect(
        appliedOn(api, LOBBYING_BAN).some((r) => r.targetId === personId),
      ).toBe(false);
      put(old);
      expect(lobbyingBarredUntil(api, personId), "actual departure").toBe(
        until,
      );
      process.stdout.write(
        `LOBBY ${place.name} (${place.key}), replay ${replay}, world ${place.seed}: person ${personId}; law ${law!.lawId}; period ${period.value} years; departure ${oldEnd}; barred until ${until}; passed over ${JSON.stringify(passed)}\n`,
      );
      return;
    }
    throw new Error(`No resident officeholder: ${passed.join("; ")}`);
  },
  FULL_BENCH_WORLD_MS * 8,
); // each draw builds a full bench world
