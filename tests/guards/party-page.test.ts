import { describe, expect, it, vi } from "vitest";
import {
  pageWorld,
  type PageMoment,
} from "../../src/director/pages/page-world";
const tables = vi.hoisted(() => new Map<string, Map<string, unknown>>());
vi.mock("../../src/core2/state", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/core2/state")>()),
  coreAPI: () => ({
    moduleState: () => ({ table: (k: string) => tables.get(k) }),
  }),
}));
const date = "2025-04-19";
const core = {
  date,
  playerId: "p",
  durableLog: new Map([
    [
      "i",
      {
        date: "2025-03-20",
        kind: "party-meeting-invited",
        facts: {
          partyId: "a",
          inviteId: "a:" + date,
          askedId: "p",
          chairId: "chair",
          meetingDate: date,
        },
      },
    ],
  ]),
};
const base = {
  core,
  playerId: "p",
  themId: "chair",
  recordId: "i",
  at: { date, minuteOfDay: 600, outing: false },
  byPhone: true,
} as unknown as PageMoment;
const at = (changes: Partial<PageMoment> = {}) =>
  pageWorld({ ...base, ...changes });
describe("party pages read only the exact decision", () => {
  it("keeps a yes distinct from a meeting that actually occurred", () => {
    const pending = new Map(),
      meetings = new Map();
    tables.set("playerAttends", pending);
    tables.set("meetings", meetings);
    for (const answer of ["asked", "no", "yes"]) {
      pending.set("a:" + date, { partyId: "a", date, answer });
      expect(at().fact("party.accepted")).toBe(answer === "yes");
      expect(at().fact("party.invitation-pending")).toBe(answer === "asked");
      expect(at().fact("party.attended")).toBeUndefined();
    }
    meetings.set("party-meeting:a:" + date, {
      date,
      partyId: "a",
      attendeeIds: ["someone"],
    });
    expect(at().fact("party.attended")).toBe(false);
    meetings.set("party-meeting:a:" + date, {
      date,
      partyId: "a",
      attendeeIds: ["p"],
    });
    expect(at().fact("party.attended")).toBe(true);
    expect(
      at({ recordId: "different" }).fact("party.accepted"),
    ).toBeUndefined();
    expect(
      at({ themId: base.playerId }).fact("party.attended"),
    ).toBeUndefined();
    pending.clear();
    expect(at().fact("party.accepted")).toBeUndefined();
    expect(at().fact("party.attended")).toBe(true);
  });
  it("a prior refusal needs the same person and filing, strictly earlier, with no group", () => {
    const id = "endorsement:f:chair";
    const row = {
      id,
      organizationId: null,
      filingId: "f",
      contestId: "race",
      speakerId: "chair",
      askerId: "p",
      candidateId: "p",
      date: "2025-04-18",
      answer: "no",
    };
    const rows = new Map();
    tables.set("endorsements", rows);
    const read = (k = "party.prior-refusal") =>
      at({ recordId: id, contestId: "race" }).fact(k);
    expect(read()).toBeUndefined();
    rows.set(id, row);
    expect(read()).toBe(true);
    expect(read("party.endorsed")).toBe(false);
    for (const change of [
      { organizationId: "a" },
      { speakerId: "other" },
      { contestId: "other" },
      { filingId: "other" },
      { askerId: "other" },
    ]) {
      rows.set(id, { ...row, ...change });
      expect(read()).toBeUndefined();
    }
    rows.set(id, { ...row, date });
    expect(read()).toBe(false);
    rows.set(id, { ...row, answer: "yes" });
    expect(read()).toBe(false);
    expect(read("party.endorsed")).toBe(true);
    rows.set(id, { ...row, answer: "withdrawn" });
    expect(read("party.endorsed")).toBe(false);
  });
});

import { nextInvitation } from "../../src/director/pages/next-invitation";

it("SIX follows an actual no and absence with a fresh invitation, once", () => {
  const prior = "2025-03-20";
  const previousId = "party-meeting-invited:a:" + prior + ":p";
  const previous = {
    date: "2025-02-18",
    kind: "party-meeting-invited",
    facts: {
      partyId: "a",
      inviteId: "a:" + prior,
      askedId: "p",
      chairId: "chair",
      meetingDate: prior,
    },
  };
  const log = new Map(core.durableLog);
  log.set(previousId, previous);
  const moment = {
    ...base,
    core: { ...core, date: "2025-03-21", durableLog: log },
    at: { ...base.at, date: "2025-03-21" },
  } as unknown as PageMoment;
  const answers = new Map(),
    meetings = new Map();
  tables.set("playerAttends", answers);
  tables.set("meetings", meetings);
  const set = (day: string, answer: string) =>
    answers.set("a:" + day, { partyId: "a", date: day, answer });
  set(date, "asked");
  set(prior, "no");
  const read = () => nextInvitation(moment);
  expect(read()).toBeUndefined();
  const attended = (ids: string[]) =>
    meetings.set("party-meeting:a:" + prior, {
      partyId: "a",
      date: prior,
      attendeeIds: ids,
    });
  attended(["chair", "p"]);
  expect(read()).toBeUndefined();
  attended(["chair"]);
  const actual = read();
  expect(actual?.at).toBe(227);
  expect(actual?.text).toContain("April 19");
  expect(nextInvitation({ ...moment, byPhone: false })).toBeUndefined();
  expect(nextInvitation({ ...moment, themId: base.playerId })).toBeUndefined();
  for (const alternative of ["asked", "yes"]) {
    set(prior, alternative);
    expect(read()).toBeUndefined();
  }
  set(prior, "no");
  set(date, "yes");
  expect(read()).toBeUndefined();
  set(date, "asked");
  log.delete(previousId);
  expect(read()).toBeUndefined();
});
