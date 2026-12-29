import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { handleDev } from "../../../src/bench/dev-api";
import { loadDevViews } from "../../../src/bench/dev-views";
import { seatCoveringTown } from "../../../src/core2/office-day-state";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { votesOn } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../../src/core2/types";
const DRAWS = 6;
function request(method: string, input?: unknown): IncomingMessage {
  const text = input === undefined ? "" : JSON.stringify(input);
  return {
    method,
    async *[Symbol.asyncIterator]() {
      if (text) yield text;
    },
  } as unknown as IncomingMessage;
}

/**
 * The state House case, labeled: forced through dev mode, in a drawn place.
 * Both asks come from the scene view's force control (POST
 * scene-trace/force, the `sought` recipe in dev-force-legislature.ts), which
 * writes only through the legislature's own calls: the player's bill one
 * vote short, the player's count asking the colleague whose vote it needs,
 * their no at the roll; then a bill of theirs with the player's yes, and the
 * player's next bill on the same question, where the count asks them again.
 * A drawn state House holds this rarely in a played year (one in nine at 12
 * drafts, Backlog's measure on #10377, Dec 10), so the case is brought about
 * rather than waited for. A place where the force cannot run is passed over
 * by name with its reason; a second ask the scene does not remember fails.
 */
it(
  "a colleague asked again for their vote is the same colleague who voted no (a drawn state House, both asks forced through dev mode)",
  { timeout: 1_300_000 },
  async () => {
    const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    setBookkeeping(false);
    await loadDevViews();
    const passed: string[] = [];
    for (let attempt = 0; attempt < DRAWS; attempt += 1) {
      const place = drawPlace(seed, `vote-asked-again:${attempt}`);
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      let world: ReturnType<typeof buildBenchWorld>;
      try {
        world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        // A place where no player can live is passed over by name
        // (drawn-place-tests).
        if (!(error instanceof NoPlayerHereError)) throw error;
        passed.push(`${where}: ${error.message}`);
        continue;
      }
      const { core, director } = world;
      const api = coreAPI(core);
      if (!seatCoveringTown(api, "legislator")) {
        passed.push(`${where}: no state House seat covers the town`);
        continue;
      }
      const player = world.playerId as PersonId;
      director.watch(core, player);
      const asks: CoreEventInput[] = [];
      api.subscribeEvents("vote-asked-again", ["vote-ahead"], (_, e) => {
        if (e.facts?.askerId === player) asks.push(e);
      });
      const force = async () => {
        let answer: { status: number; value: unknown } | undefined;
        await handleDev(
          request("POST", { typeKey: "vote-sought" }),
          new URL("http://bench/api/dev/scene-trace/force"),
          (status, value) => (answer = { status, value }),
          () => ({ core, director, placeId: world.placeId }),
        );
        expect(
          answer!.status,
          `${where}: ${JSON.stringify(answer!.value)}`,
        ).toBe(200);
        return answer!.value as { why: string | null; written: string[] };
      };

      // The first ask, which the colleague answers with their no at the roll.
      const first = await force();
      if (first.why) {
        passed.push(`${where}: the first ask: ${first.why}`);
        continue;
      }
      const firstAsk = asks.at(-1)!;
      const colleague = String(firstAsk.facts!.askedId);
      const firstBill = String(firstAsk.facts!.billId);
      for (
        let day = 0;
        day < 30 &&
        !votesOn(api, firstBill).some((v) => v.memberId === colleague);
        day += 1
      )
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const theirNo = votesOn(api, firstBill).find(
        (v) => v.memberId === colleague,
      )?.vote;
      if (theirNo !== "no") {
        passed.push(
          `${where}: the first bill's roll held no no from the colleague asked (${theirNo ?? "no roll in 30 days"})`,
        );
        continue;
      }

      // The second ask: a bill of theirs with the player's yes, then the
      // player's next bill on the same question.
      const second = await force();
      if (second.why) {
        passed.push(`${where}: the second ask: ${second.why}`);
        continue;
      }
      const e = asks.at(-1)!;
      expect(
        e.facts?.askedId,
        `${where}: the second ask goes to the colleague asked first`,
      ).toBe(colleague);
      const entry = director.ledger.people
        .get(player)!
        .schedule.find((row) => row.momentId.includes(e.id));
      expect(entry, `${where}: the second ask is staged`).toBeTruthy();
      process.stdout.write(
        `VOTE ASKED AGAIN FORCED ${where} after ${passed.length} places passed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(
      `no drawn state House could host the forced second ask in ${DRAWS} places (seed ${seed}): ${passed.join("; ")}`,
    );
  },
);
