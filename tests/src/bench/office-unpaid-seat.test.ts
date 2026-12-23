/**
 * A county's row officer (a commissioner of the revenue, a sheriff) holds an
 * office with no pay on record. Your office still says what they hold. The
 * place is drawn from all 56 until one elects such an officer
 * (GOLDEN_PATH_SEED pins it).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { officeView } from "../../../src/bench/office";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ROW_OFFICES =
  /^county-(sheriff|prosecutor|clerk|treasurer|assessor|coroner)$/;

it(`Your office shows an office that pays nothing (seed ${seed})`, () => {
  const passed: string[] = [];
  for (let draw = 0; draw < 12; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "office-unpaid-seat");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const held = townSeats(coreAPI(core)).find(
      (row) =>
        ROW_OFFICES.test(row.office.kind) &&
        row.holder?.status === "serving" &&
        core.people.has(row.holder.personId!),
    );
    if (!held) {
      passed.push(where);
      continue;
    }
    const view = officeView(core, held.holder!.personId!);
    expect(view.jobs, `${where}: this office now has a job row`).toEqual([]);
    expect(
      view.unpaid.map((row) => row.title),
      `${where}: ${held.office.title} is not shown`,
    ).toEqual([held.office.title]);
    expect(view.unpaid[0]!.government, where).not.toBe("");
    process.stdout.write(`UNPAID OFFICE ${where}: ${held.office.title}\n`);
    return;
  }
  expect.fail(`no row officer in twelve places: ${passed.join("; ")}`);
}, 600_000);
