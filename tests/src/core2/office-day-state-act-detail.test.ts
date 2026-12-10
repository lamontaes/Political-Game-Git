/**
 * O3: state office-day acts keep a short engine key in `detail` (never JSON,
 * quotes, braces, or record ids), while full choice, recordIds and reasons
 * stay in `core2-office-day-state-v1.results`.
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  OFFICE_DAY_STATE_MODULE_ID,
  officeActsOf,
} from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, type CoreState } from "../../../src/core2/state";

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const STATE_KINDS = new Set([
  "floor-session",
  "committee",
  "caucus",
  "district-office",
  "interim-committee",
  "state-of-the-state",
  "executive-order",
  "appointment",
  "budget-proposal",
  "legislative-leaders",
  "clemency",
]);

const VALID_DETAILS = new Set([
  "attend:yes",
  "attend:no",
  "office-hours:yes",
  "office-hours:no",
  "clemency:yes",
  "clemency:no",
  "order:yes",
  "order:no",
  "order:revoke",
  "appointment:yes",
  "appointment:no",
  "address",
  "budget",
]);

const MAX_DRAWS = 12;
const PLAY_DAYS = 14;

it("records short engine keys (no braces, quotes, or record ids) in state office-day act details", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "o3-state-act-detail");
    const world = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const seat = townSeats(api).find(
      (s) =>
        s.office.level === "state" &&
        s.office.kind.startsWith("legislature-") &&
        s.holder?.personId,
    );
    if (!seat?.holder?.personId) {
      passedOver.push(
        `${place.name} (${placeSeed}): no seated state legislator`,
      );
      continue;
    }
    const holderId = seat.holder.personId;
    const player = new BenchPlayer(core, world.director);
    player.select(holderId);

    const end = new Date(
      Date.parse(`${core.date}T00:00:00Z`) + PLAY_DAYS * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);

    for (let guard = 0; guard < 300 && core.date < end; guard += 1) {
      if (player.pollingPlace) player.leavePolls();
      const packet = player.packet;
      if (packet?.kind === "stop") {
        player.resume({ kind: "stop", pauseId: packet.pauseId });
      } else if (packet?.kind === "choice") {
        player.resume({ kind: "own-choice", pauseId: packet.pauseId });
      } else {
        player.advance("day");
      }
    }

    const acts = officeActsOf(api, holderId).filter((a) =>
      STATE_KINDS.has(a.kind),
    );
    if (!acts.length) {
      passedOver.push(
        `${place.name} (${placeSeed}): 0 state office-day acts in ${PLAY_DAYS} days`,
      );
      continue;
    }

    const results = api
      .moduleState(OFFICE_DAY_STATE_MODULE_ID)
      .table("results");
    for (const act of acts) {
      expect(
        act.detail,
        `${place.name} (${placeSeed}): ${act.id} detail has braces or quotes`,
      ).not.toMatch(/[{}"']/);
      expect(
        act.detail,
        `${place.name} (${placeSeed}): ${act.id} detail contains a record id`,
      ).not.toMatch(/\b(official|office|bill|seat|session|person):/);
      expect(
        VALID_DETAILS.has(act.detail),
        `${place.name} (${placeSeed}): unexpected detail key "${act.detail}" for ${act.kind}`,
      ).toBe(true);
      expect(
        results.get(act.recordId),
        `${place.name} (${placeSeed}): full result row missing for ${act.recordId}`,
      ).toBeDefined();
    }

    witnessed = `${place.name} (seed ${placeSeed}, ${seat.office.title}): ${acts.length} state acts checked (kinds: ${[...new Set(acts.map((a) => a.kind))].join(", ")}; details: ${[...new Set(acts.map((a) => a.detail))].join(", ")})`;
  }

  process.stdout.write(
    `O3 witnessed: ${witnessed ?? "none"}\n` +
      (passedOver.length
        ? `O3 passed over:\n  ${passedOver.join("\n  ")}\n`
        : ""),
  );
  expect(
    witnessed,
    `No drawn place produced state acts. Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 300_000);
