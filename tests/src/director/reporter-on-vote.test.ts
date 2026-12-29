import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { castMemberVote } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 12;
const VOTE_DAYS = 120;
it(`a member vote brings the reporter call (seed ${seed})`, () => {
  const shown: string[] = [];
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS && shown.length < 2; attempt += 1) {
    const side = attempt % 2 === 0 ? "yes" : "no";
    const place = drawPlace(`${seed}:${attempt}`, "reporter-on-vote");
    const where = `${place.name} (${place.key}), seed ${seed}:${attempt}`;
    setBookkeeping(false);
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const member = [...core.people.values()]
      .filter((p) => p.alive && p.id.startsWith("person_"))
      .sort((a, b) => a.id.localeCompare(b.id))
      .find((p) => seatView(core, p.id).bodies.length > 0);
    if (!member) {
      tried.push(`${where}: no resident member of a body`);
      continue;
    }
    const me = member.id as PersonId;
    core.playerId = me;
    director.watch(core, me);
    const seat = seatView(core, me);
    const body = seat.bodies[0]!;
    let bill = seatAct(core, me, {
      kind: "draft",
      officeId: body.officeId,
      series: "minimum-wage",
      value:
        (seat.amounts.find((a) => a.series === "minimum-wage")?.current ?? 0) +
        200,
    }) as { id: string; status: string };
    for (const question of seat.questions) {
      if (bill.status !== "blocked") break;
      bill = seatAct(core, me, {
        kind: "draft",
        officeId: body.officeId,
        question,
        value: 1,
      }) as { id: string; status: string };
    }
    if (!core.durableLog.has(`office.introduced:${bill.id}`)) {
      tried.push(`${where}: ${bill.status}, no introduction record`);
      continue;
    }
    // The member decides their own vote before the body holds it.
    castMemberVote(api, bill.id, me, side);
    const voteId = `bill-vote:${bill.id}:${body.officeId}`;
    for (let day = 0; day < VOTE_DAYS && !core.durableLog.has(voteId); day++)
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    if (!core.durableLog.has(voteId)) {
      tried.push(`${where}: ${bill.id} not voted within ${VOTE_DAYS} days`);
      continue;
    }
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const staged = director.ledger.people
      .get(me)
      ?.schedule.find((row) => row.momentId.includes(voteId));
    // The vote's own record stages the call where a reporter who is a full
    // person covers the body (no dice: every member who voted).
    const entry = staged?.bindings.some((b) => b.typeKey === "press-interview")
      ? staged
      : undefined;
    if (!entry) {
      tried.push(
        `${where}: ${voteId} staged ${JSON.stringify(staged?.bindings.map((b) => b.typeKey) ?? null)}`,
      );
      continue;
    }
    expect(
      director.ledger.people.get(me)!.momentsById.get(entry.momentId)?.causeId,
      where,
    ).toBe(voteId);
    shown.push(voteId);
  }
  process.stdout.write(
    `REPORTER ON A VOTE\n${shown.join("\n")}\nTRIED ${tried.join("; ")}\n`,
  );
  expect(shown.length, `seed ${seed}: ${tried.join("; ")}`).toBe(2);
}, 3_600_000);
