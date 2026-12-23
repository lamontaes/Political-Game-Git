// @vitest-environment node
// The calendar shows the days a household can lose its home by missing: the next rent, with what is
// still owed from before, and each dated step of an eviction. A life that starts behind on rent
// sees it on its first night. Places are drawn from all 56 on a seed nobody chose; HOME_DAYS_SEED
// replays a run.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { calendarItems } from "../../../src/bench/calendar";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { HOUSING_MODULE_ID } from "../../../src/core2/modules/housing";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import { dateWords, moneyWords } from "../../../src/english/plain-words.mjs";

const seed = process.env.HOME_DAYS_SEED ?? randomBytes(8).toString("hex");

/** A drawn place on its first night, as a new life opens: the month before it has been lived. */
function firstNight(draw: number) {
  const place = drawPlace(`${seed}:${draw}`, "calendar-home-days");
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
    warmUpDays: OPENING_WARMUP_DAYS,
  });
  return { core, where: `${place.name} (${place.key}), seed ${seed}:${draw}` };
}

/** Someone living in the household, whose calendar is read. */
const livingIn = (core: CoreState, householdId: string) =>
  core.households
    .get(householdId)
    ?.memberIds.find((id) => core.people.get(id)?.alive);

const homeItems = (core: CoreState, personId: string) =>
  calendarItems(core, personId).filter((item) => item.kind === "home");

describe("the calendar shows the days a home depends on", () => {
  it.each([0, 1, 2])(
    "says on the first night that rent is late, in drawn place %i",
    (draw) => {
      const { core, where } = firstNight(draw);
      let late = 0;
      for (const lease of core.finance.contracts.values()) {
        if (!lease.id.startsWith("lease:") || lease.endedAt) continue;
        const personId = livingIn(core, lease.householdId!);
        if (!personId) continue;
        const said = homeItems(core, personId).filter((item) =>
          item.recordIds.includes(lease.id),
        );
        const note = `${where}: ${lease.id}`;
        expect(
          said.map((item) => item.date),
          note,
        ).toEqual([lease.dueAt]);
        const behind = lease.arrearsMinor > 0;
        expect(
          said[0]!.line.includes(moneyWords(lease.arrearsMinor)),
          `${note}: "${said[0]!.line}"`,
        ).toBe(behind);
        if (!behind) continue;
        late += 1;
        expect(said[0]!.line, note).toContain(
          dateWords(lease.firstUnpaidAt, { year: core.date }),
        );
      }
      expect(late, `${where}: nobody starts behind on rent`).toBeGreaterThan(0);
    },
    300_000,
  );

  it("shows every step of an eviction on the day the housing engine set for it", () => {
    const { core, where } = firstNight(3);
    const api = coreAPI(core);
    const stages = new Set<string>();
    const dayOf = {
      notice: "cureBy",
      filed: "hearingAt",
      judgment: "removalAt",
    };
    for (let week = 0; week < 16 && stages.size < 3; week += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
      for (const row of api
        .moduleState(HOUSING_MODULE_ID)
        .table("cases")
        .rows() as unknown as Record<string, unknown>[]) {
        const field = dayOf[row.stage as keyof typeof dayOf];
        const lease = core.finance.contracts.get(String(row.leaseId));
        if (!row.open || !field || !lease || lease.endedAt) continue;
        // Paid before the judge has ruled: the case is dropped on its day, so the day asks nothing.
        const asks = row.stage === "judgment" || lease.arrearsMinor > 0;
        const personId = livingIn(core, String(row.householdId));
        if (!personId) continue;
        expect(
          homeItems(core, personId)
            .filter((item) => item.recordIds.includes(String(row.id)))
            .map((item) => item.date),
          `${where}: ${String(row.id)}, ${String(row.stage)} on ${core.date}`,
        ).toEqual(asks ? [row[field]] : []);
        if (asks) stages.add(String(row.stage));
      }
    }
    expect([...stages].sort(), `${where} by ${core.date}`).toEqual([
      "filed",
      "judgment",
      "notice",
    ]);
  }, 600_000);
});
