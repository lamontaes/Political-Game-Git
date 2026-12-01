/**
 * A serving single-seat executive whose office has a "by-request" proposal right gets the
 * same draft menus a member gets, for the body that votes on their government's bills, and
 * sends a bill through `proposeAsExecutive` (the one engine): the member asked answers, and a
 * bill carried names the executive as its requester. Played in a place drawn from all 56 on a
 * seed nobody chose (GOLDEN_PATH_SEED pins one): each kind of executive the place has is
 * proved, read from its own records, and a place with no such executive is named and passed over.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { coreAPI } from "../../../src/core2/state";
import {
  proposalRight,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { isByRequest, seatAsk, seatView } from "../../../src/bench/legislature";

const OFFICES = "core2-offices-v1";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 4;
/** The executives the test proves: the kinds the pinned places held (a president has no draft menu yet). */
const KINDS = new Set(["mayor", "county-executive", "governor"]);

it(`executives with a proposal right get a draft menu and ask a member (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(seed, `executive-bill-menu:${draw}`);
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const offices = api.moduleState(OFFICES);
    const terms = offices.table("terms").rows() as unknown as {
      personId?: string;
      officeId: string;
      status: string;
    }[];
    // Every serving single-seat executive whose office has a by-request
    // right, one per kind, read from the place's own records.
    const found = new Map<string, string>();
    for (const term of terms) {
      const office = offices.table("offices").get(term.officeId) as
        { kind: string; seats: number; presidesOverBody?: boolean } | undefined;
      if (
        term.status === "serving" &&
        term.personId &&
        office &&
        office.seats < 2 &&
        !office.presidesOverBody &&
        proposalRight(api, office.kind).mode === "by-request" &&
        KINDS.has(office.kind) &&
        !found.has(office.kind)
      )
        found.set(office.kind, term.personId);
    }
    if (!found.size) {
      tried.push(`${where}: no serving executive with a by-request right`);
      continue;
    }
    for (const [kind, personId] of found) {
      const view = seatView(core, personId);
      const body = view.bodies.find((b) => "byRequest" in b && b.byRequest);
      expect(body, `${where}: a ${kind} gets no menu`).toBeDefined();
      const item = body!.menus.flatMap((menu) => menu.items)[0];
      expect(item, `${where}: the ${kind}'s menu is empty`).toBeDefined();
      expect(isByRequest(core, personId, body!.officeId), where).toBe(true);
      const result = seatAsk(core, personId, {
        officeId: body!.officeId,
        ...(item!.series
          ? { series: item!.series }
          : item!.question
            ? { question: item!.question }
            : { line: item!.line }),
        value: 1,
      });
      expect(result.asked.name, `${where}: who the ${kind} asked`).toBeTruthy();
      if (result.asked.carried) {
        const bill = api
          .moduleState("core2-legislature-v1")
          .table("bills")
          .get(String(result.asked.billId)) as unknown as
          (BillRow & { requestedBy?: string }) | undefined;
        expect(
          bill?.requestedBy,
          `${where}: the ${kind}'s bill names its requester`,
        ).toBe(personId);
      }
    }
    process.stdout.write(
      `EXECUTIVE MENU ${where}: ${[...found.keys()].join(", ")}; passed over: ${tried.join("; ") || "none"}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place had an executive with a by-request right (seed ${seed}): ${tried.join("; ")}`,
  );
}, 120_000);
