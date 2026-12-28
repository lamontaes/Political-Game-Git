import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { meetInTalk } from "../../../src/core2/modules/people";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import rules from "../../../src/director/data/talk-record.json";
import {
  pageWorld,
  type PageMoment,
} from "../../../src/director/pages/page-world";
import {
  noteTalk,
  talkStart,
  talksWith,
  type TalkTime,
} from "../../../src/director/talks";

/**
 * What the game keeps of the player's talks, and what a written page reads
 * from it, in a town drawn at random (place and seed printed).
 */
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const NAMES = [
  "talk.know-each-other",
  "talk.met-once-or-twice",
  "talk.came-back",
  "talk.third-in-a-row",
  "talk.long-time",
] as const;

describe(`the player's talks (seed ${seed})`, () => {
  let core: CoreState;
  let player: PersonId;
  let others: PersonId[];
  let place = "";
  const day = () => core.date;
  const at = (minuteOfDay: number, days = 0): TalkTime => ({
    date: addDaysText(day(), days),
    minuteOfDay,
  });
  const moment = (themId: PersonId, when: TalkTime): PageMoment => ({
    core,
    playerId: player,
    themId,
    byPhone: false,
    at: { outing: false, ...when },
  });
  const read = (themId: PersonId, when: TalkTime) => {
    const world = pageWorld(moment(themId, when));
    return NAMES.map((name) => world.fact(name));
  };
  /** The player says something to them, the way the talk screen keeps it. */
  const speak = (id: PersonId, when: TalkTime) => {
    const start = talkStart(core, player, id, when);
    meetInTalk(
      coreAPI(core),
      player,
      id,
      core.people.get(player)!.placeId,
      1,
      `test:${id}`,
    );
    noteTalk(core, player, start);
  };

  beforeAll(() => {
    const drawn = drawPlace(seed, "talks");
    place = `${drawn.name} (${drawn.key}), seed ${seed}`;
    console.log(place);
    setBookkeeping(false);
    const built = buildBenchWorld(drawn.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: drawn.key,
    });
    core = built.core;
    player = built.playerId as PersonId;
    others = [...core.people.values()]
      .filter(
        (person) =>
          person.alive &&
          person.id !== player &&
          !pageWorld(moment(person.id, at(600))).fact("talk.know-each-other"),
      )
      .map((person) => person.id);
    expect(others.length, place).toBeGreaterThan(2);
  }, 180_000);

  it("counts the talks and knows a stranger from somebody met", () => {
    const them = others[0]!;
    expect(read(them, at(600)), place).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(talksWith(core, player, them)).toBeUndefined();
    speak(them, at(600));
    expect(read(them, at(605)), place).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    speak(them, at(605));
    expect(read(them, at(612)), place).toEqual([true, true, true, true, false]);
    // Hours later, nobody has "just come back", and two talks is still twice.
    expect(read(them, at(612 + rules.againWithinMinutes)), place).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    speak(them, at(900));
    expect(read(them, at(905)), place).toEqual([
      true,
      false,
      true,
      false,
      false,
    ]);
    expect(talksWith(core, player, them)?.times).toBe(3);
  });

  it("carries the minutes over midnight and notices a long time", () => {
    const them = others[1]!;
    speak(them, at(1435));
    expect(read(them, at(3, 1))[2], place).toBe(true);
    expect(read(them, at(600, rules.longAgoDays - 1))[4], place).toBe(false);
    expect(read(them, at(600, rules.longAgoDays))[4], place).toBe(true);
  });

  it("can't tell how often two people who already knew each other have met", () => {
    const kin = [...core.people.get(player)!.knownIds].find(
      (id) =>
        core.people.get(id)?.alive && core.people.get(id)?.knownIds.has(player),
    )!;
    expect(kin, place).toBeDefined();
    expect(read(kin, at(600)).slice(0, 2), place).toEqual([true, undefined]);
    noteTalk(core, player, talkStart(core, player, kin, at(600)));
    expect(read(kin, at(605)).slice(0, 2), place).toEqual([true, undefined]);
  });

  it("never passes off a name nobody reads as something not known", () => {
    expect(() =>
      pageWorld(moment(others[2]!, at(600))).fact("talk.no-such"),
    ).toThrow(/No page reader/);
  });
});
