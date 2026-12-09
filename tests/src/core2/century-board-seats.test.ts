/**
 * E26: the century runs each seat of a statewide board (a commission of five) as its own race,
 * keyed by the offices engine's seat id the way a legislature's seats are, so each seat's
 * day-one holder, career and last result are its own and the boards' seats no longer share one
 * race. Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import stateOfficeResearch from "../../../data/research/offices/state-offices.json" with { type: "json" };
import statewideParties from "../../../data/research/offices/statewide-executive-parties-2026.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  centuryCongressSeat,
  centurySeatRace,
} from "../../../src/core2/modules/elections";
import {
  OFFICES_MODULE_ID,
  type OfficeInput as OfficeRow,
  type SeatInput as SeatRow,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";

interface ResearchExecutive {
  readonly key: string;
  readonly seats?: number;
}

const PLACES = (
  stateOfficeResearch as unknown as {
    places: Record<string, { executives?: readonly ResearchExecutive[] }>;
  }
).places;
const PARTISAN = (
  statewideParties as unknown as {
    places: Record<string, Record<string, { partisanElection?: boolean }>>;
  }
).places;

/** A state's boards of several seats that its voters elect on a party ballot. */
function partisanBoardsOf(stateKey: string): readonly ResearchExecutive[] {
  return (PLACES[stateKey]?.executives ?? []).filter(
    (e) => (e.seats ?? 1) > 1 && PARTISAN[stateKey]?.[e.key]?.partisanElection,
  );
}

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const MAX_DRAWS = 40;

it("each seat of a drawn state's partisan board is its own century race, and the world seats it from that race", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "e26-century-board-seats");
    const boards = partisanBoardsOf(place.state);
    if (boards.length === 0) {
      passedOver.push(
        `${place.name} (${place.state}, ${placeSeed}): no board of several seats on a party ballot`,
      );
      continue;
    }

    const opening = gameStartDate();
    const world = buildBenchWorld(placeSeed, opening, {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const state = api.moduleState(OFFICES_MODULE_ID);
    const offices = state.table("offices");
    const seatRows = state.table("seats").rows() as unknown as SeatRow[];
    const terms = state.table("terms").rows() as unknown as TermRow[];

    let checked = 0;
    const noElection: string[] = [];
    for (const board of boards) {
      const officeId = `office:${place.state}:${board.key}`;
      const office = offices.get(officeId) as OfficeRow;
      const mine = seatRows.filter((s) => s.officeId === officeId);
      const at = `${place.name} (${placeSeed}) ${officeId}`;
      expect(mine.length, `${at}: seat rows`).toBe(board.seats);

      const century = mine.map((seat) => ({
        seat,
        held: centuryCongressSeat(core.seed, opening, office, seat),
      }));
      // Each seat is its own century seat, under its own id.
      for (const { seat, held } of century) {
        expect(held, `${at}: ${seat.id} has no century seat`).toBeDefined();
        expect(held!.key, `${at}: ${seat.id} key`).toBe(seat.id);
      }
      expect(
        new Set(century.map((c) => c.held!.holderId)).size,
        `${at}: one century holder per seat`,
      ).toBe(board.seats);

      for (const { seat, held } of century) {
        // The year the seat's last race fell: its serving term's own record.
        const serving = terms.find(
          (t) => t.seatId === seat.id && t.status === "serving",
        );
        expect(serving, `${at}: ${seat.id} serving term`).toBeDefined();
        const elected = serving!.elected;
        if (!elected) {
          // A term the offices engine reads as beginning after the opening (a board's inaugural
          // day the day after the game starts) has no election behind it yet.
          noElection.push(`${seat.id} (term from ${serving!.startDate})`);
          continue;
        }
        checked += 1;
        const race = centurySeatRace(
          core.seed,
          office,
          seat,
          Number(elected.date.slice(0, 4)),
        );
        expect(
          race,
          `${at}: ${seat.id} century race of ${elected.date}`,
        ).toBeDefined();
        // Its last result is the century's race for this seat (record id), not another seat's.
        expect(race!.id, `${at}: record id`).toBe(
          `century:${seat.id}:${elected.date.slice(0, 4)}`,
        );
        expect(elected.share, `${at}: ${seat.id} last result`).toBe(
          race!.winnerShare,
        );
        // The holder's terms are the century's for this seat.
        expect(
          held!.races.length,
          `${at}: ${seat.id} races kept`,
        ).toBeGreaterThan(0);
      }

      // No two races of one board count alike (seats elected in the same year included): each
      // seat's kept races are its own counts, so no winning share repeats across the board.
      const shares = century.flatMap((c) =>
        c.held!.races.map((race) => race.winnerShare),
      );
      expect(
        new Set(shares).size,
        `${at}: a winning share repeats across the board's seats (shared race)`,
      ).toBe(shares.length);
    }

    if (checked === 0) {
      passedOver.push(
        `${place.name} (${place.state}, ${placeSeed}): no board seat has an election behind its term (${noElection.join(", ")})`,
      );
      continue;
    }
    witnessed = `${place.name} (${place.state}, ${placeSeed}): ${boards
      .map((b) => `${b.key}=${b.seats}`)
      .join(", ")}`;
    console.info(
      `[E26] witnessed ${witnessed} (passedOver=${passedOver.length})`,
    );
  }

  expect(
    witnessed,
    `No drawn state with a partisan board of several seats in ${MAX_DRAWS} draws (baseSeed=${baseSeed}). Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 300_000);
