/**
 * The rest of a district is counted from the town's own adults, met or not.
 * Knocking on doors fills counted households in as named people; that must
 * not take them out of the sample, or the harder a campaign works, the fewer
 * people are left to stand for everyone else and the result hangs on chance.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { knockDoors } from "../../../src/core2/modules/campaigns";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import {
  countedVoters,
  electorateSample,
  weeklyWorkOf,
} from "../../../src/core2/modules/voting";
import { OUTSIDE_MARKET_KIND } from "../../../src/core2/opening-outside-market";
import { coreAPI } from "../../../src/core2/state";
import { advanceToFilingOpen } from "../../support/gov-test-clock";

it("people met at their doors still stand for the rest of the district", () => {
  const seed =
    process.env.GOLDEN_PATH_SEED ||
    process.env.DISTRICT_SAMPLE_SEED ||
    randomBytes(8).toString("hex");
  const passedOver: string[] = [];
  for (let draw = 0; draw < 6; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "district-sample");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    setBookkeeping(false);
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      playerBirthDate: "1980-06-01",
    });
    advanceToFilingOpen(core);
    const api = coreAPI(core);
    let filingId: string | null = null;
    for (const contest of openContests(api)) {
      const result = fileCandidacy(api, {
        personId: playerId,
        contestId: contest.id,
        platform: [],
      });
      if (result.status !== "refused") {
        filingId = result.filing.id;
        break;
      }
    }
    if (!filingId) {
      passedOver.push(`${where}: no race took the filing`);
      continue;
    }
    // The sample is kept by the day and the cost of voting: asking at another
    // cost first makes the next reading a fresh one.
    const read = () => {
      electorateSample(api, core.date, 1);
      return electorateSample(api, core.date, 0);
    };
    const before = read();
    const hoursBefore = new Map(
      countedVoters(api).map((v) => [v.id, v.weeklyMinutes]),
    );
    const met = new Set(core.people.keys());
    knockDoors(api, {
      filingId,
      canvasserId: playerId,
      hours: 6,
      fillCounted: 60,
    });
    const after = read();
    const inSample = new Set(before.map((v) => v.id));
    const filledIn = [...core.people.keys()].filter(
      (id) => !met.has(id) && inSample.has(id),
    );
    if (!filledIn.length) {
      passedOver.push(`${where}: no counted voter was met`);
      continue;
    }

    expect(new Set(after.map((v) => v.id)), where).toEqual(inSample);
    expect(after.length, `${where}: someone stands twice`).toBe(before.length);
    // Meeting someone changes nothing about how they stand for others: not
    // their readiness to vote, nor what passed at the door. The one exception
    // is a gap in the counted record (SG-GOV-counted-commuter-has-no-hours): a
    // household's work outside the town has no name on it until its people are
    // met, so that worker's hours, and only theirs, are news.
    const foundWork = filledIn.filter((id) => {
      const hours = weeklyWorkOf(core, id);
      if (hours === hoursBefore.get(id)) return false;
      const job = core.jobs.get(core.people.get(id)!.jobId!);
      expect(
        core.organizations.get(job!.organizationId)?.kind,
        `${where}: ${id} was counted at ${hoursBefore.get(id)} minutes a week and is met at ${hours}`,
      ).toBe(OUTSIDE_MARKET_KIND);
      return true;
    });
    expect(foundWork.length, where).toBeLessThan(filledIn.length);
    const stand = (sample: typeof before) =>
      Object.fromEntries(
        sample
          .filter((v) => !foundWork.includes(v.id))
          .map((v) => [v.id, [v.readiness, v.incumbentLean, v.weight]]),
      );
    expect(stand(after), where).toEqual(stand(before));

    console.log(
      `district sample: ${where}; ${filledIn.length} of ${before.length} voters met at the door, ${foundWork.length} of them found to work outside the town`,
    );
    return;
  }
  throw new Error(
    `seed ${seed}: no drawn place had a counted voter met at a door: ${passedOver.join("; ")}`,
  );
}, 600_000);
