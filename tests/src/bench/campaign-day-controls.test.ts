/**
 * The campaign day from play: the choices the records offer come through the
 * bench view with the control names, and taking one runs the engine's own act
 * (owner ruling, Oct 14), in a random place drawn from all 56.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { coreAPI } from "../../../src/core2/state";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { CoreState } from "../../../src/core2/types";
import { lawChain } from "../../../src/core2/modules/laws";
import { townSeats } from "../../../src/core2/modules/offices";
import {
  fileCandidacy,
  openContests,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  campaignFor,
  type CauseRow,
  doorsKnockedOf,
} from "../../../src/core2/modules/campaigns";
import { interviewsFor } from "../../../src/core2/modules/press";
import { campaignDayChoices } from "../../../src/core2/campaign-day";
import {
  campaignAct,
  campaignDay,
  campaignView,
  outingScene,
} from "../../../src/bench/campaign";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256")
    .update(`campaign-day-controls:${Date.now()}`)
    .digest("hex");

const PLACES = 6;
/**
 * How many weeks a place's world runs, a week at a time, until a local race
 * takes a filing. Every race opens its filing on a real day (since Nov 4), so
 * on the start day most places have none open, and a town's next local race
 * can open more than a year in.
 */
const WEEKS = 104;

/** The world as played, in a place drawn from all 56, and who could file there, richest first. */
function openWorld(purpose: string) {
  const place = drawPlace(runSeed, purpose);
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}, place seed ${place.seed}`;
  const startYear = Number(core.date.slice(0, 4));
  const adults = townResidentsByCash(core, coreAPI(core))
    // Filing refuses a resident of another town (residency), so the candidates are the
    // town's own people, not the richest adult anywhere (Valley City, Ohio, run seed
    // c59844dd5a076c023b5303f9724ab57bc7aa1874de869e94ef9d8b70ba3faa72: 0 filed).
    .filter(
      (p) =>
        p.alive &&
        p.placeId === lawChain(api).townPlaceId &&
        startYear - Number(p.birthDate.slice(0, 4)) >= 35,
    );
  return { core: core as CoreState, api, adults, where };
}

/** A local filing (never federal or state) by a candidate who holds no seat, from the records. */
function fileLocal(
  core: CoreState,
  api: ReturnType<typeof coreAPI>,
  candidate: { id: string },
  refused: Map<string, string>,
): FilingRow | null {
  if (townSeats(api).some((s) => s.holder?.personId === candidate.id))
    return null;
  core.playerId = candidate.id;
  for (const contest of openContests(api)) {
    if (contest.level === "federal" || contest.level === "state") continue;
    const filed = fileCandidacy(api, {
      personId: candidate.id,
      contestId: contest.id,
      platform: [`${PLATFORM_QUESTIONS[0]}=1`],
    });
    if (
      filed.status !== "refused" &&
      ["petitioning", "on-ballot"].includes(filed.filing.status ?? "")
    )
      return filed.filing;
    refused.set(
      contest.id,
      filed.status === "refused"
        ? filed.unmet.map((check) => check.rule).join("+") || "refused"
        : String(filed.filing.status),
    );
  }
  return null;
}

/** The ids of the door causes the engine has recorded for one candidate. */
function doorCauseIds(api: ReturnType<typeof coreAPI>, personId: string) {
  return new Set(
    (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .rows() as unknown as { id: string; candidateId: string; act: string }[]
    )
      .filter((c) => c.candidateId === personId && c.act === "door")
      .map((c) => c.id),
  );
}

/**
 * One canvass, checked against the engine's records. The doors open as a
 * scene on a street, naming the households that answered, when someone
 * answered; on a day nobody did there is no scene and no household. The
 * households are the distinct households of the people the engine recorded
 * a door cause for on this canvass (one household can give several causes,
 * so this is not the count of causes reached). Returns whether anyone
 * answered.
 */
function checkCanvass(
  core: CoreState,
  api: ReturnType<typeof coreAPI>,
  personId: string,
  before: ReadonlySet<string>,
  taken: ReturnType<typeof campaignDay>,
  where: string,
): boolean {
  expect(taken.doorsKnocked, `doors knocked: ${where}`).toBeGreaterThan(0);
  const causes = api.moduleState(CAMPAIGNS_MODULE_ID).table("causes");
  const voters = new Set(
    [...doorCauseIds(api, personId)]
      .filter((id) => !before.has(id))
      .map((id) => (causes.get(id) as unknown as { voterId: string }).voterId)
      .filter((id) => core.people.get(id)?.alive),
  );
  const households = new Set(
    [...voters].map((id) => core.people.get(id)!.householdId),
  );
  expect(
    new Set(taken.households),
    `households that answered: ${where}`,
  ).toEqual(households);
  expect(taken.reached, `causes recorded: ${where}`).toBeGreaterThanOrEqual(
    voters.size,
  );
  if (voters.size > 0) {
    expect(new Set(taken.met), where).toEqual(voters);
    expect(outingScene(core, personId, taken, new Set()).place, where).toMatch(
      /^door-knocking-/,
    );
  } else {
    expect(taken.met, `no one met when nobody answered: ${where}`).toEqual([]);
    expect(taken.households, where).toEqual([]);
  }
  return voters.size > 0;
}

/**
 * One candidate's campaign day from the view. The result is "unfunded" when
 * the calls could not pay for the venue (so the next candidate is tried),
 * and `answered` says whether anyone answered any of the day's canvasses;
 * everything else is asserted.
 */
function play(
  core: CoreState,
  api: ReturnType<typeof coreAPI>,
  filing: FilingRow,
  where: string,
): { result: string; answered: boolean } {
  const personId = filing.personId;

  const view = campaignView(core, personId).campaigns.find(
    (c) => c.filing.id === filing.id,
  )!;
  // The campaign day has no list of acts: the doors, an event, a forum, an interview, the calls and a donor meeting, each named by a control.
  expect(
    view.outings.map((c) => c.outing),
    where,
  ).toEqual(["doors", "event", "forum", "interview", "calls", "party"]);
  expect("day" in view, `no Today list: ${where}`).toBe(false);
  for (const choice of view.outings)
    expect(
      (controls.campaignOutings as Record<string, string>)[choice.outing],
      `${choice.outing}: ${where}`,
    ).toBeTruthy();
  // The hall an event or a forum rents is priced on its card before it is booked (P49, P73a): the
  // price the day's choice holds, whatever the campaign holds in cash.
  for (const choice of view.outings) {
    const hall = (choice as { hallMinor?: number }).hallMinor;
    if (choice.outing === "event" || choice.outing === "forum")
      expect(hall, `${choice.outing} shows its hall: ${where}`).toBeGreaterThan(
        0,
      );
    else expect(hall, `${choice.outing}: ${where}`).toBeUndefined();
  }
  expect(view.outings.find((c) => c.outing === "doors")!.available, where).toBe(
    true,
  );
  // Each outing is a button on the campaign board (one click, owner Dec 1, P47 and P51): one that
  // is out of reach today carries the reason the board words on hover.
  for (const choice of view.outings)
    if (!choice.available)
      expect(
        (controls.campaignUnavailable as Record<string, string>)[
          choice.why?.key ?? ""
        ],
        `${choice.outing} is out of reach and says why: ${where}`,
      ).toBeTruthy();
  expect(
    () =>
      campaignDay(core, "someone-else", { filingId: filing.id, kind: "rest" }),
    where,
  ).toThrow();

  // Canvass: the doors knocked on the campaign screen are the engine's own records.
  const firstDoors = doorCauseIds(api, personId);
  const taken = campaignDay(core, personId, {
    filingId: filing.id,
    kind: "canvass",
  });
  let answered = checkCanvass(core, api, personId, firstDoors, taken, where);
  expect(
    doorsKnockedOf(api, campaignFor(api, filing.id).id).length,
    where,
  ).toBe(taken.doorsKnocked);
  const after = campaignView(core, personId).campaigns.find(
    (c) => c.filing.id === filing.id,
  )!;
  expect(after.campaign.doors, where).toBe(taken.doorsKnocked);
  // This race has just opened for the player. Count everyone reached since
  // filing, including people who heard from a neighbor. Several records for
  // one voter move that voter by their net change in warmth.
  const records = api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("causes")
    .rows() as unknown as readonly CauseRow[];
  const changes = new Map<string, number>();
  for (const row of records) {
    if (
      row.candidateId !== personId ||
      row.date < (filing.announcedOn ?? filing.filedOn)
    )
      continue;
    changes.set(
      row.voterId,
      (changes.get(row.voterId) ?? 0) + (row.warmthAfter - row.warmthBefore),
    );
  }
  const net = [...changes.values()];
  const mine = after.causes.filter((who) => who.you);
  expect(mine, where).toHaveLength(1);
  expect(mine[0], where).toMatchObject({
    filingId: filing.id,
    candidateId: personId,
    reached: changes.size,
    warmer: net.filter((delta) => delta > 0).length,
    cooler: net.filter((delta) => delta < 0).length,
  });

  // An interview asked of an outlet that covers the race writes the engine's own interview row.
  const interview = view.outings.find((c) => c.outing === "interview")!;
  expect(
    townSeats(api).some((s) => s.holder?.personId === personId),
    `the candidate holds no seat: ${where}`,
  ).toBe(false);
  expect(interview.available, `an outlet covers the race: ${where}`).toBe(true);
  expect(interview.outletId, where).toBeTruthy();
  const asked = campaignDay(core, personId, {
    filingId: filing.id,
    kind: "interview",
    outletId: interview.outletId!,
  });
  const interviewId = asked.interview!.id;
  expect(asked.interview?.outletId, where).toBe(interview.outletId);
  expect(
    interviewsFor(api, personId).some((i) => i.id === asked.interview!.id),
    where,
  ).toBe(true);
  // An event needs the venue's price in the campaign's account: the calls raise it first, then the event is held.
  const eventControl = () =>
    campaignView(core, personId)
      .campaigns.find((c) => c.filing.id === filing.id)!
      .outings.find((c) => c.outing === "event")!;
  // The calls raise what donors give; knocking doors puts more people within reach of the next calls.
  // The days stop when the venue is paid for, or a calling day and a doors day both move nothing.
  const outing = (name: string) =>
    campaignView(core, personId)
      .campaigns.find((c) => c.filing.id === filing.id)!
      .outings.find((c) => c.outing === name)!;
  for (let day = 0; !eventControl().available; day++) {
    if (day > 400) throw new Error(`the campaign days never ran dry: ${where}`);
    // The phone button places one call at the player's current minute.
    // Use 10 AM for the calling session in this engine-level test.
    const minute = 10 * 60;
    const calls = campaignDay(core, personId, {
      filingId: filing.id,
      kind: "raise-money",
      oneCall: true,
      minute,
    });
    expect(calls.calls.length, where).toBeLessThanOrEqual(1);
    if (calls.calls.length)
      expect(
        campaignFor(api, filing.id).callHistory?.at(-1),
        where,
      ).toMatchObject({
        personId: calls.calls[0].personId,
        givenMinor: calls.raisedMinor,
        single: true,
        minute,
      });
    if (eventControl().available) break;
    if (!outing("doors").available) break;
    const knocked = doorCauseIds(api, personId);
    const households = doorsKnockedOf(api, filing.id).length;
    const doors = campaignDay(core, personId, {
      filingId: filing.id,
      kind: "canvass",
    });
    if (checkCanvass(core, api, personId, knocked, doors, where))
      answered = true;
    // Every door knocked, the canvass goes round again, so a doors day that
    // moves nothing is one that reaches no household not knocked before.
    if (
      calls.raisedMinor === 0 &&
      doorsKnockedOf(api, filing.id).length === households
    )
      break;
  }
  // What the donors left short of the venue, the candidate chooses to put
  // in from their own money (the player's own choice, by its control).
  if (!eventControl().available) {
    const short = campaignDayChoices(api, filing.id).find(
      (c) => c.kind === "event",
    )!;
    if (short.kind === "event") {
      const need = short.facts.venuePriceMinor - short.facts.cashMinor;
      const given = campaignAct(core, personId, {
        filingId: filing.id,
        kind: "contribute",
        amountMinor: need,
      }).answers[0]!.givenMinor;
      expect(given, `own money in: ${where}`).toBeLessThanOrEqual(need);
      if (given === need)
        expect(
          eventControl().available,
          `the venue is paid for: ${where}`,
        ).toBe(true);
    }
  }
  if (!eventControl().available) {
    const venue = campaignDayChoices(api, filing.id).find(
      (c) => c.kind === "event",
    )!;
    return {
      result:
        venue.kind === "event"
          ? `unfunded: cash ${venue.facts.cashMinor} of ${venue.facts.venuePriceMinor}, ${venue.facts.platformStances} stances`
          : "unfunded",
      answered,
    };
  }
  const causeIds = () =>
    (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .rows() as unknown as { id: string; candidateId: string; act: string }[]
    )
      .filter((c) => c.candidateId === personId && c.act === "speech")
      .map((c) => c.id);
  const before = new Set(causeIds());
  const held = campaignDay(core, personId, {
    filingId: filing.id,
    kind: "event",
  });
  expect(held.kind, where).toBe("event");
  const written = causeIds().filter((id) => !before.has(id));
  expect(
    written.length,
    `the event wrote the engine's cause rows (${written[0]}), interview ${interviewId}: ${where}`,
  ).toBe(held.reached);
  // Nobody comes when no one reachable in town has a reason to give the candidate an evening (no
  // dice: `whoComes` reads warmth, agreement, party and standing). That is a world's answer, so the
  // place is passed over by name and another is drawn, not a failure of the event.
  if (held.reached === 0) return { result: "held, nobody came", answered };
  expect(
    written.length,
    `cause rows written by the event: ${where}`,
  ).toBeGreaterThan(0);

  process.stdout.write(
    `campaign day: ${where}; filing ${filing.id}; interview ${interviewId}; event causes ${written.slice(0, 3).join(", ")}\n`,
  );

  // Rest takes the day and writes no act.
  expect(
    campaignDay(core, personId, { filingId: filing.id, kind: "rest" }).reached,
    where,
  ).toBe(0);
  return { result: "done", answered };
}

