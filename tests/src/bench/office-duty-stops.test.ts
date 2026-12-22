// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { playerClockFrontierV1 } from "../../../src/core2/player-stops-v1";
import {
  officeActsOf,
  officeHost,
  setStops,
} from "../../../src/core2/modules/office-day";
import { resultsOf } from "../../../src/core2/office-day-state";
import { DUTY_ORDER, dutiesAhead } from "../../../src/core2/office-day-duties";
import { workSpansOnDateV1 } from "../../../src/core2/work-spans-v1";
import { availableActs } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { ordersDecide, ordersView } from "../../../src/bench/office";
import { officeTold } from "../../../src/bench/office-told";
import {
  fileABill,
  leaveAll,
  playAs,
  playDays,
  type OfficePlay,
} from "../../support/office-play";

// The game held the player's meetings, address and town hall for them and
// said so afterward (CTO's play, Dec 21; owner, OWNER-DECISIONS.md:2329). A
// duty now stops them, offers to do it or let it pass, and tells what came of it.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const EVERY = DUTY_ORDER;
const STATE = [
  "caucus",
  "clemency",
  "committee",
  "district-office",
  "legislative-leaders",
] as const;
const LIMIT = 240_000;

const stopFor = ({ core, personId }: OfficePlay, on: boolean) =>
  setStops(
    coreAPI(core),
    personId,
    Object.fromEntries(EVERY.map((kind) => [kind, on])),
  );
const told = ({ core, personId }: OfficePlay, since: string) =>
  officeTold(core, personId, since).map((row) => row.line);
const actsOf = ({ core, personId }: OfficePlay, kind: string, since: string) =>
  officeActsOf(coreAPI(core), personId).filter(
    (row) => row.kind === kind && row.date >= since,
  );

/** Plays days, answering each duty one way, and returns what was offered. */
function answering(play: OfficePlay, days: number, how: "issue" | "pass") {
  const { core, personId, where } = play;
  const offered: { kind: string; title: string; date: string }[] = [];
  playDays(play, days, (stops) => {
    if (stops.includes("office-day.duty")) {
      const waiting = ordersView(core).filter((item) => item.kind === "duty");
      expect(waiting.length, `${where}: a stop with nothing to answer`).toBe(1);
      const at = playerClockFrontierV1(core, personId)!;
      const { owners } = workSpansOnDateV1(coreAPI(core), {
        controlledPersonId: personId,
        date: at.date,
      });
      for (const { spans } of owners)
        for (const span of spans)
          expect(span.endMinute, `${where}: on shift`).toBeLessThanOrEqual(
            at.minuteOfDay,
          );
      for (const item of waiting) {
        offered.push({ kind: item.order, title: item.title, date: core.date });
        ordersDecide(core, item.entryId, how);
      }
      expect(
        ordersView(core).filter((item) => item.kind === "duty"),
        where,
      ).toEqual([]);
    }
    leaveAll(play);
  });
  return offered;
}

/**
 * A mayor with a bill of their own before the council, played until four duties
 * were answered `how`. A quiet town's mayor is asked two or three times in eight
 * weeks, so six weeks without four draws the next one.
 */
function askedFour(draw: string, how: "issue" | "pass") {
  const passed: string[] = [];
  for (let at = 0; at < 3; at += 1) {
    const play = playAs("mayor", at ? `${draw}:${at}` : draw);
    const from = play.core.date;
    stopFor(play, true);
    fileABill(play);
    const offered = answering(play, 14, how);
    for (let more = 0; more < 4 && offered.length <= 3; more += 1)
      offered.push(...answering(play, 7, how));
    if (offered.length > 3) return { play, from, offered };
    passed.push(`${play.where}: ${offered.length} asked`);
  }
  throw new Error(`No mayor was asked four times: ${passed.join("; ")}`);
}

