/**
 * Nobody who had a part in a law or a bill stops the player as someone who
 * only read about it, and the player's own vote is found every time (played
 * Dec 23: the chair signed on to the player's raise, voted for it, then said
 * "Nobody asked people like me", and the player who wrote it could answer "I
 * didn't vote on the law").
 *
 * Towns are drawn until one holds both cases from its own records: a member of
 * the player's board who read the story of a law the board passed, and one who
 * read the story of a bill it voted down.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { LAWS_MODULE_ID } from "../../../src/core2/modules/laws";
import { allLawRows, lawRowById } from "../../../src/core2/modules/laws-reads";
import {
  castMemberVote,
  LEGISLATURE_MODULE_ID,
  votesOn,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { recallsOf } from "../../../src/core2/modules/recalls";
import {
  OFFICES_MODULE_ID,
  officeById,
  termsOfPerson,
} from "../../../src/core2/modules/offices";
import { headsLocalExecutive } from "../../../src/core2/offices-executives";
import { lawHistory } from "../../../src/core2/past-module";
import { NEWS_READ } from "../../../src/core2/modules/news";
import { coreAPI } from "../../../src/core2/state";
import type { ModuleRow } from "../../../src/core2/module-data";
import type { CoreState, PersonId } from "../../../src/core2/types";
import {
  CIRCUMSTANCES,
  circumstancePicks,
  queuedOf,
} from "../../../src/director/circumstance";
import { billBehind, hadPartIn } from "../../../src/director/law-part";
import type { Director } from "../../../src/director/ledger";
import { purposeScene } from "../../../src/director/purpose-scene";
import type { TreeNode } from "../../../src/director/scene-talk";
import type { ScheduleEntry } from "../../../src/director/scheduling";
import type { Moment } from "../../../src/director/types";
import { voteStandFacts } from "../../../src/director/vote-stand-facts";
import type { Fact } from "../../../src/english/scene-talk-words";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;
const DAYS = 75;
const ADULT = 18;

/** The rows on which someone stops the player about a law or a vote they read of. */
const STREET = CIRCUMSTANCES.rows
  .filter((row) => row.typeKey === "constituent-stop")
  .map((row) => row.id);

/** What only someone with no part in it could hear or say. */
const NOT_MINE = /Nobody asked people like me|I didn't vote on/;

/** Who the street rows cast for a record when only `may` can be cast. */
function castFor(
  core: CoreState,
  director: Director,
  me: PersonId,
  recordId: string,
  may: (id: PersonId) => boolean,
) {
  return circumstancePicks(
    core,
    director.ledger.people.get(me)!,
    [queuedOf(core.durableLog.get(recordId)!)],
    {
      named: 1,
      witnessed: 0.5,
      tie: 1,
      sociability: 0,
      traitScale: 1,
      newsTellerMinAge: ADULT,
    },
    {
      importance: () => 0,
      staged: new Set<string>(),
      due: () => true,
      castDue: may,
    },
  ).filter((pick) => STREET.includes(pick.row.id));
}

/** Every line of the stop `castId` makes about the record, played as the street scene. */
function stopLines(
  core: CoreState,
  director: Director,
  me: PersonId,
  recordId: string,
  rowId: string,
  castId: PersonId,
): string[] {
  const moment = {
    id: `law-part:${recordId}`,
    personId: me,
    date: core.date,
    label: `circumstance:${rowId}`,
    causeId: recordId,
    causeKind: `event:${NEWS_READ}`,
    counterpartIds: [castId],
    impact: 1,
    channels: [],
    hindsight: 1,
    hindsightAt: core.date,
  } as unknown as Moment;
  const entry = {
    momentId: moment.id,
    bindings: [
      {
        typeKey: "constituent-stop",
        setting: { kind: "public" },
        roles: [
          { role: "constituent", personIds: [castId] },
          { role: "you", personIds: [me] },
        ],
      },
    ],
  } as unknown as ScheduleEntry;
  const played = purposeScene(core, director, me, entry, {
    includeHeld: true,
    look: true,
    moment,
  });
  if (played?.kind !== "composed")
    throw new Error(`the stop has nothing to say: ${JSON.stringify(played)}`);
  const talk = played.scene.talk;
  const said = talk.lines.map((line) => line.text);
  const walk = (node: TreeNode): void => {
    for (const reply of node.replies) {
      said.push(reply.line.text);
      if (!reply.next) continue;
      said.push(...reply.next.lines.map((line) => line.text));
      walk(reply.next);
    }
  };
  walk(talk.tree);
  return said;
}

