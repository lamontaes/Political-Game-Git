import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { campaignDay } from "../../../src/bench/campaign";
import { fileForOffice } from "../../../src/bench/government";
import { leaveHoldsToCharacter } from "../../../src/bench/office";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  LEGISLATURE_MODULE_ID,
  members,
} from "../../../src/core2/modules/legislature";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import {
  ELECTIONS_MODULE_ID,
  standing,
  playerContests,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { advanceCore } from "../../../src/core2/life";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import { CAMPAIGNS_MODULE_ID } from "../../../src/core2/modules/campaigns";
import {
  stateFloorHolds,
  voteOnStateFloor,
} from "../../../src/core2/office-day-state";
import { SCHOOL_MODULE_ID } from "../../../src/core2/school-measures";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { CIRCUMSTANCES } from "../../../src/director/circumstance";
import {
  DEFAULT_DIRECTOR_DATA,
  type Director,
} from "../../../src/director/ledger";
import {
  lawName,
  purposeScene,
  replyInScene,
} from "../../../src/director/purpose-scene";
import { composeScene } from "../../../src/director/scene";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";
import { gatherSignatures } from "../../support/campaign-petition-kit";

// Scenes from circumstance (owner, Oct 27, 01:30 Eastern: "if the
// circumstances are right in the simulation, they should be callable"). A
// played year in a drawn place as the town's new adult (the ordinary player),
// another as a sitting member of a council or board, another as the new adult
// filed for the soonest race once they turn 18, and another as a member of the
// state legislature, each played through the player clock as the bench plays
// it. Each scene from circumstance is
// checked at its stop: its record was written that day and, unless the row
// follows a sitting, does not name the player; the person cast is someone
// else and stands in the scene; the scene composes; and a scene with a
// purpose is answered with its first reply, whose record the core writes and
// whose time together the relationship engine records. Across the worlds,
// each family of circumstance the owner named calls at least one scene.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const DAYS = 365;
const DRAWS = 2;
/** Days between the filed player's canvasses (the bench's campaign day, once a week). */
const DOOR_DAYS = 7;

/**
 * The families of circumstance (owner, Oct 27) that every drawn year
 * carries, and the rows of each. A hire (new-coworker) and a rival's message
 * (rival-message) are counted and printed, not asserted: a year in one town carries one or none, so whether
 * any comes is the draw's, not the producer's
 * (director-circumstance-rare-families-asserted).
 */
const FAMILIES: Readonly<Record<string, readonly string[]>> = {
  "a law passed or in force": [
    "vote-read-street",
    "law-reached-street",
    "law-news-street",
  ],
  "a hallway at the capitol": ["hallway-colleague", "hallway-reporter"],
  "a hallway after a sitting": ["hallway-colleague", "hallway-reporter"],
};

/** The families each way of playing can show; after the first draw, a way is played only while one is unfired. */
const SHOWS: Readonly<
  Record<"resident" | "member" | "candidate" | "legislator", readonly string[]>
> = {
  resident: [],
  member: ["a law passed or in force", "a hallway after a sitting"],
  candidate: ["a law passed or in force"],
  legislator: ["a hallway at the capitol"],
};

interface Fired {
  where: string;
  row: string;
  date: string;
  recordId: string;
  castId: string;
  typeKey: string;
  /** The reply's record, when the scene has a purpose that composed. */
  replyId?: string;
}

/**
 * Plays as the bench plays: the player clock runs to each stop; a job offer
 * is taken (the offer card's Take it control); a scene from
 * circumstance is opened and, when it has a purpose, answered with its first
 * reply on its own day; a choice takes its first offer.
 */
function playYear(
  core: CoreState,
  director: Director,
  personId: PersonId,
  where: string,
  options: { canvass?: boolean; days?: number } = {},
): Fired[] {
  // Followed as play follows the person it controls: their records are kept.
  core.focusPersonIds.add(personId);
  director.watch(core, personId);
  const book = director.ledger.people.get(personId)!;
  const fired: Fired[] = [];
  const open = (momentId: string) => {
    const entry = book.schedule.find((row) => row.momentId === momentId);
    const moment = book.momentsById.get(momentId);
    if (!entry || !moment?.label.startsWith("circumstance:")) return;
    const record = core.durableLog.get(moment.causeId);
    // A cause is a logged record, or a core record read directly (a job, a
    // household member, a school year's result, a door the campaign knocked).
    const result = (coreAPI(core)
      .moduleState(SCHOOL_MODULE_ID)
      .table("results")
      .get(moment.causeId) ??
      coreAPI(core)
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .get(moment.causeId)) as unknown as { date: string } | undefined;
    expect(
      record ??
        core.jobs.get(moment.causeId) ??
        core.people.get(moment.causeId as PersonId) ??
        result,
      moment.id,
    ).toBeTruthy();
    const row = CIRCUMSTANCES.rows.find(
      (item) => `circumstance:${item.id}` === moment.label,
    )!;
    // A row lands its days after the record; one whose news keeps
    // (`keepsDays`) may land on any day of its window, where the day it was due
    // went to another scene: the engine's own rule (ledger.ts, laterDays).
    const window = (date: string) =>
      Array.from(
        {
          length:
            (row.keepsDays ?? row.afterDays ?? 0) - (row.afterDays ?? 0) + 1,
        },
        (_, step) => addDays(makeIsoDate(date), (row.afterDays ?? 0) + step),
      );
    // A later day of the window is the engine's only where each morning
    // before it went to another of the player's scenes, the row was not yet
    // due again (its spacing from its last showing, ledger.ts), or the row's
    // one offer that morning went to another of its records (the day's board
    // keeps the offers it cut): a kept row is offered each morning it is due
    // until it wins the day once.
    const everyDays =
      DEFAULT_DIRECTOR_DATA.parameters[row.everyParameter]!.value;
    const rowNotDue = (day: string) =>
      book.schedule.some(
        (other) =>
          other.momentId !== moment.id &&
          other.date <= day &&
          addDays(makeIsoDate(other.date), everyDays) > day &&
          book.momentsById.get(other.momentId)?.label === moment.label,
      );
    const offeredAnother = (day: string) =>
      book.schedule.some(
        (other) =>
          other.date === day &&
          (other.board?.offers ?? []).some(
            (offer) =>
              offer.rowId === row.id && offer.causeId !== moment.causeId,
          ),
      );
    const laterOnlyAfterOthers = (date: string) => {
      for (const day of window(date)) {
        if (day >= moment.date) break;
        if (rowNotDue(day) || offeredAnother(day)) continue;
        expect(
          book.schedule.some(
            (other) =>
              other.date === day &&
              other.momentId !== moment.id &&
              other.outcome.startsWith("scene"),
          ),
          `${moment.id}: lands on ${moment.date}, and on ${day} the player had no other scene`,
        ).toBe(true);
      }
    };
    if (result) {
      expect(window(result.date), moment.id).toContain(moment.date);
      laterOnlyAfterOthers(result.date);
    }
    if (record) {
      // Its record is the day's own, or a row's days after it (the morning
      // after the count), within the row's window.
      expect(window(record.date), moment.id).toContain(moment.date);
      laterOnlyAfterOthers(record.date);
      if (!row.playerNamed)
        expect(record.personIds, moment.id).not.toContain(personId);
    }
    const castId = moment.counterpartIds[0]!;
    expect(castId, moment.id).not.toBe(personId);
    const binding = entry.bindings[0]!;
    expect(binding.typeKey, moment.id).toBe(row.typeKey);
    expect(
      binding.roles.some((role) => role.personIds.includes(castId)),
      `${moment.id}: the cast is in the scene`,
    ).toBe(true);
    expect(
      composeScene(core, director, personId, entry),
      moment.id,
    ).toBeTruthy();
    const purpose = purposeScene(core, director, personId, entry, {
      includeHeld: true,
    });
    // A door on the player's canvass is the player asking for the vote: the
    // narrator sets the door, the player's request opens, the resident answers.
    if (row.id.startsWith("door-")) {
      expect(purpose?.kind, `${moment.id}: the door is a scene`).toBe(
        "composed",
      );
      // Only while the race is still to come: never after the count.
      const contestId = (
        coreAPI(core)
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("impressions")
          .get(`${castId}|${personId}`) as unknown as
          { contestId?: string } | undefined
      )?.contestId;
      const electionDate = (
        coreAPI(core)
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .get(contestId ?? "") as unknown as
          { electionDate?: string } | undefined
      )?.electionDate;
      expect(electionDate! > moment.date, `${moment.id}: before the vote`).toBe(
        true,
      );
      if (purpose?.kind === "composed") {
        const talk = purpose.scene.talk;
        expect(talk.narration.length, moment.id).toBeGreaterThan(0);
        expect(talk.state.move, moment.id).toBe("request");
        expect(talk.tree.lines[0]?.speakerId, moment.id).toBe(castId);
        process.stdout.write(
          `DOOR ${where}: ${[...talk.narration, talk.state, ...talk.tree.lines].map((line) => line.text).join(" / ")} / choices: ${talk.tree.replies.map((reply) => reply.line.text).join(" | ")}\n`,
        );
      }
    }
    // A resident who read that a law took effect has something to say about
    // it: the law in force, by the laws engine (a stop with no line for a
    // state law was skipped, Mount Horeb, Wisconsin, Oct 30). A law no bank
    // names has nothing to tell, and its stop is skipped (a state's average
    // local sales tax, Kansas, seed 2d5c12bd505b2442da2ca77daf71335c45d1cfe8).
    const series = core.durableLog.get(moment.causeId)?.facts?.series;
    if (
      row.id === "law-news-street" &&
      typeof series === "string" &&
      lawName(series)
    )
      expect(purpose?.kind, `${moment.id}: ${JSON.stringify(purpose)}`).toBe(
        "composed",
      );
    let replyId: string | undefined;
    if (purpose?.kind === "composed") {
      replyId =
        replyInScene(core, director, personId, entry, [P.zero], {
          includeHeld: true,
        }) ?? undefined;
      expect(replyId, `${moment.id}: the first reply is recorded`).toBeTruthy();
      expect(core.durableLog.get(replyId!)?.facts?.causeId).toBe(
        moment.causeId,
      );
    }
    fired.push({
      where,
      row: row.id,
      date: moment.date,
      recordId: moment.causeId,
      castId,
      typeKey: binding.typeKey,
      ...(replyId ? { replyId } : {}),
    });
  };
  let packet: ReturnType<typeof advancePlayerV1> | undefined = advancePlayerV1(
    core,
    {
      controlledPersonId: personId,
      through: {
        date: addDays(makeIsoDate(core.date), options.days ?? DAYS),
        minuteOfDay: P.zero,
      },
    },
  );
  // A candidate knocks doors as the bench's campaign day lets them: at a
  // stop, once a week, while their race is still to come.
  let canvassedOn: string | undefined;
  const canvass = () => {
    if (!options.canvass) return;
    if (canvassedOn && addDays(makeIsoDate(canvassedOn), DOOR_DAYS) > core.date)
      return;
    const api = coreAPI(core);
    const filing = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("filings")
        .query("byPerson", [personId]) as unknown as FilingRow[]
    ).find(
      (row) =>
        standing(row) &&
        ((
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("contests")
            .get(row.contestId) as unknown as
            { electionDate: string } | undefined
        )?.electionDate ?? "") > core.date,
    );
    if (!filing) return;
    campaignDay(core, personId, { filingId: filing.id, kind: "canvass" });
    canvassedOn = core.date;
  };
  // A life can end inside the year: the clock refuses a person who has died,
  // and the played year ends with them.
  const resume = (input: Parameters<typeof resumePlayerV1>[1]) => {
    try {
      return resumePlayerV1(core, input);
    } catch (error) {
      if (core.people.get(personId)?.alive) throw error;
      return undefined;
    }
  };
  let lastPauseId = "";
  while (packet && packet.kind !== "complete") {
    if (packet.kind === "stop") {
      canvass();
      // A stop with a hold the player has not answered comes back as the same
      // pause, its packet unchanged (player-v1.ts, resumePlayerV1): the player
      // has seen its scenes, so they are opened once. Only then does the
      // player leave the holds to the character, as the bench's checks do (a
      // sitting member's meeting, a legislator's floor vote); a stop that moves
      // on is left to play as it always did, so the meeting's own hearings and
      // the hallway after it still happen. A scene the director offers again
      // at a later pause is opened, and counted, again.
      if (packet.pauseId === lastPauseId) {
        leaveHoldsToCharacter(core, personId);
        for (const billId of stateFloorHolds(coreAPI(core)))
          voteOnStateFloor(coreAPI(core), personId, billId, "own");
      } else
        for (const stop of packet.stop.modules) {
          open(stop.recordId);
        }
      lastPauseId = packet.pauseId;
      packet = resume({ kind: "stop", pauseId: packet.pauseId });
    } else
      packet = resume({
        kind: "choice",
        pauseId: packet.pauseId,
        offerId: packet.offers[P.zero]!.offerId,
      });
  }
  // A reply is time together: the relationship engine records the contact.
  for (const row of fired.filter((item) => item.replyId)) {
    const tie = [...(core.relationshipsByPerson.get(personId) ?? [])]
      .map((id) => core.relationships.get(id)!)
      .find((rel) => rel.actorId === row.castId || rel.otherId === row.castId);
    expect(tie, `${row.replyId}: a tie with the cast`).toBeTruthy();
    expect(tie!.lastContactDate >= row.date, row.replyId).toBe(true);
  }
  // A reply to an override's sponsor is kept by the legislature as a favor or
  // a strain the member's next vote on the sponsor's bills reads.
  for (const row of fired.filter(
    (item) => item.row === "override-whip" && item.replyId,
  ))
    expect(
      coreAPI(core)
        .moduleState(LEGISLATURE_MODULE_ID)
        .table("replies")
        .get(row.replyId!),
      `${row.replyId}: the legislature keeps the reply`,
    ).toBeTruthy();
  // Spaced: never two on one day.
  const days = fired.map((row) => row.date);
  expect(new Set(days).size).toBe(days.length);
  return fired;
}

