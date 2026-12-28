/**
 * Telling a colleague yes is a promise, not a vote (owner, Oct 13: "the engine
 * never votes for the player"). The player sits in a legislature, a sponsor
 * asks for their vote the evening before the roll, and the player says yes.
 * The yes is kept, once however often the talk is told, and no vote is written
 * for the player: it is theirs to cast. Seeing a bill's paper before drafting
 * it writes nothing either. Played in places drawn from all 56 on a seed
 * nobody chose (GOLDEN_PATH_SEED pins it).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  LEGISLATURE_MODULE_ID,
  billOf,
  bodyOf,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Places tried before giving up on an ask to the player. */
const DRAWS = 5;
/** Days played in each place at most. */
const MOST_DAYS = 120;

it(`a yes to a colleague is kept and casts no vote (seed ${seed})`, () => {
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "yes-is-not-a-vote");
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const seats = townSeats(api);
    const body = seats.find(
      (r) =>
        r.office.level === "state" &&
        bodyOf(api, r.office.id) &&
        members(api, r.office.id)
          .map(memberKey)
          .filter((id) => core.people.get(id as PersonId)?.alive).length > 2,
    )?.office.id;
    if (!body) {
      passed.push(`${where}: no state chamber with three full members`);
      continue;
    }
    const table = (name: string) =>
      api.moduleState(LEGISLATURE_MODULE_ID).table(name);
    const seated = members(api, body)
      .map(memberKey)
      .filter((id) => core.people.get(id as PersonId)?.alive)
      .sort();
    const player = seated[0]! as PersonId;
    core.playerId = player;
    for (const id of seated) core.focusPersonIds.add(id as PersonId);

    // The paper of a bill, seen before it is drafted, leaves no trace.
    const item = (
      seatView(core, player).bodies as unknown as {
        officeId: string;
        menus: {
          items: {
            question?: string;
            allowed?: boolean;
            nextAnswer?: number | null;
          }[];
        }[];
      }[]
    )
      .filter((b) => b.officeId === body)
      .flatMap((b) => b.menus.flatMap((m) => m.items))
      .find((i) => i.question && i.allowed && i.nextAnswer != null);
    expect(item, `${where}: a question to write a bill about`).toBeDefined();
    const mark = () => ({
      bills: table("bills").rows().length,
      counters: JSON.stringify(table("counters").rows()),
      sequence: core.sequence,
    });
    const before = mark();
    seatAct(
      core,
      player,
      {
        kind: "draft",
        officeId: body,
        question: item!.question!,
        value: item!.nextAnswer!,
        checkChange: true,
      },
      true,
    );
    expect(mark(), `${where}: a preview writes nothing`).toEqual(before);

    const asks: CoreEventInput[] = [];
    api.subscribeEvents("yes-is-not-a-vote", ["vote-ahead"], (_, e) => {
      if (e.facts?.askedId === player) asks.push(e);
    });
    const start = makeIsoDate(gameStartDate());
    const waiting = () =>
      asks.find(
        (e) => billOf(api, String(e.facts?.billId)).status === "drafted",
      );
    for (let day = 1; day <= MOST_DAYS && !waiting(); day += 1)
      advanceCore(core, addDays(start, day));
    const ask = waiting();
    if (!ask) {
      passed.push(`${where}: nobody asked the player in ${MOST_DAYS} days`);
      continue;
    }
    const billId = String(ask.facts!.billId);
    const choice = () => table("choices").get(`${billId}|${player}`);
    expect(choice(), `${where}: no vote before the talk`).toBeUndefined();
    const say = (n: number) =>
      api.emit({
        id: `scene-reply:test:${n}`,
        date: core.date,
        kind: "scene.reply",
        personIds: [player, String(ask.facts!.askerId)],
        facts: { causeId: ask.id, move: "agree" },
      } as unknown as CoreEventInput);
    say(1);
    const kept = () =>
      table("replies")
        .rows()
        .filter((r) => r.billId === billId && r.memberId === player);
    expect(kept().length, `${where}: the yes is kept`).toBe(1);
    expect(choice(), `${where}: the yes cast a vote`).toBeUndefined();
    say(2);
    expect(kept().length, `${where}: the same yes told twice`).toBe(1);
    process.stdout.write(
      `YES IS NOT A VOTE ${where}: ${billId}, asked ${ask.date}\n`,
    );
    return;
  }
  expect.fail(`no drawn place had an ask: ${passed.join("; ")}`);
}, 900_000);
