// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calendarItems } from "../../../src/bench/calendar";
import { ordersView } from "../../../src/bench/office";
import { officeDutyItems } from "../../../src/bench/office-duties";
import { addDaysText, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  appointmentsIn,
  clemencyAuthority,
  GOVERNOR_DECIDES_CLEMENCY,
  statePostsToFill,
} from "../../../src/core2/modules/executive";
import {
  JUSTICE_MODULE_ID,
  prisonersServing,
} from "../../../src/core2/modules/justice";
import { lawChain } from "../../../src/core2/modules/laws";
import type { BillRow } from "../../../src/core2/modules/legislature";
import { LEGISLATURE_MODULE_ID } from "../../../src/core2/modules/legislature";
import {
  appointGovernor,
  waitingEntries,
} from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import type { PersonState } from "../../../src/core2/types";
import { playAs, playDays, type OfficePlay } from "../../support/office-play";

// A governor's duties are set the evening before. One whose post was filled, or
// whose petitioner died or was let out, before its day was over had no name to
// say, and took the Calendar and the Government page down with it (CTO, Dec 22).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const LIMIT = 240_000;

function governor(
  why: string,
  fits: (play: OfficePlay) => boolean,
): OfficePlay {
  const passed: string[] = [];
  for (let draw = 0; draw < 12; draw += 1) {
    const play = playAs("governor", `${seed}:${why}:${draw}`);
    if (fits(play)) return play;
    passed.push(play.where);
  }
  throw new Error(`No governor ${why}: ${passed.join("; ")}`);
}

const dies = ({ core }: OfficePlay, id: string) => {
  const person = core.people.get(id as never) as PersonState;
  person.alive = false;
  person.diedOn = makeIsoDate(core.date);
};

/** Plays to the morning an entry of this kind waits on. */
function untilWaiting(play: OfficePlay, kind: string) {
  const { core, personId, where } = play;
  const waiting = () =>
    waitingEntries(coreAPI(core), personId).find((row) => row.kind === kind);
  for (let days = 0; days < 15 && !waiting(); days += 1) playDays(play, 1);
  const entry = waiting();
  if (!entry) throw new Error(`${where}: no ${kind} came up`);
  return entry;
}

describe("a governor's duty that fell through before its day", () => {
  it(
    `is off the calendar once its cabinet post is filled (draw ${seed})`,
    () => {
      const play = governor("fills a cabinet post", ({ core, personId }) => {
        const api = coreAPI(core);
        const head = appointmentsIn(api, lawChain(api).stateKey)[0];
        if (!head) return false;
        const person = core.people.get(head.holderId as never)!;
        person.alive = false;
        const theirs = statePostsToFill(api, personId).some(
          (post) => post.key === head.post,
        );
        person.alive = true;
        return theirs;
      });
      const { core, personId, where } = play;
      const api = coreAPI(core);
      const state = lawChain(api).stateKey;
      dies(play, appointmentsIn(api, state)[0]!.holderId);
      const entry = untilWaiting(play, "appointment");
      const { title } = statePostsToFill(api, personId).find(
        (post) => post.key === entry.subject,
      )!;
      const names = () =>
        calendarItems(core, personId).filter((item) =>
          item.line.toLowerCase().includes(title.toLowerCase()),
        );
      expect(names().length, where).toBeGreaterThan(0);
      // Whoever said yes to the job on "Your office" has it the same day.
      const named = appointGovernor(api, entry.subject);
      expect(named, `${where}: ${title}`).toBeTruthy();
      expect(names(), where).toEqual([]);
      expect(
        ordersView(core).filter((item) => item.kind === "post"),
        where,
      ).toEqual([]);
      // Nothing left over fills the post a second time.
      playDays(play, 3);
      expect(
        appointmentsIn(api, state).find((row) => row.post === entry.subject)!
          .holderId,
        where,
      ).toBe(named!.holderId);
    },
    LIMIT,
  );

  it(
    `is off the calendar once the petitioner is dead or free (draw ${seed})`,
    () => {
      const play = governor("decides clemency", ({ core }) => {
        const authority = clemencyAuthority(lawChain(coreAPI(core)).stateKey);
        return !!authority && GOVERNOR_DECIDES_CLEMENCY.includes(authority);
      });
      const { core, personId, where } = play;
      const api = coreAPI(core);
      const state = lawChain(api).stateKey;
      const table = (name: string) =>
        api.moduleState(JUSTICE_MODULE_ID).table(name);
      const residents = [...core.people.values()].filter(
        (row) =>
          row.alive &&
          row.id !== personId &&
          row.placeId === lawChain(api).townPlaceId,
      );
      const petitions = () =>
        officeDutyItems(core, personId, addDaysText(core.date, 14)).filter(
          (item) => item.recordId.includes(":clemency:"),
        );
      for (const how of ["dead", "free"] as const) {
        const prisoner = residents.shift()!;
        const id = `custody:fallen:${how}`;
        // Prosecuted by the state, so the sentence is this governor's to commute.
        table("cases").put({
          id: `case:fallen:${how}`,
          kind: "person",
          status: "convicted",
          defendantId: prisoner.id,
          prosecutorOfficeId: `prosecutor:${state}`,
        });
        table("sentences").put({
          id: `sentence:fallen:${how}`,
          personId: prisoner.id,
          caseId: `case:fallen:${how}`,
          releaseDate: addDaysText(core.date, 900),
        });
        table("custody").put({
          id,
          kind: "person",
          personId: prisoner.id,
          sentenceId: `sentence:fallen:${how}`,
          status: "serving",
          from: addDaysText(core.date, -300),
          until: addDaysText(core.date, 900),
        });
        expect(
          prisonersServing(api, state).map((row) => row.id),
          where,
        ).toContain(id);
        expect(untilWaiting(play, "clemency").subject, where).toBe(id);
        expect(petitions().length, where).toBeGreaterThan(0);
        if (how === "dead") dies(play, prisoner.id);
        else
          table("custody").put({
            ...table("custody").get(id)!,
            status: "released",
          });
        expect(petitions(), `${where}: ${how}`).toEqual([]);
        expect(
          waitingEntries(api, personId).filter(
            (row) => row.kind === "clemency",
          ),
          `${where}: ${how}`,
        ).toEqual([]);
      }
    },
    LIMIT,
  );

  it(
    `is never left out without a word: a bill on the desk with no last day says which (draw ${seed})`,
    () => {
      const play = playAs("governor", `${seed}:desk`);
      const { core, personId } = play;
      playDays(play, 1);
      const api = coreAPI(core);
      const bills = api.moduleState(LEGISLATURE_MODULE_ID).table("bills");
      const chamber = lawChain(api).stateKey;
      const bill = {
        id: "bill:desk:undated",
        number: "HB 9",
        form: { kind: "bill" },
        bodyOfficeId: `office:${chamber}:legislature-upper`,
        sponsorId: personId,
        introduced: core.date,
        status: "awaiting-signature",
        provisions: [],
      } as unknown as BillRow;
      bills.put(bill as never);
      expect(() =>
        officeDutyItems(core, personId, addDaysText(core.date, 30)),
      ).toThrow("bill:desk:undated");
    },
    LIMIT,
  );
});