/**
 * A sitting member of a body (a council, a board: an office with other
 * members) who is a full person in town, or null. An office held alone (an
 * assessor, a mayor) sits on no body and has no hallway after a sitting.
 */
function localMember(core: CoreState): PersonId | null {
  const api = coreAPI(core);
  if (!core.modules.has(OFFICES_MODULE_ID)) return null;
  if (!core.modules.has(LEGISLATURE_MODULE_ID)) return null;
  const town = core.people.get(core.playerId!)?.placeId;
  // A town's own body first: it meets in the evening, a county board by day.
  const offices = api.moduleState(OFFICES_MODULE_ID).table("offices");
  const county = (term: TermRow) =>
    (offices.get(term.officeId) as unknown as { kind: string } | undefined)
      ?.kind === "county-board"
      ? P.one
      : P.zero;
  const terms = api
    .moduleState(OFFICES_MODULE_ID)
    .table("terms")
    .query("byStatus", ["serving"]) as unknown as TermRow[];
  const local = terms
    .filter((term) => {
      const person = core.people.get(term.personId as PersonId);
      return (
        person?.alive === true &&
        person.placeId === town &&
        members(api, term.officeId).length > 1
      );
    })
    .sort(
      (a, b) =>
        county(a) - county(b) ||
        a.officeId.localeCompare(b.officeId) ||
        a.id.localeCompare(b.id),
    );
  return (local[0]?.personId as PersonId | undefined) ?? null;
}

