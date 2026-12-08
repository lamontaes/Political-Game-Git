/**
 * The effects lead's record-chain slice (effects-end-to-end-record-chain-test): one
 * researched outcome-web link followed through a played year, from its cause
 * to a named person and what they think, by record id. Each unemployment
 * link uses its own researched crime-rate size in
 * data/research/outcome-web/links.json:
 *
 * 1. the cause is the economy's month record the web read the town's
 *    unemployment from (the web month's engine source);
 * 2. the web month carries the link's effect on the crime outcome;
 * 3. the crime engine reads that factor when it decides how many of the
 *    town's households are victimized, and names the links behind it;
 * 4. its victimization record names a household of full people;
 * 5. each of them lives it and takes it as a reason for the side they
 *    already hold on police spending, the stance citing the record;
 * 6. the director keeps it as a moment for that person, and a talk with
 *    someone they know raises it as a subject whose source is the record,
 *    and ordinary play says it: no grade holds its lines.
 *
 * The research's size is a share a point of unemployment above the town's
 * own when the web opened, so the link raises the rate only in a month the
 * town's unemployment is above that;
 * the victims' own views are what move them, never a roll.
 *
 * Played in the bench world with every module, in a place drawn from all 56
 * on a seed nobody chose, with the player having met 150 of the town's
 * households. A town's full households see a handful of crimes a year, often
 * none, so a year with no victimization that moved someone while the link ran
 * is drawn again, a bounded number of times, and the draw says why.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CRIME_EVENT,
  CRIME_MODULE_ID,
  type CrimeMonth,
} from "../../../src/core2/modules/crime";
import {
  OUTCOME_WEB_MODULE_ID,
  type WebMonth,
} from "../../../src/core2/modules/outcome-web";
import {
  viewOf,
  viewOn,
  VIEWS_MODULE_ID,
  type Stance,
} from "../../../src/core2/modules/views";
import { WORLD_METRICS_MODULE_ID } from "../../../src/core2/modules/world-metrics";
import { livedQuestion } from "../../../src/core2/outcome-news";
import { WEB_LINKS } from "../../../src/core2/outcome-web-model";
import {
  coreAPI,
  fillInPerson,
  registerModule,
} from "../../../src/core2/state";
import type { StanceListener } from "../../../src/core2/stance-listeners";
import { countedHouseholdsByPlace } from "../../../src/core2/modules/residents";
import { lawChain } from "../../../src/core2/modules/laws";
import type { CoreState, PersonId } from "../../../src/core2/types";
import {
  CONVERSATION_DATA,
  openConversation,
  subjectsBetween,
} from "../../../src/director/conversation";

const seed =
  process.env.EFFECTS_END_TO_END_SEED || randomBytes(8).toString("hex");
/** Places drawn, at most; the env override pins a break-it check to one known year. */
const DRAWS = Number(process.env.EFFECTS_END_TO_END_DRAWS || 12);
const CAUSE = "labor.unemployment-pct";
const POLICE = livedQuestion(CRIME_EVENT)!;
/** The researched links from unemployment to a kind of crime the engine decides. */
const LINKS = new Set(
  WEB_LINKS.filter(
    (link) => link.from === CAUSE && link.to.startsWith("crime."),
  ).map((link) => link.key),
);

interface Move {
  readonly personId: string;
  readonly householdId: string | undefined;
  readonly cause: Stance["causes"][number];
  /** The side the person's view holds after the move; a lived crime only firms it up. */
  readonly side: "enact" | "repeal" | null;
  readonly viewNow: number;
  /** The stance as a signed amount (enact positive) before and after the write. */
  readonly signedBefore: number | undefined;
  readonly signedNow: number;
  readonly causesToday: number;
}
const MOVES = new WeakMap<object, Move[]>();
const SIGNED = new WeakMap<object, Map<string, number>>();
const signed = (stance: Stance) =>
  (stance.desiredChange === "enact" ? 1 : -1) * stance.strength;
