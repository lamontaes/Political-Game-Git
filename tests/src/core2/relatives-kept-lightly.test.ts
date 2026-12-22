/**
 * A relative living outside the town is kept lightly: they work and retire
 * with no money moving, so nothing bills them either. No rent, no bills, no
 * debt, and nobody put out of a home over rent nothing could pay (Dec 22,
 * 2026: five of one player's relatives were evicted by May). Relatives who
 * keep a record of their own have neither a wage nor a rent; those in the
 * counts have both. In places drawn from all 56 (GOLDEN_PATH_SEED pins it).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { livesElsewhere } from "../../../src/core2/moves-reads";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
/** Rent is due in the first weeks, and a removal takes about two months more. */
const DAYS = 110;

it(`relatives living elsewhere are never billed or evicted (seed ${seed})`, () => {
  setBookkeeping(false);
  for (let draw = 0; draw < 5; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "relatives-kept-lightly");
    const where = `${place.name}, ${place.state} (${place.key}), run seed ${seed}:${draw}, place seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const away = [...core.people.values()].filter((row) =>
      livesElsewhere(core, row),
    );
    if (!away.length) continue;
    const ids = new Set<string>(away.map((row) => row.id));
    const homes = new Set<string>(away.map((row) => row.householdId));
    const billed = () =>
      [...core.finance.contracts.values()]
        .filter(
          (row) =>
            !row.endedAt &&
            (homes.has(row.householdId ?? "") ||
              row.payerIds.some((id) => ids.has(id))),
        )
        .map((row) => row.id);
    expect(billed(), `${where}: bills on day one`).toEqual([]);
    advanceCore(core, addDays(makeIsoDate(core.date), DAYS));
    expect(billed(), `${where}: bills on ${core.date}`).toEqual([]);
    const putOut = [...core.durableLog.values()].filter(
      (event) =>
        event.kind === "housing.eviction" &&
        event.personIds.some((id) => ids.has(id)),
    );
    process.stdout.write(
      `RELATIVES-KEPT-LIGHTLY ${where}: ${away.length} living elsewhere, ${putOut.length} evicted by ${core.date}\n`,
    );
    expect(
      putOut.map((event) => event.id),
      where,
    ).toEqual([]);
    return;
  }
  expect.fail(`no relative living elsewhere in five places, seed ${seed}`);
}, 600_000);
