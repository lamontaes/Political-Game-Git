import { expect, it } from "vitest";
import { billCatalog, provisionFor } from "../../../src/core2/bill-catalog";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  billOf,
  bodyOf,
  castMemberVote,
  draftBill,
  holdVote,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import {
  deskWaiting,
  decideDesk,
  officeActsOf,
  setStops,
} from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";

const PLACE = {
  key: "2104816",
  name: "Bedford, Kentucky",
  seed: "32c170e3abe9f5f7feb31111bbc126194618a4cd9a3170a4679fe58824228764",
};

type Stop = {
  kind?: string;
  pauseId?: string;
  stop?: {
    modules?: { reasonKey: string; moduleId: string; recordId?: string }[];
  };
};

it(`the mayor signs the bill at the desk: ${PLACE.name}, seed ${PLACE.seed}`, () => {
  const bookkeeping = setBookkeeping(false);
  const world = buildBenchWorld(PLACE.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE.key,
  });
  const core = world.core;
  const api = coreAPI(core);
  const seats = townSeats(api);
  const mayor = seats.find(
    (r) => r.office.kind === "mayor" && r.holder?.personId,
  )!.holder!.personId! as PersonId;
  const council = seats.find(
    (r) =>
      r.office.level === "city" &&
      r.office.kind !== "mayor" &&
      bodyOf(api, r.office.id) &&
      members(api, r.office.id).length >= 3,
  )!.office;
  fillInPerson(core, mayor);
  const player = new BenchPlayer(core, world.director);
  player.select(mayor);
  player.advance("day");
  const packet = () => player.packet as Stop | undefined;
  const resume = () => {
    const open = packet();
    if (open?.kind === "stop")
      player.resume({ kind: "stop", pauseId: open.pauseId! });
    else if (open?.kind === "choice")
      player.resume({ kind: "own-choice", pauseId: open.pauseId! });
  };
  for (let i = 0; i < 6 && packet()?.kind; i += 1) resume();

  const ids = members(api, council.id).map(memberKey);
  const sponsor = ids.find((id) => id !== mayor)!;
  const policies = billCatalog(api, "city")
    .flatMap((s) => s.topics.flatMap((t) => t.policies))
    .filter((p) => p.kind === "policy-question" && p.authority.allowed);
  const policy = policies[0]!;
  const bill = draftBill(api, {
    bodyOfficeId: council.id,
    sponsorId: sponsor,
    provisions: [provisionFor({ policyId: policy.id, operation: "enact" })],
  });
  for (const id of ids) castMemberVote(api, bill.id, id, "yes");
  expect(holdVote(api, bill.id).status).toBe("awaiting-signature");

  const reasons = () => (packet()?.stop?.modules ?? []).map((m) => m.reasonKey);
  let guard = 0;
  while (guard++ < 12 && !reasons().includes("office-day.desk")) {
    if (packet()?.kind === "stop" || packet()?.kind === "choice") resume();
    else player.advance("day");
  }
  expect(reasons()).toContain("office-day.desk");
  expect(deskWaiting(api).map((b) => b.id)).toContain(bill.id);
  decideDesk(api, bill.id, true);
  resume();
  // Signed through the desk: the act is the mayor's own, the bill is off the
  // desk, and the next stop is not the desk's.
  expect(["signed", "enacted"]).toContain(billOf(api, bill.id).status);
  expect(
    officeActsOf(api, mayor)
      .filter((a) => a.recordId === bill.id)
      .map((a) => a.kind),
  ).toEqual(["sign"]);
  expect(deskWaiting(api).map((b) => b.id)).not.toContain(bill.id);
  // Three days on, the desk never holds the clock for it.
  for (let day = 0; day < 3; day += 1) {
    if (packet()?.kind === "stop" || packet()?.kind === "choice") {
      expect(
        reasons(),
        `${PLACE.name}: the desk held a signed bill`,
      ).not.toContain("office-day.desk");
      resume();
    } else player.advance("day");
  }
  expect(reasons()).not.toContain("office-day.desk");
  process.stdout.write(
    `VISIT-IS-DESK ${PLACE.name}: ${bill.id} ${billOf(api, bill.id).status} after signing at the desk\n`,
  );

  // The desk stop switched off: the visit does not stop the day either, and
  // nothing is signed or vetoed for the player (owner's card, Nov 14, 02:03Z;
  // Account lead, Nov 14). The bill waits on the desk for its deadline.
  setStops(api, mayor, { desk: false });
  const away = draftBill(api, {
    bodyOfficeId: council.id,
    sponsorId: sponsor,
    provisions: [
      provisionFor({ policyId: policies[1]!.id, operation: "enact" }),
    ],
  });
  for (const id of ids) castMemberVote(api, away.id, id, "yes");
  expect(holdVote(api, away.id).status).toBe("awaiting-signature");
  for (let day = 0; day < 4; day += 1) {
    const stopped = (packet()?.stop?.modules ?? []).filter(
      (m) =>
        m.reasonKey === "office-day.desk" ||
        (m.recordId ?? "").includes(`bill-presented:${away.id}`),
    );
    expect(
      stopped,
      `${PLACE.name}: stopped with the desk switched off ${JSON.stringify(stopped)}`,
    ).toEqual([]);
    if (packet()?.kind === "stop" || packet()?.kind === "choice") resume();
    else player.advance("day");
  }
  const staged = world.director.ledger.people
    .get(mayor)!
    .schedule.find((row) => row.momentId.includes(`bill-presented:${away.id}`));
  expect(
    staged?.outcome,
    `${PLACE.name}: the visit with the switch off`,
  ).not.toBe("scene-now");
  expect(
    officeActsOf(api, mayor).filter((a) => a.recordId === away.id),
    `${PLACE.name}: decided for the player with the desk switched off`,
  ).toEqual([]);
  expect(billOf(api, away.id).status).toBe("awaiting-signature");
  process.stdout.write(
    `VISIT-SWITCH-OFF ${PLACE.name}: ${away.id} still ${billOf(api, away.id).status}, visit ${staged?.outcome ?? "not staged"}\n`,
  );
  setBookkeeping(bookkeeping);
}, 120_000);