it(`a member who voted never stops you as someone who read about it, and your vote is found (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  const met = new Set<string>();
  for (let draw = 0; draw < DRAWS && met.size < 2; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "law-part");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const me = [...core.people.values()]
      .filter((p) => p.alive && p.id.startsWith("person_"))
      .map((p) => p.id as PersonId)
      .sort()
      // A member files their own bill; an executive has to ask one to.
      .find((id) => {
        const body = seatView(core, id).bodies[0];
        return body && !("byRequest" in body && body.byRequest);
      });
    if (!me) {
      passed.push(`${where}: nobody here sits on a body`);
      continue;
    }
    core.playerId = me;
    core.focusPersonIds.add(me);
    director.watch(core, me);
    const seat = seatView(core, me);
    const mine: string[] = [];
    for (const question of seat.questions) {
      if (mine.length >= 8) break;
      const bill = seatAct(core, me, {
        kind: "draft",
        officeId: seat.bodies[0]!.officeId,
        question,
        value: 1,
      }) as { id: string; status: string };
      if (bill.status === "blocked") continue;
      castMemberVote(api, bill.id, me, "yes");
      mine.push(bill.id);
    }
    for (let day = 0; day < DAYS && met.size < 2; day += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      if (!core.people.get(me)?.alive) break;
      for (const record of core.durableLog.values()) {
        if (record.kind !== NEWS_READ || record.date !== core.date) continue;
        const facts = (record.facts ?? {}) as Record<string, string>;
        const law = facts.lawId ? lawRowById(api, facts.lawId) : undefined;
        // Read apart from the code under test: the law row's bill, by its id.
        const billId = facts.billId ?? law?.terms?.enactedByBill;
        if (typeof billId !== "string" || !mine.includes(billId)) continue;
        const bill = api
          .moduleState(LEGISLATURE_MODULE_ID)
          .table("bills")
          .get(billId) as unknown as BillRow;
        const kind = law ? "law" : bill.status === "failed" ? "lost" : null;
        if (!kind || met.has(kind)) continue;
        // What a person may answer about a law is read once it is in force.
        if (law && law.effectiveDate > core.date) continue;
        const roll = votesOn(api, billId);
        if (!roll.some((row) => row.memberId === me)) continue;
        const readers = (record.witnessIds ?? []).filter(
          (id) => id !== me && core.people.get(id)?.alive,
        );
        const voter = (id: PersonId) =>
          roll.some((row) => row.memberId === id && row.memberId !== me);
        if (!readers.some(voter)) continue;
        const told = `${where}: ${core.date}, ${kind} ${billId}`;
        // The board's own members are refused, and a resident who had no part
        // in it still comes.
        expect(
          castFor(core, director, me, record.id, voter).map((p) => p.castId),
          `${told}: a member who voted on it`,
        ).toEqual([]);
        const outsider = castFor(
          core,
          director,
          me,
          record.id,
          (id) => !voter(id),
        );
        if (!outsider.length) continue;
        for (const pick of outsider)
          expect(hadPartIn(core, facts, pick.castId), told).toBe(false);
        // The player wrote it and voted yes, and the record's bill says so.
        const said: Record<string, Fact> = {};
        voteStandFacts(core, said, billBehind(core, facts)!.id, me, record.id);
        for (const key of ["acted", "voted-yes", "wrote-bill"])
          expect(said, `${told}: ${key}`).toHaveProperty(key);
        // A member the roll names whose vote is gone is an error, not a
        // "didn't vote".
        const votes = api.moduleState(LEGISLATURE_MODULE_ID).table("votes");
        const row = votes.get(`vote:${billId}:${me}`)!;
        const stop = () =>
          stopLines(
            core,
            director,
            me,
            record.id,
            outsider[0]!.row.id,
            outsider[0]!.castId,
          );
        const lines = stop();
        expect(lines.join("\n"), told).not.toMatch(NOT_MINE);
        expect(
          lines.some((line) => /\bvoted for\b|\bI wrote\b/.test(line)),
          `${told}: ${lines.join(" / ")}`,
        ).toBe(true);
        // Having written it and missed the vote, the player can say so.
        if (law) {
          votes.put({ ...row, vote: "absent" });
          expect(stop().join("\n"), `${told}: absent author`).toMatch(
            /I didn't vote on/,
          );
        }
        votes.remove(row.id);
        expect(
          () => voteStandFacts(core, {}, billId, me, record.id),
          told,
        ).toThrow(/no vote kept/);
        votes.put(row);
        // A member who has since left the board keeps their part: by their
        // vote, or by having signed on, and by nothing else.
        const left = readers.find(voter)!;
        const terms = api.moduleState(OFFICES_MODULE_ID).table("terms");
        const seats = termsOfPerson(api, left).filter(
          (term) => term.status === "serving",
        );
        for (const term of seats)
          terms.put({ ...term, status: "ended" } as unknown as ModuleRow);
        const theirs = votes.get(`vote:${billId}:${left}`)!;
        const bills = api.moduleState(LEGISLATURE_MODULE_ID).table("bills");
        const kept = bills.get(billId)!;
        expect(
          castFor(core, director, me, record.id, (id) => id === left),
          `${told}: a former member who voted on it`,
        ).toEqual([]);
        votes.remove(theirs.id);
        bills.put({ ...kept, cosponsors: [] });
        expect(hadPartIn(core, facts, left), told).toBe(false);
        bills.put({ ...kept, cosponsors: [left] });
        expect(hadPartIn(core, facts, left), told).toBe(true);
        // A mayor who signed or vetoed it and has left office.
        bills.put({ ...kept, cosponsors: [] });
        for (const vote of ["sign", "veto"]) {
          votes.put({ ...theirs, vote });
          expect(hadPartIn(core, facts, left), `${told}: ${vote}`).toBe(true);
          expect(
            castFor(core, director, me, record.id, (id) => id === left),
            `${told}: ${vote}, no longer in office`,
          ).toEqual([]);
        }
        votes.put(theirs);
        bills.put(kept);
        // A law or a bill that is not on record is an error, not an outsider.
        for (const gone of [{ lawId: "law:gone" }, { billId: "bill:gone" }])
          expect(() => hadPartIn(core, gone, outsider[0]!.castId)).toThrow(
            /not on record/,
          );
        // Who wrote or signed a law from before the opening had a part in it.
        const past = allLawRows(api)
          .map((row) => lawHistory(api, row.id))
          .find((row) => row?.signedBy ?? row?.sponsorId)!;
        const old = { lawId: past.id };
        const by = (past.signedBy ?? past.sponsorId) as PersonId;
        const held = termsOfPerson(api, by).filter(
          (term) => term.status === "serving",
        );
        for (const term of held)
          terms.put({ ...term, status: "ended" } as unknown as ModuleRow);
        expect(hadPartIn(core, old, by), `${told}: ${past.id}`).toBe(true);
        expect(hadPartIn(core, old, outsider[0]!.castId), told).toBe(false);
        for (const term of held) terms.put(term as unknown as ModuleRow);
        // A law ordered with no bill has its issuer.
        if (law) {
          const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
          laws.put({
            ...law,
            terms: { issuedBy: left },
          } as unknown as ModuleRow);
          expect(hadPartIn(core, { lawId: law.id }, left), told).toBe(true);
          expect(hadPartIn(core, { lawId: law.id }, outsider[0]!.castId)).toBe(
            false,
          );
          laws.put(law as unknown as ModuleRow);
        }
        for (const term of seats) terms.put(term as unknown as ModuleRow);
        met.add(kind);
        process.stdout.write(
          `LAW PART ${told}: readers who voted ${readers.filter(voter).length}, refused; ${outsider[0]!.castId} may come\n`,
        );
      }
    }
    if (met.size < 2)
      passed.push(`${where}: met ${[...met].join(", ") || "neither"}`);
  }
  expect([...met].sort(), passed.join("; ")).toEqual(["law", "lost"]);
}, 900_000);

/** A town and a seed whose state's last sitting passed laws; the game stopped in this town, played Dec 23. */
const PLAYED = { seed: "dunbar-0", key: "5422564", name: "Dunbar" };

/** A council member caught by a newspaper and petitioned out of office on February 17; the game stopped there, played Dec 23. */
const RECALLED = {
  seed: "c93ecb8d1c0ade9ce40bc39bc291cf882e16163dd862b9d19d038f3cff976713",
  key: "5524550",
  name: "Evansville",
};
/** Past the petition's day in the town above. */
const RECALL_DAYS = 45;

/** Every record whose `lawId` is no law on record (a history record's by the law it keeps). */
function falseLaws(core: CoreState): string[] {
  const api = coreAPI(core);
  return [...core.durableLog.values()].flatMap((record) => {
    const lawId = (record.facts as Record<string, string> | undefined)?.lawId;
    return !lawId || lawRowById(api, lawId.replace(/^law-history:/, ""))
      ? []
      : [`${record.id}: ${lawId}`];
  });
}

it(`only a law is kept where a law goes, and a member recalled over a news story meets the petition (seed ${seed})`, () => {
  setBookkeeping(false);
  const petitionsIn = (core: CoreState) =>
    recallsOf(coreAPI(core)).filter((row) => row.cause === "misconduct");
  const life = (place: { seed: string; key: string }, me?: PersonId) => {
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    if (me) {
      core.playerId = me;
      core.focusPersonIds.add(me);
      director.watch(core, me);
    }
    for (let day = 0; day < RECALL_DAYS; day += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    return core;
  };
  const drawn = drawPlace(`${seed}:0`, "law-slot");
  const town = life(RECALLED);
  for (const [place, core] of [
    [RECALLED, town],
    [drawn, life(drawn)],
  ] as const)
    expect(
      falseLaws(core),
      `${place.name} (${place.key}), seed ${place.seed}`,
    ).toEqual([]);

  // The same life as the member the petition is against: it comes to them.
  const petition = petitionsIn(town)[0];
  expect(petition, "a petition over misconduct in Evansville").toBeDefined();
  const mine = life(RECALLED, petition!.memberId as PersonId);
  const met = petitionsIn(mine).find(
    (row) => row.memberId === petition!.memberId,
  );
  expect(met, "the petition against the player").toBeDefined();
  expect(
    billBehind(
      mine,
      mine.durableLog.get(`recall-petition:${met!.id}`)!.facts as Record<
        string,
        string
      >,
    ),
  ).toBeUndefined();
  process.stdout.write(
    `LAW SLOT Evansville and ${drawn.name} (${drawn.key}), seed ${drawn.seed}; ${met!.id} over ${met!.misconductId}\n`,
  );
}, 900_000);

it(`every law a new life opens with can be asked who had a part in it (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  let drawnWithActs = 0;
  for (let draw = -1; draw < DRAWS && !drawnWithActs; draw += 1) {
    const place = draw < 0 ? PLAYED : drawPlace(`${seed}:${draw}`, "law-open");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const resident = [...core.people.values()].find(
      (p) => p.alive && !termsOfPerson(api, p.id as PersonId).length,
    )!.id as PersonId;
    const laws = allLawRows(api);
    for (const law of laws)
      expect(
        () => hadPartIn(core, { lawId: law.id }, resident),
        `${where}: ${law.id}`,
      ).not.toThrow();
    const acts = laws.filter((law) => law.terms?.pastAct !== undefined).length;
    if (draw < 0)
      expect(acts, `${where}: laws of the last sitting`).not.toBe(0);
    else drawnWithActs = acts;
    passed.push(`${where}: ${laws.length} laws, ${acts} of the last sitting`);
  }
  expect(drawnWithActs, passed.join("; ")).toBeGreaterThan(0);
  process.stdout.write(`LAW PART OPENING ${passed.join("; ")}\n`);
}, 900_000);

