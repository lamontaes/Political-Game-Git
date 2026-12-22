/**
 * Patrol hours follow the police line and its staff. In a played world (the
 * bench world, every module installed) of a place drawn from all 56, the
 * town's patrol-hours row for its first full month holds the paid hours of
 * the staff whose posts resolve to the police line. The police lines that pay
 * them are then cut so the wage money they send the town (each government's
 * line at the town's share of its people) is half of what that staff is paid,
 * and each of the next two months' rows holds the staff's hours times the
 * share of their pay the line in force still pays: fewer hours than the
 * staff work, or a staff let go to what the line pays. The world's own
 * bodies may amend the line again (a council restoring it): a month after
 * such a measure is not the cut's, so the draw is passed over and named, and
 * the next place drawn.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  budgetInForce,
  lineWageShare,
  townShareOf,
  treasuryParameter,
} from "../../../src/core2/budgets-treasury";
import { gameStartDate } from "../../../src/core2/game-start";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { amendBudget, governments } from "../../../src/core2/modules/budgets";
import { openingsAt } from "../../../src/core2/modules/jobs";
import { lawChain } from "../../../src/core2/modules/laws";
import { patrolMonth } from "../../../src/core2/patrol-reads";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const CUT = "TEST-POLICE-CUT";
const DRAWS = 12;

/** The month after a month, as YYYY-MM. */
function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

it(`a cut to the police line lowers the town's patrol hours by the share of the staff's pay it still pays (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "police-patrol");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const town = lawChain(api).townPlaceId;
      // The row is written on the 5th; the 6th is past it.
      const first = nextMonth(core.date.slice(0, "YYYY-MM".length));
      advanceCore(core, makeIsoDate(`${first}-06`));
      const before = patrolMonth(api, town, first);
      const firstId = `patrol:${town}:${first}`;
      expect(before, `${where}: no row ${firstId}`).toBeDefined();
      expect(before!.id, where).toBe(firstId);
      expect(
        before!.staff,
        `${where}: ${firstId} has no police staff`,
      ).toBeGreaterThan(0);
      expect(before!.staffHours, `${where}: ${firstId}`).toBeGreaterThan(0);
      expect(
        before!.lineWagesMinor,
        `${where}: ${firstId} has no line in force`,
      ).not.toBeNull();
      expect(before!.hours, `${where}: ${firstId}`).toBeCloseTo(
        before!.staffHours *
          Math.min(1, before!.lineWagesMinor! / before!.staffPayMinor),
        2,
      );

      // Cut every police line that pays the town's police so the money they
      // send the town is half the staff's pay.
      const months = treasuryParameter("monthsPerYear");
      const share = lineWageShare(api, "police");
      const govs = before!.governmentIds;
      const townShare = (governmentId: string) =>
        townShareOf(
          api,
          governments(api).find((g) => g.id === governmentId)!,
        );
      const target = (governmentId: string) =>
        (before!.staffPayMinor * months) /
        2 /
        share /
        govs.length /
        townShare(governmentId);
      for (const governmentId of govs)
        amendBudget(api, {
          governmentId,
          line: "police",
          deltaMinor: Math.round(
            target(governmentId) -
              (budgetInForce(api, governmentId)?.spendingMinor.police ?? 0),
          ),
          measureId: CUT,
          carry: true,
        });

      const seen: string[] = [];
      let month = first;
      let passedOver = "";
      // Months the cut line paid less than the staff's pay; in the others the
      // staff shrank to what the cut line pays (officers let go or leaving).
      let limited = 0;
      for (let step = 0; step < 2; step += 1) {
        month = nextMonth(month);
        advanceCore(core, makeIsoDate(`${month}-06`));
        const others = govs.flatMap((g) => {
          const by = budgetInForce(api, g)?.adoptedBy.amendedBy ?? [];
          return by.slice(by.indexOf(CUT) + 1);
        });
        if (others.length) {
          passedOver = `${where}: police line amended again by ${others.join(",")} before ${month}`;
          break;
        }
        const row = patrolMonth(api, town, month);
        const id = `patrol:${town}:${month}`;
        expect(row, `${where}: no row ${id}`).toBeDefined();
        const lineWages = govs.reduce(
          (n, g) =>
            n +
            ((budgetInForce(api, g)?.spendingMinor.police ?? 0) *
              share *
              townShare(g)) /
              months,
          0,
        );
        expect(row!.lineWagesMinor, `${where}: ${id} line wages`).toBe(
          Math.round(lineWages),
        );
        const paid = Math.min(1, row!.lineWagesMinor! / row!.staffPayMinor);
        if (paid < 1) limited += 1;
        // The row's line wages are rounded to the minor unit.
        expect(row!.hours, `${where}: ${id}`).toBeCloseTo(
          row!.staffHours * paid,
          2,
        );
        // The cut is felt: the line pays for fewer hours than the staff
        // work, or the staff were let go to what it pays. (The department
        // may have hired since the first row at a lower rate an hour, so its
        // hours are not compared with the first row's.)
        expect(
          row!.hours < row!.staffHours || row!.staff < before!.staff,
          `${where}: ${id} ${row!.hours.toFixed(1)} of ${row!.staffHours.toFixed(1)} hours, ${row!.staff} staff against ${before!.staff} at ${firstId}`,
        ).toBe(true);
        seen.push(
          `${id} ${row!.staff} staff, ${row!.hours.toFixed(1)} of ${row!.staffHours.toFixed(1)} hours (line wages ${row!.lineWagesMinor}, staff pay ${row!.staffPayMinor})`,
        );
      }
      if (passedOver && !seen.length) {
        tried.push(passedOver);
        continue;
      }
      process.stdout.write(
        `POLICE-PATROL ${where}: ${firstId} ${before!.staff} staff, ${before!.hours.toFixed(1)} hours (line wages ${before!.lineWagesMinor}, staff pay ${before!.staffPayMinor}); cut ${govs.join(",")}; ${seen.join("; ")}${passedOver ? `; then ${passedOver}` : ""}; ${limited} months limited by the line; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place kept the cut for a month: ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 2_400_000);

