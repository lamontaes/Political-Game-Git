/**
 * Budget lines buy from the town's own firms (data/budgets/treasury-spending.json (removed),
 * providers): in a drawn place, after a month of a played world, the police
 * and fire lines buy from the town's repair shop or store, the health line
 * from its clinic or care home, corrections from its kitchens, clinic or
 * building services, and natural resources from its builders or professional
 * offices, each through the contracts engine's award and paid by the
 * treasury. Before, those lines had no town provider (or named
 * classifications no town business has) and all of it left town.
 *
 * The place is drawn, not named (drawn-place-tests). A place with no adult in
 * a household opens no game, and a town may lack a firm of a line's kinds, so
 * the test names each place it passes over and draws the next. Every line
 * must be proven somewhere; a line proven nowhere fails the test by name.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CONTRACTS_MODULE_ID,
  type ContractAwardRow,
} from "../../../src/core2/modules/contracts";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
// One world built and run 40 days, about 40 seconds alone; the limit covers the draws beside other tests.
const LIMIT_MS = 600_000;

const BOUGHT_FROM: Readonly<Record<string, readonly string[]>> = {
  police: ["enterprise:repair", "enterprise:retail"],
  fire: ["enterprise:repair", "enterprise:retail"],
  healthAndHospitals: ["service:clinic", "service:nursing-home"],
  corrections: [
    "enterprise:food-service",
    "service:clinic",
    "enterprise:building-services",
  ],
  naturalResources: [
    "enterprise:construction",
    "enterprise:professional-services",
  ],
};

it(
  `police, fire, health, corrections and natural resources buy from the town's own firms (seed ${seed})`,
  () => {
    const proven = new Map<string, string>();
    const passedOver: string[] = [];
    for (
      let draw = 0;
      draw < DRAWS && proven.size < Object.keys(BOUGHT_FROM).length;
      draw++
    ) {
      const place = drawPlace(`${seed}:${draw}`, "town-buys");
      const at = `${place.name} (${place.key}), seed ${place.seed}`;
      let world: ReturnType<typeof buildBenchWorld>;
      try {
        world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        passedOver.push(`${at}: ${error.message}`);
        continue;
      }
      const core = world.core;
      advanceCore(core, addDays(makeIsoDate(core.date), 40));
      const where = `${at}, ${core.date}`;
      const awards = coreAPI(core)
        .moduleState(CONTRACTS_MODULE_ID)
        .table("awards")
        .rows() as unknown as ContractAwardRow[];
      // The town's firms that could win a line's work: in town, not an outside
      // flow, of a listed kind, and with a job open (the treasury's own test).
      const staffed = new Set<string>();
      for (const job of core.jobs.values())
        if (job.endsAt === undefined) staffed.add(job.organizationId);
      for (const [line, kinds] of Object.entries(BOUGHT_FROM)) {
        if (proven.has(line)) continue;
        const candidates = [...core.organizations.values()].filter(
          (org) =>
            org.placeId === world.placeId &&
            org.outsideFlow === undefined &&
            staffed.has(org.id) &&
            kinds.includes(org.classification ?? ""),
        );
        if (!candidates.length) {
          passedOver.push(
            `${where}: ${line}: no staffed town firm of ${kinds.join(", ")}`,
          );
          continue;
        }
        const on = awards.filter((row) => row.line === line);
        if (!on.length) {
          passedOver.push(
            `${where}: ${line}: ${candidates.length} town firm(s) of its kinds but no award in 40 days`,
          );
          continue;
        }
        for (const row of on) {
          const firm = core.organizations.get(row.organizationId);
          expect(firm?.placeId, `${where}: ${line} firm in town`).toBe(
            world.placeId,
          );
          expect(kinds, `${where}: ${line} firm's kind`).toContain(
            firm?.classification,
          );
        }
        expect(
          on.reduce((n, row) => n + row.paidMinor, 0),
          `${where}: ${line} paid to the town's firms`,
        ).toBeGreaterThan(0);
        proven.set(line, `${at}, award ${on[0]!.id}`);
      }
    }
    const missing = Object.keys(BOUGHT_FROM).filter(
      (line) => !proven.has(line),
    );
    expect(
      missing,
      `lines never proven in ${DRAWS} draws, seed ${seed}; passed over: ${passedOver.join("; ")}`,
    ).toEqual([]);
    process.stdout.write(
      `town buys: seed ${seed}; proven ${JSON.stringify(Object.fromEntries(proven))}; passed over: ${passedOver.length ? passedOver.join(" | ") : "none"}\n`,
    );
  },
  LIMIT_MS,
);
