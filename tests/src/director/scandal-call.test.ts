import { expect, it } from "vitest";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  BRIBE_OFFERED,
  considerBribe,
  crimeRecord,
} from "../../../src/core2/modules/corruption";
import {
  leakToReporter,
  outletsHere,
  PRESS_EXPOSED,
  PRESS_MODULE_ID,
  townOutlet,
} from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
const PLACE = "1930630";
const SEED = "reporters-call-1";
it("a scandal call precedes publication on the recorded date (Gilbert IA, seed reporters-call-1)", () => {
  setBookkeeping(false);
  const { core, director } = buildBenchWorld(SEED, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE,
  });
  const api = coreAPI(core);
  const member = [...core.people.values()]
    .filter((p) => p.alive && p.id.startsWith("person_"))
    .sort((a, b) => a.id.localeCompare(b.id))
    .find((p) => seatView(core, p.id).bodies.length > 0);
  expect(member, "a resident member of a body").toBeTruthy();
  const me = member!.id as PersonId;
  core.playerId = me;
  director.watch(core, me);
  const seat = seatView(core, me);
  const body = seat.bodies[0]!;
  let bill = { id: "", status: "blocked" };
  for (const question of [...seat.questions].slice(0, 6)) {
    if (bill.status !== "blocked") break;
    bill = seatAct(core, me, {
      kind: "draft",
      officeId: body.officeId,
      question,
      value: 1,
    }) as { id: string; status: string };
  }
  expect(bill.status).not.toBe("blocked");
  // The richest neighbor who is not on the paper's staff offers.
  const staff = new Set(outletsHere(api).flatMap((row) => row.reporterIds));
  const offerer = townResidentsByCash(core, coreAPI(core)).filter(
    (p) =>
      p.alive &&
      p.id !== me &&
      p.placeId === member!.placeId &&
      !staff.has(p.id),
  )[0]!;
  const offered = considerBribe(api, {
    offererId: offerer.id,
    officialId: me,
    stakeMinor: offerer.liquidMinor * 1000,
    subjectId: bill.id,
    pick: { offer: true },
  });
  expect(offered?.pending).toBe(true);
  // The player takes it in the offer scene.
  api.emit({
    id: `scene.reply:exposed-test:${offered!.id}`,
    date: core.date,
    kind: "scene.reply",
    personIds: [me, offerer.id],
    placeId: member!.placeId,
    facts: {
      typeKey: "bribe-offer",
      causeId: `${BRIBE_OFFERED}:${offered!.id}`,
      ending: "took-it",
    },
    source: { tag: "SOURCED", asOf: core.date, citation: "test" },
  });
  expect(crimeRecord(api, offered!.id)?.taken).toBe(true);
  // The town paper's reporter, who covers the council.
  const reporterId = townOutlet(api)!.reporterIds[0]!;
  const tip = leakToReporter(api, {
    leakerId: offerer.id,
    reporterId,
    crimeId: offered!.id,
  });
  expect(tip.exposedId, `dig ${tip.dig} run ${tip.run}`).toBeTruthy();
  const exposedId = [...(core.logByKind.get(PRESS_EXPOSED) ?? [])].find((id) =>
    String(id).includes(offered!.id),
  );
  expect(exposedId).toBeTruthy();
  // The paper holds the story for the call: nothing is printed yet.
  const tips = api.moduleState(PRESS_MODULE_ID).table("tips");
  const held = tips.get(offered!.id) as unknown as Record<string, unknown>;
  expect(held.storyId, "held for comment").toBeFalsy();
  // The day is measured as play measures it for a player on the clock (the
  // leak here comes between days): the call is staged the day of the finding.
  director.stageOwnPress(core, me, String(exposedId));
  const entry = director.ledger.people
    .get(me)
    ?.schedule.find(
      (row) =>
        row.momentId.includes(String(exposedId)) &&
        row.bindings.some((b) => b.typeKey === "scandal"),
    );
  expect(entry, "the exposure stages the scandal call").toBeTruthy();
  // The call comes the day of the finding; the story runs on the day the
  // exposure names, after it.
  const runsOn = String(core.durableLog.get(String(exposedId))?.facts?.runsOn);
  expect((entry as unknown as { date: string }).date < runsOn).toBe(true);
  process.stdout.write(
    `DAYS found ${core.durableLog.get(String(exposedId))?.date}, call ${(entry as unknown as { date: string }).date}, runs ${runsOn}\n`,
  );
  expect(tips.get(offered!.id)?.storyId, "not before its day").toBeFalsy();
  advanceCore(core, runsOn);
  const ran = tips.get(offered!.id) as unknown as Record<string, unknown>;
  expect(ran.storyId, "runs on its day").toBeTruthy();
  process.stdout.write(`RAN ${String(ran.storyId)}\n`);
}, 60_000);
