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
import { dutiesWaiting, setStops } from "../../../src/core2/modules/office-day";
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
  fileABill,
  leaveAll,
  playAs,
  playDays,
  type OfficePlay,
  type OfficeRole,
} from "../../support/office-play";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

afterEach(() => {
  state.core = undefined;
  state.player = undefined;
});

type Row = ReturnType<typeof ordersView>[number];

/** Each duty with people: whether a row on the desk is it, and who the records say it is with. */
const recorded = {
  "office-hours": {
    is: (row: Row) => row.order === "office-hours",
    who: (core: CoreState, personId: string) =>
      officeCases(core, personId).map((row) => row.personId),
  },
  "talk-to-colleague": {
    is: (row: Row) => row.order === "talk-to-colleague",
    who: (core: CoreState, personId: string) =>
      dutiesWaiting(coreAPI(core), personId)
        .filter((duty) => duty.kind === "talk-to-colleague")
        .map((duty) => duty.targetId),
  },
  "legislative-leaders": {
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
type With = keyof typeof recorded;
const WITH = Object.keys(recorded) as With[];

/**
 * Two residents the official neither lives nor works with bring a case. Six weeks can pass in a small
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

/** Plays drawn places until the duty stops the player; `at` runs while it does. */
function untilAsked(
  role: OfficeRole,
  kind: With,
  at: (play: OfficePlay, who: readonly string[]) => void,
) {
  const passed: string[] = [];
  for (let draw = 0; draw < 4; draw += 1) {
    // A governor whose legislature sits: their own calendar has the leaders' meeting.
    const play = playAs(
      role,
      `${seed}:${draw}`,
      (core, id) =>
        role !== "governor" ||
        stateDaysAhead(
          coreAPI(core),
          id,
          core.date,
          addDays(makeIsoDate(core.date), 14),
        ).some((entry) => entry.kind === kind),
    );
    const { core, personId, player, where } = play;
    state.core = core;
    state.player = player;
    // A leaders' meeting stops only the governor who asks it to.
    setStops(coreAPI(core), personId, { [kind]: true });
    if (kind === "office-hours") bringTwo(play);
    if (kind === "talk-to-colleague") fileABill(play);
    let met = false;
    for (let day = 0; day < 42 && !met; day += 1)
      playDays(play, 1, () => {
        const waiting = ordersView(core);
        if (waiting.some(recorded[kind].is)) {
          met = true;
          // Everyone any duty on the desk is with, since it lists them together.
          at(play, [
            ...new Set(
              WITH.filter((row) => waiting.some(recorded[row].is)).flatMap(
                (row) => recorded[row].who(core, personId),
              ),
            ),
          ]);
        }
        leaveAll(play);
        // Answered: whoever it was with is not kept in the room.
        expect(sceneNow(core, personId).why, where).not.toBe("office-duty");
      });
    if (met) return;
    passed.push(where);
  }
  throw new Error(`Nobody was waiting in ${passed.join("; ")}`);
}

describe("a duty waiting on the player", () => {
  it.each([
    ["mayor", "office-hours"],
    ["council", "office-hours"],
    ["county-board", "office-hours"],
    ["council", "talk-to-colleague"],
    ["governor", "legislative-leaders"],
  ] as const)(
    `shows the people it is with, and only while it holds the clock (%s, %s, draw ${seed})`,
    (role, kind) => {
      untilAsked(role, kind, (play, who) => {
        const { core, personId, where } = play;
        expect(who.length, where).toBeGreaterThan(0);
        const { people, more } = sceneNow(core, personId);
        const shown = people.map((row) => row.personId);
        expect(shown.length + more, where).toBe(who.length);
        expect(
          shown.filter((id) => !who.includes(id)),
          where,
        ).toEqual([]);
        for (const row of people) expect(row.name, where).toMatch(/\S \S/);
      });
    },
    400_000,
  );

  it(`pressed once it is no longer waiting, shows what is (draw ${seed})`, async () => {
    const { core, where, player } = playAs("mayor", `${seed}:twice`);
    state.core = core;
    state.player = player;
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
