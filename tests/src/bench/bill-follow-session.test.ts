import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { followedBills } from "../../../src/bench/bill-stage";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { memberKey, members } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";

// A body restarts its bill numbers each session, so the Ohio House's "HB 3"
// of 2025 (signed) and "HB 3" of 2024 (failed) sat in the Bills list under
// one label (owner's replay, Renee Okafor, Marietta OH, Dec 1, 2026). The
// list's row now carries the session's year where its number and body repeat.
// The oracle is each row's own bill id, which carries the day it was
// introduced, read independently of the row's `session` field. A place is
// drawn on a seed nobody chose; a place whose followed bills repeat no
// number in one body is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it(`the Bills list tells two bills of one number and body apart, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < 12; draw += 1) {
      const place = drawPlace(seed, `bill-follow-session:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      // The clock moves four years on (a fixture: edge case only, the replay below is the played
      // proof), so the chamber's next bill opens a new session and its numbering restarts at the
      // first number, as it does at each session of a played world; the two sessions' first bills
      // share a label unless the row says the session.
      world.core.date = addDays(makeIsoDate(world.core.date), 4 * 365);
      const api = coreAPI(world.core);
      const lower = (
        api
          .moduleState("core2-offices-v1")
          .table("offices")
          .rows() as unknown as { id: string; kind: string }[]
      ).find((o) => o.kind === "legislature-lower");
      const seated = lower ? members(api, lower.id) : [];
      if (!lower || seated.length < 3) {
        passedOver.push(`${where}: no state lower chamber seated`);
        continue;
      }
      const sponsor = memberKey(seated[0]!);
      const wage = seatView(world.core, sponsor).amounts.find(
        (a) => a.series === "minimum-wage",
      );
      try {
        seatAct(world.core, sponsor, {
          kind: "draft",
          officeId: lower.id,
          series: "minimum-wage",
          value: (wage?.current ?? 0) + 200,
        });
      } catch {
        passedOver.push(`${where}: the chamber took no draft`);
        continue;
      }
      const rows = followedBills(world.core);
      const byLabel = new Map<string, typeof rows>();
      for (const row of rows) {
        const label = `${row.number}|${row.body}`;
        byLabel.set(label, [...(byLabel.get(label) ?? []), row]);
      }
      const repeated = [...byLabel.values()].filter(
        (group) => group.length > 1,
      );
      if (!repeated.length) {
        passedOver.push(`${where}: ${rows.length} bills, no repeated number`);
        continue;
      }
      for (const group of repeated) {
        const shown = group.map((row) =>
          [row.number, row.body, (row as { session?: number }).session].join(
            " · ",
          ),
        );
        expect(
          new Set(shown).size,
          `${where}: ${group.length} bills read alike in the list: ${shown.join(" | ")} (${group.map((row) => row.id).join(", ")})`,
        ).toBe(group.length);
        for (const row of group) {
          // A session opens in the year a bill was introduced or the year before (a biennial
          // block opened in the odd year), read from the bill's own id.
          const year = Number(/:(\d{4})-\d{2}-\d{2}:/.exec(row.id)?.[1]);
          const session = (row as { session?: number }).session;
          expect(
            session !== undefined && year - session >= 0 && year - session <= 1,
            `${where}: ${row.id} names a session of ${session}`,
          ).toBe(true);
        }
      }
      return;
    }
    throw new Error(
      `no drawn place repeated a bill number in one body: ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