describe("a duty that needs the player", () => {
  it(
    `stops them on its day, after any shift, and is theirs when they do it (draw ${seed})`,
    () => {
      const { play, from, offered } = askedFour(`${seed}:does`, "issue");
      const { core, where } = play;
      // The first day of play stops for its duty like any other day.
      expect(offered[0]!.date, where).toBe(
        [...offered].map((row) => row.date).sort()[0],
      );
      for (const { kind, date, title } of offered) {
        const act = actsOf(play, kind, from).find((row) => row.date === date);
        expect(act?.how, `${where}: ${title} on ${date}`).toBe("did");
      }
      const lines = told(play, from);
      expect(lines.length, where).toBeGreaterThanOrEqual(offered.length);
      // Office hours no one brings a case to ask nothing of the player; nothing else is decided for them.
      const own = officeActsOf(coreAPI(core), play.personId).filter(
        (act) =>
          act.date >= from &&
          act.how === "own-choice" &&
          EVERY.some((kind) => kind === act.kind),
      );
      for (const act of own) {
        expect(act.kind, `${where}: ${act.date}`).toBe("office-hours");
        expect(
          offered.some((row) => row.date === act.date),
          `${where}: ${act.date}`,
        ).toBe(false);
      }
      expect(
        lines.filter((line) => /Decided for me/.test(line)).length,
        where,
      ).toBe(own.length);
    },
    LIMIT,
  );

  it(
    `let pass, is the character's own to weigh, and the player hears which (draw ${seed})`,
    () => {
      const { play, from, offered } = askedFour(`${seed}:passes`, "pass");
      const { core, personId, where } = play;
      const letGo = officeHost.putOffs(coreAPI(core), personId);
      const lines = officeTold(core, personId, from);
      for (const { kind, date, title } of offered) {
        const act = actsOf(play, kind, from).find((row) => row.date === date);
        if (act) expect(act.how, `${where}: ${title}`).toBe("own-choice");
        const passed = letGo.some(
          (row) => row.kind === kind && row.date >= date,
        );
        expect(!!act || passed, `${where}: ${title} on ${date} vanished`).toBe(
          true,
        );
      }
      for (const row of lines)
        expect(row.line, where).toMatch(
          /· Decided for me$|let go by|, now on /,
        );
    },
    LIMIT,
  );

  it(
    `switched off, never stops them, and they are still told (draw ${seed})`,
    () => {
      const play = playAs("mayor", `${seed}:off`);
      const { core, personId, where } = play;
      const from = core.date;
      stopFor(play, false);
      expect(answering(play, 14, "issue"), where).toEqual([]);
      const lines = told(play, from);
      expect(lines.length, where).toBeGreaterThan(0);
      const acts = officeActsOf(coreAPI(core), personId).filter(
        (row) => row.date >= from && EVERY.some((kind) => kind === row.kind),
      );
      for (const act of acts) expect(act.how, where).toBe("own-choice");
    },
    LIMIT,
  );

  it(
    `goes by without an answer when the player presses on, and they are told when it comes again (draw ${seed})`,
    () => {
      const play = playAs("mayor", `${seed}:presses`);
      const { core, personId, where } = play;
      const from = core.date;
      stopFor(play, true);
      let stopped = 0;
      playDays(play, 10, (stops) => {
        if (stops.includes("office-day.duty")) stopped += 1;
        else leaveAll(play);
      });
      expect(stopped, where).toBeGreaterThan(1);
      const lines = told(play, from).filter((line) => /let go by/.test(line));
      expect(lines.length, where).toBeGreaterThan(0);
      const api = coreAPI(core);
      for (const row of officeHost.putOffs(api, personId)) {
        const next = dutiesAhead(api, officeHost, personId).find(
          (duty) => duty.kind === row.kind && duty.targetId === row.targetId,
        );
        if (next) expect(next.date > row.date, where).toBe(true);
      }
      for (const line of lines)
        expect(line, where).toMatch(/ let go by, now on [A-Z][a-z]+ \d+$/);
    },
    LIMIT,
  );

  it.each(["governor", "legislator"] as const)(
    `of a state office is never taken up by the character first (%s, draw ${seed})`,
    (role) => {
      // A legislature out of session, or a state whose governor hears no petitions, brings nothing to these offices: another is drawn.
      const quiet: string[] = [];
      for (let draw = 0; draw < 4; draw += 1) {
        const play = playAs(role, `${seed}:${role}:first:${draw}`);
        const { core, personId, where } = play;
        const api = coreAPI(core);
        const from = core.date;
        setStops(
          api,
          personId,
          Object.fromEntries(STATE.map((kind) => [kind, true])),
        );
        playDays(play, 10, () => {
          // What waits on the player is not among what the character could take up.
          const own = availableActs(core, personId).map((act) => act.targetId);
          for (const { entryId, title } of ordersView(core))
            expect(own, `${where}: ${title}`).not.toContain(entryId);
          for (const { entryId, answers } of ordersView(core))
            ordersDecide(
              core,
              entryId,
              answers.some((row) => row.how === "decline")
                ? "decline"
                : answers[0]!.how,
            );
          leaveAll(play);
        });
        const stopped = resultsOf(api, personId).filter(
          (row) => row.date >= from && STATE.some((kind) => kind === row.stop),
        );
        for (const row of stopped)
          expect(row.by, `${where}: ${row.kind} on ${row.date}`).toBe("player");
        if (stopped.length) return;
        quiet.push(where);
      }
      throw new Error(`Nothing came up for ${quiet.join("; ")}`);
    },
    LIMIT,
  );

  it(
    `is a town's or a county's only for someone who holds an office there (draw ${seed})`,
    () => {
      for (const role of ["governor", "president", "legislator"] as const) {
        const { core, personId, where } = playAs(role, `${seed}:${role}`);
        expect(
          dutiesAhead(coreAPI(core), officeHost, personId).map((d) => d.kind),
          where,
        ).toEqual([]);
      }
      const { core, personId, where } = playAs("mayor", `${seed}:local`);
      expect(
        dutiesAhead(coreAPI(core), officeHost, personId).length,
        where,
      ).toBeGreaterThan(3);
    },
    LIMIT,
  );
});
