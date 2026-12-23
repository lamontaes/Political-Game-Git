// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decideHearing, officeFacts } from "../../../src/bench/office-facts";
import { billPaper, seatView } from "../../../src/bench/legislature";
import {
  addDays,
  addDaysText,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { considerBribe } from "../../../src/core2/modules/corruption";
import {
  appointmentHeld,
  appointmentsIn,
  clemencyAuthority,
  GOVERNOR_DECIDES_CLEMENCY,
} from "../../../src/core2/modules/executive";
import { JUSTICE_MODULE_ID } from "../../../src/core2/modules/justice";
import { lawChain } from "../../../src/core2/modules/laws";
import {
  servingTerms,
  servingTermsOf,
} from "../../../src/core2/modules/offices";
import { PRESS_MODULE_ID } from "../../../src/core2/modules/press";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
import {
  CASES_MODULE_ID,
  casesOpenFor,
} from "../../../src/core2/modules/constituent-cases";
import {
  committeeAgendaOn,
  committeeRecords,
  draftBill,
  memberKey,
  members,
  nextSittingOf,
  scheduleVote,
} from "../../../src/core2/modules/legislature";
import {
  committeeAssignment,
  committeeRoster,
  LEADERSHIP_MODULE_ID,
} from "../../../src/core2/modules/leadership";
import { deskWaiting } from "../../../src/core2/modules/office-day";
import { coreAPI, fillInCount } from "../../../src/core2/state";
import {
  askFor,
  playAs,
  playDays,
  type OfficePlay,
  type OfficeRole,
} from "../../support/office-play";

// What waits on an officeholder came up as a title and two buttons (CTO, Dec 22): a bill with no word
// of what it does, a visitor with no face, a prisoner with no crime. One call reads every fact.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const PLACES = 3;

type Facts = ReturnType<typeof officeFacts>[number];
type Kind = Facts["kind"];

/** Every morning's facts over `days` days as one officeholder. */
function mornings(
  play: OfficePlay,
  days: number,
  each: (facts: Facts[]) => void,
) {
  for (let day = 0; day < days; day += 1) {
    const facts = officeFacts(play.core);
    each(facts);
    playDays(play, 1);
    if (!play.core.people.get(play.personId as never)?.alive) return;
  }
}

/** Each fact against the record its own engine keeps. */
function agrees(play: OfficePlay, row: Facts) {
  const { core, personId, where } = play;
  const api = coreAPI(core);
  const at = `${where}, ${core.date}, ${row.kind}`;
  if (row.kind === "bill-to-sign") {
    const bill = deskWaiting(api).find((each) => each.id === row.billId)!;
    expect(row.does, at).toBe(billPaper(core, bill.id).title);
    expect(row.lastDay >= core.date, `${at}: ${row.lastDay}`).toBe(true);
    expect(
      row.votes.some((vote) => vote.vote === "yes"),
      at,
    ).toBe(true);
  } else if (row.kind === "office-hours") {
    const open = casesOpenFor(api, personId);
    for (const person of row.people) {
      expect(
        open.map((each) => each.id),
        at,
      ).toContain(person.caseId);
      expect(person.face.bust, at).toBeTruthy();
    }
  } else if (row.kind === "job-to-fill") {
    // Someone who runs a station, sits on a board or holds a post is never told as out of work.
    for (const { personId: id, name, work } of row.candidates) {
      const press = api.moduleState(PRESS_MODULE_ID);
      const post = press.table("staff").get(id);
      const outlet = post && press.table("outlets").get(String(post.outletId))!;
      const seated =
        appointmentHeld(api, id) !== undefined ||
        servingTermsOf(api, id).length > 0;
      if (outlet || seated) expect(work, `${at}: ${name}`).not.toBe("none");
      // Only their outlet employs them: the name on its door is the one told.
      if (outlet && !seated && !core.people.get(id as never)?.jobId)
        expect(work, `${at}: ${name}`).toMatchObject({
          employer: core.organizations.get(outlet.organizationId as never)!
            .name,
        });
      // A work place with no name reads as a hole in the sentence.
      expect(JSON.stringify(work), `${at}: ${name}`).not.toMatch(
        /undefined|null|""/,
      );
    }
  } else if (row.kind === "clemency") {
    expect(row.crimes.length, at).toBeGreaterThan(0);
    expect(row.release > core.date, at).toBe(true);
    expect(row.sentenceMonths, at).toBeGreaterThan(0);
  }
}

/** A head whose job the player fills dies, so the job is open. */
function openAJob(
  { core, personId }: OfficePlay,
  keyOf: "townPlaceId" | "stateKey",
) {
  const api = coreAPI(core);
  const row = appointmentsIn(api, lawChain(api)[keyOf]!).find(
    (each) =>
      each.appointedBy === personId &&
      core.people.get(each.holderId as never)?.alive,
  );
  const head = row && core.people.get(row.holderId as never);
  if (!head) return;
  Object.assign(head, { alive: false, diedOn: makeIsoDate(core.date) });
  if (head.jobId) api.endJob(head.jobId, `died:${core.date}`);
}

/** Someone the state convicted of a bribe they offered, serving a term this governor may end. */
function aPrisoner({ core, personId }: OfficePlay): string | undefined {
  const api = coreAPI(core);
  const officials = servingTerms(api).flatMap((term) =>
    term.personId && term.personId !== personId ? [term.personId] : [],
  );
  const offerers = townResidentsByCash(core, api).filter(
    (row) => row.alive && !officials.includes(row.id),
  );
  let crime: ReturnType<typeof considerBribe> = null;
  for (const offerer of offerers.slice(0, 15))
    for (const officialId of officials.slice(0, 40))
      crime ??= considerBribe(api, {
        offererId: offerer.id,
        officialId,
        stakeMinor: 50_000_000,
        pick: { offer: true, take: false },
        subjectId: `favor:${offerer.id}:${officialId}`,
      });
  if (!crime) return undefined;
  const table = (name: string) =>
    api.moduleState(JUSTICE_MODULE_ID).table(name);
  table("cases").put({
    id: "case:facts",
    kind: "person",
    status: "convicted",
    defendantId: crime.offererId,
    prosecutorOfficeId: `prosecutor:${lawChain(api).stateKey}`,
    crimeIds: [crime.id],
    plea: true,
    testifiedAgainst: [crime.officialId],
  });
  table("sentences").put({
    id: "sentence:facts",
    personId: crime.offererId,
    caseId: "case:facts",
    custodyMonths: 40,
    fineMinor: 500_000,
    finePaidMinor: 200_000,
    releaseDate: addDaysText(core.date, 900),
  });
  table("custody").put({
    id: "custody:facts",
    kind: "person",
    personId: crime.offererId,
    sentenceId: "sentence:facts",
    status: "serving",
    from: addDaysText(core.date, -300),
    until: addDaysText(core.date, 900),
  });
  return crime.officialId;
}

/** Four residents bring the player a problem each: few towns have one of every kind in three weeks. */
function visitors({ core, personId }: OfficePlay, jailed: string) {
  const table = coreAPI(core).moduleState(CASES_MODULE_ID).table("cases");
  const problems = [
    ["looking-for-work", { cushionMonths: 3 }],
    ["paid-under-minimum-wage", { hourlyMinor: 900, floorMinor: 1200 }],
    ["rent-notice", { owedMinor: 80_000, cureBy: addDaysText(core.date, 20) }],
    ["family-in-custody", { relativeId: jailed, custodyId: "custody:facts" }],
  ] as const;
  const residents = townResidentsByCash(core, coreAPI(core)).filter(
    (row) => row.alive && row.id !== personId && row.id !== jailed,
  );
  problems.forEach(([problem, facts], at) =>
    table.put({
      id: `case:facts:${problem}`,
      personId: residents[at]!.id,
      officialId: personId,
      problem,
      severity: 1,
      standing: 0,
      facts,
      opened: core.date,
      respondBy: addDaysText(core.date, 10 + at),
      status: "open",
      handledBy: null,
      outcome: null,
    }),
  );
}

const WANTED: readonly (readonly [
  OfficeRole,
  number,
  readonly Kind[],
  (play: OfficePlay) => void,
])[] = [
  [
    "mayor",
    21,
    ["bill-to-sign", "job-to-fill", "office-hours"],
    (play) => {
      openAJob(play, "townPlaceId");
      if (!aPrisoner(play)) return;
      const { core } = play;
      const jailed = coreAPI(core)
        .moduleState(JUSTICE_MODULE_ID)
        .table("custody")
        .get("custody:facts") as unknown as { personId: string };
      visitors(play, jailed.personId);
      const hours = officeFacts(core).find(
        (row) => row.kind === "office-hours",
      )!;
      expect(
        hours.kind === "office-hours" && hours.people,
        play.where,
      ).toMatchObject([
        { monthsOfSavings: 3 },
        { hourlyMinor: 900, lawMinor: 1200 },
        { owedMinor: 80_000, payBy: addDaysText(core.date, 20) },
        {
          relative: expect.objectContaining({ personId: jailed.personId }),
          release: addDaysText(core.date, 900),
        },
      ]);
    },
  ],
  [
    "governor",
    30,
    ["bill-to-sign", "job-to-fill", "clemency"],
    (play) => {
      openAJob(play, "stateKey");
      aPrisoner(play);
    },
  ],
  ["legislator", 30, ["committee", "vote"], () => undefined],
];

/** The player files bills with their chamber, a question each, until one committee has two before it (`busy`). */
function twoBillsFiled<T>(
  { core, personId }: OfficePlay,
  busy: () => T | undefined,
): T | undefined {
  const api = coreAPI(core);
  const { bodies, questions } = seatView(core, personId);
  const body = bodies.find((row) => row.members.length > 1);
  // Between sessions no sitting is on the calendar for a bill to be put down for.
  if (!body || !nextSittingOf(api, body.officeId)) return undefined;
  for (const question of questions) {
    const bill = draftBill(api, {
      bodyOfficeId: body.officeId,
      sponsorId: personId,
      provisions: [{ kind: "policy-question", question, value: 1 }],
    });
    if (bill.status !== "drafted") continue;
    scheduleVote(api, bill.id);
    const found = busy();
    if (found) return found;
  }
  return undefined;
}

/** The chamber's leadership gives the player the chair of one of its committees. */
function seatAsChair(
  { core, personId }: OfficePlay,
  chamber: string,
  committee: string,
) {
  const api = coreAPI(core);
  const seated = committeeRoster(api, chamber, committee)!;
  const { id } = committeeAssignment(api, chamber, committee)!;
  const table = api.moduleState(LEADERSHIP_MODULE_ID).table("committees");
  table.put({
    ...table.get(id)!,
    memberIds: [...new Set([personId, ...seated.memberIds])],
    chairId: personId,
  });
}

/** A committee's day tells something only with a bill before it, and an open job only with someone to give it to. */
const tells = (row: Facts) =>
  row.kind === "committee"
    ? row.bills.length > 0
    : row.kind !== "job-to-fill" || row.candidates.length > 0;

describe(`the facts behind what waits on an officeholder (draw ${seed})`, () => {
  for (const [role, days, wanted, opens] of WANTED)
    it(`one call gives them all to a ${role}, the same twice`, () => {
      const seen = new Map<Kind, string>();
      const places: string[] = [];
      // Three places at least, and more until each kind has come up.
      for (
        let draw = 0;
        draw < 8 && (draw < PLACES || !wanted.every((kind) => seen.has(kind)));
        draw += 1
      ) {
        const play = playAs(role, `${seed}:${role}:${draw}`);
        // Two of the questions start off (office-questions-start-off.test.ts); the facts behind them are kept ready.
        askFor(play, "clemency", "name-department-head");
        places.push(play.where);
        // The player's hand is on the clock from the first day played.
        playDays(play, 1);
        opens(play);
        mornings(play, days, (facts) => {
          const people = fillInCount(play.core);
          expect(officeFacts(play.core), play.where).toEqual(facts);
          expect(fillInCount(play.core), `${play.where}: read twice`).toBe(
            people,
          );
          for (const row of facts) {
            agrees(play, row);
            if (!seen.has(row.kind) && tells(row))
              seen.set(
                row.kind,
                `${play.where}, ${play.core.date}: ${JSON.stringify(row).slice(0, 700)}`,
              );
          }
        });
      }
      process.stdout.write(
        `FACTS ${[...places, ...[...seen].map((row) => row.join(" "))].join("\nFACTS ")}\n`,
      );
      for (const kind of wanted)
        expect([...seen.keys()], `${kind}: ${places.join("; ")}`).toContain(
          kind,
        );
    }, 900_000);

  it("a fact that is missing says which", () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 8; draw += 1) {
      const play = playAs("governor", `${seed}:missing:${draw}`);
      askFor(play, "clemency");
      const { core, where } = play;
      playDays(play, 1);
      const named = GOVERNOR_DECIDES_CLEMENCY.includes(
        clemencyAuthority(lawChain(coreAPI(core)).stateKey) ?? "",
      )
        ? aPrisoner(play)
        : undefined;
      const plea = () =>
        officeFacts(core).find((row) => row.kind === "clemency");
      const before = named ? plea() : undefined;
      // Where a board decides clemency, no petition comes to the governor.
      if (before?.kind !== "clemency") {
        passed.push(where);
        continue;
      }
      expect(
        before.namedInCourt.map((row) => row.personId),
        where,
      ).toEqual([named]);
      expect([
        before.servedDays,
        before.fineMinor,
        before.finePaidMinor,
      ]).toEqual([300, 500_000, 200_000]);
      const cases = coreAPI(core).moduleState(JUSTICE_MODULE_ID).table("cases");
      cases.put({ ...cases.get("case:facts")!, crimeIds: ["crime:gone"] });
      expect(plea, where).toThrow(
        "Missing from the record: the crime, on crime:gone",
      );
      return;
    }
    throw new Error(`No governor had a petition: ${passed.join("; ")}`);
  }, 900_000);

  it("a chair hears one bill and holds the other", () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 8; draw += 1) {
      const play = playAs("legislator", `${seed}:chair:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      playDays(play, 1);
      /** A committee of the player's own chamber with two bills or more before it in the days ahead. */
      const busy = () => {
        for (let ahead = 2; ahead <= 7; ahead += 1) {
          const load = new Map<string, number>();
          for (const { chamber, committee } of committeeAgendaOn(
            api,
            addDays(makeIsoDate(core.date), ahead),
          )) {
            if (
              !members(api, chamber).some((row) => memberKey(row) === personId)
            )
              continue;
            const id = `${chamber}|${committee}`;
            const count = (load.get(id) ?? 0) + 1;
            if (count > 1) return { chamber, committee };
            load.set(id, count);
          }
        }
        return undefined;
      };
      let found = busy();
      for (let day = 0; day < 20 && !found; day += 1) {
        found = twoBillsFiled(play, busy) ?? busy();
        if (!found) playDays(play, 1);
      }
      if (!found) {
        passed.push(`${where}: no committee with two bills by ${core.date}`);
        continue;
      }
      seatAsChair(play, found.chamber, found.committee);
      for (let day = 0; day < 8; day += 1) {
        const mine = officeFacts(core).flatMap((row) =>
          row.kind === "committee"
            ? row.bills.filter((bill) => bill.hearing)
            : [],
        );
        const [first, second] = mine;
        if (!first || !second) {
          playDays(play, 1);
          continue;
        }
        decideHearing(core, first.billId, true);
        decideHearing(core, second.billId, false);
        playDays(play, 8);
        const of = (id: string) => committeeRecords(api, id)[0];
        expect(of(first.billId)?.heard, `${where}: ${first.billId}`).toBe(true);
        expect(of(second.billId)?.heard, `${where}: ${second.billId}`).toBe(
          false,
        );
        process.stdout.write(
          `FACTS chair, ${where} by ${core.date}: heard ${first.does} Held ${second.does}\n`,
        );
        return;
      }
      passed.push(`${where}: never two bills at once in the chair`);
    }
    throw new Error(`No chair with two bills on a day: ${passed.join("; ")}`);
  }, 900_000);
});
