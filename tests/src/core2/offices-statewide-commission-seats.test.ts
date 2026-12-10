/**
 * O6: statewide multi-seat commissions and boards create every seat from the
 * state record, each with its own seat row, distinct serving holder, and
 * staggered election cycles when staggered.
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import stateOfficeResearch from "../../../data/research/offices/state-offices.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  OFFICES_MODULE_ID,
  type OfficeInput as OfficeRow,
  type SeatInput as SeatRow,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";

interface ResearchExecutive {
  readonly key: string;
  readonly title: string;
  readonly seats?: number;
  readonly staggered?: boolean;
}

const PLACES = (
  stateOfficeResearch as unknown as {
    places: Record<string, { executives?: readonly ResearchExecutive[] }>;
  }
).places;

function multiSeatExecutivesOf(stateKey: string): readonly ResearchExecutive[] {
  return (PLACES[stateKey]?.executives ?? []).filter((e) => (e.seats ?? 1) > 1);
}

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const MAX_DRAWS = 40;

it("builds every seat, distinct serving holder, and staggered cycle for a drawn state's multi-seat board", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "o6-statewide-commission-seats");
    const expectedBoards = multiSeatExecutivesOf(place.state);
    if (expectedBoards.length === 0) {
      passedOver.push(
        `${place.name} (${place.state}, ${placeSeed}): no multi-seat statewide board in record`,
      );
      continue;
    }

    const world = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const state = api.moduleState(OFFICES_MODULE_ID);
    const offices = state.table("offices");
    const seats = state.table("seats");
    const terms = state.table("terms");

    for (const board of expectedBoards) {
      const officeId = `office:${place.state}:${board.key}`;
      const office = offices.get(officeId) as OfficeRow | undefined;
      expect(
        office,
        `${place.name} (${placeSeed}): missing ${officeId}`,
      ).toBeDefined();
      expect(office!.seats, `${place.name} (${placeSeed}): ${officeId}`).toBe(
        board.seats,
      );
      if (board.staggered !== undefined) {
        expect(
          office!.staggered,
          `${place.name} (${placeSeed}): ${officeId} staggered`,
        ).toBe(board.staggered);
      }

      const seatRows = (seats.rows() as unknown as SeatRow[]).filter(
        (s) => s.officeId === officeId,
      );
      expect(
        seatRows.length,
        `${place.name} (${placeSeed}): ${officeId} seat rows`,
      ).toBe(board.seats);
      expect(
        new Set(seatRows.map((s) => s.id)).size,
        `${place.name} (${placeSeed}): ${officeId} distinct seat ids`,
      ).toBe(board.seats);

      const allTerms = terms.rows() as unknown as TermRow[];
      const holders = new Set<string>();
      for (const seat of seatRows) {
        const serving = allTerms.filter(
          (t) => t.seatId === seat.id && t.status === "serving",
        );
        expect(
          serving.length,
          `${place.name} (${placeSeed}): ${seat.id} serving term`,
        ).toBe(1);
        const term = serving[0]!;
        const holderKey =
          term.personId ?? `${term.id}:${term.namedOfficial?.name ?? ""}`;
        expect(
          holderKey.length,
          `${place.name} (${placeSeed}): ${seat.id} holder identity`,
        ).toBeGreaterThan(0);
        holders.add(holderKey);
      }
      expect(
        holders.size,
        `${place.name} (${placeSeed}): ${officeId} distinct holders`,
      ).toBe(board.seats);

      if (board.staggered) {
        const years = new Set(
          seatRows
            .map((s) => s.electionYear)
            .filter((y): y is number => typeof y === "number"),
        );
        expect(
          years.size,
          `${place.name} (${placeSeed}): ${officeId} staggered election years`,
        ).toBeGreaterThan(1);
      }
    }

    witnessed = `${place.name} (${place.state}, ${placeSeed}): ${expectedBoards
      .map((b) => `${b.key}=${b.seats}`)
      .join(", ")}`;
    console.info(
      `[O6] witnessed ${witnessed} (passedOver=${passedOver.length})`,
    );
  }

  expect(
    witnessed,
    `No drawn state with a multi-seat board in ${MAX_DRAWS} draws (baseSeed=${baseSeed}). Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 120_000);