/**
 * A sitting member of the state's legislature, a full person wherever they
 * live (playing as anyone, owner, Oct 26), or null.
 */
function stateLegislator(core: CoreState): PersonId | null {
  if (!core.modules.has(OFFICES_MODULE_ID)) return null;
  const terms = coreAPI(core)
    .moduleState(OFFICES_MODULE_ID)
    .table("terms")
    .query("byStatus", ["serving"]) as unknown as TermRow[];
  const seated = terms
    .filter(
      (term) =>
        /legislature/.test(term.officeId) &&
        core.people.get(term.personId as PersonId)?.alive === true,
    )
    .sort(
      (a, b) =>
        a.officeId.localeCompare(b.officeId) || a.id.localeCompare(b.id),
    );
  return (seated[0]?.personId as PersonId | undefined) ?? null;
}

/**
 * The new adult filed for a race the town's records let them enter (one with
 * a rival filed first, else the soonest; with `inYear`, only one held inside
 * the played year), once they turn 18 (the golden path's filing step), or
 * null when none is open to them. The days before 18 run as the world's own.
 */
function fileNewAdult(
  world: ReturnType<typeof buildBenchWorld>,
  inYear = false,
): PersonId | null {
  const { core, playerId } = world;
  const born = core.people.get(playerId as PersonId)!.birthDate;
  const md = born.slice(5) === "02-29" ? "03-01" : born.slice(5);
  const eighteen = makeIsoDate(`${Number(born.slice(0, 4)) + 18}-${md}`);
  if (eighteen > core.date) advanceCore(core, eighteen);
  // A race someone else has already filed in comes first, so there is a
  // rival; then the soonest.
  const rivals = new Map<string, number>();
  for (const row of coreAPI(core)
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .rows() as unknown as FilingRow[])
    if (row.personId !== playerId)
      rivals.set(row.contestId, (rivals.get(row.contestId) ?? 0) + 1);
  const filed = [...playerContests(coreAPI(core))]
    .filter((contest) => !inYear || contest.electionDate <= lastDayOfRace())
    .sort(
      (a, b) =>
        Number(rivals.has(b.id)) - Number(rivals.has(a.id)) ||
        a.electionDate.localeCompare(b.electionDate) ||
        a.id.localeCompare(b.id),
    )
    .find((contest) =>
      ["petitioning", "on-ballot"].includes(
        (
          fileForOffice(core, playerId!, contest.id) as {
            filing?: { status?: string };
          }
        ).filing?.status ?? "",
      ),
    );
  if (!filed) return null;
  // Filing is a petition: the new candidate canvasses for signatures until
  // the clerk's check, and stands only where it puts them on the ballot.
  const filingId = `filing:${filed.id}:${playerId}`;
  gatherSignatures(core, filingId);
  const kept = coreAPI(core)
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .get(filingId) as unknown as FilingRow | undefined;
  return kept?.status === "on-ballot" ? (playerId as PersonId) : null;
}

