/**
 * A firm that is already running on day 0 holds the credit line it needed
 * (credit.ts, `review` at the opening). At Danville, Pennsylvania (seed
 * ilt-danville) Moody Family Clinic, 132 staff, opened with 0.4 buffer days
 * ($17,383) against a first payday of $229,076 on Jan 30. Before, it held no
 * line (the first monthly review had not run and its manager chose to do
 * without), so it closed on its first payday with "cash and credit
 * exhausted". Played in places drawn from all 56 on a seed nobody chose
 * (GOLDEN_PATH_SEED pins one): the case is read from each place's records
 * after the first day (the firm whose opening application asked the most
 * against its cash), and a place whose opening review lent to no firm is
 * named and passed over.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../../src/bench/world";
import { gameStartDate } from "../../../../src/core2/game-start";
import { setBookkeeping } from "../../../../src/core2/bookkeeping";
import { advanceCore } from "../../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../../src/core2/kernel/dates";
import { coreAPI } from "../../../../src/core2/state";
import type { CoreState } from "../../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

interface Application {
  organizationId?: string;
  decidedBy?: string;
  reasonKey: string;
  approved: boolean;
  requestedMinor: number;
  cashMinor: number;
}

describe("a firm open on day 0 holds its line", { timeout: 300_000 }, () => {
  it(`a firm short of its line's cover holds a line from the first day and meets its first payday (seed ${seed})`, () => {
    setBookkeeping(false);
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `credit-opening-lines:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const c = core as unknown as CoreState;
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      // The opening review's applications: the firm that asked the most
      // against its cash is the case.
      const held = (
        coreAPI(core)
          .moduleState("credit")
          .table("applications")
          .rows() as unknown as Application[]
      )
        .filter(
          (row) =>
            row.reasonKey === "line-held-at-opening" &&
            row.approved &&
            // A firm with a full person to run it (a firm run by counted
            // people has no one the line is recorded to).
            row.decidedBy &&
            row.organizationId &&
            c.finance.businesses.has(row.organizationId),
        )
        .sort(
          (a, b) =>
            b.requestedMinor / Math.max(1, b.cashMinor) -
              a.requestedMinor / Math.max(1, a.cashMinor) ||
            a.organizationId!.localeCompare(b.organizationId!),
        );
      const application = held[0];
      if (!application) {
        tried.push(`${where}: the opening review lent to no firm`);
        continue;
      }
      const clinic = c.organizations.get(application.organizationId!)!;
      const books = c.finance.businesses.get(clinic.id)!;
      expect(
        books.creditFacilityId,
        `${where}: ${clinic.name}: its line, by id`,
      ).toBeTruthy();
      // The record says who runs the firm and that the line was held at the
      // opening, not asked for today.
      expect(application.approved).toBe(true);
      expect(application.reasonKey).toBe("line-held-at-opening");
      expect(c.people.has(application.decidedBy ?? "")).toBe(true);
      // Through the first payday and the day after: not closed.
      advanceCore(core, makeIsoDate("2025-02-01"));
      expect(books.closedAt, `${where}: ${clinic.name} closed`).toBeUndefined();
      expect(books.wagesUnpaidMinor).toBe(0);
      process.stdout.write(
        `OPENING LINE ${where}: ${clinic.name} asked ${application.requestedMinor} against ${application.cashMinor} cash and held a line from day one; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place's opening review lent to a firm (seed ${seed}): ${tried.join("; ")}`,
    );
  });
});