it(
  "shows the day's choices with control names and runs the one taken through the engine",
  () => {
    // The places are redrawn until a candidate has held an event and some
    // canvass has been answered; a draw where nobody answered still ran the
    // nobody-answered checks.
    const tried: string[] = [];
    let held = false;
    let answeredAt = "";
    for (let n = 0; n < PLACES; n++) {
      const { core, api, adults, where } = openWorld(
        `campaign-day-controls:${n}`,
      );
      let filed = 0;
      const notes: string[] = [];
      // The world runs a week at a time until a local race takes a filing;
      // a race that refuses them all does not end the wait.
      const refused = new Map<string, string>();
      let weeksWaited = 0;
      for (;;) {
        for (const candidate of adults.slice(0, 60)) {
          if (filed >= 5) break;
          const filing = fileLocal(core, api, candidate, refused);
          if (!filing) continue;
          filed++;
          const { result, answered } = play(core, api, filing, where);
          if (answered && !answeredAt) answeredAt = `${where}, ${filing.id}`;
          notes.push(
            `${result}${answered ? ", answered" : ", nobody answered"}`,
          );
          if (result === "done") {
            held = true;
            break;
          }
        }
        if (filed || weeksWaited >= WEEKS) break;
        advanceCore(core, addDays(makeIsoDate(core.date), 7));
        weeksWaited += 1;
      }
      tried.push(
        `${where} (${filed} filed after ${weeksWaited} weeks, reached ${core.date}; ${notes.join("; ")}${
          filed
            ? ""
            : `; refused: ${[...refused].map(([id, rule]) => `${id} (${rule})`).join(", ") || "none open"}`
        })`,
      );
      if (held && answeredAt) {
        process.stdout.write(`canvass answered: ${answeredAt}\n`);
        return;
      }
    }
    throw new Error(
      `${held ? "" : "no candidate could pay for an event; "}${answeredAt ? "" : "no canvass was answered; "}in ${PLACES} places: ${tried.join(" | ")}`,
    );
    // One drawn place, built and played through its campaign days, took 196
    // seconds on a 4-core container (Springville, Utah); up to PLACES of them.
  },
  PLACES * 250_000,
);
