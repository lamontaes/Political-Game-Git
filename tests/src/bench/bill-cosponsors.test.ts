import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  billOf,
  declinedAsks,
  draftBill,
  memberPosition,
  type Provision,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { billStage } from "../../../src/bench/bill-stage";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";

// The bill the player sponsors carries the members who signed on beside them: for the bill and close to
// the sponsor, by name on the paper.
// Each colleague asked gives their answer when the draft goes to them, on what they think of the bill:
// a yes puts their name on the paper and a no is kept as a turned-down ask.
// Pinned (Nov 16): the fixed seed draws Castle Dale, Utah (4910660) first for "cosponsors"; the player
// is the state senator who holds the town's upper-house seat.
const seed = "pin-bill-cosponsors";
const PLACE = {
  key: "4910660",
  name: "Castle Dale, Utah",
  seed: "81aaa5206046e0a83c9ad3165ef1c0c944d38d751017c0ac581cc6bc6b006829",
};
/** As many bills as the case drafted before (six drafts, 24 asks). */
const SIX = 6;

it("draws its pinned place from the fixed seed", () => {
  expect(drawPlace(`${seed}:0`, "cosponsors")).toMatchObject(PLACE);
});

describe(`cosponsors on the player's bill (seed ${seed})`, () => {
  it("names the members who signed on beside the player", () => {
    setBookkeeping(false);
    const world = buildBenchWorld(PLACE.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: PLACE.key,
    });
    const { core, director } = world;
    const api = coreAPI(core);
    const where = `${PLACE.name} (${PLACE.key}), seed ${PLACE.seed}`;
    const seat = townSeats(api).find((s) =>
      s.office.kind.startsWith("legislature-"),
    );
    const member = seat?.holder?.personId as PersonId | undefined;
    expect(member && core.people.has(member), `${where}: a member`).toBe(true);
    // The player takes the seat and lives their first day, as the old case did.
    const player = new BenchPlayer(core, director);
    player.select(member!);
    const first = core.date;
    for (let guard = 0; guard < 50 && core.date <= first; guard++) {
      const packet = player.packet;
      if (packet?.kind === "stop")
        player.resume({ kind: "stop", pauseId: packet.pauseId });
      else if (packet?.kind === "choice")
        player.resume({ kind: "own-choice", pauseId: packet.pauseId });
      else player.advance("day");
    }
    const drafted: string[] = [];
    let yes = 0;
    let no = 0;
    for (const question of PLATFORM_QUESTIONS) {
      const provision: Provision = {
        kind: "policy-question",
        question,
        value: 1,
      };
      // The draft reads the body's own level: a state member may set what
      // the state may (authorityFor reads a city's power, and after the
      // history from 1925 Utah preempts the six local ones the case drafted).
      if (drafted.length === SIX) break;
      const draft = draftBill(api, {
        bodyOfficeId: seat!.office.id,
        sponsorId: member!,
        provisions: [provision],
      });
      if (draft.status === "blocked") continue;
      drafted.push(draft.id);
      const names = billStage(core, draft.id, member!).cosponsors;
      const asked = [...core.durableLog.values()].filter(
        (event) =>
          event.kind === "sign-on-asked" && event.facts?.billId === draft.id,
      );
      const said = asked.map((event) => {
        const id = String(event.facts!.askedId);
        const backs = memberPosition(api, draft.id, id).total > 0;
        const signed = billOf(api, draft.id)!.cosponsors!.includes(id);
        const declined = declinedAsks(
          api,
          member!,
          id,
          seat!.office.id,
          "sign-on",
        ).some((row) => row.billId === draft.id);
        expect(signed, `${where}: ${id} on ${draft.number}`).toBe(backs);
        expect(declined, `${where}: ${id} on ${draft.number}`).toBe(!backs);
        return signed;
      });
      yes += said.filter(Boolean).length;
      no += said.filter((signed) => !signed).length;
      expect(names.length, where).toBe(said.filter(Boolean).length);
      expect(
        names.every((c) => c.name.length > 0),
        where,
      ).toBe(true);
      expect(draft.cosponsors, where).toEqual(
        billOf(api, draft.id)!.cosponsors,
      );
    }
    process.stdout.write(
      `cosponsors: ${where}, ${drafted.length} bills, ${yes} signed, ${no} said no\n`,
    );
    expect(yes, `${where}: a colleague says yes`).toBeGreaterThan(0);
    expect(no, `${where}: a colleague says no`).toBeGreaterThan(0);
  }, 45_000);
});
