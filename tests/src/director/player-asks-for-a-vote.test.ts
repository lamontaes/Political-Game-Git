import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  billOf,
  memberKey,
  members,
  votesOn,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Places tried before giving up on an ask by the player. */
const DRAWS = 6;
/** Days played in each place at most, one at a time so the evening before a vote is caught. */
const MOST_DAYS = 120;
/** Bills the player drafts in each place, one on each question the body can pass. */
const MOST_BILLS = 6;

it(`the player asks a colleague for their vote the evening before the roll, and the roll call records the colleague’s vote (seed ${seed})`, () => {
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "player-asks-for-a-vote");
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
    setBookkeeping(false);
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const full = (officeId: string) =>
      members(api, officeId)
        .map(memberKey)
        .filter((id) => core.people.get(id)?.alive)
        .sort();
    // The town's largest body with three full-person members or more: the
    // player's bill goes on its next agenda when drafted.
    const body = [
      ...new Map(
        townSeats(api)
          .filter(
            (row) =>
              ["city", "county", "township"].includes(row.office.level) &&
              full(row.office.id).length > 2,
          )
          .map((row) => [row.office.id, row.office] as const),
      ).values(),
    ].sort((a, b) => full(b.id).length - full(a.id).length)[0];
    if (!body) {
      tried.push(`${where}: no town body with three full-person members`);
      continue;
    }
    const seated = full(body.id);
    core.playerId = seated[0]! as PersonId;
    const player = core.playerId;
    for (const id of seated) {
      core.focusPersonIds.add(id as PersonId);
      director.watch(core, id as PersonId);
    }
    const asks: CoreEventInput[] = [];
    api.subscribeEvents("player-asks-test", ["vote-ahead"], (_, e) => {
      if (e.facts?.askerId === player) asks.push(e);
    });
    const drafted = seatView(core, player)
      .questions.slice(0, MOST_BILLS)
      .flatMap((question) => {
        try {
          return [
            seatAct(core, player, {
              kind: "draft",
              officeId: body.id,
              question,
              value: 1,
            }).number,
          ];
        } catch {
          return [];
        }
      });
    const checked = new Set<string>();
    for (let day = 1; day <= MOST_DAYS; day += 1) {
      if (core.date < addDays(makeIsoDate(gameStartDate()), day))
        advanceCore(core, addDays(makeIsoDate(gameStartDate()), day));
      const ask = asks.find(
        (e) =>
          !checked.has(e.id) &&
          String(e.facts?.floorDate) > core.date &&
          billOf(api, String(e.facts?.billId)).status === "drafted",
      );
      if (!ask) continue;
      checked.add(ask.id);
      const [colleagueId] = ask.personIds as [PersonId, PersonId];
      const billId = String(ask.facts!.billId);
      const bill = billOf(api, billId);
      expect(bill.sponsorId, `${where}: ${ask.id}`).toBe(player);
      // The director stages the ask with the player asking the colleague.
      const book = director.ledger.people.get(player)!;
      const entry = book.schedule.find((row) => row.momentId.includes(ask.id));
      const binding = entry?.bindings.find(
        (row) => row.typeKey === "vote-sought",
      );
      expect(binding, `${where}: ${ask.id}: no ask staged`).toBeTruthy();
      expect(
        binding!.roles.find((row) => row.role === "colleague")!.personIds,
      ).toEqual([colleagueId]);
      advanceCore(core, String(ask.facts!.floorDate));
      const vote = votesOn(api, billId).find(
        (v) =>
          v.memberId === colleagueId && !(v as { override?: boolean }).override,
      );
      if (!vote) {
        tried.push(
          `${where}: ${ask.id}: ${bill.number} ${billOf(api, billId).status} with no roll call`,
        );
        continue;
      }
      expect(vote.memberId).toBe(colleagueId);
      return;
    }
    tried.push(
      `${where}: drafted ${drafted.length}; ${asks.length} asks by the player in ${MOST_DAYS} days, none reaching a roll call`,
    );
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 3_600_000);