it(`a record anywhere in the world calls a scene where the player is (seed ${seed})`, () => {
  setBookkeeping(false);
  const fired: Fired[] = [];
  const tried: string[] = [];
  const unfired = () =>
    Object.entries(FAMILIES)
      .filter(([, rows]) => !fired.some((row) => rows.includes(row.row)))
      .map(([family]) => family);
  for (let draw = 0; draw < DRAWS && unfired().length; draw += 1) {
    for (const as of [
      "resident",
      "member",
      "candidate",
      "legislator",
    ] as const) {
      // Every way of playing plays once; a later draw only for a family
      // still unfired.
      if (draw && !SHOWS[as].some((family) => unfired().includes(family)))
        continue;
      const place = drawPlace(seed, `circumstance-${as}:${draw}`);
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const personId =
        as === "resident"
          ? (world.playerId as PersonId)
          : as === "member"
            ? localMember(world.core)
            : as === "candidate"
              ? fileNewAdult(world)
              : stateLegislator(world.core);
      const where = `${place.name} (${place.key}), seed ${place.seed}, as ${
        as === "resident"
          ? "the new adult"
          : as === "member"
            ? "a sitting member"
            : as === "candidate"
              ? "the new adult, filed"
              : "a member of the state legislature"
      }`;
      tried.push(personId ? where : `${where}: no full-person member or race`);
      if (personId)
        fired.push(
          ...playYear(world.core, world.director, personId, where, {
            canvass: as === "candidate",
          }),
        );
    }
  }
  const byRow = new Map<string, Fired[]>();
  for (const row of fired)
    byRow.set(row.row, [...(byRow.get(row.row) ?? []), row]);
  process.stdout.write(
    `circumstance scenes in ${tried.join("; ")}:\n` +
      CIRCUMSTANCES.rows
        .map((row) => {
          const list = byRow.get(row.id) ?? [];
          const first = list[0];
          return `  ${row.id}: ${list.length}${
            first
              ? ` (first ${first.date} in ${first.where.split(" (")[0]}, record ${first.recordId}, cast ${first.castId}${first.replyId ? `, reply ${first.replyId}` : ""})`
              : ""
          }`;
        })
        .join("\n") +
      "\n",
  );
  expect(unfired(), tried.join("; ")).toEqual([]);
  // Up to six played years, each about a minute: the budget for all of them.
  // Each played test fails by its own limit, with its seed in its name, well
  // inside CI's 45-minute unit job: the two together fit it.
}, 1_200_000);

/** The last day a race may be held and still have its morning after inside the played year. */
const lastDayOfRace = () => addDays(makeIsoDate(gameStartDate()), DAYS - 2);

it("gives every circumstance a situation type cause and a scene-web row", () => {
  const labels = new Set(
    SITUATION_LIBRARY.types.flatMap((type) =>
      type.causes.flatMap((cause) =>
        cause.match?.label ? [`${type.key}|${cause.match.label}`] : [],
      ),
    ),
  );
  for (const row of CIRCUMSTANCES.rows)
    expect(labels.has(`${row.typeKey}|circumstance:${row.id}`), row.id).toBe(
      true,
    );
});
