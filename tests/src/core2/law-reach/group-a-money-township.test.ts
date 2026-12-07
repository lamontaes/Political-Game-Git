/**
 * The government a paid-leave law runs through is picked from every level in
 * the law chain, a township included: with only a township's law in force,
 * the township's treasury runs the program. A place is drawn from all 56 on a
 * seed nobody chose (LEAVE_TOWNSHIP_SEED pins one); places whose chain has no
 * township in its records are skipped, and the test throws naming each place
 * tried when the draws run out. The built world's century history may hold the
 * law at a higher level, so the case is constructed: the law engine's repeal
 * ends each such level's row first, and the test fails if any level still says yes.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../../src/bench/world";
import { setBookkeeping } from "../../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../../src/core2/game-start";
import {
  BUDGETS_MODULE_ID,
  governments,
  type GovernmentRow,
} from "../../../../src/core2/modules/budgets";
import { lawChainForPlace } from "../../../../src/core2/laws-starting";
import {
  LAWS_MODULE_ID,
  lawChain,
  repealLaw,
  yesLevels,
} from "../../../../src/core2/modules/laws";
import type { GovernmentLevelWithTownship } from "../../../../src/core2/government-level";
import { coreAPI } from "../../../../src/core2/state";
import type { ModuleRow } from "../../../../src/core2/module-data";
import { mechanicRow } from "../../../../src/core2/law-reach/group-a-records";
import {
  LEAVE_KEY,
  paidLeave,
} from "../../../../src/core2/law-reach/group-a-money";

/** Places drawn (records only) and places built among them. */
const DRAWS = 400;
const BUILDS = 6;
const seed = process.env.LEAVE_TOWNSHIP_SEED ?? randomBytes(8).toString("hex");

it("a township-only paid-leave law selects the township treasury", () => {
  const tried: string[] = [];
  const before = setBookkeeping(false);
  try {
    // Drawing and reading a place's records is cheap; only a place with a
    // township is built, at most BUILDS of them.
    let built = 0;
    for (let draw = 0; draw < DRAWS && built < BUILDS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "leave-township");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      // The place's records say whether a township stands over it, before any
      // world is built (a build is seconds; most places have none).
      if (
        !lawChainForPlace(place.key).levels.some((l) => l.level === "township")
      ) {
        tried.push(`${where}: no township in the law chain`);
        continue;
      }
      built += 1;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const township = lawChain(api).levels.find((l) => l.level === "township");
      if (!township) {
        tried.push(`${where}: no township in the law chain`);
        continue;
      }
      if (!api.state.modules.has(BUDGETS_MODULE_ID)) {
        tried.push(`${where}: no budgets module`);
        continue;
      }
      // Whether a state holds paid leave is set when the world is built (the
      // century's record, past-laws.ts), so no record read before the build
      // can pick a township without it; the case is constructed through the
      // law engine's own repeal (owner, Nov 7: "these should all be able to be
      // reversed"): each level holding the law has its row ended today, until
      // none says yes, and a guard fails the place if one stays.
      const repealed: string[] = [];
      for (let round = 0; round < 4; round += 1) {
        const inForce = yesLevels(api, LEAVE_KEY);
        if (!inForce.length) break;
        for (const held of inForce) {
          const ended = repealLaw(api, {
            jurisdiction: held.jurisdiction,
            level: held.level as GovernmentLevelWithTownship,
            series: LEAVE_KEY,
            effectiveDate: api.state.date,
            measureId: `test:leave-township:${held.level}`,
            citation: "Township-only regression: the case's repeal",
          });
          if (ended) repealed.push(`${held.level} ${ended.id}`);
        }
      }
      expect(
        yesLevels(api, LEAVE_KEY).map((l) => `${l.level} ${l.lawId}`),
        `${where}: the repeal took, no level still says yes`,
      ).toEqual([]);
      // The township's law (its board's own row) and its treasury.
      const lawId = `law:${township.jurisdiction}:township:${LEAVE_KEY}:test`;
      api
        .moduleState(LAWS_MODULE_ID)
        .table("laws")
        .put({
          id: lawId,
          jurisdiction: township.jurisdiction,
          level: "township",
          series: LEAVE_KEY,
          tier: "general",
          value: 1,
          effectiveDate: api.state.date,
          endDate: null,
          source: "township-only regression",
          retrieved: api.state.date,
          estimate: true,
        } as unknown as ModuleRow);
      const treasury = [...api.state.organizations.values()][0]!;
      const gov: GovernmentRow = {
        id: `government:${township.jurisdiction}`,
        level: "township" as GovernmentRow["level"],
        name: "Township",
        organizationId: treasury.id,
        fiscalYearStart: "01-01",
        residents: 1,
      };
      api
        .moduleState(BUDGETS_MODULE_ID)
        .table("governments")
        .put(gov as unknown as ModuleRow);
      expect(
        yesLevels(api, LEAVE_KEY).map((l) => l.level),
        where,
      ).toEqual(["township"]);
      paidLeave(api, {
        key: LEAVE_KEY,
        lawId,
        inForce: true,
        level: "township",
        value: 1,
        placeId: lawChain(api).townPlaceId,
      });
      const row = mechanicRow(api, LEAVE_KEY);
      expect(row?.active, `${where}: the program is active`).toBe(true);
      expect(row?.facts.governmentId, where).toBe(gov.id);
      expect(row?.facts.treasuryId, where).toBe(treasury.id);
      expect(governments(api).some((g) => g.id === gov.id)).toBe(true);
      process.stdout.write(
        `TOWNSHIP LEAVE seed ${seed} draw ${draw}: ${where}; ${repealed.length ? `repealed ${repealed.join(", ")}` : "none in force to repeal"}; law ${lawId} selected ${gov.id}, treasury ${treasury.id}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place had a township and no leave law (seed ${seed}): ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(before);
  }
}, 900_000);
