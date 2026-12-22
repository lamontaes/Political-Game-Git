/**
 * A town's and a township's income tax reach the town's own counted workers only (pool item
 * gov-township-income-tax-own-workers; CTO, Dec 11, 8:32 PM: the township fix lands on its own). A counted
 * group elsewhere in the county lives under neither, so payday withholds its county's, state's
 * and nation's taxes and never the town's or the township's. Before this, a township's income tax
 * was taken from every counted group in the county (at Notre Dame, Indiana its treasury took about
 * fifty times its plan).
 *
 * Played world: places with a township over them, drawn from all 56 on a seed nobody chose
 * (GOLDEN_PATH_SEED pins the draw), small towns so a world runs in under a minute. Each world runs
 * its first 35 days, past its paydays, with bookkeeping off. The check is the first draw whose
 * township's income tax was withheld from the town's own workers; a draw with none is passed over
 * and named. At every draw built, no city or township income tax came from a group outside the town.
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { placeLocalGovernmentUnits } from "../../../src/core2/gov-rules/local-governments";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { lawChain } from "../../../src/core2/modules/laws-reads";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;
/** Past the first paydays of a world: every pay schedule has paid at least once. */
const DAYS = 35;

describe("a town's and a township's income tax reach only the town's own workers", () => {
  it(`withholds neither from a counted group outside the town (seed ${seed})`, () => {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const world = createHash("sha256")
        .update(`${seed}:${draw}:town-income-tax-own-workers`)
        .digest("hex");
      const place = drawPlace(
        `${seed}:${draw}`,
        "town-income-tax-own-workers",
        (key) => {
          const row = corePlaceByKey(key);
          if (!row || !placeLocalGovernmentUnits(row).townships.length)
            return false;
          const people = row.sourceGeoid
            ? placePopulation(row.sourceGeoid, world)
            : null;
          return people !== null && people >= 300 && people <= 2500;
        },
      );
      const where = `${place.name} (${place.key}), seed ${seed} draw ${draw}, world seed ${place.seed}`;
      // Bookkeeping off while the days run, on again before anything is judged.
      setBookkeeping(false);
      let core: ReturnType<typeof buildBenchWorld>["core"];
      try {
        core = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        }).core;
        advanceCore(core, addDays(makeIsoDate(gameStartDate()), DAYS));
      } finally {
        setBookkeeping(true);
      }
      const chain = lawChain(coreAPI(core));
      const local = new Map(
        chain.levels
          .filter((l) => l.level === "city" || l.level === "township")
          .map((l) => [l.jurisdiction, l.level] as const),
      );
      const rt = residentsRuntime(core);
      const placeOf = new Map(
        (rt?.store.groups ?? []).map((g) => [g.id, g.placeId] as const),
      );
      const outside: string[] = [];
      let ownTownship = 0;
      for (const [key, minor] of rt?.withheld ?? []) {
        const [group, , jurisdiction, tax] = key.split("|");
        const level = local.get(jurisdiction!);
        if (!level || tax !== "income" || minor <= 0) continue;
        if (placeOf.get(group!) !== chain.townPlaceId)
          outside.push(`${key}: $${(minor / 100).toFixed(2)}`);
        else if (level === "township") ownTownship += minor;
      }
      expect(
        outside.slice(0, 3),
        `${where}: the town's or township's income tax withheld from ${outside.length} counted group(s) outside the town`,
      ).toEqual([]);
      if (ownTownship <= 0) {
        passed.push(
          `${where}: no township income tax withheld from the town's own workers`,
        );
        continue;
      }
      console.log(
        `town income tax: ${where}; township income tax from the town's own workers $${(ownTownship / 100).toFixed(2)}, from workers outside it none; passed over: ${passed.join("; ") || "none"}`,
      );
      return;
    }
    throw new Error(
      `No drawn place's township took an income tax from its town's workers in ${DRAWS} draws: ${passed.join("; ")}`,
    );
  }, 1_200_000);
});