const stanceListener: StanceListener = (api, personId, topic) => {
  if (topic !== POLICE) return;
  const stance = api
    .moduleState(VIEWS_MODULE_ID)
    .table("stances")
    .get(`${personId}:${topic}`) as unknown as Stance;
  const moves = MOVES.get(api.state) ?? [];
  MOVES.set(api.state, moves);
  const view = viewOf(api, personId);
  const viewNow = view ? viewOn(api, personId, topic, view.lean) : 0;
  const last = SIGNED.get(api.state) ?? new Map<string, number>();
  SIGNED.set(api.state, last);
  const signedBefore = last.get(personId);
  last.set(personId, signed(stance));
  const causesToday = stance.causes.filter(
    (cause) => cause.date === api.state.date,
  ).length;
  for (const cause of stance.causes)
    if (
      cause.date === api.state.date &&
      cause.eventId.startsWith(`${CRIME_EVENT}:`)
    )
      moves.push({
        personId,
        householdId: (api.state as CoreState).people.get(personId)?.householdId,
        cause,
        side: viewNow > 0 ? "enact" : viewNow < 0 ? "repeal" : null,
        viewNow,
        signedBefore,
        signedNow: signed(stance),
        causesToday,
      });
};

/**
 * The world for a draw, with the player having met some of the town's
 * households: a town's own full households (the player's circle, officials)
 * are a few dozen, and a crime engine that owes each household its share sees
 * a handful of them victimized a year, often none. Meeting more of the town
 * (filling them in, as clicking on a neighbor does) gives the year more named
 * people the record can reach; it changes no rate. The first households by
 * id, so the same world comes back for the same seed.
 */
const MET_HOUSEHOLDS = Number(process.env.EFFECTS_END_TO_END_MET || 150);
function build(drawSeed: string, placeKey: string) {
  const world = buildBenchWorld(drawSeed, gameStartDate(), {
    twoLevel: true,
    placeKey,
  });
  const core = world.core as CoreState;
  registerModule(core, { id: "test-stance-listener", stanceListener });
  const town = lawChain(coreAPI(core)).townPlaceId;
  const records = [...(countedHouseholdsByPlace(core).get(town) ?? [])]
    .sort((a, b) => a.household.id.localeCompare(b.household.id))
    .slice(0, MET_HOUSEHOLDS);
  for (const record of records)
    if (record.people[0] && !core.people.has(record.people[0].id))
      fillInPerson(core, record.people[0].id);
  return { core, director: world.director };
}

function play(drawSeed: string) {
  const place = drawPlace(drawSeed, "effects-end-to-end");
  const { core } = build(drawSeed, place.key);
  const api = coreAPI(core);
  let day = makeIsoDate(core.date);
  const end = addDays(day, 365);
  while (day < end) {
    day = addDays(day, 1);
    advanceCore(core, day);
  }
  const moves = MOVES.get(core) ?? [];
  const months = api
    .moduleState(CRIME_MODULE_ID)
    .table("months")
    .rows() as unknown as CrimeMonth[];
  const web = api.moduleState(OUTCOME_WEB_MODULE_ID).table("months");
  // A victimization whose kind's factor an unemployment link raised that
  // month, and that moved someone it names.
  const found = months
    .flatMap((month) =>
      month.victims.map((victim) => {
        const row = month.webRecordId
          ? (web.get(month.webRecordId) as unknown as WebMonth | undefined)
          : undefined;
        return {
          victim,
          month,
          links: month.types[victim.type].links.filter(
            (key) => LINKS.has(key) && (row?.effects[key] ?? 0) > 0,
          ),
          moved: moves.filter((move) => move.cause.eventId === victim.eventId),
        };
      }),
    )
    .filter((row) => row.links.length && row.moved.length)
    .sort((a, b) => a.victim.eventId.localeCompare(b.victim.eventId))[0];
  return { place, core, api, months, found };
}

