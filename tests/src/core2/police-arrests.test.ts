/**
 * Arrests follow the crimes the crime engine recorded (engine map E13b: the
 * victims were counted twice, once by the crime engine and again by public
 * safety from the same rates). Each month the counted cases filed for an
 * offense with a victim name the crime engine's month record they followed,
 * and their defendants add up to that record's crimes reported to police,
 * times the share the police clear: 1 - exp(-strength x the police hours the
 * lines paid that month per crime reported). The realized clearance lands
 * near the FBI's published shares it was fitted to (a check, never a value
 * the game reads), and more hours a report clear more. A place drawn from all
 * 56; a place with no police hours, or no reported crime in the months run,
 * is passed over and named.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  amendBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import { crimeMonths } from "../../../src/core2/modules/crime";
import { countedCases } from "../../../src/core2/modules/justice";
import { lawChain } from "../../../src/core2/modules/laws";
import {
  clearedShare,
  PUBLIC_SAFETY_MODULE_ID,
  type SafetyMonth,
} from "../../../src/core2/public-safety";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/**
 * Public safety's offense, the crime engine's kind it follows, and the FBI's
 * published share cleared (Crime in the United States 2019, Table 25) the
 * strength was fitted to: a calibration check only.
 */
const FOLLOWS = [
  // Assault is left out: self-defense claims end some adult cases at charging.
  { offense: "robbery", crime: "robbery", fbi2019: 0.305 },
  { offense: "burglary", crime: "burglary", fbi2019: 0.138 },
  { offense: "property", crime: "other-property", fbi2019: 0.174 },
] as const;
/** Reports of one offense over the months run before its cleared share is compared with the FBI's. */
const MIN_REPORTS_FOR_A_SHARE = 10;

it("more police hours a report clear a larger share of each offense", () => {
  for (const { offense } of FOLLOWS) {
    expect(clearedShare(offense, 0)).toBe(0);
    expect(clearedShare(offense, 400)).toBeGreaterThan(
      clearedShare(offense, 100),
    );
    expect(clearedShare(offense, 1e6)).toBeLessThanOrEqual(1);
  }
});

it(`a month's arrests are the crime engine's reported crimes, cleared by the police hours the lines pay (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const tried: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "police-arrests");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      let doubled = 0;
      for (const gov of governments(api)) {
        if (gov.level === "federal") continue;
        const line = budgetsOf(api, gov.id).find((b) => b.startsOn <= core.date)
          ?.spendingMinor.police;
        if (!line) continue;
        amendBudget(api, {
          governmentId: gov.id,
          line: "police",
          deltaMinor: line,
          measureId: "TEST-POLICE-DOUBLE",
          carry: true,
        });
        doubled += 1;
      }
      if (!doubled) {
        tried.push(`${where}: no police line to double`);
        continue;
      }
      advanceCore(core, addDays(makeIsoDate(core.date), 120));
      const town = lawChain(api).townPlaceId;
      const cases = [
        ...countedCases(api, "charged"),
        ...countedCases(api, "decided"),
      ];
      const checked: string[] = [];
      const shares = new Map<string, { reported: number; charged: number }>();
      for (const crimes of crimeMonths(api, town)) {
        const safety = api
          .moduleState(PUBLIC_SAFETY_MODULE_ID)
          .table("months")
          .get(`safety:${crimes.month}`) as unknown as SafetyMonth | undefined;
        if (!safety) continue;
        for (const { offense, crime } of FOLLOWS) {
          const reported = crimes.types[crime].reported;
          if (!reported) continue;
          const filed = cases.filter(
            (c) => c.offense === offense && c.crimeRecordId === crimes.id,
          );
          const defendants = filed.reduce((n, c) => n + c.count, 0);
          const expected =
            reported * clearedShare(offense, safety.hoursPerReport);
          const share = shares.get(offense) ?? { reported: 0, charged: 0 };
          share.reported += reported;
          share.charged += defendants;
          shares.set(offense, share);
          expect(
            defendants,
            `${where}: ${offense} in ${crimes.id}, ${reported} reported`,
          ).toBeCloseTo(expected, 6);
          checked.push(
            `${crimes.id} ${offense}: ${reported} reported, ${safety.patrolHours.toFixed(0)} police hours (${safety.patrolRecordId}), ${defendants.toFixed(3)} charged in ${filed.length} cases (${filed[0]?.id ?? "none"})`,
          );
        }
        // No case follows a crime record other than this place's.
      }
      if (!checked.length) {
        tried.push(`${where}: no reported crime with a victim in 120 days`);
        continue;
      }
      expect(
        cases.every(
          (c) => !c.crimeRecordId || c.crimeRecordId.startsWith(`${town}:`),
        ),
        where,
      ).toBe(true);
      const hours = (
        api
          .moduleState(PUBLIC_SAFETY_MODULE_ID)
          .table("months")
          .rows() as unknown as SafetyMonth[]
      ).map((m) => m.patrolHours ?? 0);
      // A place whose police are paid no hours clears nothing, which proves
      // nothing about clearance: pass it over and draw the next place.
      if (!(Math.max(...hours) > 0)) {
        tried.push(`${where}: no police hours paid`);
        continue;
      }
      // The calibration check: over the months run, the world's own
      // clearance of each offense with enough reports to mean anything (a
      // single report in a small town says nothing about a share) lands
      // within a factor of three of the FBI's published share (its staffing
      // and reports are its own).
      for (const { offense, fbi2019 } of FOLLOWS) {
        const share = shares.get(offense);
        if (!share || share.reported < MIN_REPORTS_FOR_A_SHARE) continue;
        const realized = share.charged / share.reported;
        expect(realized, `${where}: ${offense} cleared`).toBeGreaterThan(
          fbi2019 / 3,
        );
        expect(realized, `${where}: ${offense} cleared`).toBeLessThan(
          Math.min(1, fbi2019 * 3),
        );
      }
      console.log(
        `POLICE-ARRESTS ${where}: ${checked.length} offense-months; ${checked[0]}; passed over: ${tried.join("; ") || "none"}`,
      );
      return;
    }
    throw new Error(`no drawn place had reported crime: ${tried.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_200_000);
