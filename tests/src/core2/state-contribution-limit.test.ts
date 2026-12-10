// @vitest-environment node
/**
 * A state's limit on a gift to a candidate is state law in force the legislature can change, and
 * the campaigns engine reads it. The world opens with the limit its own century's legislatures
 * left (none where its law limits no gifts); a law setting one moves what a campaign may take.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { contributionLimit } from "../../../src/core2/modules/campaigns";
import {
  enactLaw,
  lawChain,
  lawInForce,
} from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";

const SERIES = "state-contribution-limit-state-house";
const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "state-contribution-limit");

it(
  `a state setting its legislature's contribution limit moves what campaigns may take: ${place.name}, replay ${replay}`,
  { timeout: 900_000 },
  () => {
    const bookkeeping = setBookkeeping(false);
    try {
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        placeKey: place.key,
        twoLevel: true,
      });
      const api = coreAPI(world.core);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const state = lawChain(api).stateKey;
      const contests = api
        .moduleState("core2-elections-v1" as never)
        .table("contests")
        .rows() as unknown as {
        id: string;
        family: string;
        officeId: string;
        jurisdiction?: string;
      }[];
      const legislative = contests.find(
        (c) =>
          c.family === "stateLegislative" &&
          c.officeId.endsWith("legislature-lower"),
      );
      if (!legislative) {
        process.stdout.write(
          `STATE-LIMIT ${where}: ${state} has no state house contest; nothing to read\n`,
        );
        return;
      }
      // The opening limit is the state's own law as its century left it, or none.
      const opening = lawInForce(api, SERIES).levels.find(
        (l) => l.level === "state" && !l.setAside,
      )?.row;
      const before = contributionLimit(api, legislative.id);
      if (opening && typeof opening.value === "number") {
        expect(opening.terms?.centuryRecordIds, where).toContain(
          `century:amount:${state}:campaign-contribution-limit`,
        );
        expect(before.minor, where).toBe(opening.value * 100);
        expect(before.law?.id, where).toBe(opening.id);
      } else expect(before.minor, where).toBeNull();
      enactLaw(api, {
        jurisdiction: state,
        level: "state",
        series: SERIES,
        value: 500,
        unit: "USD/election",
        effectiveDate: addDays(makeIsoDate(api.state.date), 1),
        measureId: "state-contribution-limit-set",
        citation: "Test: the state sets its house limit",
      });
      advanceCore(world.core, addDays(makeIsoDate(api.state.date), 3));
      const after = contributionLimit(api, legislative.id);
      expect(after.minor, where).toBe(50_000);
      process.stdout.write(
        `STATE-LIMIT ${where}: ${state} house contest ${legislative.id}: limit ${before.minor === null ? "none" : before.minor / 100} to ${after.minor! / 100} dollars an election after the state's act\n`,
      );
    } finally {
      setBookkeeping(bookkeeping);
    }
  },
);