describe(`unemployment to a named victim's view on the police (seed ${seed})`, () => {
  it("follows the link from the economy's record through the web month and the crime engine to a person's stance, by record id", () => {
    const priorBookkeeping = setBookkeeping(false);
    try {
      const tried: string[] = [];
      let drawSeed = seed;
      let run = play(drawSeed);
      for (let draw = 1; draw < DRAWS && !run.found; draw += 1) {
        const victims = run.months.reduce((n, m) => n + m.victims.length, 0);
        tried.push(
          `${run.place.name}, ${run.place.state} (${drawSeed}): ${victims} full-household victimizations, none that moved someone on a month an unemployment link raised its kind`,
        );
        drawSeed = `${seed}-${draw}`;
        run = play(drawSeed);
      }
      const where = `${run.place.name}, ${run.place.state}, seed ${drawSeed}`;
      if (!run.found)
        throw new Error(
          `no drawn place in ${DRAWS} draws had a victimization on a month an unemployment link raised its kind: ${tried.join("; ")}`,
        );
      const { api, found } = run;
      const { victim, month, links, moved } = found;

      // 2. The web month the crime engine's factor stands on carries the link.
      expect(month.webRecordId, where).toBeTruthy();
      const web = api
        .moduleState(OUTCOME_WEB_MODULE_ID)
        .table("months")
        .get(month.webRecordId!) as unknown as WebMonth | undefined;
      expect(web, `${where}: ${month.webRecordId}`).toBeDefined();
      for (const key of links)
        expect(
          web!.effects[key],
          `${where}: ${web!.id} ${key}`,
        ).toBeGreaterThan(0);

      // 1. The cause: the economy's month record the web read unemployment from.
      const causeId = web!.engineSources[CAUSE];
      expect(
        causeId,
        `${where}: ${web!.id} cites its unemployment record`,
      ).toBeTruthy();
      const cause = api
        .moduleState(WORLD_METRICS_MODULE_ID)
        .table("months")
        .get(causeId!) as unknown as
        { placeId: string; date: string } | undefined;
      expect(cause, `${where}: ${causeId}`).toBeDefined();
      expect(cause!.placeId, `${where}: ${causeId}`).toBe(web!.placeId);
      // The research's size is a share a point above the place's own
      // unemployment when the web opened, so the link raises the rate only
      // above that opening level.
      const unemployment = web!.values[CAUSE]!;
      const opened = web!.bases[CAUSE]!;
      expect(unemployment, `${where}: ${web!.id}`).toBeGreaterThan(opened);
      // Each link's effect is its researched size for each point above it.
      for (const key of links) {
        const link = WEB_LINKS.find((row) => row.key === key)!;
        const sizes = [
          link.size!,
          ...Object.values(link.sizeByPlace ?? {}).map((row) => row.size),
        ];
        const perPoint = web!.effects[key]! / (unemployment - opened);
        expect(
          sizes.some((size) => Math.abs(size - perPoint) < 1e-9),
          `${where}: ${key} ${perPoint}`,
        ).toBe(true);
      }

      // 3. The crime engine read the factor, these links among those behind it.
      const kind = month.types[victim.type];
      expect(kind.links, `${where}: ${month.id} ${victim.type}`).toEqual(
        expect.arrayContaining(links),
      );
      // The owning engine consumed the web's proportional effects, rather
      // than merely recording their names beside an unchanged factor.
      const factorFromWeb = kind.links.reduce(
        (factor, key) => factor * (1 + web!.effects[key]!),
        1,
      );
      expect(kind.factor, `${where}: ${month.id} reads ${web!.id}`).toBeCloseTo(
        Math.max(0, factorFromWeb),
        12,
      );
      expect(
        kind.expected,
        `${where}: ${month.id} has exposure`,
      ).toBeGreaterThan(0);
      const behind = kind.links
        .map(
          (key) =>
            `${key} ${web!.effects[key]! >= 0 ? "+" : ""}${web!.effects[key]!.toFixed(4)}`,
        )
        .join(", ");

      // 4 and 5. The record names the household; each person it moved is in
      // it, by their own experience, toward the side their view holds.
      for (const move of moved) {
        const at = `${where}: ${victim.eventId} ${move.personId}`;
        expect(move.householdId, at).toBe(victim.householdId);
        expect(move.cause.speakerId, at).toBeUndefined();
        expect(move.cause.change, at).toBeGreaterThan(0);
        // A reason against a stance weakens it and keeps its side while
        // strength is left, so the direction is read from the signed stance.
        expect(move.side, at).not.toBeNull();
        if (move.signedBefore !== undefined && move.causesToday === 1)
          expect(
            (move.signedNow - move.signedBefore) *
              (move.side === "enact" ? 1 : -1),
            at,
          ).toBeGreaterThanOrEqual(0);
      }
      const person = moved[0]!;

      // 6. The director keeps it as a moment, and a talk raises it from the
      // record. Watching a person changes how their days run, so the same
      // world is built again and the household is watched only from the day
      // before the crime.
      const date = makeIsoDate(
        victim.eventId.slice(victim.eventId.lastIndexOf(":") + 1),
      );
      const { core: again, director } = build(drawSeed, run.place.key);
      advanceCore(again, addDays(date, -1));
      const members = (
        again.households.get(victim.householdId)?.memberIds ?? []
      ).filter((id) => again.people.get(id)?.alive);
      for (const id of members) director.watch(again, id);
      advanceCore(again, addDays(date, 1));
      const victimId = person.personId as PersonId;
      const moment = director.ledger.people
        .get(victimId)
        ?.moments.find((row) => row.causeId === victim.eventId);
      expect(
        moment?.label,
        `${where}: ${victimId}'s moment from ${victim.eventId} (the same world built again)`,
      ).toBe(`feeling:event:${CRIME_EVENT}`);
      // Someone they know: a housemate, else the closest tie they have.
      const tie = [...again.relationships.values()]
        .filter(
          (row) =>
            row.actorId === victimId && again.people.get(row.otherId)?.alive,
        )
        .sort((a, b) => b.level - a.level || a.id.localeCompare(b.id))[0];
      const listener = (members.find((id) => id !== victimId) ??
        tie?.otherId) as PersonId | undefined;
      expect(listener, `${where}: someone ${victimId} knows`).toBeDefined();
      const subject = subjectsBetween(
        again,
        victimId,
        listener!,
        director,
      ).find((row) => row.kind === "victimization");
      expect(subject?.aboutId, `${where}: ${victimId}'s subject`).toBe(
        victim.eventId,
      );
      expect(subject!.facts.victimized!.sourceRecordIds, where).toEqual([
        victim.eventId,
      ]);
      // Play has lines to raise it with: no grade holds them.
      expect(
        CONVERSATION_DATA.subjects.victimization?.raise?.length ?? 0,
        where,
      ).toBeGreaterThan(0);
      // The talk's occasion would be the listener's own moment, and the crime
      // made none for them: the victim raises it as the talk's main subject.
      const talk = openConversation(again, listener!, victimId, { director });
      const raised = talk.lines.find(
        (line) =>
          line.speakerId === victimId &&
          line.subjectId === `${victimId}>victimization:${victim.eventId}`,
      );
      expect(
        raised?.sourceRecordIds,
        `${where}: ${victimId} raises ${victim.eventId}`,
      ).toContain(victim.eventId);
      console.log(
        `effects end to end: ${where}${tried.length ? ` (drawn again after ${tried.join("; ")})` : ""}: ` +
          `cause ${causeId} (unemployment ${unemployment.toFixed(2)}%) -> ` +
          `web month ${web!.id} (${links.map((key) => `${key} +${web!.effects[key]!.toFixed(4)}`).join(", ")}) -> ` +
          `crime month ${month.id} (${victim.type} factor ${kind.factor.toFixed(4)} from ${behind}; expected ${kind.expected.toFixed(3)}) -> ` +
          `victimization ${victim.eventId} (household ${victim.householdId}) -> ` +
          `${person.personId}'s stance on ${POLICE} moved ${person.cause.change.toFixed(4)} toward ${person.side}, citing ${person.cause.eventId}` +
          (moved.length > 1
            ? `; ${moved.length - 1} more in the household moved`
            : "") +
          ` -> director moment ${moment!.id} -> talk with ${listener} on subject ${subject!.id}, said in ordinary play as "${raised!.text}"`,
      );
    } finally {
      setBookkeeping(priorBookkeeping);
    }
  }, 5_400_000);
});