/**
 * A department hires toward what its line pays. In a played world of a place
 * drawn from all 56, where the first month's row shows the town's police
 * lines paying for more staff than the departments hold (the wage money for
 * the town over the staff's pay per head), the departments post openings for
 * the gap through the jobs engine (`line-in-force:police` openings), the
 * week's matching fills them, and four months on at least one is filled and
 * the staff is not past what the line pays. A place whose line pays for
 * no more than its staff, or where nobody took an opening in the months run,
 * is passed over and named.
 */
it(`a police department hires toward the staff its line pays for (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "police-hiring");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const town = lawChain(api).townPlaceId;
      let month = nextMonth(core.date.slice(0, "YYYY-MM".length));
      advanceCore(core, makeIsoDate(`${month}-06`));
      const first = patrolMonth(api, town, month);
      const payable = (row: NonNullable<typeof first>) =>
        row.lineWagesMinor! / (row.staffPayMinor / row.staff);
      if (
        !first ||
        first.staff <= 0 ||
        first.lineWagesMinor === null ||
        payable(first) < first.staff + 1
      ) {
        tried.push(
          `${where}: ${first ? `${first.staff} staff, line pays for ${first.lineWagesMinor === null ? "none" : payable(first).toFixed(1)}` : "no patrol row"}`,
        );
        continue;
      }
      const departments = [...core.organizations.values()].filter(
        (o) => o.placeId === town,
      );
      const posted = (
        api.moduleState("jobs").table("positions").rows() as unknown as {
          id: string;
          organizationId: string;
        }[]
      ).filter(
        (p) =>
          p.id.includes(":line-in-force:police:") &&
          departments.some((o) => o.id === p.organizationId),
      );
      expect(
        posted.length,
        `${where}: no line-in-force openings after ${first.id}`,
      ).toBeGreaterThan(0);
      for (let step = 0; step < 3; step += 1) {
        month = nextMonth(month);
        advanceCore(core, makeIsoDate(`${month}-06`));
      }
      const later = patrolMonth(api, town, month);
      expect(later, `${where}: no row for ${month}`).toBeDefined();
      // A town where nobody took one of the openings in the months run has no
      // seeker for them (the jobs engine's matching, not the department's
      // hiring): the openings still stand, and the next place is drawn.
      if (
        later!.staff <= first.staff &&
        departments.some((o) =>
          openingsAt(api, o.id).some((p) =>
            p.id.includes(":line-in-force:police:"),
          ),
        )
      ) {
        tried.push(`${where}: no seeker took a police opening by ${month}`);
        continue;
      }
      // The hire is the opening filled by a person: a staff count alone can
      // hide it behind an officer who left in the same months (Gila
      // Crossing, Arizona, seed efcce724: one left in March, the opening
      // was filled in May, four staff at both ends).
      const filled = (
        api.moduleState("jobs").table("positions").rows() as unknown as {
          id: string;
          organizationId: string;
          status?: string;
        }[]
      ).filter(
        (p) =>
          p.id.includes(":line-in-force:police:") &&
          departments.some((o) => o.id === p.organizationId) &&
          p.status === "filled",
      );
      expect(
        filled.length,
        `${where}: line-in-force police openings filled by ${month}`,
      ).toBeGreaterThan(0);
      expect(
        later!.staff,
        `${where}: ${later!.id} staff against what its line pays for`,
      ).toBeLessThanOrEqual(payable(later!));
      process.stdout.write(
        `POLICE-HIRING ${where}: ${first.id} ${first.staff.toFixed(0)} staff, line pays for ${payable(first).toFixed(1)}, ${posted.length} openings posted (${posted[0]!.id}); ${later!.id} ${later!.staff.toFixed(0)} staff, line pays for ${payable(later!).toFixed(1)}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place's line paid for more police than it had: ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 2_400_000);

it(`a world that opens on the 5th writes its first patrol row the next month (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const place = drawPlace(`${seed}:fifth`, "police-patrol");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    // The 5th is the day the month's row is written, so the world's first row is next month's.
    const { core } = buildBenchWorld(place.seed, makeIsoDate("2026-03-05"), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const town = lawChain(api).townPlaceId;
    advanceCore(core, makeIsoDate("2026-04-06"));
    expect(patrolMonth(api, town, "2026-03"), where).toBeUndefined();
    expect(patrolMonth(api, town, "2026-04"), where).toBeDefined();
  } finally {
    setBookkeeping(true);
  }
}, 600_000);
