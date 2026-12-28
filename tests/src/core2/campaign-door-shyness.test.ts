import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { announceForOffice, localRaces } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  contestPositions,
  knockDoors,
  setPlatformStand,
} from "../../../src/core2/modules/campaigns";
import { allContests } from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";

// A quiet candidate wins people more slowly at their doors and loses nobody
// for being quiet; only disagreeing makes a voter like a candidate less. One
// drawn town, the same doors three ways: a quiet candidate with no stands, an
// outgoing one with none (then gone quiet, back at doors already won), and a
// quiet one who has taken stands.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const SOCIABILITY = "people-mind-v1:sociability";
const EVENINGS = 2;

it(`a quiet candidate loses time at the doors, not people (seed ${seed})`, () => {
  const passedOver: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const place = drawPlace(`${seed}:${i}`, "door-shyness");
    const where = `${place.name} (${place.key}), seed ${seed}:${i}`;
    // The same town, built afresh for each way of knocking.
    const open = () => {
      const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
        placeKey: place.key,
        twoLevel: true,
      });
      const me = playerId!;
      core.playerId ??= me;
      const race = localRaces(core).races.find((row) => row.mayAnnounce);
      if (!race) return null;
      announceForOffice(core, me, race.contestId);
      return { core, me, contestId: race.contestId };
    };
    const walk = (
      { core, me, contestId }: NonNullable<ReturnType<typeof open>>,
      sociability: number,
      stands = 0,
    ) => {
      const api = coreAPI(core);
      const filingId = `filing:${contestId}:${me}`;
      const contest = allContests(api).find((row) => row.id === contestId)!;
      (core.people.get(me)!.traits as Record<string, number>)[SOCIABILITY] =
        sociability;
      const questions = contestPositions(api, contest);
      for (let at = 0; at < stands; at += 1)
        setPlatformStand(
          api,
          filingId,
          questions[(at * 7) % questions.length]!,
          1,
        );
      const met = [];
      for (let evening = 0; evening < EVENINGS; evening += 1) {
        met.push(
          ...knockDoors(api, {
            filingId,
            canvasserId: me,
            hours: 3,
            fillCounted: true,
          }),
        );
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      }
      return met;
    };
    const cooler = (met: ReturnType<typeof walk>) =>
      met.filter((row) => row.warmthAfter < row.warmthBefore);
    const gain = (met: ReturnType<typeof walk>) =>
      met.reduce((sum, row) => sum + row.warmthAfter - row.warmthBefore, 0) /
      met.length;

    const first = open();
    if (!first) {
      passedOver.push(`${where}: no race to announce for`);
      continue;
    }
    const quiet = walk(first, -2);
    const second = open()!;
    const outgoing = walk(second, 2);
    const quietAgain = walk(second, -2);
    const stands = walk(open()!, -2, 6);
    const lost = cooler(stands);
    // A big town's evenings may never come back to a door already won.
    const again = quietAgain.filter((row) => row.warmthBefore > 0).length;
    if (quiet.length < 30 || !lost.length || !again) {
      passedOver.push(
        `${where}: ${quiet.length} met, ${lost.length} who disagreed, ${again} met again`,
      );
      continue;
    }
    process.stdout.write(
      `DOOR SHYNESS ${where}: quiet met ${quiet.length}, ${cooler(quiet).length} cooler, gain ${gain(quiet).toFixed(4)}; outgoing met ${outgoing.length}, ${cooler(outgoing).length} cooler, gain ${gain(outgoing).toFixed(4)}; then quiet again, ${cooler(quietAgain).length} cooler of ${quietAgain.length} (${again} met before); with stands ${lost.length} cooler of ${stands.length}\n`,
    );
    expect(cooler(quiet), `${where}: quiet, no stands`).toEqual([]);
    expect(cooler(outgoing), `${where}: outgoing, no stands`).toEqual([]);
    expect(cooler(quietAgain), `${where}: quiet, at doors won`).toEqual([]);
    expect(gain(quiet), `${where}: quiet still wins people`).toBeGreaterThan(0);
    expect(gain(quiet), `${where}: but more slowly`).toBeLessThan(
      gain(outgoing),
    );
    for (const row of lost)
      expect(
        row.agreement,
        `${where}: ${row.voterId} cooled without disagreeing`,
      ).toBeLessThan(0);
    return;
  }
  throw new Error(`No town showed it: ${passedOver.join("; ")}`);
}, 600_000);
