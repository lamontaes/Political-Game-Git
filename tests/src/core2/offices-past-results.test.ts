/**
 * The share a sitting U.S. House or Senate holder won by last time is their own race's count.
 * In a world whose day one is the century's (owner, Nov 17, 2026; CTO line 6939219670 on
 * #9747), it is their century race, cited as `century:`, at drawn places (skill
 * drawn-place-tests).
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import { centurySeatRace } from "../../../src/core2/electorate-century";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import {
  OFFICES_MODULE_ID,
  openOffices,
  type TermRow,
} from "../../../src/core2/modules/offices";

const RUN = `past-results:${Date.now()}`;

it("records each congressional holder's last share from their own century race, at two drawn places", () => {
  // The offices engine alone seats the holders and writes the race behind each term, so the
  // check opens only the offices (a full played world built twice outran the unit run's limit
  // on GitHub); dev-opening.test.ts checks dev mode's citation of the century race.
  setBookkeeping(false);
  const passed: string[] = [];
  let worlds = 0;
  for (let i = 0; worlds < 2 && i < 8; i += 1) {
    const place = drawPlace(`${RUN}:${i}`, "past-results");
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    const core = createLifeCore(
      buildPopulation({
        seed: place.seed,
        placeKey: place.key,
        startedAt: gameStartDate(),
        minimumPeople: 200,
      }),
    );
    setCenturyOpening(core.seed, gameStartDate(), place.state);
    openOffices(core, core.seed, core.date);
    const offices = coreAPI(core).moduleState(OFFICES_MODULE_ID);
    let raced = 0,
      congressTerms = 0;
    for (const office of offices.table("offices").rows() as unknown as {
      id: string;
      kind: string;
      jurisdiction: string;
    }[]) {
      if (office.kind !== "us-house" && office.kind !== "us-senate") continue;
      for (const seat of offices
        .table("seats")
        .query("byOffice", [office.id]) as unknown as {
        id: string;
        district: string | null;
      }[])
        for (const term of offices
          .table("terms")
          .query("bySeatStatus", [
            seat.id,
            "serving",
          ]) as unknown as TermRow[]) {
          if (!term.elected) continue;
          congressTerms += 1;
          const race = centurySeatRace(
            core.seed,
            office,
            seat,
            Number(term.elected.date.slice(0, 4)),
          );
          if (!race) continue;
          raced += 1;
          expect(term.elected.share, `${where}: ${term.id}`).toBe(
            race.winnerShare,
          );
        }
    }
    // A territory sends one delegate and no senators: its members of Congress are too few to check.
    if (congressTerms < 3) {
      passed.push(`${where}: ${congressTerms} members of Congress seated`);
      continue;
    }
    worlds += 1;
    // Every member of Congress seated as a term holds a seat whose race the century kept.
    expect(raced, `${where}: holders whose century race is kept`).toBe(
      congressTerms,
    );
    expect(
      congressTerms,
      `${where}: members of Congress seated`,
    ).toBeGreaterThan(2);
  }
  expect(
    worlds,
    `two drawn worlds with members of Congress to check; passed over: ${passed.join("; ") || "none"}`,
  ).toBe(2);
}, 120_000);
