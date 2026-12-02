import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { memberKey, members } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import { followedBills } from "../../../src/bench/bill-stage";
import { seatAct, seatView } from "../../../src/bench/legislature";

// Two local bodies number their own ordinances alike ("Ordinance 2025-3" of
// the council and of the county board), so the paper's "defeated" and the
// Bills list's "enacted" were about two different bodies' bills with one name
// (owner's replay, Renee Okafor, Marietta OH, Dec 1, 2026). The list's row
// now carries the body that has the bill. The oracle is the bill's own office
// row, read from the offices table, not through the list's helper. A place is
// drawn on a seed nobody chose; a place that cannot seat a bill in two bodies
// is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it(`the Bills list names the body that has each bill, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < 12; draw += 1) {
      const place = drawPlace(seed, `bill-follow-body:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(world.core);
      const offices = api
        .moduleState("core2-offices-v1")
        .table("offices")
        .rows() as unknown as {
        id: string;
        kind: string;
        bodyName?: string;
        governmentName?: string;
        title?: string;
      }[];
      const drafted: { id: string; officeId: string }[] = [];
      for (const kind of ["council", "county-board", "township-board"]) {
        const office = offices.find((o) => o.kind === kind);
        if (!office) continue;
        const seated = members(api, office.id);
        if (seated.length < 3) continue;
        const sponsor = memberKey(seated[0]!);
        const wage = seatView(world.core, sponsor).amounts.find(
          (a) => a.series === "minimum-wage",
        );
        try {
          const bill = seatAct(world.core, sponsor, {
            kind: "draft",
            officeId: office.id,
            series: "minimum-wage",
            value: (wage?.current ?? 0) + 200,
          }) as { id: string; status: string };
          if (bill.status === "drafted")
            drafted.push({ id: bill.id, officeId: office.id });
        } catch {
          continue;
        }
      }
      if (drafted.length < 2) {
        passedOver.push(`${where}: ${drafted.length} bodies took a bill`);
        continue;
      }
      const rows = followedBills(world.core);
      for (const bill of drafted) {
        const row = rows.find((r) => r.id === bill.id);
        const office = offices.find((o) => o.id === bill.officeId)!;
        expect(row, `${where}: the bill is followed`).toBeTruthy();
        expect(
          row!.body,
          `${where}: the row for ${row!.number} does not name its body`,
        ).toBe(office.bodyName ?? office.title);
      }
      expect(
        new Set(drafted.map((b) => rows.find((r) => r.id === b.id)!.body)).size,
        `${where}: two bodies' bills read as one`,
      ).toBe(drafted.length);
      return;
    }
    throw new Error(`no drawn place had two bodies: ${passedOver.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
