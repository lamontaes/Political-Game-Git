/**
 * An enacted bill's card still says what it changed (Congress C5, Dec 3: in a
 * played council the card of the player's own passed ordinance, opened after
 * it took effect, read the new rate as the amount "in force today" and named
 * the bill itself as the statute it amends, so it said it changed the rate to
 * what the rate already was).
 *
 * `billSections` read the law in force today. Once the bill's own row is the
 * law in force, "before" must be the law the bill replaced: the amount in
 * force the day before the bill's row took effect, citing that law's statute
 * (none, for a starting law), never the bill itself.
 *
 * The bench world, in a place drawn from all 56 on a seed nobody chose
 * (GOLDEN_PATH_SEED pins the draw). The state's lower chamber drafts a
 * minimum wage raise, which becomes law through the laws module's own
 * enactment, as the legislature calls it when a bill passes.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { billValueInForce, enactLaw } from "../../../src/core2/modules/laws";
import {
  billSections,
  bodyJurisdiction,
  bodyReach,
  draftBill,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`an enacted bill's card reads the law it replaced, not itself (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  try {
    for (let draw = 0; draw < 12; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "bill-card-enacted-before");
      const where = `${place.name} (${place.key}), seed ${seed} draw ${draw}, world seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      // The state's lower chamber, else any state body with members.
      const state = townSeats(api)
        .map((row) => row.office)
        .filter((o) => o.level === "state" && members(api, o.id).length > 0);
      const body =
        state.find((o) => o.id.endsWith("-lower")) ?? state[0] ?? null;
      if (!body) {
        tried.push(`${where}: no state body with members`);
        continue;
      }
      const subject = { kind: "law-amount", series: "minimum-wage" } as const;
      const jurisdiction = bodyJurisdiction(api, body.id);
      const start = billValueInForce(api, subject, jurisdiction);
      if (!start.row || start.value === null) {
        tried.push(`${where}: no wage floor in force`);
        continue;
      }
      const raise = draftBill(api, {
        bodyOfficeId: body.id,
        sponsorId: memberKey(members(api, body.id)[0]!),
        provisions: [
          {
            kind: "law-amount",
            series: "minimum-wage",
            value: start.value + 100,
            unit: start.unit ?? "minor/hour",
          },
        ],
      });
      const [pending] = billSections(api, raise);
      expect(pending!.before.value, `${where}: ${raise.id} pending`).toBe(
        start.value,
      );
      // The bill becomes law, in force the day it is enacted.
      const law = enactLaw(api, {
        jurisdiction,
        level: bodyReach(api, body.id),
        series: "minimum-wage",
        value: start.value + 100,
        unit: start.unit ?? "minor/hour",
        effectiveDate: api.state.date,
        measureId: raise.id,
        citation: `${raise.number}, enacted by the bill's own record`,
        terms: { enactedByBill: raise.id },
      });
      const now = billValueInForce(api, subject, jurisdiction);
      if (now.row?.id !== law.id) {
        tried.push(
          `${where}: the bill's row is not the law in force here (${now.row?.id})`,
        );
        continue;
      }
      // What the law reader says was in force the day before the bill's row.
      const replaced = billValueInForce(
        api,
        subject,
        jurisdiction,
        addDaysText(law.effectiveDate, -1),
      );
      const [enacted] = billSections(api, raise);
      expect(
        enacted!.before.value,
        `${where}: ${raise.id} enacted, before`,
      ).toBe(replaced.value);
      expect(
        enacted!.before.value,
        `${where}: ${raise.id} enacted, before is not its own amount`,
      ).not.toBe(law.value);
      expect(
        enacted!.before.lawId,
        `${where}: ${raise.id} enacted, before law`,
      ).not.toBe(law.id);
      expect(
        enacted!.before.statute,
        `${where}: ${raise.id} must not cite itself`,
      ).not.toBe(raise.number);
      expect(enacted!.after.value, `${where}: ${raise.id} after`).toBe(
        law.value,
      );
      return;
    }
    throw new Error(`No drawn place enacted the bill: ${tried.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 600_000);
