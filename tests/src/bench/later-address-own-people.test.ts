/**
 * A later address shows its own words and people. The President who gave the
 * opening's address dies the day before the year's address to Congress, and
 * the one who rose gives it. A player who hears it sees the words that
 * address's record keeps, and nobody who has died. Before, every later address
 * was staged from the opening's sentences, so whoever January's speech cited
 * stood beside March's speaker.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { BenchPlayer, ownPick } from "../../../src/bench/player";
import { storyScene } from "../../../src/bench/story";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { officialsIn } from "../../../src/core2/modules/officials";
import { jointAddress } from "../../../src/core2/office-day-federal-calendar";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { addressPartsOf } from "../../../src/director/address-render";
import { ADDRESS_FACT } from "../../../src/director/opening-facts";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DAYS_TO_HEAR_IT = 4;

it(`a new President's address shows its own words, and nobody who has died (seed ${seed})`, () => {
  setBookkeeping(false);
  const place = drawPlace(seed, "later-address-own-people");
  const where = `${place.name} (${place.key}), seed ${seed}`;
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const { core, director } = world;
  const api = coreAPI(core);
  const me = world.playerId! as PersonId;
  const player = new BenchPlayer(core, director);
  player.select(me);
  const { date } = jointAddress(Number(core.date.slice(0, 4)));
  const eve = addDays(makeIsoDate(date), -1);
  const end = addDays(makeIsoDate(date), DAYS_TO_HEAR_IT);
  const id = `joint-address:${date}`;
  const heard = () =>
    [...(director.ledger.people.get(me)?.momentsById.values() ?? [])].find(
      (moment) =>
        moment.causeId === id &&
        director.ledger.people
          .get(me)!
          .schedule.some((row) => row.momentId === moment.id),
    );
  const [dead] = officialsIn(api, "US:president").map((row) => row.id);
  let died = false;
  let r = player.advance("day");
  for (let turn = 0; turn < 2000 && core.date < end && !heard(); turn += 1) {
    const packet = r.packet as unknown as { kind: string; pauseId?: string };
    if (packet.kind === "stop") {
      if (player.pollingPlace) player.leavePolls();
      r = player.resume({ kind: "stop", pauseId: packet.pauseId! });
    } else if (packet.kind === "choice")
      r = player.resume({
        kind: "choice",
        pauseId: packet.pauseId!,
        offerId: ownPick(r.packet as never)!.offerId,
      });
    else {
      if (!died && core.date >= eve) {
        died = true;
        api.updatePerson(dead!, { alive: false });
        api.emit({
          id: `test-death:${dead}`,
          date: core.date,
          kind: "life.death",
          personIds: [dead!],
          placeId: core.people.get(dead!)!.placeId,
          source: { tag: "SOURCED", citation: "test", asOf: core.date },
        });
      }
      if (player.pollingPlace) player.leavePolls();
      r = player.advance("day");
    }
  }
  const moment = heard();
  expect(moment, `${where}: the address never came to the player`).toBeTruthy();
  const facts = core.durableLog.get(id)!.facts!;
  expect(facts[ADDRESS_FACT.president], where).not.toBe(dead);
  const story = storyScene(core, director, me, moment!.id, 20 * 60);
  // Its own words, however the montage divides them.
  expect(story.speech!.parts!.join(" "), where).toBe(
    addressPartsOf(facts).join(" "),
  );
  const shown = story.beats!.flatMap((beat) =>
    beat.people.map((row) => row.personId),
  );
  process.stdout.write(
    `${where}: ${story.beats!.length} beats, ${new Set(shown).size} people shown\n`,
  );
  expect(shown, `${where}: the new President speaks`).toContain(
    facts[ADDRESS_FACT.president],
  );
  expect(
    shown.filter((person) => !core.people.get(person as PersonId)?.alive),
    `${where}: shown, and not living`,
  ).toEqual([]);
}, 400_000);
