import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  daysBetween,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  localOfficeFields,
  OFFICE_ACTS,
} from "../../../src/core2/office-day-acts";
import { governments } from "../../../src/core2/modules/budgets";
import { contractsOf } from "../../../src/core2/modules/contracts";
import {
  PROJECT_PARAMETERS,
  cutRibbon,
  finishedProjects,
  ribbonOf,
  ribbonsToCut,
} from "../../../src/core2/modules/projects";
import { coreAPI } from "../../../src/core2/state";

// A public work is the year's award of a capital line to a town firm; it is
// finished on the later of the treasury's last payment and the days the
// firm's crew needs for the labor those payments bought, once the fiscal year
// has closed, and its ribbon is offered to the officeholder
// (office-cut-a-ribbon-needs-a-record-of). Pinned to one place and seed: its
// first local fiscal year closes within the test's play.
const seed = "project-finish-1";
const PLACE_KEY = "2854920";

it(`a finished public work is offered as a ribbon, cut once, and recorded, seed ${seed}`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (const place of [{ name: "Mississippi", key: PLACE_KEY, seed }]) {
    tried.push(place.name);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const events: { id: string; personIds: readonly string[] }[] = [];
    api.subscribeEvents("test-projects", ["ribbon-cut"], (_api, event) =>
      events.push(event as never),
    );
    // A work finishes when the next fiscal year's budget takes over, so the
    // first ribbons open just after each local government's first turnover of
    // the fiscal year. A place with no local government never has one, and a
    // place with none open a ribbon window after its last first turnover is
    // not played on (a place that never awards a work to a town firm cost 26
    // months of play before this, 211 s for a territory with no local
    // government).
    const local = governments(api).filter(
      (g) => g.level === "city" || g.level === "county",
    );
    if (!local.length) continue;
    const start = core.date;
    const firstTurnover = (fiscalYearStart: string) => {
      const sameYear = `${start.slice(0, 4)}-${fiscalYearStart}`;
      return sameYear > start
        ? sameYear
        : `${Number(start.slice(0, 4)) + 1}-${fiscalYearStart}`;
    };
    const lastTurnover = local
      .map((g) => firstTurnover(g.fiscalYearStart))
      .sort()
      .at(-1)!;
    const giveUpAfter = addDays(
      makeIsoDate(lastTurnover),
      PROJECT_PARAMETERS.ribbonWindowDays.value,
    );
    // Live a month at a time until a finished work's ribbon is open.
    let open = ribbonsToCut(api);
    while (!open.length && core.date <= giveUpAfter) {
      advanceCore(core, addDays(makeIsoDate(core.date), 30));
      open = ribbonsToCut(api);
    }
    if (!open.length) continue;
    const where = `${place.name} [${place.key}], seed ${seed}`;
    const project = open[0]!;
    // The project is the award: its contractor, payments and cost are recorded.
    const award = contractsOf(api, project.governmentId).find(
      (row) => row.id === project.id,
    )!;
    expect(project.paidMinor, `${where} ${project.id}`).toBe(award.paidMinor);
    expect(project.paymentIds.length, `${where} ${project.id}`).toBeGreaterThan(
      0,
    );
    expect(core.organizations.has(project.contractorId), where).toBe(true);
    // Its finish is the work's: never before the last payment that funds it,
    // and never before the crew's days for the labor those payments bought.
    expect(project.finishedOn >= award.lastPaidOn, where).toBe(true);
    const bid = award.bids.find(
      (b) => b.organizationId === award.organizationId,
    )!;
    expect(
      daysBetween(
        makeIsoDate(award.awardedOn),
        makeIsoDate(project.finishedOn),
      ),
      `${where}: crew-days`,
    ).toBeGreaterThanOrEqual(
      Math.floor(
        (award.paidMinor * PROJECT_PARAMETERS.projectLaborShare.value) /
          (bid.staff * bid.wageDailyMinor),
      ),
    );
    expect(
      finishedProjects(api, project.governmentId).some(
        (p) => p.id === project.id,
      ),
    ).toBe(true);
    // The office day offers it, citing the record.
    const fields = localOfficeFields({
      officesOf: () => ["office:test"],
      localOfficesOf: () => ["office:test"],
      keep: () => undefined,
      prepared: () => null,
      clearPrepared: () => undefined,
      given: () => false,
      lastGiven: () => undefined,
    });
    const player = core.playerId!;
    const action = OFFICE_ACTS.find((a) => a.id === "cut-ribbon")!;
    const offers = fields.offerProviders!["public-project"]!(
      api,
      core.people.get(player)!,
      action,
    );
    expect(
      offers.map((o) => o.targetId),
      `${where}: the office day offers the ribbon`,
    ).toContain(project.id);
    // Cutting it records the ribbon once and publishes it.
    const cut = cutRibbon(api, { projectId: project.id, cutBy: player });
    expect(cut, where).not.toBeNull();
    expect(ribbonOf(api, project.id)?.cutBy).toBe(player);
    expect(events.map((e) => e.id)).toContain(`ribbon-cut:${project.id}`);
    expect(cutRibbon(api, { projectId: project.id, cutBy: player })).toBeNull();
    expect(ribbonsToCut(api).some((p) => p.id === project.id)).toBe(false);
    expect(governments(api).some((g) => g.id === project.governmentId)).toBe(
      true,
    );
    expect(core.cashJournal.totals.grossDebitMinor).toBe(
      core.cashJournal.totals.grossCreditMinor,
    );
    process.stdout.write(
      `${where}: ${project.id} paid ${project.paymentIds.length} times, finished ${project.finishedOn}, ribbon cut ${ribbonOf(api, project.id)?.cutOn}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn town finished a public work (${tried.join(", ")}; seed ${seed})`,
  );
}, 1_800_000);
