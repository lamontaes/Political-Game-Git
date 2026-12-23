// @vitest-environment node
// While a duty waits on the player, the people on screen are the people it is with. A mayor was
// asked about office hours with three residents beside the faces of three coworkers. Places are
// drawn on a seed nobody chose; GOLDEN_PATH_SEED replays a run.
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { executiveOf } from "../../../src/bench/budget";
import { benchRequest } from "../../../src/bench/handler";
import { governmentFor, ordersView } from "../../../src/bench/office";
import { officeCases } from "../../../src/bench/office-cases";
import { sceneNow, state } from "../../../src/bench/session-state";
import { actRow } from "../../../src/bench/ui/office-screen.mjs";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { CASES_MODULE_ID } from "../../../src/core2/modules/constituent-cases";
import { setStops } from "../../../src/core2/modules/office-day";
import {
  isOutsideOffice,
  officeById,
  OFFICES_MODULE_ID,
  servingTermsOf,
} from "../../../src/core2/modules/offices";
import {
  legislativeLeaders,
  stateDaysAhead,
} from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import {
  leaveAll,
  playAs,
  playDays,
  type OfficePlay,
} from "../../support/office-play";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

afterEach(() => {
  state.core = undefined;
  state.player = undefined;
});

type Row = ReturnType<typeof ordersView>[number];

/** Who the records say a duty is with. */
const recorded = {
  mayor: {
    stop: "office-hours",
    is: (row: Row) => row.order === "office-hours",
    who: (core: CoreState, personId: string) =>
      officeCases(core, personId).map((row) => row.personId),
  },
  governor: {
    stop: "legislative-leaders",
    is: (row: Row) => row.kind === "legislative-leaders",
    who: (core: CoreState, personId: string) => {
      const api = coreAPI(core);
      const office = servingTermsOf(api, personId)
        .map((term) => officeById(api, term.officeId)!)
        .find((row) => row.kind === "governor")!;
      return legislativeLeaders(api, office.jurisdiction);
    },
  },
} as const;

/**
 * Two residents the mayor neither lives nor works with bring a case. Six weeks can pass in a small
 * town with nobody at office hours, so this places them, as office-day-cases.test.ts does; it
 * proves who is shown, not that people come (office-duty-answer.browser.mjs plays to that).
 */
function bringTwo({ core, personId, where }: OfficePlay) {
  const me = core.people.get(personId)!;
  const residents = [...core.people.values()]
    .filter(
      (row) =>
        row.alive &&
        row.tier !== "husk" &&
        row.id !== personId &&
        row.householdId !== me.householdId &&
        (!row.jobId || row.jobId !== me.jobId),
    )
    .slice(-2);
  expect(residents.length, where).toBe(2);
  for (const { id } of residents)
    coreAPI(core)
      .moduleState(CASES_MODULE_ID)
      .table("cases")
      .put({
        id: `case:${id}:${core.date}`,
        personId: id,
        officialId: personId,
        problem: "looking-for-work",
        severity: 0.5,
        standing: 0,
        facts: { cushionMonths: 1 },
        opened: core.date,
        respondBy: addDays(makeIsoDate(core.date), 60),
        status: "open",
        handledBy: null,
        outcome: null,
      } as never);
}

/** Plays drawn places until the duty with people stops the player; `at` runs while it does. */
function untilAsked(
  role: keyof typeof recorded,
  at: (play: OfficePlay, who: readonly string[]) => void,
): OfficePlay {
  const passed: string[] = [];
  for (let draw = 0; draw < 4; draw += 1) {
    // A governor whose legislature sits: their own calendar has the leaders' meeting.
    const play = playAs(
      role,
      `${seed}:${draw}`,
      (core, id) =>
        role === "mayor" ||
        stateDaysAhead(
          coreAPI(core),
          id,
          core.date,
          addDays(makeIsoDate(core.date), 14),
        ).some((entry) => entry.kind === "legislative-leaders"),
    );
    const { core, personId, player, where } = play;
    state.core = core;
    state.player = player;
    // A leaders' meeting stops only the governor who asks it to.
    const { stop } = recorded[role];
    setStops(coreAPI(core), personId, { [stop]: true });
    if (role === "mayor") bringTwo(play);
    let met = false;
    for (let day = 0; day < 42 && !met; day += 1)
      playDays(play, 1, () => {
        const waiting = ordersView(core);
        const who = [...new Set(recorded[role].who(core, personId))];
        if (
          !met &&
          who.length &&
          waiting.some((row) => row.answers.length && recorded[role].is(row)) &&
          !waiting.some((row) => row.order === "talk-to-colleague")
        ) {
          met = true;
          at(play, who);
        }
        leaveAll(play);
        // Answered: whoever it was with is not kept in the room.
        expect(sceneNow(core, personId).why, where).not.toBe("office-duty");
      });
    if (met) return play;
    passed.push(where);
  }
  throw new Error(`Nobody was waiting in ${passed.join("; ")}`);
}

describe("a duty waiting on the player", () => {
  it.each(["mayor", "governor"] as const)(
    `shows the people it is with, and only while it holds the clock (%s, draw ${seed})`,
    (role) => {
      untilAsked(role, (play, who) => {
        const { people, more } = sceneNow(play.core, play.personId);
        const shown = people.map((row) => row.personId);
        expect(shown.length + more, play.where).toBe(who.length);
        expect(
          shown.filter((id) => !who.includes(id)),
          play.where,
        ).toEqual([]);
        for (const row of people) expect(row.name, play.where).toMatch(/\S \S/);
      });
    },
    400_000,
  );

  it(`no longer waiting, shows what is when pressed (draw ${seed})`, async () => {
    const { core, personId, where, player } = playAs("mayor", `${seed}:twice`);
    state.core = core;
    state.player = player;
    expect(personId, where).toBeTruthy();
    const reply = await benchRequest(
      "POST",
      new URL("http://bench/api/orders?entryId=gone&how=issue"),
      {} as never,
    );
    expect(reply.status, where).toBe(200);
    expect(JSON.parse(String(reply.body)), where).toEqual(ordersView(core));
  }, 200_000);
});

describe("what the office screens can't find is an error", () => {
  it.each(["mayor", "governor"] as const)(
    `a head of government with no government (%s, draw ${seed})`,
    (role) => {
      const { core, personId, where } = playAs(role, `${seed}:books`);
      const api = coreAPI(core);
      expect(executiveOf(core, personId).size, where).toBe(1);
      expect(() => governmentFor(api, "nowhere")).toThrow("nowhere");
      const office = servingTermsOf(api, personId)
        .map((term) => officeById(api, term.officeId)!)
        .find((row) => row.kind === role)!;
      const offices = api.moduleState(OFFICES_MODULE_ID).table("offices");
      const put = (jurisdiction: string) =>
        offices.put({ ...office, jurisdiction } as never);
      put("nowhere");
      expect(() => executiveOf(core, personId), where).toThrow("nowhere");
      // The world keeps one state's books: another state's governor has none here to set.
      if (role === "governor") {
        const elsewhere = ["US-OH", "US-GU"].find((key) =>
          isOutsideOffice(api, { ...office, jurisdiction: key }),
        )!;
        put(elsewhere);
        expect(executiveOf(core, personId).size, where).toBe(0);
      }
    },
    200_000,
  );

  it("a missed vote with no words for why", () => {
    const row = (detail: string) =>
      actRow({ how: "absent", detail }, controls.officeStops);
    for (const why of ["stop-off", "district"]) expect(row(why)).toBeTruthy();
    expect(() => row("no-such-reason")).toThrow("no-such-reason");
  });
});
