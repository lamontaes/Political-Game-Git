import {
  stateFloorHolds,
  voteOnStateFloor,
} from "../../../src/core2/office-day-state";
import { describe, expect, it } from "vitest";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  billOf,
  floorDateOf,
  memberKey,
  members,
  scheduleVote,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

const PLACES = [
  {
    name: "Manteca, California",
    key: "0645484",
    seed: "1d3c1565675eb7fdaa5cce928aac0adfa8c285360d51afaa62df423d33dbbfae",
  },
  {
    name: "Wilmont, Minnesota",
    key: "2770582",
    seed: "2cb5aaf15d55f6b06548834319221a87402931e3d1570c6e674f546d2ff2025f",
  },
  {
    name: "Wiggins, Colorado",
    key: "0884770",
    seed: "ae49513e298f622a71fda8adda6349ac0c00be6118d727dfce1779fc3546f57a",
  },
] as const;
const TYPE = "bill-sign-on";
function livePlayer(core: CoreState, player: PersonId, through: string) {
  let packet: ReturnType<typeof advancePlayerV1> | undefined = advancePlayerV1(
    core,
    {
      controlledPersonId: player,
      through: { date: makeIsoDate(through), minuteOfDay: 0 },
    },
  );
  while (packet && packet.kind !== "complete") {
    if (packet.kind === "stop")
      // A roll the player sits for holds their clock until they vote: the
      // player answers through the floor's own call, leaving it to their
      // character's own position.
      for (const billId of stateFloorHolds(coreAPI(core)))
        voteOnStateFloor(coreAPI(core), player, billId, "own");
    packet =
      packet.kind === "stop"
        ? resumePlayerV1(core, { kind: "stop", pauseId: packet.pauseId })
        : resumePlayerV1(core, {
            kind: "choice",
            pauseId: packet.pauseId,
            offerId: packet.offers[0]!.offerId,
          });
  }
}

describe("asking colleagues to sign on", () => {
  for (const place of PLACES)
    it(`the player drafts bills and the director stages sign-on asks (${place.name})`, () => {
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      setBookkeeping(false);
      const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const full = (officeId: string) =>
        members(api, officeId)
          .map(memberKey)
          .filter((id) => core.people.get(id)?.alive)
          .sort();
      const body = [
        ...new Map(
          townSeats(api)
            .filter(
              (row) =>
                row.office.level === "state" &&
                row.office.kind.startsWith("legislature-") &&
                full(row.office.id).length > 2,
            )
            .map((row) => [row.office.id, row.office] as const),
        ).values(),
      ].sort((a, b) => full(b.id).length - full(a.id).length)[0];
      expect(body, `${where}: a state chamber`).toBeTruthy();
      const player = full(body!.id)[0]! as PersonId;
      core.playerId = player;
      director.watch(core, player);
      const draft = (question: string) => {
        const drafted = seatAct(core, player, {
          kind: "draft",
          officeId: body!.id,
          question,
          value: 1,
        }) as { id: string };
        return billOf(api, drafted.id)?.authority.some((row) => !row.allowed)
          ? null
          : drafted.id;
      };
      // The earlier votes: the player's first bills, one on every question
      // the chamber can pass, go to the floor of the session's next sitting
      // (a bill the committee holds dies there, as it does in play).
      const questions = seatView(core, player).questions;
      const earlier = questions.map(draft).filter((id): id is string => !!id);
      for (const id of earlier) scheduleVote(api, id);
      const floor = earlier
        .map((id) => floorDateOf(api, id))
        .filter((date): date is string => !!date)
        .sort()
        .at(-1);
      expect(floor, `${where}: the bills have a sitting`).toBeTruthy();
      advanceCore(core, addDays(makeIsoDate(floor!), 1));
      // The player drafts a bill on every question the chamber can pass, and
      // goes to their colleagues the days after.
      const billIds = questions.map(draft).filter((id): id is string => !!id);
      for (const id of billIds)
        expect(billOf(api, id)?.cosponsors ?? [], where).toEqual([]);
      livePlayer(core, player, addDays(makeIsoDate(core.date), 2));

      const book = director.ledger.people.get(player)!;
      const staged = () =>
        book.schedule
          .filter((row) => row.bindings.some((b) => b.typeKey === TYPE))
          .flatMap((entry) => {
            const moment = book.momentsById.get(entry.momentId)!;
            const binding = entry.bindings.find((row) => row.typeKey === TYPE)!;
            return [
              { entry, unit: TYPE, causeId: moment.causeId },
              ...(binding.joined ?? []).map((row) => ({
                entry,
                unit: `${TYPE}|${row.causeId}`,
                causeId: row.causeId,
              })),
            ];
          });
      const units = staged();
      // The asks on the bills drafted before the earlier vote were played in
      // the days the test skipped; these are the asks on the new drafts.
      const fresh = new Set(billIds);
      units.splice(
        0,
        units.length,
        ...units.filter((row) =>
          fresh.has(core.durableLog.get(row.causeId)?.facts?.billId ?? ""),
        ),
      );
      expect(units.length, `${where}: the asks are staged`).toBeGreaterThan(0);
    }, 200_000);
});