it(`a mayor never stops you as someone nobody asked about a law (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "law-part-mayor");
    const key = place.key;
    const where = `${key}, seed ${seed}:${draw}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: key,
    });
    const serves = (id: PersonId) =>
      termsOfPerson(coreAPI(core), id).some(
        (term) =>
          term.status === "serving" &&
          headsLocalExecutive(
            officeById(coreAPI(core), term.officeId)?.kind ?? "",
          ),
      );
    // The player sits on the board, since only a public figure is stopped.
    const me = [...core.people.values()]
      .filter((p) => p.alive && p.id.startsWith("person_"))
      .map((p) => p.id as PersonId)
      .sort()
      .find((id) => !serves(id) && seatView(core, id).bodies.length > 0);
    if (!me || ![...core.people.keys()].some((id) => serves(id))) {
      tried.push(`${where}: no mayor, or nobody on a body to stop`);
      continue;
    }
    core.playerId = me;
    core.focusPersonIds.add(me);
    director.watch(core, me);
    for (let day = 0; day < DAYS; day += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      for (const record of core.durableLog.values()) {
        if (record.kind !== NEWS_READ || record.date !== core.date) continue;
        const lawId = (record.facts as Record<string, string>)?.lawId;
        const mayor = (record.witnessIds ?? []).find(
          (id) => id !== me && core.people.get(id)?.alive && serves(id),
        );
        if (!lawId || !mayor) continue;
        // The same story brings a resident, so it is the office that is refused.
        const others = castFor(core, director, me, record.id, (id) => {
          return !hadPartIn(core, { lawId }, id);
        });
        if (!others.length) continue;
        const told = `${where}: ${core.date}, ${lawId}, ${mayor}`;
        expect(
          castFor(core, director, me, record.id, (id) => id === mayor),
          told,
        ).toEqual([]);
        process.stdout.write(`LAW PART MAYOR ${told}\n`);
        return;
      }
    }
    tried.push(where);
  }
  throw new Error(`no mayor read a law's story: ${tried.join("; ")}`);
}, 900_000);
