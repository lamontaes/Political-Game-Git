/**
 * The town's disasters are the world's own (owner, Dec 7, 2026: "simulated
 * disasters replace the real FEMA ones"): the county's exposure to flood,
 * storm and wildfire grows month by month with its hazard record and the
 * climate, and a disaster begins when a whole one has built up. Its damage is
 * the town's own: the homes damaged are its residents times the hazard's
 * damage per resident, the repairs those homes' own values times the hazard's
 * repair share, and the aid follows the law in force, paid from the Treasury
 * to the households and the governments.
 *
 * Draw and wait (skill drawn-place-tests): places are drawn from all 56 under
 * a fresh seed until one whose county builds a disaster within the horizon.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  hazardFactor,
  hazardIntensity,
} from "../../../src/core2/modules/climate";
import {
  damagedHomesOf,
  disasterAssistancePaid,
  DISASTERS_MODULE_ID,
  federalAidFor,
  townDisasters,
} from "../../../src/core2/modules/disasters";
import {
  federalPublicShare,
  hazardDamage,
  incidentTypeOf,
} from "../../../src/core2/national-disaster-record";
import { coreAPI } from "../../../src/core2/state";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const MONTHS = 18;

describe(`the town's disasters from the world (seed ${seed})`, () => {
  it("builds a disaster from the county's exposure, damages the town's own homes and pays aid by the law in force", () => {
    const town = drawStruckTown(seed, "core2-disasters", {
      months: MONTHS,
      maxDraws: 400,
    });
    const { core } = buildBenchWorld(town.place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: town.place.key,
    });
    const api = coreAPI(core);
    const disaster = playToTownDisaster(core, MONTHS + 3, town.where);
    const where = `${town.where}: disaster ${disaster.number}`;
    // The world numbers its own disasters, one after another.
    expect(
      townDisasters(api).map((row) => row.number),
      where,
    ).toEqual(townDisasters(api).map((_, at) => at + 1));
    expect(disaster.type, where).toBe(incidentTypeOf(disaster.hazard));
    const damage = hazardDamage(disaster.hazard)!;
    expect(makeIsoDate(disaster.declared), where).toBe(
      addDays(
        makeIsoDate(disaster.begins),
        Math.round(damage.declarationLagDays.value),
      ),
    );
    // The day it begins: damage sized from the town.
    advanceCore(core, makeIsoDate(disaster.begins));
    const begun = townDisasters(api).find((row) => row.id === disaster.id)!;
    expect(begun.residents ?? 0, where).toBeGreaterThan(0);
    // How hard it hits comes from the county's hazard record for the month
    // its exposure crossed, and sizes the damage per resident.
    expect(begun.intensity, where).toBe(
      hazardIntensity(
        disaster.county,
        disaster.hazard,
        Number(disaster.begins.slice(5, 7)),
      ),
    );
    expect(begun.damagedHomes, where).toBe(
      Math.round(
        begun.residents! *
          damage.damagedHomesPerResident.value *
          begun.intensity! *
          hazardFactor(api, disaster.hazard),
      ),
    );
    expect(begun.federalShare, where).toBe(
      federalPublicShare(api, begun.statesShare === true),
    );
    expect(federalAidFor(api, disaster.number), where).toBe(
      Math.round(begun.publicCostMinor! * begun.federalShare!),
    );
    const marked = damagedHomesOf(api, disaster.number);
    expect(marked.length, where).toBeLessThanOrEqual(begun.damagedHomes!);
    expect(
      [...core.durableLog.values()].some(
        (row) =>
          row.kind === "hazard.disaster" &&
          row.facts?.disasterNumber === String(disaster.number),
      ),
      where,
    ).toBe(true);
    // The declaration: each damaged home's household is paid aid on its own
    // home's repairs, and the governments the federal share of their part.
    advanceCore(core, addDays(makeIsoDate(disaster.declared), 1));
    const homes = damagedHomesOf(api, disaster.number);
    for (const home of homes) {
      const repair = Math.round(
        home.valueMinor * damage.repairShareOfValue.value,
      );
      expect(home.repairsOwedMinor, `${where} ${home.id}`).toBe(repair);
      expect(home.aidMinor, `${where} ${home.id}`).toBe(
        Math.round(repair * damage.householdAidPerRepairDollar.value),
      );
    }
    const paid = disasterAssistancePaid(api).filter(
      (row) => row.disaster === disaster.number,
    );
    const named = homes.filter((home) => home.headId && home.aidMinor > 0);
    for (const home of named)
      expect(
        paid.find((row) => row.orgId === api.accounts().main(home.headId!))
          ?.cents,
        `${where} ${home.id}`,
      ).toBe(home.aidMinor);
    const countyPart = damage.countyShareOfPublicCost.value;
    const governments = paid.filter(
      (row) =>
        !row.orgId.startsWith("cash:") &&
        !homes.some(
          (home) =>
            home.headId && api.accounts().main(home.headId) === row.orgId,
        ),
    );
    const allowed = [
      Math.round(begun.publicCostMinor! * countyPart * begun.federalShare!),
      Math.round(
        begun.publicCostMinor! * (1 - countyPart) * begun.federalShare!,
      ),
    ];
    for (const row of governments)
      expect(allowed, `${where} ${row.orgId}`).toContain(row.cents);
    // The exposure holds exactly the disasters it has begun.
    const exposure = api
      .moduleState(DISASTERS_MODULE_ID)
      .table("exposure")
      .rows() as unknown as { id: string; expected: number; fired: number }[];
    for (const row of exposure)
      expect(row.fired, row.id).toBe(Math.floor(row.expected));
    process.stdout.write(
      `town disaster: ${where} (${disaster.type}) began ${disaster.begins}, declared ${disaster.declared}; ${begun.damagedHomes} homes damaged of ${begun.residents} residents, ${homes.length} owners' homes marked, ${named.length} named; public cost ${begun.publicCostMinor} cents at federal share ${begun.federalShare}; ${paid.length} payments; exposure ${exposure.map((r) => `${r.id.split(":").pop()} ${r.expected.toFixed(3)}/${r.fired}`).join(", ")}; draw ${town.draw}\n`,
    );
  }, 1_800_000);
});
