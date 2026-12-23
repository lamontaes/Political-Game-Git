// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addMonths, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  appointmentsIn,
  postsToFill,
} from "../../../src/core2/modules/executive";
import { lawChain } from "../../../src/core2/modules/laws";
import { playerClockFrontierV1 } from "../../../src/core2/player-stops-v1";
import {
  addressSeason,
  budgetSeason,
  officeActsOf,
  officeHost,
  setStops,
} from "../../../src/core2/modules/office-day";
import {
  isOutsideOffice,
  officeById,
  servingTerms,
} from "../../../src/core2/modules/offices";
import { resultsOf } from "../../../src/core2/office-day-state";
import {
  DUTY_ORDER,
  dutiesAhead,
  dutyInterval,
} from "../../../src/core2/office-day-duties";
import { workSpansOnDateV1 } from "../../../src/core2/work-spans-v1";
import { availableActs } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { ordersDecide, ordersView } from "../../../src/bench/office";
import { officeTold } from "../../../src/bench/office-told";
import {
  askFor,
  fileABill,
  leaveAll,
  leaving,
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
      // Every stop is on, so nothing is decided for them: office hours no one brings a case to are held and told plainly.
      const own = officeActsOf(coreAPI(core), play.personId).filter(
        (act) =>
          act.date >= from &&
          act.how !== "did" &&
          EVERY.some((kind) => kind === act.kind),
      );
      for (const act of own) {
        expect(act.kind, `${where}: ${act.date}`).toBe("office-hours");
        expect(act.how, `${where}: ${act.date}`).toBe("staff");
        expect(
          offered.some((row) => row.date === act.date),
          `${where}: ${act.date}`,
        ).toBe(false);
      }
      expect(
        lines.filter((line) => /Decided for me/.test(line)),
        where,
      ).toEqual([]);
    },
    LIMIT,
  );

  it(
    `let pass, doesn't happen, and the player is told it was let go by (draw ${seed})`,
    () => {
      const { play, from, offered } = askedFour(`${seed}:passes`, "pass");
      const { core, personId, where } = play;
      const letGo = officeHost.putOffs(coreAPI(core), personId);
      const lines = officeTold(core, personId, from);
      for (const { kind, date, title } of offered) {
        const acts = actsOf(play, kind, from).filter(
          (row) => row.date === date,
        );
        // "Leave it to my staff" is what a budget's other button says, and they send one.
        if (kind === "propose-budget") {
          expect(
            acts.map((act) => act.how),
            `${where}: ${title}`,
          ).toEqual(["staff"]);
          continue;
        }
        expect(acts, `${where}: ${title} on ${date} was let pass`).toEqual([]);
        expect(
          letGo.some((row) => row.kind === kind && row.date === date),
          `${where}: ${title} on ${date} vanished`,
        ).toBe(true);
        expect(
          lines.some((row) => row.date === date && row.came !== "done"),
          `${where}: ${title} on ${date} is not told`,
        ).toBe(true);
      }
      for (const row of lines)
        expect(row.line, where).not.toMatch(/Decided for me/);
    },
    LIMIT,
  );

  it(
    `let pass, is settled until its next round, the yearly address for the year (draw ${seed})`,
    () => {
      const play = playAs("mayor", `${seed}:settled`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      stopFor(play, true);
      fileABill(play);
      const season = addressSeason(api, officeHost, personId, core.date)!;
      const days = Math.round(
        (Date.parse(season.by) - Date.parse(core.date)) / 86_400_000,
      );
      const from = core.date;
      answering(play, days, "pass");
      const rounds = new Map<string, string[]>();
      for (const row of officeHost.putOffs(api, personId)) {
        const duty = `${row.kind} ${row.targetId}`;
        rounds.set(duty, [...(rounds.get(duty) ?? []), row.date].sort());
      }
      process.stdout.write(
        `${where}: ${from} to ${core.date}, let pass ${[...rounds.values()].flat().length}\n`,
      );
      const address = [...rounds].filter(([duty]) =>
        duty.startsWith("state-of-the-city"),
      );
      expect(address.flatMap(([, on]) => on).length, `${where}: address`).toBe(
        1,
      );
      for (const [duty, on] of rounds) {
        const kind = duty.split(" ")[0] as (typeof DUTY_ORDER)[number];
        // Office hours, a town hall and an interview come round on their own interval; the rest once.
        const every = dutyInterval(api, kind);
        for (const [at, date] of on.slice(1).entries()) {
          expect(
            every,
            `${where}: ${duty} asked again on ${date}`,
          ).toBeDefined();
          expect(
            (Date.parse(date) - Date.parse(on[at]!)) / 86_400_000,
            `${where}: ${duty} on ${on.join(", ")}`,
          ).toBeGreaterThanOrEqual(every!);
        }
      }
      // The note says it is gone for the year, and next year's is ahead.
      const told = officeTold(core, personId, from).filter(
        (row) => row.about === "state-of-the-city",
      );
      expect(
        told.map((row) => row.came),
        where,
      ).toEqual(["missed"]);
      expect(
        dutiesAhead(api, officeHost, personId)
          .find((duty) => duty.kind === "state-of-the-city")
          ?.date.slice(0, 4),
        where,
      ).toBe(String(Number(season.by.slice(0, 4)) + 1));
    },
    LIMIT,
  );

  it(
    `yearly, let pass one year, comes back the next (draw ${seed})`,
    () => {
      const { core, personId, where } = playAs("mayor", `${seed}:next-year`);
      const api = coreAPI(core);
      const targetId = officeHost.localOfficesOf(api, personId)[0]!;
      const next = (kind: "state-of-the-city" | "propose-budget") =>
        dutiesAhead(api, officeHost, personId).find((row) => row.kind === kind)
          ?.date;
      const letPass = (
        kind: "state-of-the-city" | "propose-budget",
        date: string,
      ) =>
        officeHost.keepPutOff(api, {
          id: `put-off:${personId}:${kind}:${targetId}:${date}`,
          personId,
          kind,
          targetId,
          date,
          asked: true,
        });
      const yearBefore = (date: string) =>
        `${Number(date.slice(0, 4)) - 1}${date.slice(4).replace("02-29", "02-28")}`;
      const address = addressSeason(api, officeHost, personId, core.date)!;
      const budget = budgetSeason(api, officeHost, personId, core.date)!;
      for (const [kind, opens, closes] of [
        ["state-of-the-city", address.due, address.by],
        ["propose-budget", budget.opens, budget.closes],
      ] as const) {
        const first = next(kind);
        expect(first && first <= closes, `${where}: ${kind}`).toBe(true);
        // Last year's no leaves this year's duty where it was.
        letPass(kind, yearBefore(opens));
        expect(next(kind), `${where}: ${kind}`).toBe(first);
        // This year's puts it off to next year's season.
        letPass(kind, first!);
        const after = next(kind);
        expect(
          after && Number(after.slice(0, 4)) - Number(first!.slice(0, 4)),
          `${where}: ${kind} after ${first}, next ${after}`,
        ).toBe(1);
      }
    },
    LIMIT,
  );

  it(
    `never asked about, is told as no time left for it (draw ${seed})`,
    () => {
      const { core, personId, where } = playAs("mayor", `${seed}:no-time`);
      const api = coreAPI(core);
      const targetId = officeHost.localOfficesOf(api, personId)[0]!;
      const told = (asked: boolean) => {
        officeHost.keepPutOff(api, {
          id: `put-off:${personId}:office-hours:${targetId}:${core.date}`,
          personId,
          kind: "office-hours",
          targetId,
          date: core.date,
          asked,
        });
        return officeTold(core, personId, core.date).find(
          (row) => row.about === "office-hours",
        )?.line;
      };
      expect(told(false), where).toMatch(/^No time left for office hours/);
      expect(told(true), where).toMatch(/^Office hours let go by/);
    },
    LIMIT,
  );

  it(
    `a job to fill, let pass, comes back after a year with nothing else let go by (draw ${seed})`,
    () => {
      for (let draw = 0; draw < 6; draw += 1) {
        const { core, personId, where } = playAs(
          "mayor",
          `${seed}:job:${draw}`,
        );
        const api = coreAPI(core);
        const head = appointmentsIn(api, lawChain(api).townPlaceId).find(
          (row) =>
            row.holderId !== personId &&
            core.people.get(row.holderId as never)?.alive,
        );
        if (!head) continue;
        Object.assign(core.people.get(head.holderId as never)!, {
          alive: false,
          diedOn: makeIsoDate(core.date),
        });
        const [post] = postsToFill(api, personId);
        if (!post) continue;
        const booked = () =>
          dutiesAhead(api, officeHost, personId).some(
            (row) =>
              row.kind === "name-department-head" && row.targetId === post.key,
          );
        const letPass = (date: string) =>
          officeHost.keepPutOff(api, {
            id: `put-off:${personId}:name-department-head:${post.key}:${date}`,
            personId,
            kind: "name-department-head",
            targetId: post.key,
            date,
            asked: true,
          });
        const monthsAgo = (n: number) =>
          addMonths(makeIsoDate(core.date), -n) as string;
        letPass(monthsAgo(13));
        expect(booked(), `${where}: let pass 13 months ago`).toBe(true);
        letPass(monthsAgo(11));
        expect(booked(), `${where}: let pass 11 months ago`).toBe(false);
        process.stdout.write(`${where}: ${post.title} brought up again\n`);
        return;
      }
      throw new Error("No mayor drawn had a job to fill.");
    },
    LIMIT,
  );

  it(
    `a governor sets aside, a post or an order, is not brought back each morning (draw ${seed})`,
    () => {
      const passed: string[] = [];
      for (let draw = 0; draw < 4; draw += 1) {
        const play = playAs("governor", `${seed}:aside:${draw}`);
        const { core, personId, where } = play;
        const api = coreAPI(core);
        const from = core.date;
        // A head of a state department dies, so there is a post to leave open.
        const post = appointmentsIn(api, lawChain(api).stateKey).find(
          (row) =>
            row.holderId !== personId &&
            core.people.get(row.holderId as never)?.alive,
        );
        if (post)
          Object.assign(core.people.get(post.holderId as never)!, {
            alive: false,
            diedOn: makeIsoDate(core.date),
          });
        const brought: string[] = [];
        playDays(play, 10, () => {
          for (const item of ordersView(core))
            if (item.kind === "post" || item.kind === "order") {
              brought.push(`${item.kind} ${item.entryId.split(":").at(-1)}`);
              ordersDecide(core, item.entryId, leaving(item.answers));
            }
          leaveAll(play);
        });
        const aside = resultsOf(api, personId).filter(
          (row) =>
            row.date >= from &&
            (row.kind === "appointment" || row.kind === "executive-order"),
        );
        if (!aside.length) {
          passed.push(where);
          continue;
        }
        const subjects = aside.map((row) => `${row.kind} ${row.subject}`);
        process.stdout.write(`${where}: set aside ${subjects.join("; ")}\n`);
        expect(brought.length, where).toBeGreaterThan(0);
        expect(new Set(subjects).size, `${where}: ${subjects.join("; ")}`).toBe(
          subjects.length,
        );
        return;
      }
      throw new Error(`Nothing to set aside for ${passed.join("; ")}`);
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
      const letGo = () =>
        told(play, from).filter((line) => /let go by/.test(line));
      const again = / let go by, now on [A-Z][a-z]+ \d+$/;
      // A duty pressed past is not asked again until its next round, so play goes on, six weeks at
      // most, to one whose next round has a day.
      for (
        let week = 0;
        week < 6 && (stopped < 2 || !letGo().some((line) => again.test(line)));
        week += 1
      )
        playDays(play, 7, (stops) => {
          if (stops.includes("office-day.duty")) stopped += 1;
          else leaveAll(play);
        });
      expect(stopped, where).toBeGreaterThan(1);
      const lines = letGo();
      expect(
        lines.filter((line) => again.test(line)).length,
        `${where}: ${lines.join("; ")}`,
      ).toBeGreaterThan(0);
      const api = coreAPI(core);
      for (const row of officeHost.putOffs(api, personId)) {
        const next = dutiesAhead(api, officeHost, personId).find(
          (duty) => duty.kind === row.kind && duty.targetId === row.targetId,
        );
        if (next) expect(next.date > row.date, where).toBe(true);
      }
      for (const line of lines)
        if (!again.test(line))
          expect(line, where).toMatch(/ let go by for this year$/);
    },
    LIMIT,
  );

  it(
    `to fill a job, let pass, leaves the job open (draw ${seed})`,
    () => {
      const passed: string[] = [];
      for (let draw = 0; draw < 6; draw += 1) {
        const play = playAs("mayor", `${seed}:job:${draw}`);
        const { core, personId, where } = play;
        const api = coreAPI(core);
        const from = core.date;
        askFor(play, "name-department-head");
        const town = lawChain(api).townPlaceId;
        const post = appointmentsIn(api, town).find(
          (row) =>
            row.appointedBy === personId &&
            core.people.get(row.holderId as never)?.alive,
        );
        if (!post) {
          passed.push(`${where}: names no head`);
          continue;
        }
        const head = core.people.get(post.holderId as never)!;
        Object.assign(head, { alive: false, diedOn: makeIsoDate(core.date) });
        if (head.jobId) api.endJob(head.jobId, `died:${core.date}`);
        const offered = answering(play, 14, "pass").filter(
          (row) => row.kind === "name-department-head",
        );
        expect(offered.length, `${where}: never asked`).toBeGreaterThan(0);
        expect(actsOf(play, "name-department-head", from), where).toEqual([]);
        expect(told(play, from).join("; "), where).toMatch(
          /A job to fill let go by/,
        );
        return;
      }
      throw new Error(`No mayor who names a head: ${passed.join("; ")}`);
    },
    LIMIT,
  );

  it.each(["governor", "legislator"] as const)(
    `of a state office is never taken up by the character, first or when let pass (%s, draw ${seed})`,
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
              (["pass", "decline"] as const).find((how) =>
                answers.some((row) => row.how === how),
              ) ?? answers[0]!.how,
            );
          leaveAll(play);
        });
        const stopped = resultsOf(api, personId).filter(
          (row) => row.date >= from && STATE.some((kind) => kind === row.stop),
        );
        for (const row of stopped)
          expect(row.by, `${where}: ${row.kind} on ${row.date}`).toBe("player");
        // Let pass, nothing was ruled, attended or held.
        for (const row of stopped) {
          const { choice } = row;
          expect(
            choice.kind === "passed" ||
              (choice.kind === "attend" && !choice.attend) ||
              (choice.kind === "office-hours" && !choice.hold),
            `${where}: ${row.kind} on ${row.date} was let pass`,
          ).toBe(true);
        }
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
      const { core, personId, where } = playAs("mayor", `${seed}:local`);
      expect(
        dutiesAhead(coreAPI(core), officeHost, personId).length,
        where,
      ).toBeGreaterThan(3);
      // The same world's governor, President and legislators, who hold nothing in the town.
      const api = coreAPI(core);
      const above = servingTerms(api).flatMap((term) => {
        const office = officeById(api, term.officeId)!;
        const kind = office.kind.replace(/^legislature-.*/, "legislator");
        return term.personId &&
          ["governor", "president", "legislator"].includes(kind) &&
          !isOutsideOffice(api, office) &&
          !officeHost.localOfficesOf(api, term.personId).length
          ? [{ kind, id: term.personId }]
          : [];
      });
      expect([...new Set(above.map((row) => row.kind))].sort(), where).toEqual([
        "governor",
        "legislator",
        "president",
      ]);
      // Whoever can sponsor a bill sees colleagues about it, whatever their body.
      for (const { kind, id } of above)
        expect(
          dutiesAhead(api, officeHost, id)
            .map((d) => d.kind)
            .filter((duty) => duty !== "talk-to-colleague"),
          `${where}: ${kind}`,
        ).toEqual([]);
    },
    LIMIT,
  );
});
