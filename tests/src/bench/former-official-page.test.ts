/**
 * The page of someone who has left office opens. An official the player knows
 * from the public record resigns, by the offices engine's own rule, and holds
 * no office afterward. Their page opens and doesn't say they serve in one.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { knownCard } from "../../../src/bench/card";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  allTerms,
  servingTermsOf,
  vacateSeat,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { publicKnowledgeOf } from "../../../src/core2/past-public";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`opens the page of someone who has left office (seed ${seed})`, () => {
  setBookkeeping(false);
  const place = drawPlace(seed, "former-official-page");
  const where = `${place.name} (${place.key}), seed ${seed}`;
  const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const viewer = playerId!;
  // Every official the player knows from the public record, one after another.
  const known = (allTerms(api) as unknown as TermRow[]).filter(
    (term) =>
      term.status === "serving" &&
      term.personId &&
      term.personId !== viewer &&
      core.people.has(term.personId) &&
      publicKnowledgeOf(api, viewer, term.personId)?.serviceStart,
  );
  const openOffices = (id: string) =>
    knownCard(core, viewer, id)!.offices.filter((row) => row.to === null);
  const left: string[] = [];
  for (const { personId, seatId } of known) {
    const id = personId!;
    expect(openOffices(id), `${where}: ${seatId} in office`).not.toEqual([]);
    vacateSeat(api, seatId, "resigned");
    if (servingTermsOf(api, id).length) continue;
    expect(openOffices(id), `${where}: ${seatId} after leaving`).toEqual([]);
    left.push(seatId);
  }
  process.stdout.write(`${where}: left ${left.join(", ")}\n`);
  expect(left.length, `${where}: nobody left office`).toBeGreaterThan(0);
}, 200_000);
