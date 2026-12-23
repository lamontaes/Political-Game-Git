// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calendarItems } from "../../../src/bench/calendar";
import { personName, seatView } from "../../../src/bench/legislature";
import { officeDutyItems } from "../../../src/bench/office-duties";
import { addressSeason } from "../../../src/core2/office-day-duties";
import {
  budgetSeason,
  dutyPlan,
  firstOpenDay,
  officeHost,
  prepareAct,
  type DutyKind,
} from "../../../src/core2/modules/office-day";
import {
  draftBill,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { servingTerms } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import { townNameOf } from "../../../src/core2/place-lookup";
import { LEADERSHIP_MODULE_ID } from "../../../src/core2/modules/leadership";
import {
  playAs,
  playDays,
  type OfficePlay,
  type OfficeRole,
} from "../../support/office-play";

// A duty that came due and found no day dropped off the plan without a word
// (CTO's review, Dec 21). Each now stands on the calendar with why.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAY_MINUTES = 24 * 60;

const noDays = ({ core, personId }: OfficePlay) =>
  calendarItems(core, personId).filter((item) =>
    item.recordIds.some((id) => id.startsWith("no-day:")),
  );

function drawn(
  role: OfficeRole,
  why: string,
  fits: (play: OfficePlay) => boolean,
): OfficePlay {
  const passed: string[] = [];
  for (let draw = 0; draw < 6; draw += 1) {
    const play = playAs(role, `${seed}:${why}:${draw}`);
    if (fits(play)) return play;
    passed.push(play.where);
  }
  throw new Error(`Nobody ${why}: ${passed.join("; ")}`);
}

/** The holder drafts the first bill their body may pass; false where there is none. */
function draftsABill({ core, personId }: OfficePlay): boolean {
  const { bodies, questions } = seatView(core, personId);
  if (!bodies[0]) return false;
  return questions.some(
    (question) =>
      draftBill(coreAPI(core), {
        bodyOfficeId: bodies[0]!.officeId,
        sponsorId: personId,
        provisions: [{ kind: "policy-question", question, value: 1 }],
      }).status === "drafted",
  );
}

/** The duty was let go by on the last day it could be done. */
function letGoOn(play: OfficePlay, kind: DutyKind, date: string): void {
  const { core, personId } = play;
  const api = coreAPI(core);
  const targetId = officeHost.localOfficesOf(api, personId)[0]!;
  officeHost.keepPutOff(api, {
    id: `put-off:${personId}:${kind}:${targetId}`,
    personId,
    kind,
    targetId,
    date,
    asked: false,
  });
}

describe("a duty that finds no day", () => {
  it(`says the holder's job fills the week (draw ${seed})`, () => {
    // Any member of the council with a job, so a world is not built again for each one without.
    const play = playAs("council", `${seed}:had a job`, (core, personId) =>
      [...(core.work.commitmentsByPerson.get(personId) ?? [])].some(
        (id) => core.work.commitments.get(id)!.slots.length > 0,
      ),
    );
    const { core, personId, where } = play;
    // One of their jobs takes every evening to midnight.
    let evenings = false;
    for (const id of core.work.commitmentsByPerson.get(personId)!) {
      const row = core.work.commitments.get(id)!;
      const slot = row.slots[0];
      if (!slot) continue;
      core.work.commitments.set(id, {
        ...row,
        slots: evenings
          ? []
          : Array.from({ length: row.periodDays }, (_, offsetDays) => ({
              ...slot,
              offsetDays,
              startMinute: DAY_MINUTES - slot.minutes,
            })),
      });
      const minutes = evenings ? 0 : slot.minutes;
      core.work.plannedByCommitmentResidue.set(
        id,
        new Map(
          Array.from({ length: row.periodDays }, (_, at) => [at, minutes]),
        ),
      );
      evenings = true;
    }
    expect(dutyPlan(coreAPI(core), officeHost, personId).booked, where).toEqual(
      [],
    );
    const lines = noDays(play).map((item) => item.line);
    expect(lines.length, where).toBeGreaterThan(1);
    for (const line of lines)
      expect(line, where).toMatch(/: no day for it, your job fills the week$/);
  }, 240_000);

  it(`says the hearing is too close, and the season too short (draw ${seed})`, () => {
    const seasons = ({ core, personId }: OfficePlay) => {
      const api = coreAPI(core);
      const from = firstOpenDay(api, personId);
      return {
        budget: budgetSeason(api, officeHost, personId, from)?.closes,
        address: addressSeason(api, officeHost, personId, from)?.by,
      };
    };
    const play = drawn(
      "mayor",
      "had a budget and an address ahead",
      (row) => !!seasons(row).budget && !!seasons(row).address,
    );
    const { budget, address } = seasons(play);
    expect(noDays(play), play.where).toEqual([]);
    letGoOn(play, "propose-budget", budget!);
    letGoOn(play, "state-of-the-city", address!);
    const told = noDays(play);
    expect(told.find((item) => item.date === budget)?.line, play.where).toMatch(
      /^Send the budget .+: no day for it, the hearing is too close$/,
    );
    expect(
      told.find((item) => item.date === address)?.line,
      play.where,
    ).toMatch(/^Yearly address to .+: no day for it before the season ends$/);
  }, 240_000);

  it(`says a full week leaves out a colleague with a deal, and nobody else (draw ${seed})`, () => {
    const plan = ({ core, personId }: OfficePlay) =>
      dutyPlan(coreAPI(core), officeHost, personId);
    const colleagues = ({ core, personId }: OfficePlay) => {
      const { bodies } = seatView(core, personId);
      return members(coreAPI(core), bodies[0]!.officeId)
        .map(memberKey)
        .filter((id) => id !== personId)
        .sort();
    };
    const play = drawn(
      "legislator",
      "had more colleagues to see than days",
      (row) => draftsABill(row) && colleagues(row).length > 7,
    );
    const { core, personId, where } = play;
    const api = coreAPI(core);
    const booked = plan(play).booked.map((row) => row.targetId);
    // Colleagues nobody was promised a talk with wait for a later week, unsaid.
    const unsaid = colleagues(play).filter((id) => !booked.includes(id));
    expect(unsaid.length, where).toBeGreaterThan(0);
    expect(noDays(play), where).toEqual([]);
    // The last of them, once a deal is set for them, is seen this week.
    const last = unsaid.at(-1)!;
    const deal = (ids: readonly string[]) =>
      prepareAct(api, personId, "talk-to-colleague", {
        deals: Object.fromEntries(ids.map((id) => [id, "favor"])),
      });
    deal([last]);
    expect(
      plan(play).booked.map((row) => row.targetId),
      `${where}: ${personName(core, last)}`,
    ).toContain(last);
    expect(noDays(play), where).toEqual([]);
    // More deals than the week has days: the ones left out are told.
    deal(colleagues(play));
    const left = plan(play).noDay;
    expect(left.length, where).toBeGreaterThan(0);
    const lines = noDays(play).map((item) => item.line);
    expect(lines.length, where).toBeGreaterThan(0);
    for (const line of lines)
      expect(line, where).toMatch(
        /^Talk with .+ about .+: no day for it this week, your days are full$/,
      );
  }, 240_000);

  it(`is never a meeting with leaders a legislature has yet to choose (draw ${seed})`, () => {
    const leaders = ({ core, personId }: OfficePlay) =>
      officeDutyItems(core, personId, "2025-12-31").filter((item) =>
        item.line.includes("leaders of the legislature"),
      );
    const play = drawn(
      "governor",
      "had leaders to meet",
      (row) => leaders(row).length > 0,
    );
    play.core.modules.delete(LEADERSHIP_MODULE_ID);
    expect(leaders(play), play.where).toEqual([]);
  }, 240_000);

  it(`is told only to the person being played (draw ${seed})`, () => {
    const play = playAs("mayor", `${seed}:played`);
    const { core, personId, where } = play;
    playDays(play, 1);
    const through = "2027-12-31";
    expect(
      officeDutyItems(core, personId, through).length,
      where,
    ).toBeGreaterThan(0);
    const others = servingTerms(coreAPI(core))
      .map((term) => term.personId)
      .filter((id): id is string => !!id && id !== personId);
    expect(others.length, where).toBeGreaterThan(0);
    for (const id of others)
      expect(officeDutyItems(core, id, through), where).toEqual([]);
  }, 240_000);
});

it("the town's name fails out loud when the world has none", () => {
  const core = (placeName?: string) => ({ placeMetadata: { placeName } });
  expect(townNameOf(core("Rienzi, Mississippi"))).toBe("Rienzi");
  expect(() => townNameOf(core())).toThrow("no name");
});
