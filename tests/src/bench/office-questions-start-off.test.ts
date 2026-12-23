// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { officeStops, officeView, ordersView } from "../../../src/bench/office";
import { personName } from "../../../src/bench/legislature";
import { officeTold } from "../../../src/bench/office-told";
import {
  appointmentsIn,
  clemencyAuthority,
  GOVERNOR_DECIDES_CLEMENCY,
} from "../../../src/core2/modules/executive";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { lawChain } from "../../../src/core2/modules/laws";
import { officeActsOf, stopsOf } from "../../../src/core2/modules/office-day";
import { coreAPI } from "../../../src/core2/state";
import {
  imprison,
  leaveAll,
  playAs,
  playDays,
  type OfficePlay,
} from "../../support/office-play";

// "Clemency request from Thomas Walls" never said what Thomas had done, and a
// town's job went to someone the mayor had never been shown (hostile review,
// Dec 23). Until each question can say, it starts off: the character decides,
// and the player is told. The switch that turns it on is there, and reads Off.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const LIMIT = 240_000;
const ROUTINE = ["committee", "interim-committee", "caucus"];

const switchOf = ({ core, personId }: OfficePlay, key: string) =>
  officeView(core, personId).stops.find((row) => row.key === key)?.on;

/** Plays days and returns the kinds of what the player was asked. */
function asked(play: OfficePlay, days: number): string[] {
  const kinds: string[] = [];
  playDays(play, days, () => {
    kinds.push(...ordersView(play.core).map((row) => row.order));
    leaveAll(play);
  });
  return kinds;
}

it(
  `a governor is not asked about clemency until they turn it on, and is told what was decided (draw ${seed})`,
  () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const play = playAs("governor", `${seed}:plea:${draw}`, (core) => {
        const authority = clemencyAuthority(lawChain(coreAPI(core)).stateKey);
        return !!authority && GOVERNOR_DECIDES_CLEMENCY.includes(authority);
      });
      const { core, personId, where } = play;
      const api = coreAPI(core);
      expect(switchOf(play, "clemency"), where).toBe(false);
      // The cabinet's question shows its candidates, so it is on, and its switch says so.
      expect(switchOf(play, "posts"), where).toBe(true);
      const from = core.date;
      const prisoner = [...core.people.values()].find(
        (row) =>
          row.alive &&
          row.id !== personId &&
          row.placeId === lawChain(api).townPlaceId,
      )!;
      imprison(play, "off", prisoner.id);
      const kinds = asked(play, 21);
      expect(kinds, where).not.toContain("clemency");
      const ruled = officeActsOf(api, personId).filter(
        (act) => act.kind === "clemency" && act.date >= from,
      );
      if (!ruled.length) {
        passed.push(`${where}: no petition`);
        continue;
      }
      expect(
        officeTold(core, personId, from).filter((row) =>
          /^Clemency .* Decided for me$/.test(row.line),
        ),
        where,
      ).toHaveLength(ruled.length);
      officeStops(core, personId, "clemency", true);
      expect(stopsOf(api, personId)["clemency"], where).toBe(true);
      return;
    }
    throw new Error(`No petition came: ${passed.join("; ")}`);
  },
  LIMIT,
);

it(
  `a mayor is not asked to fill a job until they turn it on, and is told who got it (draw ${seed})`,
  () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const play = playAs("mayor", `${seed}:job:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      const from = core.date;
      const post = appointmentsIn(api, lawChain(api).townPlaceId).find(
        (row) =>
          row.appointedBy === personId &&
          core.people.get(row.holderId as never)?.alive,
      );
      if (!post) {
        passed.push(`${where}: names no head`);
        continue;
      }
      expect(switchOf(play, "posts"), where).toBe(false);
      const head = core.people.get(post.holderId as never)!;
      Object.assign(head, { alive: false, diedOn: makeIsoDate(core.date) });
      if (head.jobId) api.endJob(head.jobId, `died:${core.date}`);
      expect(asked(play, 14), where).not.toContain("name-department-head");
      const named = officeActsOf(api, personId).filter(
        (act) => act.kind === "name-department-head" && act.date >= from,
      );
      if (!named.length) {
        passed.push(`${where}: the job was not filled in two weeks`);
        continue;
      }
      // Each naming is told once, by who got the job. A day too full to get to it has a line of its own.
      const told = officeTold(core, personId, from);
      process.stdout.write(
        `${where}: ${JSON.stringify(told.filter((row) => row.about.startsWith("name-department-head")).map((row) => row.line))}\n`,
      );
      for (const act of named) {
        const got = appointmentsIn(api, lawChain(api).townPlaceId).find(
          (row) => row.id === act.recordId,
        );
        const lines = told.filter((row) => row.key === `${act.id}:${act.date}`);
        expect(lines, `${where}: ${act.id}`).toHaveLength(1);
        expect(lines[0]!.line, where).toMatch(/Decided for me$/);
        if (got)
          expect(lines[0]!.line, where).toContain(
            personName(core, got.holderId),
          );
      }
      return;
    }
    throw new Error(`No job came open: ${passed.join("; ")}`);
  },
  LIMIT,
);

it(
  `a state legislator's committees and caucuses are kept on Your office and stay out of the note (draw ${seed})`,
  () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 4; draw += 1) {
      const play = playAs("legislator", `${seed}:rooms:${draw}`);
      const { core, personId, where } = play;
      const from = core.date;
      playDays(play, 28);
      const sat = officeActsOf(coreAPI(core), personId).filter(
        (act) => act.date >= from && ROUTINE.includes(act.kind),
      );
      if (sat.length < 3) {
        passed.push(`${where}: ${sat.length} sittings`);
        continue;
      }
      const kept = officeView(core, personId).acts as { id?: string }[];
      for (const act of sat)
        expect(
          kept.some((row) => row.id === act.id),
          `${where}: ${act.id}`,
        ).toBe(true);
      const told = officeTold(core, personId, from);
      expect(
        told.filter((row) => ROUTINE.includes(row.about)),
        where,
      ).toEqual([]);
      const days = new Set(told.map((row) => row.date)).size;
      process.stdout.write(
        `${where}: ${sat.length} sittings kept, a note on ${days} of 28 days: ${JSON.stringify(told.map((row) => row.line))}\n`,
      );
      return;
    }
    throw new Error(`No legislature sat: ${passed.join("; ")}`);
  },
  LIMIT,
);
