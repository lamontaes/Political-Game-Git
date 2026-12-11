// @vitest-environment node
/** A law having states share disaster costs lowers the federal public assistance a declaration pays the town's governments. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { disasterAssistancePaid } from "../../../src/core2/modules/disasters";
import { enactLaw, lawChain } from "../../../src/core2/modules/laws";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { coreAPI } from "../../../src/core2/state";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const QUESTION = "us-federal-positions:emergencies.states-share-disaster-costs";
const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const TRIES = 6;
const MONTHS = 12;

it(
  `states sharing disaster costs cuts the federal assistance a declaration pays (replay ${replay})`,
  { timeout: 3_000_000 },
  () => {
    const bookkeeping = setBookkeeping(false);
    try {
      const tried: string[] = [];
      for (let draw = 0, skip = 0; draw < TRIES; draw += 1) {
        // A town whose county's exposure builds a disaster within the year.
        const town = drawStruckTown(replay, "core2-disaster-cost-share", {
          months: MONTHS,
          maxDraws: 2000,
          skip,
        });
        skip = town.draw + 1;
        const build = () =>
          buildBenchWorld(town.place.seed, gameStartDate(), {
            placeKey: town.place.key,
            twoLevel: true,
          }).core;
        const lawWorld = build();
        const control = build();
        const api = coreAPI(lawWorld);
        const federal = lawChain(api).levels.find(
          (l) => l.level === "federal",
        )!;
        enactLaw(api, {
          jurisdiction: federal.jurisdiction,
          level: "federal",
          series: QUESTION,
          value: 1,
          effectiveDate: addDays(makeIsoDate(lawWorld.date), 1),
          measureId: "disaster-cost-share-test",
          citation: "Test: states share disaster costs",
        });
        // The law does not move the weather: both worlds make the same disaster.
        const disaster = playToTownDisaster(control, MONTHS + 3, town.where);
        // Public assistance is paid on the declaration date; stop the day after.
        const end = addDays(makeIsoDate(disaster.declared), 1);
        advanceCore(lawWorld, end);
        advanceCore(control, end);
        const sum = (core: typeof control) =>
          disasterAssistancePaid(coreAPI(core))
            // Public assistance goes to governments; household aid (paid to a
            // named household's own account or to the residents' pool) is
            // individual assistance the law does not touch.
            .filter(
              (r) =>
                r.disaster === disaster.number &&
                core.organizations.has(r.orgId),
            )
            .reduce((n, r) => n + r.cents, 0);
        const withLaw = sum(lawWorld),
          without = sum(control);
        if (!without) {
          tried.push(
            `${town.where}: no public assistance paid to its governments`,
          );
          continue;
        }
        if (tried.length)
          process.stdout.write(
            `DISASTER-SHARE passed over: ${tried.join("; ")}\n`,
          );
        process.stdout.write(
          `DISASTER-SHARE ${town.where}: federal public assistance ${without} cents without the law, ${withLaw} with it (${((100 * withLaw) / without).toFixed(1)}%), disaster ${disaster.number}\n`,
        );
        expect(withLaw / without).toBeCloseTo(
          api.parameter("disasterFederalShareWhenStatesShare") /
            api.parameter("disasterStatutoryFederalShare"),
          2,
        );
        // The law reached the governments: a law-reach row names each one
        // and the federal money its share cost it.
        const reached = appliedOn(coreAPI(lawWorld), QUESTION);
        expect(reached.length, "governments the law reached").toBeGreaterThan(
          0,
        );
        expect(reached.every((r) => r.amountMinor < 0)).toBe(true);
        expect(appliedOn(coreAPI(control), QUESTION)).toHaveLength(0);
        return;
      }
      throw new Error(
        `No drawn town paid public assistance: ${tried.join("; ")}`,
      );
    } finally {
      setBookkeeping(bookkeeping);
    }
  },
);
